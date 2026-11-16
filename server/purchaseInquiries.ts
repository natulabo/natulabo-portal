import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { purchaseInquiries } from "../drizzle/schema";
import {
  inquiryTopicLabels,
  purchaseInquiryInputSchema,
  type PurchaseInquiryInput,
} from "../shared/purchaseInquiry";
import { adminProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

type Inquiry = typeof purchaseInquiries.$inferSelect;
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type NotificationConfig = {
  apiKey: string;
  from: string;
  to: [string, string];
};

const emailSchema = z.string().email().max(320);
const HOUR_MS = 60 * 60 * 1000;
const MAX_RATE_KEYS = 10_000;
// Process-local, bounded fixed windows. Neither raw emails nor IPs are retained/logged.
// Multiple server instances need a shared limiter at the deployment edge as well.
const rateWindows = new Map<string, { count: number; expiresAt: number }>();
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function checkRateLimit(email: string, ip: string | undefined) {
  const now = Date.now();
  rateWindows.forEach((window, key) => {
    if (window.expiresAt <= now) rateWindows.delete(key);
  });
  const keys = [
    { key: `email:${hash(email)}`, limit: 3 },
    { key: `ip:${hash(ip || "unknown")}`, limit: 60 },
  ];
  const newKeys = keys.filter(({ key }) => !rateWindows.has(key)).length;
  if (
    rateWindows.size + newKeys > MAX_RATE_KEYS ||
    keys.some(({ key, limit }) => (rateWindows.get(key)?.count ?? 0) >= limit)
  ) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "申請回数の上限に達しました。時間をおいてお試しください",
    });
  }
  for (const { key } of keys) {
    const window = rateWindows.get(key) ?? {
      count: 0,
      expiresAt: now + HOUR_MS,
    };
    window.count += 1;
    rateWindows.set(key, window);
  }
}

function validSender(raw: string | undefined): string | null {
  // Validate before trimming: even trailing CR/LF is not an acceptable header value.
  if (!raw || /[\x00-\x1f\x7f]/.test(raw)) return null;
  const from = raw.trim();
  if (from.length > 420) return null;
  if (emailSchema.safeParse(from).success) return from;
  const named = /^([^<>,;"\\]+)<([^<>]+)>$/.exec(from);
  if (!named?.[1].trim() || !emailSchema.safeParse(named[2]).success)
    return null;
  return from;
}

/** Server-only config. Invalid settings are reported by variable name, never value. */
function notificationSettings(): {
  config: NotificationConfig | null;
  missing: string[];
} {
  const rawKey = process.env.RESEND_API_KEY;
  const apiKey = rawKey?.trim() ?? "";
  const keyValid = Boolean(apiKey) && !/[\s\x00-\x1f\x7f]/.test(rawKey ?? "");
  const from = validSender(process.env.RESET_EMAIL_FROM);
  const rawRecipients = process.env.PURCHASE_INQUIRY_RECIPIENTS ?? "";
  const recipients = rawRecipients
    .split(",")
    .map(value => value.trim().toLowerCase());
  const recipientsValid =
    !/[\x00-\x1f\x7f]/.test(rawRecipients) &&
    recipients.length === 2 &&
    recipients.every(value => emailSchema.safeParse(value).success) &&
    recipients[0] !== recipients[1];
  const missing: string[] = [];
  if (!keyValid) missing.push("RESEND_API_KEY");
  if (!from) missing.push("RESET_EMAIL_FROM");
  if (!recipientsValid) missing.push("PURCHASE_INQUIRY_RECIPIENTS");
  return {
    missing,
    config:
      missing.length === 0 && from
        ? { apiKey, from, to: [recipients[0], recipients[1]] }
        : null,
  };
}

/** Do not expose driver errors (queries may contain the applicant's personal data). */
async function safeDb<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "申請データを処理できませんでした。時間をおいてお試しください",
    });
  }
}

async function requireDb(): Promise<Db> {
  return safeDb(async () => {
    const db = await getDb();
    if (!db) throw new Error("DATABASE_UNAVAILABLE");
    return db;
  });
}

async function findByRequestId(db: Db, requestId: string) {
  const rows = await safeDb(() =>
    db
      .select()
      .from(purchaseInquiries)
      .where(eq(purchaseInquiries.requestId, requestId))
      .limit(1)
  );
  return rows[0];
}

async function findById(db: Db, id: number) {
  const rows = await safeDb(() =>
    db
      .select()
      .from(purchaseInquiries)
      .where(eq(purchaseInquiries.id, id))
      .limit(1)
  );
  if (!rows[0])
    throw new TRPCError({ code: "NOT_FOUND", message: "申請が見つかりません" });
  return rows[0];
}

