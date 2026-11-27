import { randomUUID } from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { contentSubmissions } from "../drizzle/schema";
import { getDb } from "./db";
import { adminProcedure, protectedProcedure, router } from "./_core/trpc";
import { storagePut } from "./storage";

export const MAX_SUBMISSION_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BASE64_LENGTH = Math.ceil(MAX_SUBMISSION_IMAGE_BYTES / 3) * 4;
const kindSchema = z.enum(["testimonial", "recipe"]);
const statusSchema = z.enum(["pending", "approved", "rejected"]);
export type SubmissionKind = z.infer<typeof kindSchema>;
export type SubmissionStatus = z.infer<typeof statusSchema>;
const categories = {
  testimonial: ["健康", "美容", "メンタル", "家族", "その他"],
  recipe: ["アロマ", "スキンケア", "ボディケア", "クリーニング", "その他"],
};
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const submissionInputSchema = z
  .object({
    kind: kindSchema,
    title: z.string().trim().min(1, "タイトルを入力してください").max(200),
    category: z.string().trim().min(1).max(50),
    authorName: z.string().trim().min(1, "掲載名を入力してください").max(100),
    authorLabel: optionalText(100),
    content: z.string().trim().min(1, "本文・説明を入力してください").max(8000),
    oilsUsed: optionalText(1000),
    ingredients: z.array(z.string().trim().min(1).max(200)).max(40).optional(),
    steps: z.array(z.string().trim().min(1).max(500)).max(30).optional(),
    tips: optionalText(2000),
    imageUrl: optionalText(500),
    rightsConsent: z.literal(true, {
      error: "文章・写真の使用許可をご確認ください",
    }),
    privacyConsent: z.literal(true, {
      error: "掲載する情報の公開に同意してください",
    }),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (!categories[input.kind].includes(input.category)) {
      ctx.addIssue({
        code: "custom",
        path: ["category"],
        message: "カテゴリを選択してください",
      });
    }
    if (input.kind === "recipe") {
      if (!input.ingredients?.length)
        ctx.addIssue({
          code: "custom",
          path: ["ingredients"],
          message: "材料を1行以上入力してください",
        });
      if (!input.steps?.length)
        ctx.addIssue({
          code: "custom",
          path: ["steps"],
          message: "作り方を1行以上入力してください",
        });
    }
  });

/** Only images uploaded into this signed-in member's namespace may be attached. */
export function assertOwnedSubmissionImage(
  imageUrl: string | undefined,
  userId: number
) {
  if (!imageUrl) return;
  // 保存先は Vercel Blob の公開URL、または旧 Manus ストレージの相対パス
  const blobHost = "https://[a-z0-9-]+\\.public\\.blob\\.vercel-storage\\.com";
  const pattern = new RegExp(
    `^(?:/manus-storage|${blobHost})/submissions/${userId}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:_[0-9a-f]{8})?\\.(?:png|jpg|webp)$`
  );
  if (!pattern.test(imageUrl)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "このアカウントからアップロードした写真を選択してください",
    });
  }
}

const imageInputSchema = z
  .object({
    filename: z
      .string()
      .min(1)
      .max(150)
      .refine(
        name =>
          !/[\\/\x00-\x1f\x7f]/.test(name) &&
          /\.(?:jpe?g|png|webp)$/i.test(name),
        "JPEG・PNG・WebP形式のファイル名を指定してください"
      ),
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    base64: z.string().min(4).max(MAX_IMAGE_BASE64_LENGTH),
  })
  .strict();

