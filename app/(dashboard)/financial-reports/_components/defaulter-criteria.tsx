"use client";

import { inputBox } from "@/components/ui";
import { choices, fieldFilter, type ReportFilter } from "@/components/reports/report-toolbar";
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

const smallLabel = "text-xs font-medium text-ink-2";
const numberInput = "h-9 w-24 px-3 " + inputBox;

/** The filters, for a report's All filters panel; each shows as a removable chip when set. */
export function defaulterCriteriaFilters({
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
}): ReportFilter[] {
  const months = (n: string) => n.replace(/\D/g, "").slice(0, 2);
  const behind = values.min || values.max ? (values.min || "1") + "–" + (values.max || "any") : "";
  return [
    fieldFilter(
      "Months behind",
      behind,
      () => set({ min: "", max: "" }),
      <fieldset className="space-y-2">
        <legend className="mb-1 text-[13px] font-semibold text-ink">On today&apos;s Defaulters list</legend>
        <div className="flex flex-wrap gap-2">
          <label className="flex flex-col gap-1" htmlFor={`${idPrefix}-min`}>
            <span className={smallLabel}>Months behind, from</span>
            <input id={`${idPrefix}-min`} type="number" min={1} max={60} placeholder="Any" value={values.min} className={numberInput}
              onChange={(e) => set({ min: months(e.target.value) })} />
          </label>
          <label className="flex flex-col gap-1" htmlFor={`${idPrefix}-max`}>
            <span className={smallLabel}>To</span>
            <input id={`${idPrefix}-max`} type="number" min={1} max={60} placeholder="No cap" value={values.max} className={numberInput}
              onChange={(e) => set({ max: months(e.target.value) })} />
          </label>
        </div>
      </fieldset>,
    ),
    choices("Severity", values.severity, SEVERITY_BANDS.map((b) => ({ id: b.id as string, label: b.label + " (" + b.monthsLabel + ")" })),
      (severity) => set({ severity }), "Any severity"),
    choices("Owes the fee of month", values.arrear_month, recentMonths(today, 24), (arrear_month) => set({ arrear_month }), "Any month"),
    choices("Last billed", values.last_billed, recentMonths(today, 12), (last_billed) => set({ last_billed }), "Any month"),
  ];
}
