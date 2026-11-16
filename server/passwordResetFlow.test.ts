import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  getUserByEmail: vi.fn(),
  createPasswordResetRequest: vi.fn(),
  issuePasswordResetToken: vi.fn(),
  hasRecentPasswordResetEmail: vi.fn(),
  cancelPasswordResetToken: vi.fn(),
  getPasswordResetByHash: vi.fn(),
  resetPasswordWithToken: vi.fn(),
  getResetEmailConfig: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
}));

vi.mock("./db", async (importOriginal) => ({
  ...await importOriginal<typeof import("./db")>(),
  getUserByEmail: mocks.getUserByEmail,
  createPasswordResetRequest: mocks.createPasswordResetRequest,
  issuePasswordResetToken: mocks.issuePasswordResetToken,
  hasRecentPasswordResetEmail: mocks.hasRecentPasswordResetEmail,
  cancelPasswordResetToken: mocks.cancelPasswordResetToken,
  getPasswordResetByHash: mocks.getPasswordResetByHash,
  resetPasswordWithToken: mocks.resetPasswordWithToken,
}));
vi.mock("./resetEmail", async (importOriginal) => ({
  ...await importOriginal<typeof import("./resetEmail")>(),
  getResetEmailConfig: mocks.getResetEmailConfig,
  sendPasswordResetEmail: mocks.sendPasswordResetEmail,
}));

import { appRouter } from "./routers";

const config = { apiKey: "re_test", from: "NatuLabo <reset@example.com>", baseUrl: "https://portal.example.com" };
const caller = () => appRouter.createCaller({
  user: null,
  req: { protocol: "https", headers: { host: "untrusted.example.com" } } as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserByEmail.mockResolvedValue({ id: 7, email: "member@example.com" });
  mocks.createPasswordResetRequest.mockResolvedValue(41);
  mocks.getResetEmailConfig.mockReturnValue(config);
  mocks.hasRecentPasswordResetEmail.mockResolvedValue(false);
  mocks.sendPasswordResetEmail.mockResolvedValue(undefined);
  mocks.resetPasswordWithToken.mockResolvedValue(true);
});

describe("self-service password reset", () => {
  it("未登録メールは登録の有無を明かさず、メールも送らない", async () => {
    mocks.getUserByEmail.mockResolvedValue(undefined);
    await expect(caller().auth.requestPasswordReset({ email: "missing@example.com" })).resolves.toEqual({ success: true });
    expect(mocks.createPasswordResetRequest).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("配信設定がなければ手動方式へ戻さず、未登録者にも同じエラーを返す", async () => {
    mocks.getResetEmailConfig.mockReturnValue(null);
    expect(await caller().auth.passwordResetDeliveryMode()).toBe("unavailable");
    await expect(caller().auth.requestPasswordReset({ email: "MEMBER@example.com" })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mocks.getUserByEmail).not.toHaveBeenCalled();
    expect(mocks.createPasswordResetRequest).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("本人の登録先へ24時間・1回限りのリンクを直接送る", async () => {
    mocks.getUserByEmail.mockResolvedValue({ id: 7, email: "registered@example.com" });
    expect(await caller().auth.passwordResetDeliveryMode()).toBe("email");
    await caller().auth.requestPasswordReset({ email: " MEMBER@EXAMPLE.COM " });
    expect(mocks.getUserByEmail).toHaveBeenCalledWith("member@example.com");
    const [id, hash, expiresAt] = mocks.issuePasswordResetToken.mock.calls[0];
    expect(id).toBe(41);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    const [{ config: c, to, resetUrl }] = mocks.sendPasswordResetEmail.mock.calls[0];
    expect(c).toEqual(config);
    expect(to).toBe("registered@example.com");
    expect(resetUrl).toMatch(/^https:\/\/portal\.example\.com\/reset-password\?token=[a-f0-9]{64}$/);
    expect(resetUrl).not.toContain("untrusted.example.com");
    const token = new URL(resetUrl).searchParams.get("token")!;
    expect(createHash("sha256").update(token).digest("hex")).toBe(hash);
  });

  it("直近にリンクを送信済みなら連続送信しない", async () => {
    mocks.hasRecentPasswordResetEmail.mockResolvedValue(true);
    await expect(caller().auth.requestPasswordReset({ email: "member@example.com" })).resolves.toEqual({ success: true });
    expect(mocks.issuePasswordResetToken).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("送信失敗時はトークンを取り消し、会員に再試行を案内する", async () => {
    mocks.sendPasswordResetEmail.mockRejectedValue(new Error("Provider error"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(caller().auth.requestPasswordReset({ email: "member@example.com" })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      expect(mocks.cancelPasswordResetToken).toHaveBeenCalledWith(41);
      expect(warn.mock.calls.flat().join(" ")).not.toContain("Provider error");
    } finally {
      warn.mockRestore();
    }
  });

  it("管理者の手動リンク発行と申請一覧のAPIは存在しない", () => {
    expect(appRouter._def.procedures).not.toHaveProperty("admin.issuePasswordReset");
    expect(appRouter._def.procedures).not.toHaveProperty("admin.passwordResetRequests");
  });

  it("使用済み・期限切れ・不明リンクではパスワードを変更しない", async () => {
    for (const request of [undefined, { userId: 7, usedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }, { userId: 7, usedAt: null, expiresAt: new Date(Date.now() - 60_000) }]) {
      mocks.getPasswordResetByHash.mockResolvedValue(request);
      await expect(caller().auth.resetPassword({ token: "a".repeat(64), newPassword: "strong-password" })).rejects.toThrow("無効または期限切れ");
    }
    expect(mocks.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("リセットリンクは再利用できず、再設定は原子的なDB操作を要求する", async () => {
    const token = "a".repeat(64);
    const tokenHash = createHash("sha256").update(token).digest("hex");
    mocks.getPasswordResetByHash.mockResolvedValue({ id: 41, userId: 7, expiresAt: new Date(Date.now() + 60_000), usedAt: null });
    await expect(caller().auth.resetPassword({ token, newPassword: "strong-password" })).resolves.toEqual({ success: true });
    expect(mocks.resetPasswordWithToken).toHaveBeenCalledWith(tokenHash, expect.stringMatching(/^scrypt\$/));
    mocks.resetPasswordWithToken.mockResolvedValue(false);
    await expect(caller().auth.resetPassword({ token, newPassword: "strong-password" })).rejects.toThrow("無効または期限切れ");
  });
});
