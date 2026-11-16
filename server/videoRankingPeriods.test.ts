import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getVideoRankingPeriod,
  type VideoRankingPeriod,
} from "../shared/videoRanking";

afterEach(() => vi.useRealTimers());

describe("Tokyo video ranking periods", () => {
  it.each([
    [
      "month",
      "2026-10-31T14:59:59.999Z",
      "2026-09-30T15:00:00.000Z",
      "2026-10-31T15:00:00.000Z",
      "2026年10月1日〜2026年10月31日",
    ],
    [
      "month",
      "2026-10-31T15:00:00.000Z",
      "2026-10-31T15:00:00.000Z",
      "2026-11-30T15:00:00.000Z",
      "2026年11月1日〜2026年11月30日",
    ],
    [
      "month",
      "2026-12-31T14:59:59.999Z",
      "2026-11-30T15:00:00.000Z",
      "2026-12-31T15:00:00.000Z",
      "2026年12月1日〜2026年12月31日",
    ],
    [
      "month",
      "2026-12-31T15:00:00.000Z",
      "2026-12-31T15:00:00.000Z",
      "2027-01-31T15:00:00.000Z",
      "2027年1月1日〜2027年1月31日",
    ],
    [
      "month",
      "2024-02-29T14:59:59.999Z",
      "2024-01-31T15:00:00.000Z",
      "2024-02-29T15:00:00.000Z",
      "2024年2月1日〜2024年2月29日",
    ],
    [
      "month",
      "2024-02-29T15:00:00.000Z",
      "2024-02-29T15:00:00.000Z",
      "2024-03-31T15:00:00.000Z",
      "2024年3月1日〜2024年3月31日",
    ],
    [
      "month",
      "2025-02-10T00:00:00.000Z",
      "2025-01-31T15:00:00.000Z",
      "2025-02-28T15:00:00.000Z",
      "2025年2月1日〜2025年2月28日",
    ],
    [
      "week",
      "2026-11-08T14:59:59.999Z",
      "2026-11-01T15:00:00.000Z",
      "2026-11-08T15:00:00.000Z",
      "2026年11月2日〜2026年11月8日",
    ],
    [
      "week",
      "2026-11-08T15:00:00.000Z",
      "2026-11-08T15:00:00.000Z",
      "2026-11-15T15:00:00.000Z",
      "2026年11月9日〜2026年11月15日",
    ],
    [
      "week",
      "2026-11-10T12:30:00.000Z",
      "2026-11-08T15:00:00.000Z",
      "2026-11-15T15:00:00.000Z",
      "2026年11月9日〜2026年11月15日",
    ],
    [
      "week",
      "2027-01-01T00:00:00.000Z",
      "2026-12-27T15:00:00.000Z",
      "2027-01-03T15:00:00.000Z",
      "2026年12月28日〜2027年1月3日",
    ],
    [
      "week",
      "2024-02-29T00:00:00.000Z",
      "2024-02-25T15:00:00.000Z",
      "2024-03-03T15:00:00.000Z",
      "2024年2月26日〜2024年3月3日",
    ],
  ] as const)("%s at %s", (period, input, start, end, label) => {
    const now = new Date(input);
    const actual = getVideoRankingPeriod(period, now);
    expect(actual.start.toISOString()).toBe(start);
    expect(actual.end.toISOString()).toBe(end);
    expect(actual.label).toBe(label);
    expect(now.toISOString()).toBe(input);
    expect(actual.start.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(actual.end.getTime()).toBeGreaterThan(now.getTime());
  });

  it("defaults to the actual current Tokyo period", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-31T15:00:00Z"));
    expect(getVideoRankingPeriod("month").label).toBe(
      "2026年11月1日〜2026年11月30日"
    );
  });

  it("does not depend on the process timezone", () => {
    const previous = process.env.TZ;
    try {
      process.env.TZ = "America/Los_Angeles";
      const west = getVideoRankingPeriod(
        "week",
        new Date("2026-11-08T15:00:00Z")
      );
      process.env.TZ = "Pacific/Auckland";
      expect(
        getVideoRankingPeriod("week", new Date("2026-11-08T15:00:00Z"))
      ).toEqual(west);
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });

  it("rejects invalid dates and periods", () => {
    expect(() => getVideoRankingPeriod("month", new Date("invalid"))).toThrow(
      RangeError
    );
    expect(() => getVideoRankingPeriod("day" as VideoRankingPeriod)).toThrow(
      RangeError
    );
  });
});
