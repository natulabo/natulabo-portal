import { z } from "zod";

export const usageColorBandsSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1, "区分名を入力してください").max(40),
      minMinutes: z.number().int().min(0).max(525600),
      color: z
        .string()
        .regex(
          /^#[0-9a-fA-F]{6}$/,
          "色は#から始まる6桁のカラーコードで指定してください"
        ),
    })
  )
  .min(2)
  .max(10)
  .superRefine((bands, ctx) => {
    if (bands[0]?.minMinutes !== 0)
      ctx.addIssue({
        code: "custom",
        message: "最初の基準は0分にしてください",
        path: [0, "minMinutes"],
      });
    bands.forEach((band, i) => {
      if (i > 0 && band.minMinutes <= bands[i - 1].minMinutes)
        ctx.addIssue({
          code: "custom",
          message: "基準は小さい順で、重複しないよう設定してください",
          path: [i, "minMinutes"],
        });
    });
  });
export type UsageColorBand = z.infer<typeof usageColorBandsSchema>[number];
export const DEFAULT_USAGE_COLOR_BANDS: UsageColorBand[] = [
  { label: "30分未満", minMinutes: 0, color: "#E6E6E6" },
  { label: "30分以上", minMinutes: 30, color: "#CDE5FA" },
  { label: "2時間以上", minMinutes: 120, color: "#D4EDDB" },
  { label: "5時間以上", minMinutes: 300, color: "#F9DFB1" },
];

export function getUsageColorBand(
  totalSeconds: number,
  bands: UsageColorBand[]
): UsageColorBand {
  const minutes = Number.isFinite(totalSeconds)
    ? Math.max(0, totalSeconds) / 60
    : 0;
  const ordered = [...bands].sort((a, b) => a.minMinutes - b.minMinutes);
  return (
    [...ordered].reverse().find(band => minutes >= band.minMinutes) ??
    ordered[0] ??
    DEFAULT_USAGE_COLOR_BANDS[0]
  );
}
export function getUsageBandRange(
  index: number,
  bands: UsageColorBand[]
): string {
  const min = bands[index].minMinutes;
  const next = bands[index + 1]?.minMinutes;
  return next === undefined ? `${min}分以上` : `${min}分以上〜${next}分未満`;
}
/** 任意の背景色でもラベルが読めるよう白／黒のうちコントラストが高い方を選ぶ。 */
export function getContrastTextColor(color: string): "#FFFFFF" | "#171717" {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return "#171717";
  const channels = [1, 3, 5]
    .map(start => parseInt(color.slice(start, start + 2), 16) / 255)
    .map(value =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    );
  const luminance =
    channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05)
    ? "#171717"
    : "#FFFFFF";
}
