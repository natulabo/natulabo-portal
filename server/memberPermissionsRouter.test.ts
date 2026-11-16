import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  getUserById: vi.fn(),
  getTeamById: vi.fn(),
  updateMemberPermissions: vi.fn(),
  upsertVideo: vi.fn(),
  upsertVideoChannel: vi.fn(),
  getVideoChannelById: vi.fn(),
  getViewableVideo: vi.fn(),
  saveVideoProgress: vi.fn(),
}));
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  ...mocks,
}));
import { appRouter } from "./routers";
const input = {
  userId: 42,
  membershipType: "WC" as const,
  wc125Access: true,
  mamaAccess: true,
  wc125Code: "777",
  mamaCode: "888",
  teamId: null,
};
function caller(role: "admin" | "user" | null) {
  return appRouter.createCaller({
    user: role ? ({ id: 7, role } as TrpcContext["user"]) : null,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserById.mockResolvedValue({ id: 42 });
  mocks.getTeamById.mockResolvedValue({ id: 1 });
  mocks.updateMemberPermissions.mockResolvedValue(undefined);
  mocks.getVideoChannelById.mockResolvedValue({ id: 1, accessTier: "common" });
});
describe("member permissions admin API", () => {
  it.each([null, "user"] as const)(
    "管理者以外（%s）はコードを知っていても付与できない",
    async role => {
      await expect(
        caller(role).admin.updateMemberPermissions(input)
      ).rejects.toThrow();
      expect(mocks.updateMemberPermissions).not.toHaveBeenCalled();
    }
  );
  it("管理者だけが対象会員の権限を更新し、変更者IDはセッションから取得する", async () => {
    await expect(
      caller("admin").admin.updateMemberPermissions({
        ...input,
        changedBy: 99,
      } as any)
    ).resolves.toEqual({ success: true });
    const { userId: _, ...desired } = input;
    expect(mocks.updateMemberPermissions).toHaveBeenCalledWith(42, 7, desired);
  });
  it("不明な会員やチームには付与しない", async () => {
    mocks.getUserById.mockResolvedValueOnce(undefined);
    await expect(
      caller("admin").admin.updateMemberPermissions(input)
    ).rejects.toThrow("会員が見つかりません");
    mocks.getTeamById.mockResolvedValueOnce(undefined);
    await expect(
      caller("admin").admin.updateMemberPermissions({ ...input, teamId: 5 })
    ).rejects.toThrow("所属チーム");
    expect(mocks.updateMemberPermissions).not.toHaveBeenCalled();
  });
  it("会員は動画やWA専用ソースの閲覧対象を変更できない", async () => {
    await expect(
      caller("user").video.upsert({
        title: "x",
        category: "x",
        videoUrl: "https://youtu.be/test",
        accessTier: "wa",
      })
    ).rejects.toThrow();
    await expect(
      caller("user").videoChannel.upsert({ name: "WA", accessTier: "wa" })
    ).rejects.toThrow();
    expect(mocks.upsertVideo).not.toHaveBeenCalled();
    expect(mocks.upsertVideoChannel).not.toHaveBeenCalled();
  });
  it("WA専用ソースにWC講座を誤登録しない", async () => {
    mocks.getVideoChannelById.mockResolvedValue({ id: 1, accessTier: "wa" });
    await expect(
      caller("admin").video.upsert({
        title: "x",
        category: "x",
        videoUrl: "https://youtu.be/test",
        videoChannelId: 1,
        accessTier: "wc125",
      })
    ).rejects.toThrow("WC限定");
    expect(mocks.upsertVideo).not.toHaveBeenCalled();
  });
  it("失効済みの動画では進捗を更新しない", async () => {
    mocks.getViewableVideo.mockResolvedValue(undefined);
    await expect(
      caller("user").video.saveProgress({
        videoId: 1,
        lastPosition: 10,
        duration: 30,
      })
    ).rejects.toThrow("権限がありません");
    expect(mocks.saveVideoProgress).not.toHaveBeenCalled();
  });
});