/** Check strict base64, decoded size, extension/MIME and the binary image signature. No SVG. */
export function validateSubmissionImage(
  input: z.infer<typeof imageInputSchema>
) {
  const parsed = imageInputSchema.parse(input);
  if (
    parsed.base64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      parsed.base64
    )
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "画像データが正しくありません",
    });
  }
  const buffer = Buffer.from(parsed.base64, "base64");
  if (
    buffer.length === 0 ||
    buffer.length > MAX_SUBMISSION_IMAGE_BYTES ||
    buffer.toString("base64") !== parsed.base64
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "写真は5MB以下にしてください",
    });
  }
  const isPng =
    buffer.length >= 24 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    buffer.toString("ascii", 12, 16) === "IHDR";
  const isJpeg =
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9;
  const isWebp =
    buffer.length >= 20 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(buffer.toString("ascii", 12, 16)) &&
    buffer.readUInt32LE(4) === buffer.length - 8;
  const valid =
    (parsed.mimeType === "image/png" &&
      isPng &&
      /\.png$/i.test(parsed.filename)) ||
    (parsed.mimeType === "image/jpeg" &&
      isJpeg &&
      /\.jpe?g$/i.test(parsed.filename)) ||
    (parsed.mimeType === "image/webp" &&
      isWebp &&
      /\.webp$/i.test(parsed.filename));
  if (!valid)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "写真の内容と形式が一致しません。JPEG・PNG・WebPの写真を選択してください",
    });
  return {
    buffer,
    extension:
      parsed.mimeType === "image/jpeg"
        ? "jpg"
        : parsed.mimeType === "image/png"
          ? "png"
          : "webp",
  };
}

async function requireSubmissionDb() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "申請データに接続できません。時間をおいてお試しください",
    });
  return db;
}

export async function createContentSubmission(
  userId: number,
  input: z.infer<typeof submissionInputSchema>
) {
  assertOwnedSubmissionImage(input.imageUrl, userId);
  const db = await requireSubmissionDb();
  const result = await db
    .insert(contentSubmissions)
    .values({
      userId,
      kind: input.kind,
      title: input.title,
      category: input.category,
      authorName: input.authorName,
      authorLabel: input.authorLabel || null,
      content: input.content,
      oilsUsed: input.oilsUsed || null,
      ingredients:
        input.kind === "recipe" ? JSON.stringify(input.ingredients) : null,
      steps: input.kind === "recipe" ? JSON.stringify(input.steps) : null,
      tips: input.kind === "recipe" ? input.tips || null : null,
      imageUrl: input.imageUrl || null,
      status: "pending",
    })
    .$returningId();
  return { id: result[0].id, status: "pending" as const };
}

export async function getOwnContentSubmissions(
  userId: number,
  kind?: SubmissionKind
) {
  const db = await requireSubmissionDb();
  // The caller cannot select another member, even if extra input is supplied.
  return db
    .select({
      id: contentSubmissions.id,
      kind: contentSubmissions.kind,
      title: contentSubmissions.title,
      status: contentSubmissions.status,
      reviewNote: contentSubmissions.reviewNote,
      createdAt: contentSubmissions.createdAt,
      reviewedAt: contentSubmissions.reviewedAt,
    })
    .from(contentSubmissions)
    .where(
      and(
        eq(contentSubmissions.userId, userId),
        kind ? eq(contentSubmissions.kind, kind) : undefined
      )
    )
    .orderBy(desc(contentSubmissions.createdAt), desc(contentSubmissions.id));
}

export function parseSubmissionLines(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((line): line is string => typeof line === "string")
      : [];
  } catch {
    return [];
  }
}

export async function getPublishedContentSubmissions(kind: SubmissionKind) {
  const db = await requireSubmissionDb();
  // Explicit projection: never select account IDs, emails, notes, or reviewer metadata.
  const rows = await db
    .select({
      id: contentSubmissions.id,
      kind: contentSubmissions.kind,
      title: contentSubmissions.title,
      category: contentSubmissions.category,
      authorName: contentSubmissions.authorName,
      authorLabel: contentSubmissions.authorLabel,
      content: contentSubmissions.content,
      oilsUsed: contentSubmissions.oilsUsed,
      ingredients: contentSubmissions.ingredients,
      steps: contentSubmissions.steps,
      tips: contentSubmissions.tips,
      imageUrl: contentSubmissions.imageUrl,
    })
    .from(contentSubmissions)
    .where(
      and(
        eq(contentSubmissions.status, "approved"),
        eq(contentSubmissions.kind, kind)
      )
    )
    .orderBy(desc(contentSubmissions.reviewedAt), desc(contentSubmissions.id));
  return rows.map(row => ({
    id: -row.id,
    kind: row.kind,
    title: row.title,
    category: row.category,
    authorName: row.authorName,
    authorLabel: row.authorLabel,
    content: row.content,
    oilsUsed: row.oilsUsed,
    imageUrl: row.imageUrl,
    tips: row.tips,
    ingredients: parseSubmissionLines(row.ingredients),
    steps: parseSubmissionLines(row.steps),
  }));
}

