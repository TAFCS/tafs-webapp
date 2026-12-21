"use client";

import { AlertTriangle, CalendarClock, CalendarX } from "lucide-react";
import { toggleId } from "@/components/filters/filter-params";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import type { Schema, ValuesOf } from "@/lib/report-url-params";
import { SEVERITY_BANDS } from "./severity";

/**
 * TAFSD-813: the Defaulters tab's "how far behind" filters, on Fee Heads,
 * Deposits, Collections and the Fee Matrix. Any of them narrows the report to
 * the students on today's Defaulters list who match; none set means every
 * student. They pick who the report covers, never what it computes.
 *
 * Same URL keys as the Defaulters tab, so a link carries over. Here they are
 * off when empty (the Defaulters tab always has "from 1 month" on). Every list
 * takes several values (CLAUDE.md Rule 1).
 */
export const DEFAULTER_CRITERIA_SCHEMA = {
  min: { kind: "text" },
  max: { kind: "text" },
  severity: { kind: "list", allowed: SEVERITY_BANDS.map((b) => b.id) },
  arrear_month: { kind: "list" },
  last_billed: { kind: "list" },
} as const satisfies Schema;

export type DefaulterCriteriaValues = ValuesOf<typeof DEFAULTER_CRITERIA_SCHEMA>;

export const NO_DEFAULTER_CRITERIA: DefaulterCriteriaValues = {
  min: "",
  max: "",
  severity: [],
  arrear_month: [],
  last_billed: [],
};

export function defaulterCriteriaActive(v: DefaulterCriteriaValues): boolean {
  return v.min !== "" || v.max !== "" || v.severity.length > 0 || v.arrear_month.length > 0 || v.last_billed.length > 0;
}

/** The report endpoints' defaulter_* query params. */
export function defaulterCriteriaParams(v: DefaulterCriteriaValues): Record<string, string | undefined> {
  return {
    defaulter_min_months: v.min || undefined,
    defaulter_max_months: v.max || undefined,
    defaulter_severity: v.severity.length ? v.severity.join(",") : undefined,
    defaulter_arrear_month: v.arrear_month.length ? v.arrear_month.join(",") : undefined,
    defaulter_last_billed_month: v.last_billed.length ? v.last_billed.join(",") : undefined,
  };
}

/** "YYYY-MM" months ending this month, newest first ("2026-12" → "Dec 2026"). */
function recentMonths(today: string, count: number): { id: string; label: string }[] {
  const [y, m] = today.split("-").map(Number);
  if (!y || !m) return [];
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const end = y * 12 + (m - 1);
  return Array.from({ length: count }, (_, i) => {
    const idx = end - i;
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    return { id: `${year}-${String(month).padStart(2, "0")}`, label: `${names[month - 1]} ${year}` };
  });
}

const smallLabel = "text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em] ml-1";
const numberInput =
  "h-11 w-24 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400";

/** The controls, for a report's More filters. */
export function DefaulterCriteriaFilters({
  idPrefix,
  values,
  set,
  today,
}: {
  /** Unique per page, for the inputs' labels. */
  idPrefix: string;
  values: DefaulterCriteriaValues;
  set: (patch: Partial<DefaulterCriteriaValues>) => void;
  /** YYYY-MM-DD, Pakistan time. */
  today: string;
}) {
  const months = (n: string) => n.replace(/\D/g, "").slice(0, 2);
  return (
    <div className="w-full flex flex-col gap-2">
      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 ml-1">
        On today&apos;s Defaulters list: set any of these to cover only the students who are behind.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5" htmlFor={`${idPrefix}-min`}>
          <span className={smallLabel}>Months behind, from</span>
          <input
            id={`${idPrefix}-min`}
            type="number"
            min={1}
            max={60}
            placeholder="any"
            value={values.min}
            onChange={(e) => set({ min: months(e.target.value) })}
            className={numberInput}
          />
        </label>
        <label className="flex flex-col gap-1.5" htmlFor={`${idPrefix}-max`}>
          <span className={smallLabel}>Months behind, to</span>
          <input
            id={`${idPrefix}-max`}
            type="number"
            min={1}
            max={60}
            placeholder="no cap"
            value={values.max}
            onChange={(e) => set({ max: months(e.target.value) })}
            className={numberInput}
          />
        </label>
        <div className="min-w-[190px]">
          <FilterDropdown
            label="Severity"
            icon={AlertTriangle}
            value={values.severity}
            options={SEVERITY_BANDS.map((b) => ({ id: b.id as string, label: `${b.label} (${b.monthsLabel})` }))}
            placeholder="Any severity"
            onToggle={(id) => set({ severity: toggleId(values.severity, id) })}
            onSetValue={(ids) => set({ severity: ids })}
            onClear={() => set({ severity: [] })}
          />
        </div>
        <div className="min-w-[190px]">
          <FilterDropdown
            label="Owes the fee of month"
            icon={CalendarX}
            value={values.arrear_month}
            options={recentMonths(today, 24)}
            placeholder="Any month"
            onToggle={(id) => set({ arrear_month: toggleId(values.arrear_month, id) })}
            onSetValue={(ids) => set({ arrear_month: ids })}
            onClear={() => set({ arrear_month: [] })}
          />
        </div>
        <div className="min-w-[190px]">
          <FilterDropdown
            label="Last billed"
            icon={CalendarClock}
            value={values.last_billed}
            options={recentMonths(today, 12)}
            placeholder="Any month"
            onToggle={(id) => set({ last_billed: toggleId(values.last_billed, id) })}
            onSetValue={(ids) => set({ last_billed: ids })}
            onClear={() => set({ last_billed: [] })}
          />
        </div>
      </div>
    </div>
  );
}
