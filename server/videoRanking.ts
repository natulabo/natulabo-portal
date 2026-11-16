import { TRPCError } from "@trpc/server";
import { and, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { videoPlaybackEvents } from "../drizzle/schema";
import {
  getVideoRankingPeriod,
  type VideoRankingPeriod,
} from "../shared/videoRanking";
import { protectedProcedure } from "./_core/trpc";
import * as db from "./db";

const positiveInt = z.number().int().positive();
const periodSchema = z.enum(["month", "week"]);
const playbackIdSchema = z.string().uuid();

type ViewableVideo = Awaited<ReturnType<typeof db.getVideosForUser>>[number];
export type VideoRankingResult = {
  period: VideoRankingPeriod;
  label: string;
  start: Date;
  end: Date;
  items: Array<ViewableVideo & { rank: number; viewCount: number }>;
};

function requireValidInput(schema: z.ZodType, value: unknown): void {
  if (!schema.safeParse(value).success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "入力内容が不正です" });
  }
}

function databaseError(cause?: unknown): TRPCError {
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message:
      "動画の再生データを取得・保存できません。時間をおいてお試しください。",
    cause,
  });
}

/** Access is applied before TOP10; only aggregate counts and viewable video metadata leave the server. */
export async function getVideoRanking(
  userId: number,
  period: VideoRankingPeriod,
  now: Date = new Date()
): Promise<VideoRankingResult> {
  requireValidInput(positiveInt, userId);
  requireValidInput(periodSchema, period);
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "日時が不正です" });
  }
  // Snapshot now so access/query awaits cannot change the time window.
  const asOf = new Date(now.getTime());
  const { start, end, label } = getVideoRankingPeriod(period, asOf);

  try {
    const connection = await db.getDb();
    if (!connection) throw databaseError();
    const viewableVideos = await db.getVideosForUser(userId);
    if (viewableVideos.length === 0) {
      return { period, label, start, end, items: [] };
    }

    const rows = await connection
      .select({
        videoId: videoPlaybackEvents.videoId,
        viewCount: sql<number>`COUNT(*)`,
      })
      .from(videoPlaybackEvents)
      .where(
        and(
          gte(videoPlaybackEvents.startedAt, start),
          lt(videoPlaybackEvents.startedAt, end),
          lte(videoPlaybackEvents.startedAt, asOf),
          inArray(
            videoPlaybackEvents.videoId,
            viewableVideos.map(video => video.id)
          )
        )
      )
      .groupBy(videoPlaybackEvents.videoId);

    // mysql2 may return COUNT(*) as a string or bigint depending on its configuration.
    const counts = new Map<number, number>();
    for (const row of rows) {
      const videoId = Number(row.videoId);
      const count = Number(row.viewCount);
      if (
        Number.isSafeInteger(videoId) &&
        videoId > 0 &&
        Number.isSafeInteger(count) &&
        count > 0
      ) {
        counts.set(videoId, count);
      }
    }
    const items = viewableVideos
      .map(video => ({ ...video, viewCount: counts.get(video.id) ?? 0 }))
      .filter(video => video.viewCount > 0)
      .sort((a, b) => b.viewCount - a.viewCount || a.id - b.id)
      .slice(0, 10)
      .map((video, index) => ({ ...video, rank: index + 1 }));

    return { period, label, start, end, items };
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw databaseError(error);
  }
}

/** Called only on a confirmed playback start, never on opening a card or saving progress. */
export async function recordVideoPlayback(
  userId: number,
  videoId: number,
  playbackId: string
): Promise<{ recorded: boolean }> {
  requireValidInput(positiveInt, userId);
  requireValidInput(positiveInt, videoId);
  requireValidInput(playbackIdSchema, playbackId);

  try {
    const connection = await db.getDb();
    if (!connection) throw databaseError();
    const video = await db.getViewableVideo(userId, videoId);
    if (!video) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "この動画を閲覧する権限がありません",
      });
    }
    const member = await db.getMemberAccess(userId);
    if (!member) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "会員情報を確認できません",
      });
    }
    if (member.role === "admin") return { recorded: false };
    if (member.role !== "user") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "再生を記録する権限がありません",
      });
    }

    // Keep the original video and timestamp on retries, including a reused ID for another video.
    const [result] = await connection
      .insert(videoPlaybackEvents)
      .values({ userId, videoId, playbackId })
      .onDuplicateKeyUpdate({
        set: { playbackId: sql`${videoPlaybackEvents.playbackId}` },
      });

    // No-op duplicates report 0 (or 2 for an update), not a new start. With mysql2's
    // default CLIENT_FOUND_ROWS a no-op can report 1, but has insertId=0.
    return {
      recorded:
        Number(result.affectedRows) === 1 && Number(result.insertId) > 0,
    };
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw databaseError(error);
  }
}

export const videoRankingProcedure = protectedProcedure
  .input(z.object({ period: periodSchema }).strict())
  .query(({ ctx, input }) => getVideoRanking(ctx.user.id, input.period));

export const videoPlaybackProcedure = protectedProcedure
  .input(
    z.object({ videoId: positiveInt, playbackId: playbackIdSchema }).strict()
  )
  .mutation(({ ctx, input }) =>
    recordVideoPlayback(ctx.user.id, input.videoId, input.playbackId)
  );
