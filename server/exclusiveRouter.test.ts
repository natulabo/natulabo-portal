import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { COOKIE_NAME } from "../shared/const";
vi.mock("./db", () => ({
  getExclusiveContentsForUser: vi.fn(),
  getExclusiveContentById: vi.fn(),
  grantExclusiveContentAccess: vi.fn(),
  revokeExclusiveContentAccess: vi.fn(),
  upsertExclusiveContent: vi.fn(),
  getUserById: vi.fn(),
  updateMemberPermissions: vi.fn(),
}));
vi.mock("./storage", () => ({ storagePut: vi.fn() }));
import * as db from "./db";
import { storagePut } from "./storage";
import { appRouter } from "./routers";
import { hashPassword } from "./auth/password";
import { toMemberExclusiveContent } from "./exclusivePolicy";
const row = {
  id: 7,
  title: "限定講座",
  description: null,
  videoUrl: "https://www.youtube.com/watch?v=secretId123",
  thumbnailUrl: "/manus-storage/real-thumbnail.png",
  accessMode: "passcode" as const,
  passcodeHash: "",
  isPublished: true,
  sortOrder: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};
function caller(
  role: "admin" | "user" | null = "user",
  id = 1,
  session = "test-session-A"
) {
  return appRouter.createCaller({
    user: role ? { id, role } : null,
    req: { headers: { cookie: `${COOKIE_NAME}=${session}` } },
    res: {},
  } as any);
}
let hash = "";
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv("JWT_SECRET", "exclusive-router-secret-for-tests");
  if (!hash) hash = await hashPassword("correct-passcode");
  row.passcodeHash = hash;
  vi.mocked(db.getExclusiveContentById).mockResolvedValue({ ...row });
  vi.mocked(db.getUserById).mockResolvedValue({ id: 1, role: "user" } as any);
  vi.mocked(db.getExclusiveContentsForUser).mockImplementation(
    async (_id, verify, isAdmin) => [
      toMemberExclusiveContent(row, true, !!verify?.(row), isAdmin),
    ]
  );
  vi.mocked(storagePut).mockResolvedValue({
    key: "exclusive-thumbnails/x.png",
    url: "/manus-storage/exclusive-thumbnails/x.png",
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
});
describe("限定コンテンツのAPI強制", () => {
  it("一般会員は未入力では動画URL・ハッシュを取得できない", async () => {
    const result = await caller("user").exclusiveContent.list();
    expect(result[0]).toMatchObject({ isUnlocked: false, videoUrl: null });
    expect(result[0]).not.toHaveProperty("passcodeHash");
  });
  it("管理者はパスコードなしで再生でき、クライアントの免除指定は一般会員を解除しない", async () => {
    const result = await caller("admin").exclusiveContent.list();
    expect(result[0]).toMatchObject({
      isUnlocked: true,
      videoUrl: row.videoUrl,
    });
    expect(result[0]).not.toHaveProperty("passcodeHash");
    const forged = await caller("user").exclusiveContent.list({
      viewerId: 1,
      isAdmin: true,
    } as any);
    expect(forged[0].isUnlocked).toBe(false);
  });
  it("誤コードでは解除できず、正しいコード後だけ再生URLを得る", async () => {
    const api = caller();
    await expect(
      api.exclusiveContent.unlock({ contentId: 7, passcode: "incorrect-code" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const grant = await api.exclusiveContent.unlock({
      contentId: 7,
      passcode: "correct-passcode",
    });
    const result = await api.exclusiveContent.list({
      viewerId: 1,
      accessTokens: { 7: grant.accessToken },
    });
    expect(result[0].videoUrl).toBe(row.videoUrl);
    expect(db.grantExclusiveContentAccess).not.toHaveBeenCalled();
  });
  it("会員の解除証明は別会員や別ログインでは流用できない", async () => {
    const grant = await caller("user").exclusiveContent.unlock({
      contentId: 7,
      passcode: "correct-passcode",
    });
    expect(
      (
        await caller("user", 2).exclusiveContent.list({
          accessTokens: { 7: grant.accessToken },
        })
      )[0].isUnlocked
    ).toBe(false);
    expect(
      (
        await caller("user", 1, "test-session-B").exclusiveContent.list({
          accessTokens: { 7: grant.accessToken },
        })
      )[0].isUnlocked
    ).toBe(false);
  });
  it("ページ再入場の証明なし・改ざん・コード変更後もロックされる", async () => {
    const api = caller();
    const grant = await api.exclusiveContent.unlock({
      contentId: 7,
      passcode: "correct-passcode",
    });
    expect(
      (await api.exclusiveContent.list({ accessTokens: {} }))[0].videoUrl
    ).toBeNull();
    expect(
      (
        await api.exclusiveContent.list({
          accessTokens: { 7: grant.accessToken + "x" },
        })
      )[0].videoUrl
    ).toBeNull();
    row.passcodeHash = "new-hash";
    expect(
      (
        await api.exclusiveContent.list({
          accessTokens: { 7: grant.accessToken },
        })
      )[0].videoUrl
    ).toBeNull();
  });
  it("別会員のキャッシュIDと未ログインを拒否する", async () => {
    await expect(
      caller().exclusiveContent.list({ viewerId: 2 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(null).exclusiveContent.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
  it("管理者承認APIでパスコードを迂回できない", async () => {
    await expect(
      caller("admin").exclusiveContent.setAccess({
        contentId: 7,
        userId: 1,
        approved: true,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.grantExclusiveContentAccess).not.toHaveBeenCalled();
  });
  it("サムネイルは管理者だけアップロードできる", async () => {
    const input = {
      base64:
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=",
      mimeType: "image/png" as const,
    };
    await expect(
      caller().exclusiveContent.uploadThumbnail(input)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(storagePut).not.toHaveBeenCalled();
    const result =
      await caller("admin").exclusiveContent.uploadThumbnail(input);
    expect(result.url).toBe("/manus-storage/exclusive-thumbnails/x.png");
    expect(storagePut).toHaveBeenCalledOnce();
  });
  it("既存のサムネイルを削除した場合はnullを保存する", async () => {
    await caller("admin").exclusiveContent.upsert({
      id: 7,
      title: "X",
      videoUrl: row.videoUrl,
      thumbnailUrl: null,
      accessMode: "passcode",
    });
    expect(db.upsertExclusiveContent).toHaveBeenCalledWith(
      expect.objectContaining({ thumbnailUrl: null })
    );
  });
  it("管理者だけWA・WCを変更でき、未設定へ戻す入力は拒否する", async () => {
    const value = {
      userId: 1,
      membershipType: "WA" as const,
      wc125Access: false,
      mamaAccess: false,
      teamId: null,
    };
    await expect(
      caller().admin.updateMemberPermissions(value)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller("admin").admin.updateMemberPermissions({
        ...value,
        membershipType: "unassigned",
      } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await caller("admin").admin.updateMemberPermissions(value);
    expect(db.updateMemberPermissions).toHaveBeenCalledOnce();
  });
});
