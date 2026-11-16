import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import {
  pageViews,
  videoPlaybackEvents,
  videoViews,
  videos,
} from "../drizzle/schema";
import { adminProcedure } from "./_core/trpc";
import * as db from "./db";

const inputSchema = z
  .object({
    userId: z.number().int().positive(),
    month: z
      .string()
      .length(7)
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "月はYYYY-MM形式で指定してください"),
  })
  .strict();
const HISTORY_LIMIT = 200;

export type MemberContentLogsResult = {
  member: { id: number; name: string | null; email: string | null };
  month: string;
  totals: { pageViews: number; videoViews: number };
  videoStats: Array<{
    videoId: number;
    title: string;
    category: string | null;
    viewCount: number;
    lastPosition: number;
    duration: number;
    progressPct: number;
    completed: "yes" | "no";
    updatedAt: Date | null;
    lastViewedAt: Date | null;
  }>;
  pageStats: Array<{
    pageName: string;
    pageUrl: string;
    viewCount: number;
    lastViewedAt: Date | null;
  }>;
  pageHistory: Array<{
    id: number;
    pageName: string;
    pageUrl: string;
    viewedAt: Date;
  }>;
  videoHistory: Array<{
    id: number;
    videoId: number;
    title: string;
    startedAt: Date;
  }>;
};

function databaseError(cause?: unknown) {
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "会員の閲覧データを取得できません。時間をおいてお試しください。",
    cause,
  });
}

function numeric(value: unknown): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw databaseError();
  return number;
}

// Aggregate MAX timestamps may be raw mysql2 strings, unlike mapped timestamp columns.
function dateOrNull(value: unknown): Date | null {
  if (value == null) return null;
  let date: Date;
  if (value instanceof Date) date = new Date(value.getTime());
  else if (typeof value === "string") {
    const utc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)
      ? value.replace(" ", "T") + "Z"
      : value;
    date = new Date(utc);
  } else throw databaseError();
  if (!Number.isFinite(date.getTime())) throw databaseError();
  return date;
}

function requiredDate(value: unknown): Date {
  const date = dateOrNull(value);
  if (!date) throw databaseError();
  return date;
}

function monthBounds(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const boundary = (monthIndex: number) => {
    const date = new Date(0);
    // setUTCFullYear avoids Date.UTC's special handling of years 00..99.
    date.setUTCFullYear(year, monthIndex, 1);
    date.setUTCHours(0, 0, 0, 0);
    return new Date(date.getTime() - 9 * 60 * 60 * 1000);
  };
  return { start: boundary(monthNumber - 1), end: boundary(monthNumber) };
}

const deletedTitle = (videoId: number) => `削除済み動画（ID: ${videoId}）`;