function canonicalPayload(input: PurchaseInquiryInput) {
  return {
    lastName: input.lastName,
    firstName: input.firstName,
    email: input.email,
    phone: input.phone || null,
    prefecture: input.prefecture || null,
    topics: [...input.topics].sort(),
    message: input.message.replace(/\r\n?/g, "\n"),
    privacyConsent: true,
  };
}

function assertSamePayload(row: Inquiry, payloadHash: string) {
  if (row.payloadHash !== payloadHash) {
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "受付番号が別の申請に使用されています。新しい申請として送信してください",
    });
  }
}

function notificationText(row: Inquiry): string {
  const topics: unknown = JSON.parse(row.topics);
  if (
    !Array.isArray(topics) ||
    !topics.every(value => typeof value === "string")
  ) {
    throw new Error("INVALID_SAVED_PAYLOAD");
  }
  const time = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(row.createdAt);
  return [
    "ドテラ製品の購入・相談申請を受け付けました。",
    "このフォームは相談受付です。決済・購入確定ではありません。",
    "",
    `申請ID: ${row.id}`,
    `受付番号: ${row.requestId}`,
    `受付日時: ${time}（日本時間 / JST）`,
    `お名前: ${row.lastName} ${row.firstName}`,
    `メールアドレス: ${row.email}`,
    ...(row.phone ? [`電話番号: ${row.phone}`] : []),
    `都道府県・地域: ${row.prefecture || "未選択"}`,
    `お問い合わせ内容: ${inquiryTopicLabels(topics).join("、")}`,
    "",
    "ご希望・ご質問・ご意見:",
    row.message,
  ].join("\n");
}

type DeliveryResult =
  | { sent: true; id: string }
  | { sent: false; code: string };

async function deliverNotification(
  config: NotificationConfig,
  row: Inquiry
): Promise<DeliveryResult> {
  if (!emailSchema.safeParse(row.email).success || /[\r\n]/.test(row.email)) {
    return { sent: false, code: "INVALID_APPLICANT_EMAIL" };
  }
  let text: string;
  try {
    text = notificationText(row);
  } catch {
    return { sent: false, code: "INVALID_SAVED_PAYLOAD" };
  }
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `purchase-inquiry/${row.requestId}`,
      },
      body: JSON.stringify({
        from: config.from,
        to: config.to,
        reply_to: row.email,
        subject: "【NatuLabo】ドテラ製品の購入・相談申請",
        text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const timeout =
      error instanceof Error &&
      ["AbortError", "TimeoutError"].includes(error.name);
    return {
      sent: false,
      code: timeout ? "RESEND_TIMEOUT" : "RESEND_NETWORK_ERROR",
    };
  }
  if (!response.ok) {
    const status = response.status;
    const code =
      Number.isInteger(status) && status >= 100 && status <= 599
        ? `RESEND_HTTP_${status}`
        : "RESEND_HTTP_ERROR";
    // Never read, persist or log the provider's failure body.
    return { sent: false, code };
  }
  try {
    const result: unknown = await response.json();
    if (
      result &&
      typeof result === "object" &&
      "id" in result &&
      typeof result.id === "string" &&
      /^[A-Za-z0-9_-]{1,128}$/.test(result.id)
    ) {
      return { sent: true, id: result.id };
    }
  } catch {
    // A malformed successful response is still not confirmed acceptance.
  }
  return { sent: false, code: "RESEND_INVALID_RESPONSE" };
}

async function notify(
  db: Db,
  row: Inquiry,
  allowFailed: boolean
): Promise<boolean> {
  if (row.notificationStatus === "sent") return true;
  if (row.notificationStatus === "sending") return false;
  const { config } = notificationSettings();
  if (!config) return false; // Saved pending records remain pending until configured/manual retry.
  const allowed = allowFailed
    ? (["pending", "failed"] as const)
    : (["pending"] as const);
  const [claim] = await safeDb(() =>
    db
      .update(purchaseInquiries)
      .set({ notificationStatus: "sending", notificationError: null })
      .where(
        and(
          eq(purchaseInquiries.id, row.id),
          inArray(purchaseInquiries.notificationStatus, [...allowed])
        )
      )
  );
  if (claim.affectedRows !== 1) {
    return (await findById(db, row.id)).notificationStatus === "sent";
  }
  const result = await deliverNotification(config, row);
  // Only a claimed sending record may be finalized. A sent record can never be re-sent.
  // If the process/DB dies after acceptance, leave sending for operator reconciliation;
  // do not blindly reclaim it and risk sending again beyond the provider's deduplication window.
  await safeDb(() =>
    db
      .update(purchaseInquiries)
      .set(
        result.sent
          ? {
              notificationStatus: "sent",
              notificationError: null,
              notificationId: result.id,
              notifiedAt: new Date(),
            }
          : {
              notificationStatus: "failed",
              notificationError: result.code,
              notificationId: null,
              notifiedAt: null,
            }
      )
      .where(
        and(
          eq(purchaseInquiries.id, row.id),
          eq(purchaseInquiries.notificationStatus, "sending")
        )
      )
  );
  return result.sent;
}

