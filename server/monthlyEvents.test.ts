import { describe, expect, it } from "vitest";
import {
  getTokyoMonthLabel,
  getTokyoYearMonthKey,
  selectTokyoMonthlyEvents,
} from "../shared/monthlyEvents";

describe("monthly events in Japan time", () => {
  it("uses the Tokyo month at UTC month boundaries", () => {
    expect(getTokyoYearMonthKey("2026-09-30T15:30:00.000Z")).toBe("2026-10");
    expect(getTokyoYearMonthKey("2026-09-30T14:59:59.000Z")).toBe("2026-09");
    expect(getTokyoMonthLabel("2026-09-30T15:30:00.000Z")).toBe("10月");
  });

  it("selects only events in the reference month and sorts them chronologically", () => {
    const events = [
      { id: 3, startAt: "2026-10-20T03:00:00.000Z" },
      { id: 1, startAt: "2026-09-30T15:30:00.000Z" },
      { id: 4, startAt: "2026-10-31T15:00:00.000Z" },
      { id: 2, startAt: "2026-10-05T01:00:00.000Z" },
    ];

    const selected = selectTokyoMonthlyEvents(events, "2026-10-10T00:00:00.000Z");
    expect(selected.map((event) => event.id)).toEqual([1, 2, 3]);
  });

  it("does not mutate the event order returned by the API", () => {
    const events = [
      { id: 2, startAt: "2026-10-20T03:00:00.000Z" },
      { id: 1, startAt: "2026-10-05T01:00:00.000Z" },
    ];

    selectTokyoMonthlyEvents(events, "2026-10-10T00:00:00.000Z");
    expect(events.map((event) => event.id)).toEqual([2, 1]);
  });
});
