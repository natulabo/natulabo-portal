import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import type { TrpcContext } from "./_core/context";
import { router } from "./_core/trpc";
import {
  canViewVideo,
  type MemberContentAccess,
  type VideoAudience,
} from "./contentAccess";
import {
  getVideoRankingPeriod,
  type VideoRankingPeriod,
} from "../shared/videoRanking";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  getVideosForUser: vi.fn(),
  getViewableVideo: vi.fn(),
  getMemberAccess: vi.fn(),
  select: vi.fn(),
  from: vi.fn(),
  where: vi.fn(),
  groupBy: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
  onDuplicateKeyUpdate: vi.fn(),
}));
vi.mock("./db", () => ({
  getDb: mocks.getDb,
  getVideosForUser: mocks.getVideosForUser,
  getViewableVideo: mocks.getViewableVideo,
  getMemberAccess: mocks.getMemberAccess,
}));
import { videoPlaybackEvents } from "../drizzle/schema";
import {
  getVideoRanking,
  recordVideoPlayback,
  videoRankingProcedure,
  videoPlaybackProcedure,
} from "./videoRanking";

type TestVideo = VideoAudience & {
  id: number;
  title: string;
  videoUrl: string;
  isPublished: boolean;
};
type PlaybackEvent = {
  userId: number;
  videoId: number;
  playbackId: string;
  startedAt: Date;
};
type CountRow = {
  videoId: number | string;
  viewCount: number | string | bigint;
};

const dialect = new MySqlDialect();
const NOW = new Date("2026-11-10T00:00:00.000Z");
const UUID = "12345678-1234-4123-8123-123456789abc";
const OTHER_UUID = "12345679-1234-4123-8123-123456789abc";
const baseMember: MemberContentAccess = {
  role: "user",
  contentAccess: "full",
  allowedVideoChannelId: null,
  teamId: null,
  membershipType: "unassigned",
  wc125Access: false,
  mamaAccess: false,
};
let member: MemberContentAccess | null;
let videos: TestVideo[];
let events: PlaybackEvent[];
let countRows: CountRow[] | null;
let predicate: SQL;
let pendingInsert: Pick<PlaybackEvent, "userId" | "videoId" | "playbackId">;

