import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_USAGE_COLOR_BANDS,
  getUsageBandRange,
  getUsageColorBand,
  getContrastTextColor,
  usageColorBandsSchema,
} from "../shared/usageColors";
import { usageColorRouter } from "./usageColors";
import type { TrpcContext } from "./_core/context";

vi.mock("./db", () => ({ getDb: vi.fn() }));
import { getDb } from "./db";
const ctx = (role: "user" | "admin" | null) =>
  ({ user: role ? { id: 1, role } : null, req: {}, res: {} }) as TrpcContext;

describe("滞在時間の色基準", () => {
  it("秒数の境界は以上／未満で重複させない", () => {
    expect(getUsageColorBand(1799, DEFAULT_USAGE_COLOR_BANDS).minMinutes).toBe(
      0
    );
    expect(getUsageColorBand(1800, DEFAULT_USAGE_COLOR_BANDS).minMinutes).toBe(
      30
    );
    expect(getUsageColorBand(7200, DEFAULT_USAGE_COLOR_BANDS).minMinutes).toBe(
      120
    );
    expect(getUsageColorBand(18000, DEFAULT_USAGE_COLOR_BANDS).minMinutes).toBe(
      300
    );
  });
  it("0・マイナス・不正値でも未利用帯を返す", () => {
    for (const value of [0, -1, NaN])
      expect(
        getUsageColorBand(value, DEFAULT_USAGE_COLOR_BANDS).minMinutes
      ).toBe(0);
  });
  it("区分の範囲と自由色を検証する", () => {
    expect(getUsageBandRange(0, DEFAULT_USAGE_COLOR_BANDS)).toBe(
      "0分以上〜30分未満"
    );
    expect(getUsageBandRange(3, DEFAULT_USAGE_COLOR_BANDS)).toBe("300分以上");
    expect(
      usageColorBandsSchema.safeParse(DEFAULT_USAGE_COLOR_BANDS).success
    ).toBe(true);
    expect(
      usageColorBandsSchema.safeParse([
        { label: "a", minMinutes: 0, color: "red" },
        DEFAULT_USAGE_COLOR_BANDS[1],
      ]).success
    ).toBe(false);
    expect(
      usageColorBandsSchema.safeParse([
        { ...DEFAULT_USAGE_COLOR_BANDS[0], minMinutes: 1 },
        DEFAULT_USAGE_COLOR_BANDS[1],
      ]).success
    ).toBe(false);
    expect(
      usageColorBandsSchema.safeParse([
        DEFAULT_USAGE_COLOR_BANDS[0],
        { ...DEFAULT_USAGE_COLOR_BANDS[1], minMinutes: 0 },
      ]).success
    ).toBe(false);
  });
  it("白黒どちらの背景も文字を読める色にする", () => {
    expect(getContrastTextColor("#000000")).toBe("#FFFFFF");
    expect(getContrastTextColor("#FFFFFF")).toBe("#171717");
  });
});
describe("色設定は管理者専用", () => {
  beforeEach(() => vi.clearAllMocks());
  it("未ログイン・一般会員は設定の閲覧と保存が不可", async () => {
    for (const role of [null, "user"] as const) {
      const caller = usageColorRouter.createCaller(ctx(role));
      await expect(caller.settings()).rejects.toMatchObject({
        code: role ? "FORBIDDEN" : "UNAUTHORIZED",
      });
      await expect(
        caller.save({ bands: DEFAULT_USAGE_COLOR_BANDS })
      ).rejects.toMatchObject({ code: role ? "FORBIDDEN" : "UNAUTHORIZED" });
    }
    expect(getDb).not.toHaveBeenCalled();
  });
  it("管理者の保存でも逆順の基準は拒否", async () => {
    await expect(
      usageColorRouter
        .createCaller(ctx("admin"))
        .save({ bands: [...DEFAULT_USAGE_COLOR_BANDS].reverse() })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(getDb).not.toHaveBeenCalled();
  });
  it("設定がない場合のみ初期基準を返す", async () => {
    vi.mocked(getDb).mockResolvedValue({
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => [] }) }),
      }),
    } as any);
    expect(
      (await usageColorRouter.createCaller(ctx("admin")).settings()).bands
    ).toEqual(DEFAULT_USAGE_COLOR_BANDS);
  });
  it("管理者の設定はDBへ保存する", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onDuplicateKeyUpdate: update }));
    vi.mocked(getDb).mockResolvedValue({ insert: () => ({ values }) } as any);
    await expect(
      usageColorRouter
        .createCaller(ctx("admin"))
        .save({ bands: DEFAULT_USAGE_COLOR_BANDS })
    ).resolves.toEqual({ success: true });
    expect(values).toHaveBeenCalledWith({
      id: 1,
      bands: JSON.stringify(DEFAULT_USAGE_COLOR_BANDS),
    });
  });
});
