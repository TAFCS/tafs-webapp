"use client";

import { useEffect, useState } from "react";
import type { SortOption } from "@/lib/report-compare";
import { DateField, Segmented } from "./report-filter-bar";
import { ReportTable, TH } from "./report-layout";
import { formatRs } from "./report-utils";

const plainBtn = "mb-0.5 h-8 rounded-xl px-3 text-xs font-medium text-ink-3 hover:bg-fill hover:text-ink";

/** A report's dates as on Defaulters: its start, the day it runs up to, and a day to compare with. */
export function AsOfPeriod({ label, type = "date", from, to, compare, hint, onChange }: {
  /** "Paid": the first field reads "Paid from". */
  label: string;
  type?: "date" | "month";
  from: string;
  to: string;
  compare: string;
  hint?: string;
  onChange: (next: { from: string; to: string; compare: string }) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div role="group" aria-label={label} className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2">
        <DateField label={label + " from"} type={type} value={from} onChange={(v) => onChange({ from: v, to, compare })} />
        <DateField label="As of" type={type} value={to} onChange={(v) => onChange({ from, to: v, compare })} />
        <DateField label="Compare with" type={type} value={compare} onChange={(v) => onChange({ from, to, compare: v })} />
        {compare && (
          <button type="button" className={plainBtn} onClick={() => onChange({ from, to, compare: "" })}>
            Stop comparing
          </button>
        )}
      </div>
      <p className="ml-1 text-xs font-medium text-ink-3">
        {[!compare && `Pick a ${type === "month" ? "month" : "day"} to compare the totals with an earlier period.`, hint].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}

/** Loads the comparison whenever `load` changes; null means not comparing. Memoise `load`. */
export function useComparison<T>(load: (() => Promise<T>) | null): { data: T | null; loading: boolean; failed: boolean } {
  const [got, setGot] = useState<{ load: () => Promise<T>; data: T | null } | null>(null);
  useEffect(() => {
    if (!load) return;
    let live = true;
    load()
      .then((data) => live && setGot({ load, data }))
      .catch(() => live && setGot({ load, data: null }));
    return () => {
      live = false;
    };
  }, [load]);
  const done = load !== null && got?.load === load;
  return { data: done ? got.data : null, loading: load !== null && !done, failed: done && got.data === null };
}

export type CompareLine = { label: string; value: number; money?: boolean };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const show = (day: string) => {
  const [y, m, d] = day.split("-");
  return [d && Number(d), MONTHS[Number(m) - 1], y].filter(Boolean).join(" ");
};
const periodLabel = (p: { from: string; to: string }) =>
  p.from === p.to ? show(p.to) : p.from ? `${show(p.from)} – ${show(p.to)}` : `Up to ${show(p.to)}`;

/** The report's totals for the two periods, side by side, with the change. */
export function ComparePanel({ now, then, nowLines, thenLines, loading, failed }: {
  now: { from: string; to: string };
  then: { from: string; to: string };
  nowLines: CompareLine[] | null;
  thenLines: CompareLine[] | null;
  loading: boolean;
  failed: boolean;
}) {
  const text = (line: CompareLine | undefined) => (!line ? "—" : line.money ? formatRs(line.value) : line.value.toLocaleString());
  return (
    <ReportTable
      count="Totals compared"
      loading={!failed && (loading || !nowLines || !thenLines)}
      loadingText="Comparing…"
      empty={failed && "The comparison could not be loaded. Pick the day again to retry."}
    >
      <table className="w-full text-[13px] tabular-nums [&_td]:whitespace-nowrap">
        <thead className="border-b border-line bg-sunken">
          <tr>
            <th className={TH + " text-left"}>Total</th>
            <th className={TH + " text-right"}>{periodLabel(now)}</th>
            <th className={TH + " text-right"}>{periodLabel(then)}</th>
            <th className={TH + " text-right"}>Change</th>
          </tr>
        </thead>
        <tbody>
          {nowLines?.map((line) => {
            const old = thenLines?.find((l) => l.label === line.label);
            const change = line.value - (old?.value ?? 0);
            const size = { ...line, value: Math.abs(change) };
            return (
              <tr key={line.label} className="border-t border-line first:border-0">
                <td className="px-3 py-2.5 font-semibold text-ink">{line.label}</td>
                <td className="px-3 py-2.5 text-right font-semibold text-ink">{text(line)}</td>
                <td className="px-3 py-2.5 text-right text-ink-2">{text(old)}</td>
                <td className="px-3 py-2.5 text-right text-ink-2">
                  {change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${text(size)}`}
                  {change !== 0 && !!old?.value && (
                    <span className="ml-1.5 text-xs text-ink-3">{Math.round((Math.abs(change) / Math.abs(old.value)) * 100)}%</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ReportTable>
  );
}

export function SortBy<T>({ options, value, onChange }: { options: SortOption<T>[]; value: string; onChange: (id: string) => void }) {
  return (
    <Segmented
      label="Sort by"
      value={options.some((o) => o.id === value) ? value : ""}
      options={[{ id: "", label: "Report order" }, ...options]}
      onChange={onChange}
    />
  );
}

/** Beside the table's count: sorting covers this page only, so say so when there are more. */
export function sortNote<T>(options: SortOption<T>[], id: string, pages: number | undefined): string | undefined {
  return (pages ?? 1) > 1 && options.some((o) => o.id === id) ? "Sorted within this page only. Exports keep the report order." : undefined;
}