async function submitInquiry(
  input: PurchaseInquiryInput,
  ip: string | undefined
) {
  const requestId = input.requestId.toLowerCase();
  const receipt = { success: true as const, requestId };
  if (input.website !== "") return receipt; // Silent honeypot: no DB access, limiter or email.
  const payload = canonicalPayload(input);
  const payloadHash = hash(JSON.stringify(payload));
  const db = await requireDb();
  const existing = await findByRequestId(db, requestId);
  if (existing) {
    assertSamePayload(existing, payloadHash);
    return receipt; // Replays do not consume limits or automatically retry a failure.
  }
  checkRateLimit(input.email, ip);
  const now = new Date();
  try {
    await db.insert(purchaseInquiries).values({
      requestId,
      payloadHash,
      lastName: payload.lastName,
      firstName: payload.firstName,
      email: payload.email,
      phone: payload.phone,
      prefecture: payload.prefecture,
      topics: JSON.stringify(payload.topics),
      message: payload.message,
      privacyConsentAt: now,
      createdAt: now,
      status: "new",
      notificationStatus: "pending",
    });
  } catch {
    // The unique UUID also resolves races/ambiguous commit results without overwriting PII.
    const raced = await findByRequestId(db, requestId);
    if (raced) {
      assertSamePayload(raced, payloadHash);
      return receipt;
    }
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "申請を保存できませんでした。時間をおいて再度お試しください",
    });
  }
  const saved = await findByRequestId(db, requestId);
  if (!saved)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "申請の保存を確認できませんでした",
    });
  try {
    await notify(db, saved, false);
  } catch {
    // Submission is already durable. Notification/driver failures must not undo its receipt.
    // Deliberately no exception/PII/token logging and no mail-delivery claim in the response.
  }
  return receipt;
}

export const purchaseInquiryRouter = router({
  submit: publicProcedure
    .input(purchaseInquiryInputSchema)
    .mutation(({ ctx, input }) => submitInquiry(input, ctx.req.ip)),
  list: adminProcedure
    .input(
      z
        .object({
          status: z.enum(["all", "new", "handled"]),
        })
        .strict()
        .optional()
    )
    .query(async ({ input }) => {
      const db = await requireDb();
      return safeDb(() =>
        db
          .select()
          .from(purchaseInquiries)
          .where(
            input && input.status !== "all"
              ? eq(purchaseInquiries.status, input.status)
              : undefined
          )
          .orderBy(
            desc(purchaseInquiries.createdAt),
            desc(purchaseInquiries.id)
          )
          .limit(100)
      );
    }),
  pendingCount: adminProcedure.query(async () => {
    const db = await requireDb();
    const [row] = await safeDb(() =>
      db
        .select({ count: count() })
        .from(purchaseInquiries)
        .where(eq(purchaseInquiries.status, "new"))
    );
    return Number(row?.count ?? 0);
  }),
  setHandled: adminProcedure
    .input(
      z
        .object({
          id: z.number().int().positive(),
          handled: z.boolean(),
        })
        .strict()
    )
    .mutation(async ({ input }) => {
      const db = await requireDb();
      await findById(db, input.id);
      await safeDb(() =>
        db
          .update(purchaseInquiries)
          .set({ status: input.handled ? "handled" : "new" })
          .where(eq(purchaseInquiries.id, input.id))
      );
      return { success: true as const };
    }),
  notificationConfig: adminProcedure.query(() => {
    const { config, missing } = notificationSettings();
    return { configured: config !== null, missing };
  }),
  retryNotification: adminProcedure
    .input(z.object({ id: z.number().int().positive() }).strict())
    .mutation(async ({ input }) => {
      const db = await requireDb();
      const row = await findById(db, input.id);
      return { sent: await notify(db, row, true) };
    }),
});
