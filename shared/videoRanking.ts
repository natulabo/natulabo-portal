export type VideoRankingPeriod = "month" | "week";

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function japaneseDate(tokyoDate: Date): string {
  return `${tokyoDate.getUTCFullYear()}年${tokyoDate.getUTCMonth() + 1}月${tokyoDate.getUTCDate()}日`;
}

/** Tokyo calendar boundaries; end is exclusive, while the label includes the last day. */
export function getVideoRankingPeriod(
  period: VideoRankingPeriod,
  now: Date = new Date()
): { start: Date; end: Date; label: string } {
  if (period !== "month" && period !== "week") {
    throw new RangeError("動画ランキングの期間が不正です");
  }
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new RangeError("動画ランキングの日時が不正です");
  }

  // Use only UTC accessors after shifting to Tokyo, independent of the server's TZ.
  const tokyoNow = new Date(now.getTime() + TOKYO_OFFSET_MS);
  const startInTokyo = new Date(tokyoNow);
  startInTokyo.setUTCHours(0, 0, 0, 0);
  const endInTokyo = new Date(startInTokyo);

  if (period === "month") {
    startInTokyo.setUTCDate(1);
    endInTokyo.setUTCDate(1);
    endInTokyo.setUTCMonth(endInTokyo.getUTCMonth() + 1);
  } else {
    const daysSinceMonday = (startInTokyo.getUTCDay() + 6) % 7;
    startInTokyo.setUTCDate(startInTokyo.getUTCDate() - daysSinceMonday);
    endInTokyo.setTime(startInTokyo.getTime() + 7 * DAY_MS);
  }

  const lastDayInTokyo = new Date(endInTokyo.getTime() - DAY_MS);
  return {
    start: new Date(startInTokyo.getTime() - TOKYO_OFFSET_MS),
    end: new Date(endInTokyo.getTime() - TOKYO_OFFSET_MS),
    label: `${japaneseDate(startInTokyo)}〜${japaneseDate(lastDayInTokyo)}`,
  };
}
