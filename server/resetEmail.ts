/** 会員宛てのパスワード再設定メール（サーバー専用）。
 * Resend の認証済み送信元を設定するまで、自動送信は有効にしない。
 */
export type ResetEmailConfig = {
  apiKey: string;
  from: string;
  baseUrl: string;
};

export function getResetEmailConfig(): ResetEmailConfig | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESET_EMAIL_FROM?.trim();
  const rawUrl = process.env.PUBLIC_SITE_URL?.trim();
  if (!apiKey || !from || !rawUrl) return null;

  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      return null;
    }
    return { apiKey, from, baseUrl: url.origin };
  } catch {
    return null;
  }
}

export function buildPasswordResetUrl(baseUrl: string, token: string): string {
  const url = new URL("/reset-password", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

export async function sendPasswordResetEmail(options: {
  config: ResetEmailConfig;
  to: string;
  resetUrl: string;
}): Promise<void> {
  const { config, to, resetUrl } = options;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [to],
      subject: "【NatuLabo】パスワード再設定のご案内",
      text: [
        "NatuLabo Portalのパスワード再設定が申請されました。",
        "",
        "次のリンクを開き、新しいパスワードを設定してください。",
        resetUrl,
        "",
        "このリンクは24時間有効・1回限りです。心当たりがない場合は、このメールを破棄してください。",
      ].join("\n"),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    // 誤設定や送信失敗は運用ログへ。URL・トークン・宛先は記録しない。
    throw new Error(`Resend delivery rejected (${response.status})`);
  }
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") {
    throw new Error("Resend did not confirm delivery acceptance");
  }
}
