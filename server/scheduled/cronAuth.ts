import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { sdk } from "../_core/sdk";

/**
 * 定期処理エンドポイントの呼び出し元を確認する。
 *  1. Vercel Cron: `Authorization: Bearer <CRON_SECRET>`（環境変数 CRON_SECRET と一致）
 *  2. 旧 Manus Heartbeat: cron 用セッション Cookie（互換のため残す）
 */
export async function isAuthorizedCronRequest(req: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim();
  const header = req.headers.authorization;
  if (secret && typeof header === "string") {
    const expected = Buffer.from(`Bearer ${secret}`);
    const actual = Buffer.from(header);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
      return true;
    }
  }
  try {
    const user = await sdk.authenticateRequest(req);
    return Boolean(user.isCron && user.taskUid);
  } catch {
    return false;
  }
}
