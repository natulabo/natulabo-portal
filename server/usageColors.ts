import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { usageColorSettings } from "../drizzle/schema";
import {
  DEFAULT_USAGE_COLOR_BANDS,
  usageColorBandsSchema,
} from "../shared/usageColors";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin")
    throw new TRPCError({ code: "FORBIDDEN", message: "管理者権限が必要です" });
  return next({ ctx });
});
export async function getUsageColorSettings() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "色設定を読み込めませんでした",
    });
  const rows = await db
    .select()
    .from(usageColorSettings)
    .where(eq(usageColorSettings.id, 1))
    .limit(1);
  if (!rows[0]) return { bands: DEFAULT_USAGE_COLOR_BANDS, updatedAt: null };
  try {
    const bands = usageColorBandsSchema.parse(JSON.parse(rows[0].bands));
    return { bands, updatedAt: rows[0].updatedAt };
  } catch {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "保存された色設定を読み込めません。管理者にお問い合わせください。",
    });
  }
}
export const usageColorRouter = router({
  settings: adminProcedure.query(() => getUsageColorSettings()),
  save: adminProcedure
    .input(z.object({ bands: usageColorBandsSchema }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db)
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "色設定を保存できませんでした",
        });
      const bands = JSON.stringify(input.bands);
      await db
        .insert(usageColorSettings)
        .values({ id: 1, bands })
        .onDuplicateKeyUpdate({ set: { bands, updatedAt: new Date() } });
      return { success: true as const };
    }),
});