function video(id: number, audience: Partial<VideoAudience> = {}): TestVideo {
  return {
    id,
    title: `動画${id}`,
    videoUrl: `https://example.invalid/private/${id}`,
    isPublished: true,
    videoChannelId: 1,
    accessTier: "common",
    sourceAccessTier: "common",
    ...audience,
  };
}
function playback(
  videoId: number,
  startedAt = NOW,
  userId = 42
): PlaybackEvent {
  return { videoId, userId, startedAt: new Date(startedAt), playbackId: UUID };
}
function caller(id: number | null, role: "admin" | "user" = "user") {
  return router({
    ranking: videoRankingProcedure,
    recordPlayback: videoPlaybackProcedure,
  }).createCaller({
    user: id === null ? null : ({ id, role } as TrpcContext["user"]),
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  member = { ...baseMember };
  videos = [video(1), video(2)];
  events = [];
  countRows = null;

  // Stub the DB surface without loading db.ts or connecting to any database.
  const query = {
    from: mocks.from,
    where: mocks.where,
    groupBy: mocks.groupBy,
  };
  const insert = {
    values: mocks.values,
    onDuplicateKeyUpdate: mocks.onDuplicateKeyUpdate,
  };
  mocks.getDb.mockResolvedValue({ select: mocks.select, insert: mocks.insert });
  mocks.getVideosForUser.mockImplementation(async () =>
    member ? videos.filter(v => v.isPublished && canViewVideo(member!, v)) : []
  );
  mocks.getViewableVideo.mockImplementation(
    async (_userId: number, videoId: number) =>
      member
        ? videos.find(
            v => v.id === videoId && v.isPublished && canViewVideo(member!, v)
          )
        : undefined
  );
  mocks.getMemberAccess.mockImplementation(async () => member);
  mocks.select.mockReturnValue(query);
  mocks.from.mockReturnValue(query);
  mocks.where.mockImplementation((sql: SQL) => {
    predicate = sql;
    return query;
  });
  mocks.groupBy.mockImplementation(async () => {
    if (countRows) return countRows;
    // Execute the captured temporal/authorized-ID bounds against fixture events.
    const { params } = dialect.sqlToQuery(predicate);
    const [startValue, endValue, nowValue, ...allowedIds] = params;
    const utcTime = (value: unknown) =>
      new Date(String(value).replace(" ", "T") + "Z").getTime();
    const start = utcTime(startValue);
    const end = utcTime(endValue);
    const now = utcTime(nowValue);
    const counts = new Map<number, number>();
    for (const event of events) {
      const time = event.startedAt.getTime();
      if (
        time >= start &&
        time < end &&
        time <= now &&
        allowedIds.includes(event.videoId)
      ) {
        counts.set(event.videoId, (counts.get(event.videoId) ?? 0) + 1);
      }
    }
    return Array.from(counts, ([videoId, viewCount]) => ({
      videoId,
      viewCount,
    }));
  });
  mocks.insert.mockReturnValue(insert);
  mocks.values.mockImplementation((value: typeof pendingInsert) => {
    pendingInsert = value;
    return insert;
  });
  mocks.onDuplicateKeyUpdate.mockImplementation(async () => {
    const duplicate = events.some(
      e =>
        e.userId === pendingInsert.userId &&
        e.playbackId === pendingInsert.playbackId
    );
    if (duplicate) return [{ affectedRows: 0, insertId: 0 }];
    events.push({ ...pendingInsert, startedAt: new Date(NOW) });
    return [{ affectedRows: 1, insertId: events.length }];
  });
});
afterEach(() => vi.useRealTimers());

describe("video ranking aggregates", () => {
  it("sorts descending by positive starts, breaks ties by video ID, then limits and numbers TOP10", async () => {
    videos = Array.from({ length: 15 }, (_, i) => video(15 - i));
    countRows = videos.map(v => ({
      videoId: String(v.id),
      viewCount: String(v.id <= 12 ? 10 : 1),
    }));
    const result = await getVideoRanking(7, "month", NOW);
    expect(result.items.map(v => v.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(result.items.map(v => v.rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(result.items.every(v => v.viewCount === 10)).toBe(true);
    expect(result).toMatchObject({
      period: "month",
      ...getVideoRankingPeriod("month", NOW),
    });
    expect(mocks.getVideosForUser).toHaveBeenCalledWith(7);
  });

  it("normalizes numeric counts and excludes zero, negative, non-finite, fractional and invalid counts", async () => {
    videos = Array.from({ length: 10 }, (_, i) => video(i + 1));
    countRows = [
      { videoId: 1, viewCount: "8" },
      { videoId: "2", viewCount: 10n },
      { videoId: 3, viewCount: 0 },
      { videoId: 4, viewCount: -5 },
      { videoId: 5, viewCount: "NaN" },
      { videoId: 6, viewCount: Infinity },
      { videoId: 7, viewCount: 0.5 },
      { videoId: 8, viewCount: Number.MAX_SAFE_INTEGER + 1 },
      { videoId: "invalid", viewCount: 100 },
    ];
    expect(
      (await getVideoRanking(7, "week", NOW)).items.map(v => [
        v.id,
        v.viewCount,
        v.rank,
      ])
    ).toEqual([
      [2, 10, 1],
      [1, 8, 2],
    ]);
  });

  it.each([
    ["unassigned", false, false, [1]],
    ["WA", false, false, [1, 2, 5]],
    ["WC", false, false, [1]],
    ["WC", true, false, [1, 3]],
    ["WC", true, true, [1, 3, 4]],
  ] as const)(
    "filters current %s/wc125=%s/mama=%s permissions before selection and leaks no inaccessible URL",
    async (membershipType, wc125Access, mamaAccess, allowed) => {
      member = { ...baseMember, membershipType, wc125Access, mamaAccess };
      videos = [
        video(1),
        video(2, { accessTier: "wa" }),
        video(3, { accessTier: "wc125" }),
        video(4, { accessTier: "mama" }),
        video(5, { sourceAccessTier: "wa" }),
        { ...video(6), isPublished: false },
      ];
      countRows = videos.map(v => ({ videoId: v.id, viewCount: 1 }));
      const result = await getVideoRanking(7, "month", NOW);
      expect(result.items.map(v => v.id)).toEqual(allowed);
      for (const hidden of videos.filter(
        v => !allowed.some(id => id === v.id)
      )) {
        expect(JSON.stringify(result)).not.toContain(hidden.videoUrl);
      }
      expect(dialect.sqlToQuery(predicate).params.slice(3)).toEqual(allowed);
    }
  );

  it("fills all ten places after removing more than ten inaccessible higher-count videos", async () => {
    videos = [
      ...Array.from({ length: 12 }, (_, i) =>
        video(i + 1, { accessTier: "wa" })
      ),
      ...Array.from({ length: 12 }, (_, i) => video(i + 101)),
    ];
    countRows = videos.map(v => ({
      videoId: v.id,
      viewCount: v.id < 100 ? 1000 : 5,
    }));
    expect(
      (await getVideoRanking(7, "month", NOW)).items.map(v => v.id)
    ).toEqual([101, 102, 103, 104, 105, 106, 107, 108, 109, 110]);
  });

  it("rechecks permission and publication on every read, including an admin viewer", async () => {
    videos = [
      video(1, { accessTier: "wa" }),
      { ...video(2), isPublished: false },
    ];
    countRows = [
      { videoId: 1, viewCount: 9 },
      { videoId: 2, viewCount: 99 },
    ];
    member = { ...baseMember, membershipType: "WA" };
    expect(
      (await getVideoRanking(7, "month", NOW)).items.map(v => v.id)
    ).toEqual([1]);
    member = { ...baseMember, membershipType: "WC" };
    expect((await getVideoRanking(7, "month", NOW)).items).toEqual([]);
    member = { ...baseMember, role: "admin" };
    expect(
      (await getVideoRanking(7, "month", NOW)).items.map(v => v.id)
    ).toEqual([1]);
    videos[0].isPublished = false;
    expect((await getVideoRanking(7, "month", NOW)).items).toEqual([]);
  });

  it.each(["month", "week"] as const)(
    "queries inclusive %s start, exclusive end and inclusive now, excluding all future starts",
    async period => {
      const { start, end } = getVideoRankingPeriod(period, NOW);
      events = [
        playback(1, new Date(start.getTime() - 1)),
        playback(1, start),
        playback(1, NOW),
        playback(1, new Date(NOW.getTime() + 1)),
        playback(1, end),
        playback(99, NOW),
      ];
      const result = await getVideoRanking(7, period, NOW);
      expect(result.items.map(v => [v.id, v.viewCount])).toEqual([[1, 2]]);
      const compiled = dialect.sqlToQuery(predicate);
      expect(compiled.sql).toContain(
        "`video_playback_events`.`startedAt` >= ?"
      );
      expect(compiled.sql).toContain("`video_playback_events`.`startedAt` < ?");
      expect(compiled.sql).toContain(
        "`video_playback_events`.`startedAt` <= ?"
      );
      expect(compiled.params.slice(0, 3)).toEqual(
        [start, end, NOW].map(date =>
          videoPlaybackEvents.startedAt.mapToDriverValue(date)
        )
      );
      expect(mocks.from).toHaveBeenCalledWith(videoPlaybackEvents);
      expect(mocks.groupBy).toHaveBeenCalledWith(videoPlaybackEvents.videoId);
      const selection = mocks.select.mock.calls[0][0];
      expect(Object.keys(selection)).toEqual(["videoId", "viewCount"]);
      expect(dialect.sqlToQuery(selection.viewCount).sql).toBe("COUNT(*)");
    }
  );

  it("counts repeated distinct starts, not unique viewers, and returns no viewer data", async () => {
    events = [playback(1, NOW, 42), playback(1, NOW, 42), playback(1, NOW, 88)];
    const result = await getVideoRanking(7, "month", NOW);
    expect(result.items[0].viewCount).toBe(3);
    const payload = JSON.stringify(result);
    expect(payload).not.toContain("userId");
    expect(payload).not.toContain("playbackId");
    expect(payload).not.toContain("startedAt");
    expect(mocks.getViewableVideo).not.toHaveBeenCalled();
  });

  it("returns a real empty state only with an available DB and no counted/accessible videos", async () => {
    expect((await getVideoRanking(7, "month", NOW)).items).toEqual([]);
    mocks.select.mockClear();
    member = null;
    expect((await getVideoRanking(7, "week", NOW)).items).toEqual([]);
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it.each(["unavailable", "connection", "access", "query"] as const)(
    "throws a friendly tRPC error for DB %s failure rather than a fake empty ranking",
    async failure => {
      if (failure === "unavailable") mocks.getDb.mockResolvedValue(null);
      if (failure === "connection")
        mocks.getDb.mockRejectedValue(new Error("secret connection string"));
      if (failure === "access")
        mocks.getVideosForUser.mockRejectedValue(new Error("secret query"));
      if (failure === "query")
        mocks.groupBy.mockRejectedValue(new Error("secret query"));
      await expect(getVideoRanking(7, "month", NOW)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: expect.stringContaining("時間をおいて"),
      });
    }
  );
});

describe("confirmed playback recording", () => {
  it("checks current access/role and inserts only a start event with a no-op duplicate clause", async () => {
    expect(await recordVideoPlayback(7, 1, UUID)).toEqual({ recorded: true });
    expect(mocks.getViewableVideo).toHaveBeenCalledWith(7, 1);
    expect(mocks.getMemberAccess).toHaveBeenCalledWith(7);
    expect(mocks.insert).toHaveBeenCalledWith(videoPlaybackEvents);
    expect(mocks.values).toHaveBeenCalledWith({
      userId: 7,
      videoId: 1,
      playbackId: UUID,
    });
    const set = mocks.onDuplicateKeyUpdate.mock.calls[0][0].set;
    expect(Object.keys(set)).toEqual(["playbackId"]);
    expect(dialect.sqlToQuery(set.playbackId).params).toEqual([]);
    expect(dialect.sqlToQuery(set.playbackId).sql).toBe(
      "`video_playback_events`.`playbackId`"
    );
    expect(events).toHaveLength(1);
  });

  it("deduplicates retries and concurrent requests without moving timestamps or video IDs", async () => {
    expect(await recordVideoPlayback(7, 1, UUID)).toEqual({ recorded: true });
    const original = { ...events[0] };
    expect(await recordVideoPlayback(7, 1, UUID)).toEqual({ recorded: false });
    expect(await recordVideoPlayback(7, 2, UUID)).toEqual({ recorded: false });
    expect(events).toEqual([original]);
    const concurrent = await Promise.all([
      recordVideoPlayback(7, 1, OTHER_UUID),
      recordVideoPlayback(7, 1, OTHER_UUID),
    ]);
    expect(concurrent.filter(r => r.recorded)).toHaveLength(1);
    expect(events).toHaveLength(2);
  });

  it("counts distinct playback IDs and allows different users to use the same ID", async () => {
    expect(await recordVideoPlayback(7, 1, UUID)).toEqual({ recorded: true });
    expect(await recordVideoPlayback(7, 1, OTHER_UUID)).toEqual({
      recorded: true,
    });
    expect(await recordVideoPlayback(8, 1, UUID)).toEqual({ recorded: true });
    expect(events).toHaveLength(3);
    expect((await getVideoRanking(7, "month", NOW)).items[0].viewCount).toBe(3);
  });

  it.each([
    [0, 0, false],
    [2, 99, false],
    [1, 0, false],
    [1, 77, true],
  ])(
    "handles mysql affectedRows=%s insertId=%s as recorded=%s",
    async (affectedRows, insertId, recorded) => {
      mocks.onDuplicateKeyUpdate.mockResolvedValue([
        { affectedRows, insertId },
      ]);
      expect(await recordVideoPlayback(7, 1, UUID)).toEqual({ recorded });
    }
  );

  it.each(["inaccessible", "unpublished", "deleted"] as const)(
    "rejects a currently %s video without inserting",
    async reason => {
      if (reason === "inaccessible") videos[0].accessTier = "wa";
      if (reason === "unpublished") videos[0].isPublished = false;
      if (reason === "deleted") videos = [];
      await expect(recordVideoPlayback(7, 1, UUID)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mocks.insert).not.toHaveBeenCalled();
    }
  );

  it("rechecks access even for a duplicate request after permission is revoked", async () => {
    videos[0].accessTier = "wa";
    member = { ...baseMember, membershipType: "WA" };
    await recordVideoPlayback(7, 1, UUID);
    member = { ...baseMember, membershipType: "WC" };
    await expect(recordVideoPlayback(7, 1, UUID)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(events).toHaveLength(1);
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });

  it("skips all admin starts based on the current database role, not a stale session role", async () => {
    member = { ...baseMember, role: "admin" };
    expect(
      await caller(7, "user").recordPlayback({ videoId: 1, playbackId: UUID })
    ).toEqual({ recorded: false });
    expect(mocks.getViewableVideo).toHaveBeenCalledWith(7, 1);
    expect(mocks.getMemberAccess).toHaveBeenCalledWith(7);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("uses the current member role even if the session used to be an admin", async () => {
    expect(
      await caller(7, "admin").recordPlayback({ videoId: 1, playbackId: UUID })
    ).toEqual({ recorded: true });
  });

  it("rejects missing members even if the viewable-video check was previously successful", async () => {
    mocks.getMemberAccess.mockResolvedValue(null);
    await expect(recordVideoPlayback(7, 1, UUID)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it.each(["unavailable", "connection", "access", "role", "insert"] as const)(
    "does not report recording success for DB %s failures",
    async failure => {
      if (failure === "unavailable") mocks.getDb.mockResolvedValue(null);
      if (failure === "connection")
        mocks.getDb.mockRejectedValue(new Error("connection failed"));
      if (failure === "access")
        mocks.getViewableVideo.mockRejectedValue(new Error("query failed"));
      if (failure === "role")
        mocks.getMemberAccess.mockRejectedValue(new Error("query failed"));
      if (failure === "insert")
        mocks.onDuplicateKeyUpdate.mockRejectedValue(
          new Error("insert failed")
        );
      await expect(recordVideoPlayback(7, 1, UUID)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
      });
      expect(events).toHaveLength(0);
    }
  );
});

describe("protected procedures and strict input", () => {
  it("rejects unauthenticated ranking reads and playback writes before database work", async () => {
    await expect(
      caller(null).ranking({ period: "month" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      caller(null).recordPlayback({ videoId: 1, playbackId: UUID })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("derives the user ID only from the authenticated context", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    await caller(7).ranking({ period: "month" });
    expect(mocks.getVideosForUser).toHaveBeenLastCalledWith(7);
    await caller(8).ranking({ period: "week" });
    expect(mocks.getVideosForUser).toHaveBeenLastCalledWith(8);
    await caller(7).recordPlayback({ videoId: 1, playbackId: UUID });
    expect(mocks.getViewableVideo).toHaveBeenLastCalledWith(7, 1);
    expect(mocks.values).toHaveBeenLastCalledWith({
      userId: 7,
      videoId: 1,
      playbackId: UUID,
    });
  });

  it("strictly rejects spoofed userId and client timestamps", async () => {
    await expect(
      caller(7).ranking({ period: "month", userId: 8 } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller(7).recordPlayback({
        videoId: 1,
        playbackId: UUID,
        userId: 8,
      } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller(7).recordPlayback({
        videoId: 1,
        playbackId: UUID,
        startedAt: NOW,
      } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, NaN, Infinity, "7", null, undefined])(
    "rejects invalid internal or context user IDs (%s)",
    async userId => {
      await expect(
        getVideoRanking(userId as number, "month", NOW)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        recordVideoPlayback(userId as number, 1, UUID)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      if (typeof userId === "number") {
        await expect(
          caller(userId).ranking({ period: "month" })
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(
          caller(userId).recordPlayback({ videoId: 1, playbackId: UUID })
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      }
      expect(mocks.getDb).not.toHaveBeenCalled();
    }
  );

  it.each([0, -1, 1.5, "1", null])(
    "requires a positive integer video ID (%s)",
    async videoId => {
      await expect(
        caller(7).recordPlayback({ videoId, playbackId: UUID } as any)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        recordVideoPlayback(7, videoId as number, UUID)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(mocks.getDb).not.toHaveBeenCalled();
    }
  );

  it.each(["", "legacy-1", "not-a-uuid", "a".repeat(37)])(
    "requires a UUID playback ID (%s)",
    async playbackId => {
      await expect(
        caller(7).recordPlayback({ videoId: 1, playbackId })
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(recordVideoPlayback(7, 1, playbackId)).rejects.toMatchObject(
        { code: "BAD_REQUEST" }
      );
      expect(mocks.getDb).not.toHaveBeenCalled();
    }
  );

  it("rejects unsupported periods and invalid dates", async () => {
    await expect(
      caller(7).ranking({ period: "day" } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      getVideoRanking(7, "year" as VideoRankingPeriod, NOW)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      getVideoRanking(7, "week", new Date("invalid"))
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});
