"use client";

import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import {
  defaulterHistoryService,
  historyErrorMessage,
  type DefaulterAsOf,
  type DefaulterChange,
  type DefaulterComparison,
  type DefaulterHistoryRow,
  type HistorySource,
} from "@/lib/defaulter-history.service";
import { TotalTile } from "../../_components/total-tile";
import { ReportPager } from "../../_components/report-pager";
import { formatRs } from "../../_components/report-utils";
import { SEVERITY_BY_ID } from "../../_components/severity";

/**
 * TAFSD-675: the Defaulters tab for a past day ("As of") and for two days
 * side by side ("Compare with"). A past day is the list saved at the end of
 * that day; today is worked out live. Only the summary the snapshot keeps is
 * shown: the month strip, notify and the rollup views are today-only.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "6 Dec 2026". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : day;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return y && m ? `${MONTHS[m - 1]} ${String(y).slice(2)}` : ym;
}

function sourceLabel(day: string, source: HistorySource): string {
  return source === "live" ? `today (${formatDay(day)}), worked out now` : `the end of ${formatDay(day)}`;
}

const th = "px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 text-left";
const thRight = "px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 text-right";
const td = "px-4 py-2.5 text-zinc-500";
const tdRight = "px-4 py-2.5 text-right tabular-nums";

function standing(row: DefaulterHistoryRow | null): string {
  if (!row) return "—";
  if (row.category === "EXPIRING") return "Expired bill";
  return `${row.months_behind} month${row.months_behind === 1 ? "" : "s"}`;
}

function signedRs(n: number): string {
  if (n === 0) return "—";
  return `${n > 0 ? "+" : "−"}${formatRs(Math.abs(n))}`;
}

function Loading() {
  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <Loader2 className="h-10 w-10 animate-spin text-zinc-300" />
      <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Fetching the saved list…</p>
    </div>
  );
}

function Problem({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl p-4 text-sm border bg-zinc-50 border-zinc-200 text-zinc-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200">
      <History className="h-5 w-5 text-zinc-400 flex-shrink-0 mt-0.5" />
      <p>{message}</p>
    </div>
  );
}

export function DefaulterAsOfPanel({
  day,
  params,
  sortBy,
}: {
  day: string;
  /** The page's filters, as API params. */
  params: Record<string, string | number | undefined>;
  sortBy: string;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [data, setData] = useState<DefaulterAsOf | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify({ day, params, sortBy });

  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setPage(1);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const historySort = ["months_behind", "arrears_outstanding", "student_name"].includes(sortBy) ? sortBy : "months_behind";
    defaulterHistoryService
      .asOf({
        ...params,
        date: day,
        sort_by: historySort,
        sort_dir: historySort === "student_name" ? "asc" : "desc",
        page,
        limit: pageSize,
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        setError(historyErrorMessage(err, "Could not load the list for that day."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // key covers day, params and sort.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, page, pageSize]);

  if (error) return <Problem message={error} />;

  return (
    <div className="space-y-6">
      {data && (
        <p className="text-sm font-medium text-zinc-500">
          Defaulters as they stood at {sourceLabel(data.date, data.source)}. The month strip, notifications and the
          class / campus / aging views are for today only.
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <TotalTile label="Defaulters" value={(data?.totals.students ?? 0).toLocaleString()} />
        <TotalTile label="Arrears outstanding" value={formatRs(data?.totals.arrears_outstanding)} />
        <TotalTile label="LPS owed" value={formatRs(data?.totals.lps)} />
      </div>
      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
            {loading ? "Loading…" : `${(data?.pagination.total ?? 0).toLocaleString()} students on ${formatDay(day)}`}
          </span>
        </div>
        {loading ? (
          <Loading />
        ) : !data || data.items.length === 0 ? (
          <div className="py-24 text-center text-sm text-zinc-400">No defaulters matched these filters on that day.</div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-900/95 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {["CC", "GR", "Name", "Campus", "Class", "Section", "Status", "Behind", "Arrear months"].map((h) => (
                    <th key={h} className={th}>{h}</th>
                  ))}
                  <th className={thRight}>Arrears</th>
                  <th className={thRight}>LPS</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.student_id} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="px-4 py-2.5 font-bold text-zinc-700 dark:text-zinc-200">{row.student_id}</td>
                    <td className={td}>{row.gr_number ?? "—"}</td>
                    <td className="px-4 py-2.5 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{row.student_name}</td>
                    <td className={`${td} whitespace-nowrap`}>{row.campus}</td>
                    <td className={td}>{row.class_name}</td>
                    <td className={td}>{row.section}</td>
                    <td className={td}>{(row.student_status ?? "").replaceAll("_", " ").toLowerCase()}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-bold text-zinc-800 dark:text-zinc-100">{standing(row)}</span>
                      <span className="block text-[11px] text-zinc-400">{SEVERITY_BY_ID[row.severity]?.label ?? row.severity}</span>
                    </td>
                    <td className={`${td} text-xs`}>{row.arrear_months.map(monthLabel).join(", ") || "—"}</td>
                    <td className={`${tdRight} font-bold`}>{formatRs(row.arrears_outstanding)}</td>
                    <td className={`${tdRight} text-zinc-500`}>{row.lps ? formatRs(row.lps) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ReportPager
          page={page}
          pageSize={pageSize}
          pagination={data?.pagination ?? null}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}

function ChangeTable({
  title,
  hint,
  rows,
  empty,
}: {
  title: string;
  hint: string;
  rows: DefaulterChange[];
  empty: string;
}) {
  return (
    <section className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
        <h2 className="text-sm font-black text-zinc-800 dark:text-zinc-100">
          {title} <span className="ml-1 font-bold text-zinc-400">{rows.length.toLocaleString()}</span>
        </h2>
        <p className="text-xs font-medium text-zinc-400">{hint}</p>
      </div>
      {rows.length === 0 ? (
        <div className="py-10 text-center text-sm text-zinc-400">{empty}</div>
      ) : (
        <div className="overflow-auto max-h-[560px]">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                {["CC", "GR", "Name", "Campus", "Class", "Section", "Before", "After"].map((h) => (
                  <th key={h} className={th}>{h}</th>
                ))}
                <th className={thRight}>Arrears before</th>
                <th className={thRight}>Arrears after</th>
                <th className={thRight}>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.student_id} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-2.5 font-bold text-zinc-700 dark:text-zinc-200">{c.student_id}</td>
                  <td className={td}>{c.gr_number ?? "—"}</td>
                  <td className="px-4 py-2.5 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{c.student_name}</td>
                  <td className={`${td} whitespace-nowrap`}>{c.campus}</td>
                  <td className={td}>{c.class_name}</td>
                  <td className={td}>{c.section}</td>
                  <td className={`${td} whitespace-nowrap`}>{standing(c.from)}</td>
                  <td className={`${td} whitespace-nowrap`}>{standing(c.to)}</td>
                  <td className={`${tdRight} text-zinc-500`}>{c.from ? formatRs(c.from.arrears_outstanding) : "—"}</td>
                  <td className={`${tdRight} text-zinc-500`}>{c.to ? formatRs(c.to.arrears_outstanding) : "—"}</td>
                  <td className={`${tdRight} font-bold`}>{signedRs(c.arrears_change)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function DefaulterComparePanel({
  from,
  to,
  params,
}: {
  /** The earlier day. */
  from: string;
  /** The later day. */
  to: string;
  params: Record<string, string | number | undefined>;
}) {
  const [data, setData] = useState<DefaulterComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify({ from, to, params });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    defaulterHistoryService
      .compare({ ...params, from, to })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        setError(historyErrorMessage(err, "Could not compare those two days."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // key covers from, to and params.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (error) return <Problem message={error} />;
  if (loading || !data) return <Loading />;

  return (
    <div className="space-y-6">
      <p className="text-sm font-medium text-zinc-500">
        From {sourceLabel(data.from, data.from_source)} to {sourceLabel(data.to, data.to_source)}.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <TotalTile label="Became defaulters" value={data.totals.became.toLocaleString()} sub="On the list at the end, not at the start" />
        <TotalTile label="Cleared" value={data.totals.cleared.toLocaleString()} sub="On the list at the start, not at the end" />
        <TotalTile label="Amount changed" value={data.totals.changed.toLocaleString()} sub="On both, owing a different amount or months" />
        <TotalTile label="Net change in arrears" value={signedRs(data.totals.net_arrears_change)} />
      </div>
      <ChangeTable
        title="Became defaulters"
        hint={`Not on the list on ${formatDay(data.from)}, on it on ${formatDay(data.to)}.`}
        rows={data.became}
        empty="Nobody new joined the list."
      />
      <ChangeTable
        title="Cleared"
        hint={`On the list on ${formatDay(data.from)}, off it by ${formatDay(data.to)}.`}
        rows={data.cleared}
        empty="Nobody left the list."
      />
      <ChangeTable
        title="Amount changed"
        hint="On the list on both days, owing a different amount, number of months or kind."
        rows={data.changed}
        empty="Nobody on both lists changed."
      />
    </div>
  );
}
