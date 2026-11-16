import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { buildPasswordResetUrl, getResetEmailConfig, sendPasswordResetEmail } from "./resetEmail";

// 手動の設定検証時だけ実行。通常の回帰テストでは外部メールを送信しない。
// Resend公式テスト宛先：https://resend.com/docs/dashboard/emails/send-test-emails
// 使用するランダムトークンはDBに保存しないので、実会員のパスワードは変更できない。
describe.skipIf(process.env.VALIDATE_RESET_EMAIL_CONFIG !== "1")("Resendサーバー設定の実検証", () => {
  it("所有ドメインの送信元と公開URLが揃い、Resendがテストメールを受け付ける", async () => {
    const config = getResetEmailConfig();
    if (!config) throw new Error("必須のメール送信設定が不足しています。RESEND_API_KEY・RESET_EMAIL_FROM・PUBLIC_SITE_URLを設定してください。");
    expect(config.apiKey.startsWith("re_")).toBe(true);
    const sender = config.from.match(/(?:<)?([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+)(?:>)?$/)?.[1];
    if (!sender) throw new Error("RESET_EMAIL_FROMは認証済みドメインのメールアドレスを指定してください。");
    expect(sender.toLowerCase().endsWith("@resend.dev")).toBe(false);
    expect(sender.toLowerCase().endsWith("@manus.space")).toBe(false);
    const resetUrl = buildPasswordResetUrl(config.baseUrl, randomBytes(32).toString("hex"));
    // 秘密値やURLはアサーションの出力へ渡さない。
    await sendPasswordResetEmail({ config, to: "delivered+natulabo-reset-config@resend.dev", resetUrl });
  }, 25_000);
});
