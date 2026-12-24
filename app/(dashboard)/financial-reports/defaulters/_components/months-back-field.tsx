"use client";

import { inputBox } from "@/components/ui";

/**
 * TAFSD-417: each column's Excel width (tafs-backend financial-reports.service.ts
 * buildStudentMonthReport) and how many width units fit across a landscape A4
 * page at the PDF's smallest shrink. The server has the last word: a sheet too
 * wide for A4 goes on A3 whatever is picked.
 */
const COLUMN_WIDTH: Record<string, number> = {
  sno: 5, cc: 8, gr: 8, link_to_gr: 14, level: 11, name: 30, status: 11, contact: 24,
  last_billed: 10, not_billed: 16, months_unpaid: 9, amount: 15, remarks: 34,
};
const MONTH_COLUMN_WIDTH = 10;
/** EARLIER is wider than a month: the sheet widens it to fit its header (TAFSD-425). */
const EARLIER_COLUMN_WIDTH = 11.5;
const A4_MAX_WIDTH = 231;

/** Counts one column per month, plus the EARLIER column almost every sheet has. */
export function tooWideForA4(columns: string[], monthsBack: number): boolean {
  const fixed = columns.reduce((sum, key) => sum + (COLUMN_WIDTH[key] ?? 0), 0);
  const months = columns.includes("months") ? (monthsBack + 1) * MONTH_COLUMN_WIDTH + EARLIER_COLUMN_WIDTH : 0;
  return fixed + months > A4_MAX_WIDTH;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jun 2026 – Oct 2026" for n months ending at the as-of month. */
function monthRangeLabel(asOfDate: string, n: number): string {
  const [y, m] = asOfDate.split("-").map(Number);
  if (!y || !m) return "";
  const end = y * 12 + (m - 1);
  const start = end - (n - 1);
  const label = (idx: number) => `${MONTH_SHORT[idx % 12]} ${Math.floor(idx / 12)}`;
  return n === 1 ? label(end) : `${label(start)} – ${label(end)}`;
}

/** TAFSD-355: how many month columns the sheet has, counting back from the as-of month. */
export function MonthsBackField({ value, asOfDate, onChange }: { value: number; asOfDate: string; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ink-2">
      <label htmlFor="months-back">Months back</label>
      <input
        id="months-back"
        type="number"
        min={1}
        max={24}
        value={value}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value));
          if (Number.isFinite(n)) onChange(Math.min(24, Math.max(1, n)));
        }}
        className={"h-9 w-20 px-3 tabular-nums " + inputBox}
      />
      <span className="text-ink-3">{monthRangeLabel(asOfDate, value)}; anything older goes in one EARLIER column</span>
    </div>
  );
}
