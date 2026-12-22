"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { todayPk } from "@/lib/report-url-params";

/**
 * TAFSD-674: one-click reports. Each sets EVERY filter on the tab (and the
 * export options it needs), reproducing one of the approved sample documents.
 * The filters stay editable afterwards: a quick report only rewrites the URL.
 */
export type QuickReport<V> = {
  id: string;
  name: string;
  note?: string;
  /** Heading the report is listed under, e.g. "Consolidated Fee Position". */
  group?: string;
  /** Every value the report sets; the rest go back to their defaults. Dates are relative to `today` (PKT). */
  values: (today: string) => Partial<V>;
  /** An export dialog to open once the filters are set, so Export is the next click. */
  opens?: string;
};

const OPEN_KEY = "financial-reports-quick-reports-open";

export function QuickReports<V>({
  reports,
  currentQs,
  encode,
  onApply,
}: {
  reports: QuickReport<V>[];
  /** The page's current query string, to mark the report it matches. */
  currentQs: string;
  /** Encodes a report's full values exactly as the page writes its URL. */
  encode: (values: Partial<V>) => string;
  onApply: (report: QuickReport<V>, values: Partial<V>) => void;
}) {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try {
        window.localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      } catch {
        // Not remembering is fine.
      }
      return !o;
    });
  };

  const today = todayPk();
  const groups = useMemo(() => {
    const map = new Map<string, QuickReport<V>[]>();
    for (const report of reports) {
      const key = report.group ?? "";
      map.set(key, [...(map.get(key) ?? []), report]);
    }
    return Array.from(map);
  }, [reports]);
  const activeId = useMemo(
    () => reports.find((r) => encode(r.values(today)) === currentQs)?.id ?? null,
    [reports, encode, today, currentQs],
  );

  if (reports.length === 0) return null;

  return (
    <section className="rounded-xl bg-sunken">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span>
          <span className="block text-sm font-semibold text-ink">Quick reports</span>
          <span className="block text-xs font-medium text-ink-3">
            Choose a preset, then adjust its filters.
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 text-ink-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          {groups.map(([group, items]) => {
            const holdsActive = items.some((r) => r.id === activeId);
            const list = (
              <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3 pt-1">
                {items.map((report) => {
                  const active = report.id === activeId;
                  return (
                    <li key={report.id}>
                      <button
                        type="button"
                        onClick={() => onApply(report, report.values(todayPk()))}
                        aria-current={active ? "true" : undefined}
                        className={`w-full h-full flex items-start gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                          active ? "bg-fill" : "hover:bg-sunken"
                        }`}
                      >
                        <Check className={`h-4 w-4 mt-0.5 shrink-0 ${active ? "text-ink-2" : "text-transparent"}`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink">{report.name}</span>
                          {report.note && <span className="block text-xs font-medium text-ink-3">{report.note}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            );
            // A tab with one list shows it; several lists fold, opening the one in use.
            if (groups.length === 1) return <div key={group || "_"}>{list}</div>;
            return (
              <details
                key={`${group || "_"}-${holdsActive ? "active" : "idle"}`}
                open={holdsActive || undefined}
                className="group rounded-xl border border-line"
              >
                <summary className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer list-none select-none">
                  <span className="text-sm font-semibold text-ink-2">
                    {group || "Other"}
                    <span className="ml-2 text-xs font-medium text-ink-3">{items.length} reports</span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-ink-3 transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-2 pb-2">{list}</div>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