/** Admin API helper: full monthly summaries, latest 200 histories, and lifetime progress. */
export async function getMemberContentLogs(
  userId: number,
  month: string
): Promise<MemberContentLogsResult> {
  if (!inputSchema.safeParse({ userId, month }).success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "会員IDまたは対象月が不正です",
    });
  }
  const { start, end } = monthBounds(month);
  const asOf = new Date();
  try {
    const connection = await db.getDb();
    if (!connection) throw databaseError();
    const member = await db.getUserById(userId);
    if (!member)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "会員が見つかりません",
      });

    const pagePeriod = and(
      eq(pageViews.userId, userId),
      gte(pageViews.viewedAt, start),
      lt(pageViews.viewedAt, end),
      lte(pageViews.viewedAt, asOf)
    );
    const videoPeriod = and(
      eq(videoPlaybackEvents.userId, userId),
      gte(videoPlaybackEvents.startedAt, start),
      lt(videoPlaybackEvents.startedAt, end),
      lte(videoPlaybackEvents.startedAt, asOf)
    );
    // Never join progress into either aggregate: legacy duplicate progress rows
    // must not multiply starts. Neither summary has a global or per-user LIMIT.
    const [pageCounts, videoCounts, progressRows, pageRows, playbackRows] =
      await Promise.all([
        connection
          .select({
            pageName: pageViews.pageName,
            pageUrl: pageViews.pageUrl,
            viewCount: sql<number>`COUNT(*)`,
            lastViewedAt: sql<Date | null>`MAX(${pageViews.viewedAt})`,
          })
          .from(pageViews)
          .where(pagePeriod)
          .groupBy(pageViews.pageName, pageViews.pageUrl),
        connection
          .select({
            videoId: videoPlaybackEvents.videoId,
            viewCount: sql<number>`COUNT(DISTINCT ${videoPlaybackEvents.playbackId})`,
            lastViewedAt: sql<Date | null>`MAX(${videoPlaybackEvents.startedAt})`,
          })
          .from(videoPlaybackEvents)
          .where(videoPeriod)
          .groupBy(videoPlaybackEvents.videoId),
        connection
          .select({
            id: videoViews.id,
            videoId: videoViews.videoId,
            lastPosition: videoViews.lastPosition,
            duration: videoViews.duration,
            progressPct: videoViews.progressPct,
            completed: videoViews.completed,
            updatedAt: videoViews.updatedAt,
          })
          .from(videoViews)
          .where(eq(videoViews.userId, userId))
          .orderBy(desc(videoViews.updatedAt), desc(videoViews.id)),
        connection
          .select({
            id: pageViews.id,
            pageName: pageViews.pageName,
            pageUrl: pageViews.pageUrl,
            viewedAt: pageViews.viewedAt,
          })
          .from(pageViews)
          .where(pagePeriod)
          .orderBy(desc(pageViews.viewedAt), desc(pageViews.id))
          .limit(HISTORY_LIMIT),
        connection
          .select({
            id: videoPlaybackEvents.id,
            videoId: videoPlaybackEvents.videoId,
            title: videos.title,
            startedAt: videoPlaybackEvents.startedAt,
          })
          .from(videoPlaybackEvents)
          .leftJoin(videos, eq(videoPlaybackEvents.videoId, videos.id))
          .where(videoPeriod)
          .orderBy(
            desc(videoPlaybackEvents.startedAt),
            desc(videoPlaybackEvents.id)
          )
          .limit(HISTORY_LIMIT),
      ]);

    // Lifetime latest row wins by updatedAt DESC, then id DESC for equal timestamps.
    const progress = new Map<number, (typeof progressRows)[number]>();
    for (const row of progressRows) {
      const videoId = numeric(row.videoId);
      if (!progress.has(videoId)) progress.set(videoId, row);
    }
    const counts = new Map(
      videoCounts.map(row => [
        numeric(row.videoId),
        {
          viewCount: numeric(row.viewCount),
          lastViewedAt: dateOrNull(row.lastViewedAt),
        },
      ])
    );
    const videoIds = Array.from(
      new Set([...Array.from(counts.keys()), ...Array.from(progress.keys())])
    );
    // Explicit projection: no videoUrl, YouTube ID, credentials, or other member fields.
    const metadataRows = videoIds.length
      ? await connection
          .select({
            id: videos.id,
            title: videos.title,
            category: videos.category,
          })
          .from(videos)
          .where(inArray(videos.id, videoIds))
      : [];
    const metadata = new Map(metadataRows.map(row => [numeric(row.id), row]));

    const pageStats = pageCounts
      .map(row => ({
        pageName: row.pageName,
        pageUrl: row.pageUrl,
        viewCount: numeric(row.viewCount),
        lastViewedAt: dateOrNull(row.lastViewedAt),
      }))
      .sort(
        (a, b) =>
          b.viewCount - a.viewCount ||
          a.pageUrl.localeCompare(b.pageUrl) ||
          a.pageName.localeCompare(b.pageName)
      );
    const videoStats = videoIds
      .map((videoId): MemberContentLogsResult["videoStats"][number] => {
        const latest = progress.get(videoId);
        const video = metadata.get(videoId);
        return {
          videoId,
          title: video?.title ?? deletedTitle(videoId),
          category: video?.category ?? null,
          viewCount: counts.get(videoId)?.viewCount ?? 0,
          lastPosition: latest ? numeric(latest.lastPosition) : 0,
          duration: latest ? numeric(latest.duration) : 0,
          progressPct: latest ? numeric(latest.progressPct) : 0,
          completed: latest?.completed === "yes" ? "yes" : "no",
          updatedAt: dateOrNull(latest?.updatedAt),
          // This timestamp belongs to the selected month; updatedAt is lifetime state.
          lastViewedAt: counts.get(videoId)?.lastViewedAt ?? null,
        };
      })
      .sort((a, b) => b.viewCount - a.viewCount || a.videoId - b.videoId);

    return {
      member: {
        id: member.id,
        name: member.name ?? null,
        email: member.email ?? null,
      },
      month,
      totals: {
        pageViews: pageStats.reduce((total, row) => total + row.viewCount, 0),
        videoViews: videoStats.reduce((total, row) => total + row.viewCount, 0),
      },
      videoStats,
      pageStats,
      pageHistory: pageRows.map(row => ({
        id: numeric(row.id),
        pageName: row.pageName,
        pageUrl: row.pageUrl,
        viewedAt: requiredDate(row.viewedAt),
      })),
      videoHistory: playbackRows.map(row => ({
        id: numeric(row.id),
        videoId: numeric(row.videoId),
        title: row.title ?? deletedTitle(numeric(row.videoId)),
        startedAt: requiredDate(row.startedAt),
      })),
    };
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw databaseError(error);
  }
}

export const memberContentLogsProcedure = adminProcedure
  .input(inputSchema)
  .query(({ input }) => getMemberContentLogs(input.userId, input.month));
