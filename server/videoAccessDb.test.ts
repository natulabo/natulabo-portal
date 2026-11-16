import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ member: null as any, rows: [] as any[] }));
vi.mock("drizzle-orm/mysql2", () => ({
  drizzle: () => ({
    select: () => {
      let table: any;
      const result = () =>
        table?.id?.table?.[Symbol.for("drizzle:Name")] === "users" ||
        table?.[Symbol.for("drizzle:Name")] === "users"
          ? state.member
            ? [state.member]
            : []
          : state.rows;
      const query: any = {
        from(t: any) {
          table = t;
          return query;
        },
        where() {
          return query;
        },
        leftJoin() {
          return query;
        },
        innerJoin() {
          return query;
        },
        orderBy: async () => result(),
        limit: async () => result(),
      };
      return query;
    },
  }),
}));
import {
  getFavoriteVideosForUser,
  getVideosForUser,
  getViewableVideo,
} from "./db";
const record = {
  id: 7,
  role: "user",
  contentAccess: "full",
  allowedVideoChannelId: null,
  teamId: null,
  membershipType: "unassigned",
  wc125Access: false,
  mamaAccess: false,
};
const row = (id: number, accessTier: string, sourceAccessTier = "common") => ({
  video: {
    id,
    videoChannelId: 1,
    accessTier,
    videoUrl: `https://example.invalid/private/${id}`,
  },
  sourceAccessTier,
});
beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "mysql://test:unused@localhost/test");
  state.member = { ...record };
  state.rows = [
    row(1, "common"),
    row(2, "wa"),
    row(3, "wc125"),
    row(4, "mama"),
    row(5, "common", "wa"),
  ];
});
describe("DB video URL authorization", () => {
  it("未設定会員の一覧とお気に入りには共通動画だけを返す", async () => {
    expect((await getVideosForUser(7)).map(video => video.id)).toEqual([1]);
    expect((await getFavoriteVideosForUser(7)).map(video => video.id)).toEqual([
      1,
    ]);
  });
  it("WAからWCへ変更すると保存済みお気に入りのWA動画URLも返さなくなる", async () => {
    state.member.membershipType = "WA";
    expect((await getFavoriteVideosForUser(7)).map(video => video.id)).toEqual([
      1, 2, 5,
    ]);
    state.member.membershipType = "WC";
    state.member.wc125Access = true;
    expect((await getFavoriteVideosForUser(7)).map(video => video.id)).toEqual([
      1, 3,
    ]);
    state.member.wc125Access = false;
    expect((await getFavoriteVideosForUser(7)).map(video => video.id)).toEqual([
      1,
    ]);
  });
  it("動画を直接指定してもWA専用ソースを迂回できない", async () => {
    state.rows = [row(5, "common", "wa")];
    expect(await getViewableVideo(7, 5)).toBeUndefined();
    state.member.membershipType = "WA";
    expect(await getViewableVideo(7, 5)).toMatchObject({
      id: 5,
      sourceAccessTier: "wa",
    });
  });
  it("削除・不明な会員にはURLを返さない", async () => {
    state.member = null;
    expect(await getVideosForUser(7)).toEqual([]);
    expect(await getFavoriteVideosForUser(7)).toEqual([]);
    expect(await getViewableVideo(7, 1)).toBeUndefined();
  });
});
