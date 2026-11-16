import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPasswordResetUrl, getResetEmailConfig, sendPasswordResetEmail } from "./resetEmail";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("self-service reset email", () => {
  it("キー・送信元・固定の公開URLが揃わなければ自動送信を無効にする", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("RESET_EMAIL_FROM", "");
    vi.stubEnv("PUBLIC_SITE_URL", "");
    expect(getResetEmailConfig()).toBeNull();
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("RESET_EMAIL_FROM", "NatuLabo <reset@example.com>");
    vi.stubEnv("PUBLIC_SITE_URL", "http://example.com");
    expect(getResetEmailConfig()).toBeNull();
    vi.stubEnv("PUBLIC_SITE_URL", "https://example.com/?untrusted=1");
    expect(getResetEmailConfig()).toBeNull();
  });

  it("認証済み送信元の固定ドメインからリンクを組み立てる", () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("RESET_EMAIL_FROM", "NatuLabo <reset@example.com>");
    vi.stubEnv("PUBLIC_SITE_URL", "https://portal.example.com/");
    expect(getResetEmailConfig()).toEqual({ apiKey: "re_test", from: "NatuLabo <reset@example.com>", baseUrl: "https://portal.example.com" });
    expect(buildPasswordResetUrl("https://portal.example.com", "a".repeat(64)))
      .toBe(`https://portal.example.com/reset-password?token=${"a".repeat(64)}`);
  });

  it("登録アドレスだけを宛先に平文リンクを送る", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "email-1" }) });
    vi.stubGlobal("fetch", fetchMock);
    const resetUrl = buildPasswordResetUrl("https://portal.example.com", "b".repeat(64));
    await sendPasswordResetEmail({
      config: { apiKey: "re_test", from: "reset@example.com", baseUrl: "https://portal.example.com" },
      to: "member@example.com",
      resetUrl,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(options.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(options.body)).toMatchObject({ from: "reset@example.com", to: ["member@example.com"], text: expect.stringContaining(resetUrl) });
  });

  it("配信APIのエラーや受付ID欠落を失敗として扱う", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 403 }).mockResolvedValueOnce({ ok: true, json: async () => ({}) }));
    const options = { config: { apiKey: "re_test", from: "reset@example.com", baseUrl: "https://portal.example.com" }, to: "member@example.com", resetUrl: "https://portal.example.com/reset-password?token=abc" };
    await expect(sendPasswordResetEmail(options)).rejects.toThrow(/403/);
    await expect(sendPasswordResetEmail(options)).rejects.toThrow(/confirm/);
  });
});
