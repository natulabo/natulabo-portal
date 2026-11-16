import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { readFileSync } from "node:fs";

const mocks = vi.hoisted(() => ({
  getFavoriteVideosForUser: vi.fn(),
  getViewableVideo: vi.fn(),
  setVideoFavorite: vi.fn(),
}));
vi.mock("./db", async (original) => ({
  ...await original<typeof import("./db")>(),
  ...mocks,
}));
import { appRouter } from "./routers";

function caller(id: number | null) {
  return appRouter.createCaller({
    user: id ? { id, role: "user" } as TrpcContext["user"] : null,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getViewableVideo.mockResolvedValue({ id: 21 });
  mocks.getFavoriteVideosForUser.mockResolvedValue([{ id: 21 }]);
});

describe("video favorites", () => {
  it("未ログインでは一覧取得も追加もできない", async () => {
    await expect(caller(null).video.favorites()).rejects.toThrow();
    await expect(caller(null).video.setFavorite({ videoId: 21, favorite: true })).rejects.toThrow();
    expect(mocks.setVideoFavorite).not.toHaveBeenCalled();
  });
  it("会員ごとの一覧はセッション本人のIDで取得する", async () => {
    expect(await caller(7).video.favorites()).toEqual([{ id: 21 }]);
    expect(mocks.getFavoriteVideosForUser).toHaveBeenCalledWith(7);
    await caller(8).video.favorites();
    expect(mocks.getFavoriteVideosForUser).toHaveBeenLastCalledWith(8);
  });
  it("他人のIDを入力してもセッション本人のお気に入りしか変更できない", async () => {
    await caller(7).video.setFavorite({ videoId: 21, favorite: true, userId: 8 } as any);
    expect(mocks.getViewableVideo).toHaveBeenCalledWith(7, 21);
    expect(mocks.setVideoFavorite).toHaveBeenCalledWith(7, 21, true);
  });
  it("権限外・削除済み・非公開動画を登録できない", async () => {
    mocks.getViewableVideo.mockResolvedValue(undefined);
    await expect(caller(7).video.setFavorite({ videoId: 99, favorite: true })).rejects.toThrow("権限がありません");
    expect(mocks.setVideoFavorite).not.toHaveBeenCalled();
  });
  it("権限変更後でも自分の保存状態は解除できる", async () => {
    mocks.getViewableVideo.mockResolvedValue(undefined);
    await caller(7).video.setFavorite({ videoId: 99, favorite: false });
    expect(mocks.setVideoFavorite).toHaveBeenCalledWith(7, 99, false);
  });
  it("動画IDは正の整数に限りDB失敗を成功と返さない", async () => {
    await expect(caller(7).video.setFavorite({ videoId: -1, favorite: true })).rejects.toThrow();
    mocks.setVideoFavorite.mockRejectedValue(new Error("database unavailable"));
    await expect(caller(7).video.setFavorite({ videoId: 21, favorite: true })).rejects.toThrow("database unavailable");
  });
  it("ハート操作と専用ページ・メニューを持ち、サムネイルの暗幕を復活させない", () => {
    const videos = readFileSync("client/src/pages/Videos.tsx", "utf8");
    const dashboard = readFileSync("client/src/pages/Dashboard.tsx", "utf8");
    expect(videos).toContain("aria-pressed={isFavorite}");
    expect(videos).toContain("utils.video.favorites.setData");
    expect(videos).not.toContain("bg-brown-900/35");
    expect(dashboard).not.toContain("rgba(9,25,12,0.48)");
    expect(readFileSync("client/src/App.tsx", "utf8")).toContain('path="/favorites"');
    expect(readFileSync("client/src/components/MemberLayout.tsx", "utf8")).toContain('href: "/favorites"');
  });
});