export async function getAdminContentSubmissions(
  status?: SubmissionStatus,
  kind?: SubmissionKind
) {
  const db = await requireSubmissionDb();
  const rows = await db
    .select()
    .from(contentSubmissions)
    .where(
      and(
        status ? eq(contentSubmissions.status, status) : undefined,
        kind ? eq(contentSubmissions.kind, kind) : undefined
      )
    )
    .orderBy(desc(contentSubmissions.createdAt), desc(contentSubmissions.id));
  return rows.map(row => ({
    ...row,
    ingredients: parseSubmissionLines(row.ingredients),
    steps: parseSubmissionLines(row.steps),
  }));
}

export async function getPendingContentSubmissionCount() {
  const db = await requireSubmissionDb();
  const [row] = await db
    .select({ count: count() })
    .from(contentSubmissions)
    .where(eq(contentSubmissions.status, "pending"));
  return Number(row?.count ?? 0);
}

export async function reviewContentSubmission(
  id: number,
  reviewerId: number,
  status: "approved" | "rejected",
  reviewNote?: string
) {
  const db = await requireSubmissionDb();
  // Atomic compare-and-set: only one reviewer can move pending to a final status.
  // Approved submissions are not copied to legacy tables, preventing duplicate publication.
  const [result] = await db
    .update(contentSubmissions)
    .set({
      status,
      reviewNote: reviewNote || null,
      reviewedBy: reviewerId,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contentSubmissions.id, id),
        eq(contentSubmissions.status, "pending")
      )
    );
  if (result.affectedRows !== 1) {
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "この申請はすでに審査済み、または存在しません。一覧を更新してください",
    });
  }
  return { success: true as const, id, status };
}

export const submissionRouter = router({
  submit: protectedProcedure
    .input(submissionInputSchema)
    .mutation(({ ctx, input }) => createContentSubmission(ctx.user.id, input)),
  uploadImage: protectedProcedure
    .input(imageInputSchema)
    .mutation(async ({ ctx, input }) => {
      const { buffer, extension } = validateSubmissionImage(input);
      const key = `submissions/${ctx.user.id}/${randomUUID()}.${extension}`;
      try {
        const stored = await storagePut(key, buffer, input.mimeType);
        assertOwnedSubmissionImage(stored.url, ctx.user.id);
        return { url: stored.url };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "写真を保存できませんでした。時間をおいて再度お試しください",
        });
      }
    }),
  mine: protectedProcedure
    .input(z.object({ kind: kindSchema.optional() }).strict().optional())
    .query(({ ctx, input }) =>
      getOwnContentSubmissions(ctx.user.id, input?.kind)
    ),
  published: protectedProcedure
    .input(z.object({ kind: kindSchema }).strict())
    .query(({ input }) => getPublishedContentSubmissions(input.kind)),
  adminList: adminProcedure
    .input(
      z
        .object({
          status: statusSchema.optional(),
          kind: kindSchema.optional(),
        })
        .strict()
        .optional()
    )
    .query(({ input }) =>
      getAdminContentSubmissions(input?.status, input?.kind)
    ),
  pendingCount: adminProcedure.query(() => getPendingContentSubmissionCount()),
  review: adminProcedure
    .input(
      z
        .object({
          id: z.number().int().positive(),
          status: z.enum(["approved", "rejected"]),
          reviewNote: optionalText(1000),
        })
        .strict()
    )
    .mutation(({ ctx, input }) =>
      reviewContentSubmission(
        input.id,
        ctx.user.id,
        input.status,
        input.reviewNote
      )
    ),
});
