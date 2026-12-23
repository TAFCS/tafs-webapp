/** Longest holiday one save takes; the API enforces the same number (TAFSD-832). */
export const MAX_HOLIDAY_RANGE_DAYS = 120;

const DAY_MS = 86_400_000;
const at = (key: string) => Date.parse(`${key}T00:00:00Z`);

/** Days from `from` to `to`, both counted. 0 when a date is missing or `to` is earlier. */
export function holidayRangeDays(from: string, to: string): number {
    const days = Math.round((at(to) - at(from)) / DAY_MS) + 1;
    return Number.isFinite(days) && days > 0 ? days : 0;
}

const show = (key: string) =>
    new Date(at(key)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "11 days, 21 Dec 2026 to 31 Dec 2026", or "1 day, 21 Dec 2026". */
export function holidayRangeLabel(from: string, to: string): string {
    const days = holidayRangeDays(from, to);
    return days === 1 ? `1 day, ${show(from)}` : `${days} days, ${show(from)} to ${show(to)}`;
}

/** What is wrong with the picked dates, or null when they can be saved. */
export function holidayRangeProblem(from: string, to: string): string | null {
    if (!from || !to) return "Pick both dates.";
    const days = holidayRangeDays(from, to);
    if (days === 0) return "The last day must be on or after the first day.";
    if (days > MAX_HOLIDAY_RANGE_DAYS) return `That is ${days} days. Save at most ${MAX_HOLIDAY_RANGE_DAYS} days at a time.`;
    return null;
}
