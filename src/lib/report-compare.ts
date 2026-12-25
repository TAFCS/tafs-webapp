/**
 * TAFSD-853: "As of", "Compare with" and "Sort by" on the reports that have no
 * saved daily lists. All of it runs in the browser: the comparison is the same
 * report asked for an earlier period, and sorting orders the rows on the page.
 */

const monthNo = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const pad = (n: number) => String(n).padStart(2, "0");
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: string) => /^\d{4}-\d{2}$/.test(v);

function shiftMonths(day: string, by: number): string {
  const n = monthNo(day) + by;
  return `${Math.floor(n / 12)}-${pad((n % 12) + 1)}${day.slice(7)}`;
}

/**
 * The period to compare with: as long as from–to, ending on `compare`.
 * One that starts on the 1st still does (1–25 Dec against 25 Nov is 1–25 Nov);
 * any other keeps its number of days. No `from` means everything up to the day.
 * Works on days (YYYY-MM-DD) or months (YYYY-MM); null when nothing valid is picked.
 */
export function comparePeriod(from: string, to: string, compare: string): { from: string; to: string } | null {
  const ok = isMonth(to) ? isMonth : isDay;
  if (!ok(to) || !ok(compare) || (from && (!ok(from) || from > to))) return null;
  if (!from) return { from: "", to: compare };
  if (from === to) return { from: compare, to: compare };
  if (isMonth(to) || from.endsWith("-01")) return { from: shiftMonths(from, monthNo(compare) - monthNo(to)), to: compare };
  const moved = Date.parse(from) + Date.parse(compare) - Date.parse(to);
  return { from: new Date(moved).toISOString().slice(0, 10), to: compare };
}

export type SortOption<T> = {
  id: string;
  label: string;
  by: (row: T) => string | number | null | undefined;
  /** Names go A to Z; amounts and dates go highest or newest first. */
  ascending?: boolean;
};

/** A new array; the report's own order when nothing is picked. Rows with no value go last. */
export function sortRows<T>(rows: T[], options: SortOption<T>[], id: string): T[] {
  const option = options.find((o) => o.id === id);
  if (!option) return rows;
  const dir = option.ascending ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = option.by(a) ?? null;
    const y = option.by(b) ?? null;
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir;
  });
}
