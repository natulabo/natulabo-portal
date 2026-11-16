import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { videoCategories, videos } from "../drizzle/schema";
import { getDb } from "./db";
import { protectedProcedure, router } from "./_core/trpc";

const idSchema = z.number().int().positive().max(2_147_483_647);
export const videoCategoryNameSchema = z
  .string()
  .trim()
  .min(1, "カテゴリ名を入力してください")
  .max(128, "カテゴリ名は128文字以内にしてください");
const existingNameSchema = z.string().min(1).max(128);
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "管理者権限が必要です" });
  }
  return next({ ctx });
});
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type VideoCategoryTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];
type Executor = Database | VideoCategoryTransaction;
export type VideoCategoryListItem = {
  id: number;
  name: string;
  sortOrder: number;
  videoCount: number;
};

async function requireDb() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "カテゴリを読み込めません。時間をおいて再試行してください。",
    });
  return db;
}

function databaseError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  // Drizzle wraps mysql2 errors in `cause`; never expose raw SQL in the UI.
  let cause: unknown = error;
  for (let depth = 0; cause && depth < 5; depth++) {
    const detail = cause as { code?: string; errno?: number; cause?: unknown };
    if (detail.code === "ER_DUP_ENTRY" || detail.errno === 1062) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "同じ名前のカテゴリがすでにあります",
      });
    }
    if (
      ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(
        detail.code ?? ""
      ) ||
      [1213, 1205].includes(detail.errno ?? 0)
    ) {
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "別の操作と競合しました。最新の一覧を確認して再試行してください。",
      });
    }
    cause = detail.cause;
  }
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "カテゴリの処理に失敗しました。再試行してください。",
    cause: error,
  });
}

async function transaction<T>(
  work: (tx: VideoCategoryTransaction) => Promise<T>
): Promise<T> {
  const db = await requireDb();
  try {
    return await db.transaction(work);
  } catch (error) {
    return databaseError(error);
  }
}

/** Fixed lock order for list reconciliation/create/rename/delete (including an empty master). */
async function lockCategories(tx: VideoCategoryTransaction) {
  return tx
    .select()
    .from(videoCategories)
    .orderBy(videoCategories.id)
    .for("update");
}

/** Admin-only caller: retain legacy sync/import categories, without rewriting videos or renaming existing rows. */
export async function listVideoCategories(): Promise<VideoCategoryListItem[]> {
  return transaction(async tx => {
    await lockCategories(tx);
    await tx.execute(sql`
      INSERT INTO video_categories (name)
      SELECT DISTINCT category FROM videos
      WHERE CHAR_LENGTH(TRIM(category)) BETWEEN 1 AND 128
      ON DUPLICATE KEY UPDATE name = video_categories.name
    `);
    const rows = await tx
      .select({
        id: videoCategories.id,
        name: videoCategories.name,
        sortOrder: videoCategories.sortOrder,
        videoCount: sql<number>`(SELECT COUNT(*) FROM ${videos} WHERE ${videos.category} = ${videoCategories.name})`,
      })
      .from(videoCategories)
      .orderBy(
        videoCategories.sortOrder,
        videoCategories.name,
        videoCategories.id
      );
    return rows.map(row => ({ ...row, videoCount: Number(row.videoCount) }));
  });
}

/**
 * Returns the canonical stored name; unknown/stale dropdown values are rejected.
 * For race protection, pass the SAME transaction used to write the video.
 * Calling this alone before db.upsertVideo is only validation, not an atomic save.
 */
export async function assertVideoCategory(
  name: string,
  executor?: Executor
): Promise<string> {
  const parsed = videoCategoryNameSchema.safeParse(name);
  if (!parsed.success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "カテゴリ名は1〜128文字で指定してください",
    });
  const db = executor ?? (await requireDb());
  const [category] = await db
    .select()
    .from(videoCategories)
    .where(eq(videoCategories.name, parsed.data))
    .limit(1)
    .for("update");
  if (!category || category.name !== parsed.data) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "カテゴリが変更または削除されています。最新のカテゴリから選び直してください。",
    });
  }
  return category.name;
}

/** Manual admin saves only; leave db.upsertVideo unchanged for YouTube sync/seed compatibility. */
export async function upsertVideoWithCategory(
  data: Partial<typeof videos.$inferInsert> & { id?: number; category: string }
) {
  if (data.id !== undefined) idSchema.parse(data.id);
  return transaction(async tx => {
    const category = await assertVideoCategory(data.category, tx);
    if (data.id !== undefined) {
      const [current] = await tx
        .select({ id: videos.id })
        .from(videos)
        .where(eq(videos.id, data.id))
        .limit(1)
        .for("update");
      if (!current)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "動画が見つかりません",
        });
      const { id, ...rest } = data;
      await tx
        .update(videos)
        .set({ ...rest, category })
        .where(eq(videos.id, id));
    } else {
      await tx
        .insert(videos)
        .values({ ...data, category } as typeof videos.$inferInsert);
    }
  });
}

