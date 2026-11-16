const TOKYO_TIME_ZONE = "Asia/Tokyo";

const yearMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TOKYO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
});

function toDate(value: Date | string | number) {
  return value instanceof Date ? value : new Date(value);
}

/** 日本時間の YYYY-MM キーを返す。 */
export function getTokyoYearMonthKey(value: Date | string | number): string | null {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = yearMonthFormatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return year && month ? `${year}-${month}` : null;
}

/** 日本時間で指定月に開始するイベントを、開始日時が早い順で返す。 */
export function selectTokyoMonthlyEvents<T extends { startAt: Date | string | number }>(
  events: readonly T[],
  referenceDate: Date | string | number = new Date(),
): T[] {
  const targetMonth = getTokyoYearMonthKey(referenceDate);
  if (!targetMonth) return [];
  return events
    .filter((event) => getTokyoYearMonthKey(event.startAt) === targetMonth)
    .slice()
    .sort((left, right) => toDate(left.startAt).getTime() - toDate(right.startAt).getTime());
}

export function getTokyoMonthLabel(value: Date | string | number = new Date()): string {
  const key = getTokyoYearMonthKey(value);
  return key ? `${Number(key.slice(5))}月` : "今月";
}

export { TOKYO_TIME_ZONE };
