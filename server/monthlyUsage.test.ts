import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: vi.fn() }));
import { drizzle } from "drizzle-orm/mysql2";
import { getMonthlyUsageSummary } from "./db";

const queues: any[] = [];
const database = {
  select: vi.fn(() => {
    const result = queues.shift();
    const builder: any = {};
    for (const method of ["from", "leftJoin", "where", "groupBy"])
      builder[method] = vi.fn(() => builder);
    builder.orderBy = vi.fn(async () => result);
    builder.then = (resolve: any, reject: any) =>
      Promise.resolve(result).then(resolve, reject);
    return builder;
  }),
};
vi.mocked(drizzle).mockReturnValue(database as any);

describe("会員別の月間滞在時間とPV", () => {
  beforeEach(() => {
    queues.length = 0;
    database.select.mockClear();
    process.env.DATABASE_URL = "mysql://test.invalid/example";
  });
  it("別集計のPVを本人ごとに結合し、セッション数でPVや滞在時間を掛け合わせない", async () => {
    queues.push([
      { userId: 1, totalSeconds: 600, sessionCount: 3 },
      { userId: 2, totalSeconds: 0, sessionCount: 0 },
    ]);
    queues.push([{ userId: 1, count: "17" }]);
    expect(await getMonthlyUsageSummary("2026-11")).toEqual([
      { userId: 1, totalSeconds: 600, sessionCount: 3, pageViewCount: 17 },
      { userId: 2, totalSeconds: 0, sessionCount: 0, pageViewCount: 0 },
    ]);
    expect(database.select).toHaveBeenCalledTimes(2);
  });
  it("対象月に閲覧がない会員は0PVを返す", async () => {
    queues.push([{ userId: 1, totalSeconds: 0, sessionCount: 0 }], []);
    expect((await getMonthlyUsageSummary("2026-12"))[0].pageViewCount).toBe(0);
  });
  it("不正な月は集計を実行しない", async () => {
    await expect(getMonthlyUsageSummary("2026-13")).rejects.toThrow(
      "month must be YYYY-MM"
    );
    expect(database.select).not.toHaveBeenCalled();
  });
});