export async function createVideoCategory(name: string) {
  const normalized = videoCategoryNameSchema.parse(name);
  return transaction(async tx => {
    await lockCategories(tx);
    await tx.insert(videoCategories).values({ name: normalized });
    const [category] = await tx
      .select()
      .from(videoCategories)
      .where(eq(videoCategories.name, normalized))
      .limit(1);
    return { id: category.id, name: category.name };
  });
}

export async function renameVideoCategory(input: {
  id: number;
  name: string;
  expectedName: string;
}) {
  idSchema.parse(input.id);
  const name = videoCategoryNameSchema.parse(input.name);
  return transaction(async tx => {
    const categories = await lockCategories(tx);
    const current = categories.find(category => category.id === input.id);
    if (!current)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "カテゴリが見つかりません",
      });
    if (current.name !== input.expectedName)
      throw new TRPCError({
        code: "CONFLICT",
        message: "カテゴリ名が変更されています。最新の一覧を確認してください。",
      });
    if (current.name === name)
      return { id: current.id, name, updatedVideos: 0 };
    // Lock the affected videos after category rows, matching the manual save lock order.
    const affected = await tx
      .select({ id: videos.id })
      .from(videos)
      .where(eq(videos.category, current.name))
      .for("update");
    await tx
      .update(videoCategories)
      .set({ name })
      .where(eq(videoCategories.id, current.id));
    await tx
      .update(videos)
      .set({ category: name })
      .where(eq(videos.category, current.name));
    return { id: current.id, name, updatedVideos: affected.length };
  });
}

export async function deleteVideoCategory(input: {
  id: number;
  expectedName: string;
  expectedVideoCount: number;
  targetCategoryId?: number;
  confirmed: true;
}) {
  idSchema.parse(input.id);
  if (input.targetCategoryId !== undefined)
    idSchema.parse(input.targetCategoryId);
  if (input.confirmed !== true)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "削除の確認が必要です",
    });
  if (input.targetCategoryId === input.id)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "移動先には別のカテゴリを選んでください",
    });
  return transaction(async tx => {
    const categories = await lockCategories(tx);
    const current = categories.find(category => category.id === input.id);
    if (!current)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "カテゴリが見つかりません",
      });
    if (current.name !== input.expectedName)
      throw new TRPCError({
        code: "CONFLICT",
        message: "カテゴリ名が変更されています。最新の一覧を確認してください。",
      });
    const target = categories.find(
      category => category.id === input.targetCategoryId
    );
    if (input.targetCategoryId !== undefined && !target)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "移動先カテゴリが見つかりません",
      });
    const affected = await tx
      .select({ id: videos.id })
      .from(videos)
      .where(eq(videos.category, current.name))
      .for("update");
    if (affected.length !== input.expectedVideoCount)
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "動画数が変更されています。最新の一覧を確認し、もう一度削除を確認してください。",
      });
    if (affected.length > 0 && !target)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "使用中のカテゴリです。動画の移動先を選択してください。",
      });
    if (affected.length > 0 && target)
      await tx
        .update(videos)
        .set({ category: target.name })
        .where(eq(videos.category, current.name));
    await tx.delete(videoCategories).where(eq(videoCategories.id, current.id));
    return {
      success: true as const,
      movedVideos: affected.length,
      targetCategoryName: target?.name ?? null,
    };
  });
}

export const videoCategoryRouter = router({
  list: adminProcedure.query(() => listVideoCategories()),
  create: adminProcedure
    .input(z.object({ name: videoCategoryNameSchema }))
    .mutation(({ input }) => createVideoCategory(input.name)),
  rename: adminProcedure
    .input(
      z.object({
        id: idSchema,
        name: videoCategoryNameSchema,
        expectedName: existingNameSchema,
      })
    )
    .mutation(({ input }) => renameVideoCategory(input)),
  delete: adminProcedure
    .input(
      z.object({
        id: idSchema,
        expectedName: existingNameSchema,
        expectedVideoCount: z.number().int().nonnegative(),
        targetCategoryId: idSchema.optional(),
        confirmed: z.literal(true),
      })
    )
    .mutation(({ input }) => deleteVideoCategory(input)),
});
