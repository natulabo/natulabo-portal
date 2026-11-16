import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import type { TrpcContext } from "./_core/context";
import { router } from "./_core/trpc";
import {
  pageViews,
  videoPlaybackEvents,
  videoViews,
  videos,
} from "../drizzle/schema";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  getUserById: vi.fn(),
  select: vi.fn(),
}));
vi.mock("./db", () => ({ getDb: mocks.getDb, getUserById: mocks.getUserById }));
import {
  getMemberContentLogs,
  memberContentLogsProcedure,
} from "./memberContentLogs";

const dialect = new MySqlDialect();
const NOW = new Date("2026-11-16T04:00:00Z");
const START = new Date("2026-10-31T15:00:00Z");
const END = new Date("2026-11-30T15:00:00Z");
const USER_ID = 42;
const privateUrl = "https://youtube.com/watch?v=private-secret";
type Query = {
  selection: Record<string, any>;
  table?: any;
  predicate?: SQL;
  groups: any[];
  ordering: SQL[];
  limit?: number;
  joins: any[];
};
let queries: Query[];
let pages: any[];
let events: any[];
let progress: any[];
let metadata: any[];
let queryFailure: boolean;

function caller(role: "admin" | "user" | null = "admin") {
  return router({ memberContentLogs: memberContentLogsProcedure }).createCaller(
    {
      user: role ? ({ id: 7, role } as TrpcContext["user"]) : null,
      req: { headers: {} } as TrpcContext["req"],
      res: {} as TrpcContext["res"],
    }
  );
}
function page(
  id: number,
  viewedAt = NOW,
  userId = USER_ID,
  pageName = "ホーム",
  pageUrl = "/"
) {
  return { id, userId, pageName, pageUrl, viewedAt };
}
function playback(id: number, videoId = 1, startedAt = NOW, userId = USER_ID) {
  return { id, videoId, userId, startedAt, playbackId: `session-${id}` };
}
function video(id: number) {
  return {
    id,
    title: `動画${id}`,
    category: "講座",
    videoUrl: privateUrl,
    youtubeVideoId: "private-secret",
  };
}
function latest(
  id: number,
  videoId = 1,
  updatedAt: Date | null = NOW,
  overrides: object = {}
) {
  return {
    id,
    userId: USER_ID,
    videoId,
    lastPosition: 90,
    duration: 100,
    progressPct: 90,
    completed: "yes",
    viewedAt: START,
    updatedAt,
    ...overrides,
  };
}
function time(value: any): number {
  if (value instanceof Date) return value.getTime();
  const raw = String(value);
  return new Date(
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
      ? raw.replace(" ", "T") + "Z"
      : raw
  ).getTime();
}
function driverDate(value: Date) {
  return value.toISOString().replace("T", " ").replace("Z", "");
}

