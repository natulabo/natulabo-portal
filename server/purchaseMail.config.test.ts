import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";

// 明示的に実行した場合だけResendの公式テスト宛先で検証。実際の担当者へテスト申請を送らない。
const enabled = process.env.RUN_PURCHASE_EMAIL_CONFIG_TEST === "1";
describe.skipIf(!enabled)("購入相談メールの本番設定検証", () => {
  it("送信キー・送信元・2名の宛先が正しい形式で登録されている", () => {
    expect(process.env.RESEND_API_KEY?.trim()).toMatch(/^re_[A-Za-z0-9_\-]+$/);
    const from = process.env.RESET_EMAIL_FROM?.trim() ?? "";
    expect(from).not.toMatch(/[\r\n]/);
    const address = from.match(/<([^<>]+)>$/)?.[1] ?? from;
    expect(z.email().safeParse(address).success).toBe(true);
    const recipients = (process.env.PURCHASE_INQUIRY_RECIPIENTS ?? "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);
    expect(recipients.length).toBe(2);
    expect(new Set(recipients.map(s => s.toLowerCase())).size).toBe(2);
    expect(recipients.every(s => z.email().safeParse(s).success)).toBe(true);
  });
  it("Resendが公式のテスト宛先への送信を受け付ける", async () => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `purchase-config-test/${randomUUID()}`,
      },
      body: JSON.stringify({
        from: process.env.RESET_EMAIL_FROM?.trim(),
        to: ["delivered@resend.dev"],
        subject: "【NatuLabo】購入相談メールの送信設定テスト",
        text: "Resend公式のテスト宛先を使用した設定検証です。実会員・担当者への送信はありません。",
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw new Error(
        `Resendの設定検証が拒否されました（HTTP ${response.status}）。送信キー・ドメイン認証・送信元を確認してください。`
      );
    const result = await response.json();
    expect(result.id).toEqual(expect.any(String));
  }, 20000);
});