// Evaluate captured user/month predicates against fixtures. This is deliberately
// independent of the helper's aggregation and never opens a real DB connection.
function execute(query: Query): any[] {
  if (queryFailure) throw new Error("secret SQL / database credentials");
  const { sql: predicate, params } = dialect.sqlToQuery(query.predicate!);
  if (query.table === videos) {
    return metadata
      .filter(v => params.includes(v.id))
      .map(v => ({ id: v.id, title: v.title, category: v.category }));
  }
  let rows =
    query.table === pageViews
      ? pages
      : query.table === videoPlaybackEvents
        ? events
        : progress;
  if (predicate.includes("`userId` = ?"))
    rows = rows.filter(row => row.userId === params[0]);
  const dateColumn = query.table === pageViews ? "viewedAt" : "startedAt";
  if (query.table !== videoViews) {
    const [_, start, end, now] = params;
    rows = rows.filter(
      row =>
        time(row[dateColumn]) >= time(start) &&
        time(row[dateColumn]) < time(end) &&
        time(row[dateColumn]) <= time(now)
    );
  }
  if (query.groups.length) {
    const groups = new Map<string, any[]>();
    for (const row of rows) {
      const key =
        query.table === pageViews
          ? JSON.stringify([row.pageName, row.pageUrl])
          : String(row.videoId);
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return Array.from(groups.values(), group => {
      const first = group[0];
      const maxDate = new Date(
        Math.max(...group.map(row => time(row[dateColumn])))
      );
      if (query.table === pageViews)
        return {
          pageName: first.pageName,
          pageUrl: first.pageUrl,
          viewCount: String(group.length),
          lastViewedAt: driverDate(maxDate),
        };
      const countSql = dialect.sqlToQuery(query.selection.viewCount).sql;
      const count = countSql.includes("DISTINCT")
        ? new Set(group.map(row => row.playbackId)).size
        : group.length;
      return {
        videoId: String(first.videoId),
        viewCount: BigInt(count),
        lastViewedAt: driverDate(maxDate),
      };
    });
  }
  rows = [...rows].sort((a, b) => {
    const field = query.table === videoViews ? "updatedAt" : dateColumn;
    return (
      (b[field] == null ? -Infinity : time(b[field])) -
        (a[field] == null ? -Infinity : time(a[field])) || b.id - a.id
    );
  });
  if (query.limit !== undefined) rows = rows.slice(0, query.limit);
  return rows.map(row => {
    const projected: any = {};
    for (const key of Object.keys(query.selection)) {
      projected[key] =
        key === "title"
          ? (metadata.find(v => v.id === row.videoId)?.title ?? null)
          : row[key];
    }
    return projected;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  queries = [];
  pages = [];
  events = [];
  progress = [];
  metadata = [video(1), video(2)];
  queryFailure = false;
  mocks.getDb.mockResolvedValue({ select: mocks.select });
  mocks.getUserById.mockResolvedValue({
    id: USER_ID,
    name: "会員",
    email: "member@example.invalid",
    passwordHash: "never-expose-hash",
    phone: "private-phone",
    openId: "private-open-id",
  });
  mocks.select.mockImplementation(selection => {
    const query: Query = { selection, groups: [], ordering: [], joins: [] };
    queries.push(query);
    const builder: any = {
      from: (table: any) => {
        query.table = table;
        return builder;
      },
      where: (predicate: SQL) => {
        query.predicate = predicate;
        return builder;
      },
      groupBy: (...groups: any[]) => {
        query.groups = groups;
        return builder;
      },
      orderBy: (...ordering: SQL[]) => {
        query.ordering = ordering;
        return builder;
      },
      limit: (limit: number) => {
        query.limit = limit;
        return builder;
      },
      leftJoin: (...join: any[]) => {
        query.joins.push(join);
        return builder;
      },
      then: (resolve: any, reject: any) =>
        Promise.resolve()
          .then(() => execute(query))
          .then(resolve, reject),
    };
    return builder;
  });
});
afterEach(() => vi.useRealTimers());

describe("admin member content log guards", () => {
  it.each([null, "user"] as const)(
    "forbids %s before any database work",
    async role => {
      await expect(
        caller(role).memberContentLogs({ userId: USER_ID, month: "2026-11" })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mocks.getDb).not.toHaveBeenCalled();
      expect(mocks.getUserById).not.toHaveBeenCalled();
    }
  );
  it("returns NOT_FOUND for unknown members and does not fetch logs", async () => {
    mocks.getUserById.mockResolvedValue(undefined);
    await expect(
      caller().memberContentLogs({ userId: USER_ID, month: "2026-11" })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "会員が見つかりません",
    });
    expect(mocks.select).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.5, NaN, Infinity, "42", null, undefined])(
    "rejects invalid userId %s",
    async userId => {
      await expect(
        caller().memberContentLogs({ userId, month: "2026-11" } as any)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        getMemberContentLogs(userId as number, "2026-11")
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(mocks.getDb).not.toHaveBeenCalled();
    }
  );
  it.each([
    "",
    "2026-00",
    "2026-13",
    "2026-1",
    "26-11",
    "2026-11-01",
    "2026-11\n",
    "2026-11' OR 1=1",
    null,
  ])("rejects invalid month %s", async month => {
    await expect(
      caller().memberContentLogs({ userId: USER_ID, month } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      getMemberContentLogs(USER_ID, month as string)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
  it("strictly rejects extra fields instead of accepting client filters or limits", async () => {
    await expect(
      caller().memberContentLogs({
        userId: USER_ID,
        month: "2026-11",
        limit: 500,
        now: NOW,
        role: "admin",
      } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("selected user's monthly analytics", () => {
  it.each([
    ["2026-11", "2026-10-31T15:00:00Z", "2026-11-30T15:00:00Z"],
    ["2026-12", "2026-11-30T15:00:00Z", "2026-12-31T15:00:00Z"],
    ["2024-02", "2024-01-31T15:00:00Z", "2024-02-29T15:00:00Z"],
    ["0099-12", "0099-11-30T15:00:00Z", "0099-12-31T15:00:00Z"],
  ])(
    "filters only userId and Tokyo half-open %s bounds before grouping and history limits",
    async (month, startString, endString) => {
      const start = new Date(startString);
      const end = new Date(endString);
      vi.setSystemTime(new Date("2027-02-01T00:00:00Z"));
      const times = [
        new Date(start.getTime() - 1),
        start,
        new Date(end.getTime() - 1),
        end,
      ];
      pages = times.map((at, i) => page(i + 1, at));
      events = times.map((at, i) => playback(i + 1, 1, at));
      pages.push(page(99, start, 99));
      events.push(playback(99, 1, start, 99));
      progress = [latest(1), latest(2, 2, NOW, { userId: 99 })];
      const result = await caller().memberContentLogs({
        userId: USER_ID,
        month,
      });
      expect(result.totals).toEqual({ pageViews: 2, videoViews: 2 });
      expect(result.pageHistory.map(row => row.id)).toEqual([3, 2]);
      expect(result.videoHistory.map(row => row.id)).toEqual([3, 2]);
      expect(result.videoStats.map(row => row.videoId)).toEqual([1]);
      expect(mocks.getUserById).toHaveBeenCalledWith(USER_ID);
      for (const query of queries.filter(q => q.table !== videos)) {
        const compiled = dialect.sqlToQuery(query.predicate!);
        expect(compiled.sql).toContain("`userId` = ?");
        expect(compiled.params[0]).toBe(USER_ID);
        if (query.table === videoViews) {
          expect(compiled.params).toEqual([USER_ID]); // Lifetime progress has no month filter.
        } else {
          const column =
            query.table === pageViews
              ? pageViews.viewedAt
              : videoPlaybackEvents.startedAt;
          expect(compiled.params.slice(1, 3)).toEqual(
            [start, end].map(at => column.mapToDriverValue(at))
          );
          expect(compiled.sql).toContain(" >= ?");
          expect(compiled.sql).toContain(" < ?");
          expect(compiled.sql).toContain(" <= ?");
        }
      }
    }
  );

  it("excludes future timestamps even inside the selected current month", async () => {
    const tomorrow = new Date(NOW.getTime() + 1);
    pages = [page(1, START), page(2, NOW), page(3, tomorrow), page(4, END)];
    events = [
      playback(1, 1, START),
      playback(2, 1, NOW),
      playback(3, 1, tomorrow),
      playback(4, 1, END),
    ];
    const result = await getMemberContentLogs(USER_ID, "2026-11");
    expect(result.totals).toEqual({ pageViews: 2, videoViews: 2 });
    expect(result.pageHistory.map(row => row.id)).toEqual([2, 1]);
    expect(result.videoHistory.map(row => row.id)).toEqual([2, 1]);
  });

  it("counts playback sessions, not duplicate lifetime progress, and unions historical progress with current-month starts", async () => {
    const older = new Date("2025-01-01T00:00:00Z");
    progress = [
      latest(1, 1, older, { lastPosition: 1, progressPct: 1, completed: "no" }),
      latest(2, 1, NOW, { lastPosition: 50, progressPct: 50, completed: "no" }),
      latest(3, 1, NOW, { lastPosition: 95, progressPct: 95 }),
      latest(4, 2, older),
      latest(5, 1, null, { lastPosition: 0 }),
    ];
    events = [playback(1), playback(2), playback(3, 3)];
    const result = await getMemberContentLogs(USER_ID, "2026-11");
    expect(result.totals).toEqual({ pageViews: 0, videoViews: 3 });
    expect(result.videoStats).toEqual([
      {
        videoId: 1,
        title: "動画1",
        category: "講座",
        viewCount: 2,
        lastPosition: 95,
        duration: 100,
        progressPct: 95,
        completed: "yes",
        updatedAt: NOW,
        lastViewedAt: NOW,
      },
      {
        videoId: 3,
        title: "削除済み動画（ID: 3）",
        category: null,
        viewCount: 1,
        lastPosition: 0,
        duration: 0,
        progressPct: 0,
        completed: "no",
        updatedAt: null,
        lastViewedAt: NOW,
      },
      {
        videoId: 2,
        title: "動画2",
        category: "講座",
        viewCount: 0,
        lastPosition: 90,
        duration: 100,
        progressPct: 90,
        completed: "yes",
        updatedAt: older,
        lastViewedAt: null,
      },
    ]);
    expect(result.videoHistory[0].title).toBe("削除済み動画（ID: 3）");
    const progressQuery = queries.find(q => q.table === videoViews)!;
    expect(
      progressQuery.ordering.map(order => dialect.sqlToQuery(order).sql)
    ).toEqual(["`video_views`.`updatedAt` desc", "`video_views`.`id` desc"]);
    for (const query of queries.filter(q => q.groups.length)) {
      expect(query.joins).toHaveLength(0);
      expect(query.limit).toBeUndefined();
    }
    const videoCount = queries.find(
      q => q.table === videoPlaybackEvents && q.groups.length
    )!;
    expect(dialect.sqlToQuery(videoCount.selection.viewCount).sql).toBe(
      "COUNT(DISTINCT `video_playback_events`.`playbackId`)"
    );
  });

  it("keeps totals and all grouped summaries uncapped while each recent history is limited to 200", async () => {
    metadata = Array.from({ length: 250 }, (_, i) => video(i + 1));
    pages = Array.from({ length: 650 }, (_, i) =>
      page(i + 1, NOW, USER_ID, `ページ${i % 250}`, `/page/${i % 250}`)
    );
    events = Array.from({ length: 650 }, (_, i) =>
      playback(i + 1, (i % 250) + 1)
    );
    progress = [latest(1), latest(2), latest(3)];
    // Busy other users cannot consume this user's 200-row history window.
    pages.push(
      ...Array.from({ length: 800 }, (_, i) => page(i + 1000, NOW, 99))
    );
    events.push(
      ...Array.from({ length: 800 }, (_, i) => playback(i + 1000, 1, NOW, 99))
    );
    const result = await getMemberContentLogs(USER_ID, "2026-11");
    expect(result.totals).toEqual({ pageViews: 650, videoViews: 650 });
    expect(result.pageStats).toHaveLength(250);
    expect(result.videoStats).toHaveLength(250);
    expect(result.pageHistory).toHaveLength(200);
    expect(result.videoHistory).toHaveLength(200);
    expect(result.pageHistory.map(row => row.id)).toEqual(
      Array.from({ length: 200 }, (_, i) => 650 - i)
    );
    expect(result.videoHistory.map(row => row.id)).toEqual(
      result.pageHistory.map(row => row.id)
    );
    expect(
      queries.filter(q => q.limit !== undefined).map(q => q.limit)
    ).toEqual([200, 200]);
    for (const query of queries.filter(q => q.limit !== undefined))
      expect(query.groups).toHaveLength(0);
  });

  it("keeps equal-name pages at different URLs separate and normalizes driver counts/dates", async () => {
    pages = [
      page(1, START, USER_ID, "動画", "/videos/a"),
      page(2, NOW, USER_ID, "動画", "/videos/a"),
      page(3, NOW, USER_ID, "動画", "/videos/b"),
    ];
    events = [playback(1)];
    const result = await getMemberContentLogs(USER_ID, "2026-11");
    expect(
      result.pageStats.map(row => [
        row.pageUrl,
        row.viewCount,
        row.lastViewedAt,
      ])
    ).toEqual([
      ["/videos/a", 2, NOW],
      ["/videos/b", 1, NOW],
    ]);
    expect(result.videoStats[0].viewCount).toBe(1);
    expect(result.videoStats[0].lastViewedAt).toEqual(NOW);
    expect(result.pageHistory.every(row => row.viewedAt instanceof Date)).toBe(
      true
    );
  });

  it("projects only id/name/email and safe video metadata, never password hashes or video source URLs", async () => {
    pages = [page(1)];
    events = [playback(1)];
    progress = [latest(1)];
    const result = await getMemberContentLogs(USER_ID, "2026-11");
    expect(result.member).toEqual({
      id: USER_ID,
      name: "会員",
      email: "member@example.invalid",
    });
    const payload = JSON.stringify(result);
    for (const secret of [
      "passwordHash",
      "never-expose-hash",
      "private-phone",
      "private-open-id",
      "videoUrl",
      "youtubeVideoId",
      privateUrl,
      "playbackId",
    ])
      expect(payload).not.toContain(secret);
    expect(
      Object.keys(queries.find(q => q.table === videos)!.selection)
    ).toEqual(["id", "title", "category"]);
    expect(
      Object.keys(
        queries.find(q => q.table === videoPlaybackEvents && q.limit)!.selection
      )
    ).toEqual(["id", "videoId", "title", "startedAt"]);
    expect(Object.keys(result.pageHistory[0])).toEqual([
      "id",
      "pageName",
      "pageUrl",
      "viewedAt",
    ]);
  });

  it("returns zero counts and empty arrays for a member with no logs", async () => {
    mocks.getUserById.mockResolvedValue({
      id: USER_ID,
      name: null,
      email: null,
      passwordHash: "secret",
    });
    expect(await getMemberContentLogs(USER_ID, "2026-11")).toEqual({
      member: { id: USER_ID, name: null, email: null },
      month: "2026-11",
      totals: { pageViews: 0, videoViews: 0 },
      videoStats: [],
      pageStats: [],
      pageHistory: [],
      videoHistory: [],
    });
    expect(queries.some(q => q.table === videos)).toBe(false);
  });

  it.each(["unavailable", "connection", "member", "query"])(
    "reports meaningful tRPC errors for %s DB failure instead of false empty data",
    async failure => {
      if (failure === "unavailable") mocks.getDb.mockResolvedValue(null);
      if (failure === "connection")
        mocks.getDb.mockRejectedValue(new Error("secret connection"));
      if (failure === "member")
        mocks.getUserById.mockRejectedValue(new Error("secret member SQL"));
      if (failure === "query") queryFailure = true;
      await expect(
        caller().memberContentLogs({ userId: USER_ID, month: "2026-11" })
      ).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message:
          "会員の閲覧データを取得できません。時間をおいてお試しください。",
      });
    }
  );
});
