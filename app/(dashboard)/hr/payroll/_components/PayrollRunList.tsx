"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle, Building2, CalendarRange, ChevronDown, ChevronRight, FlaskConical, Tag, Users,
} from "lucide-react";
import type { PayrollRun } from "@/lib/hr.service";
import { PaymentBar, PaymentStatusBadge, splitCounts } from "./PaymentProgress";

/**
 * TAFSD-716: the run list, grouped month → campus, one compact row per run.
 * A month can hold a dozen runs on the same campus and dates; the row leads
 * with what tells them apart (the run's name and type), not the dates.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type RunType = "CAMPUS" | "SEPARATE" | "CUSTOM" | "TEST";

const TYPE_STYLE: Record<RunType, { label: string; bar: string; chip: string; icon: React.ElementType; order: number }> = {
  CAMPUS: {
    label: "Campus run",
    bar: "bg-primary",
    chip: "bg-primary/10 text-primary",
    icon: Building2,
    order: 0,
  },
  SEPARATE: {
    label: "Separate run",
    bar: "bg-indigo-500",
    chip: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300",
    icon: Tag,
    order: 1,
  },
  CUSTOM: {
    label: "Custom dates",
    bar: "bg-sky-500",
    chip: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
    icon: CalendarRange,
    order: 2,
  },
  TEST: {
    label: "Test",
    bar: "bg-violet-500",
    chip: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
    icon: FlaskConical,
    order: 3,
  },
};

function runType(run: PayrollRun): RunType {
  if (run.is_test) return "TEST";
  if (run.kind === "CUSTOM") return "CUSTOM";
  if (run.group_name) return "SEPARATE";
  return "CAMPUS";
}

/**
 * TAFSD-719: null for the campus's unnamed run. It holds whoever was generated
 * without a name (the whole campus, or employees picked without one), so it
 * can't be called "Whole campus".
 */
function runTitle(run: PayrollRun, type: RunType): string | null {
  if (run.group_name) return run.group_name;
  if (type === "CUSTOM") return "Custom payroll";
  if (type === "TEST") return "Test run";
  return null;
}

function formatPeriod(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const fmt = (d: Date, withYear: boolean) =>
    `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}${withYear ? ` ${d.getUTCFullYear()}` : ""}`;
  return `${fmt(s, s.getUTCFullYear() !== e.getUTCFullYear())} – ${fmt(e, true)}`;
}

/** The fixed school cycle for a payroll month: 26th of the month before → 25th. */
function standardPeriod(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 2, 26)).toISOString();
  const end = new Date(Date.UTC(y, m - 1, 25)).toISOString();
  return { start, end };
}

function formatPkr(value: number | null | undefined): string {
  if (value == null) return "—";
  return `₨ ${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function StatusBadge({ status }: { status: PayrollRun["status"] }) {
  const isFinal = status === "FINALIZED";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
        isFinal
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
          : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isFinal ? "bg-emerald-500" : "bg-amber-500"}`} />
      {isFinal ? "Complete" : "Incomplete"}
    </span>
  );
}

/** TAFSD-720: payment progress when the list sends it; otherwise the finalize rollup as before. */
function RunStatus({ run }: { run: PayrollRun }) {
  // Test runs are practice and never paid out, so they keep the finalize rollup.
  return run.progress && !run.is_test ? <PaymentStatusBadge counts={run.progress} /> : <StatusBadge status={run.status} />;
}

/** Employees finalized but not paid yet, across runs (test runs are never paid out). */
function toPayOf(runs: PayrollRun[]): number {
  return runs.reduce((n, r) => n + (r.is_test || !r.progress ? 0 : splitCounts(r.progress).toPay), 0);
}

type CampusGroup = { id: number; name: string; runs: PayrollRun[]; net: number; employees: number };
type MonthGroup = {
  key: string;
  label: string;
  standard: { start: string; end: string };
  campuses: CampusGroup[];
  runCount: number;
  employees: number;
  net: number;
  incomplete: number;
  toPay: number;
};

function groupRuns(runs: PayrollRun[]): MonthGroup[] {
  const months = new Map<string, Map<number, CampusGroup>>();
  for (const run of runs) {
    const key = run.period_end.slice(0, 7);
    const campuses = months.get(key) ?? new Map<number, CampusGroup>();
    const campusId = run.campuses?.id ?? run.campus_id;
    const g = campuses.get(campusId) ?? {
      id: campusId,
      name: run.campuses?.campus_name ?? `Campus #${run.campus_id}`,
      runs: [],
      net: 0,
      employees: 0,
    };
    g.runs.push(run);
    // Test runs are practice: they don't count towards what the month pays out.
    if (!run.is_test) {
      g.net += Number(run.totals?.net_pay ?? 0);
      g.employees += run._count?.payroll_run_lines ?? 0;
    }
    campuses.set(campusId, g);
    months.set(key, campuses);
  }

  return [...months.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, campusMap]) => {
      const [y, m] = key.split("-").map(Number);
      const campuses = [...campusMap.values()].sort((a, b) => a.name.localeCompare(b.name));
      for (const c of campuses) {
        c.runs.sort((a, b) => {
          const ta = TYPE_STYLE[runType(a)].order;
          const tb = TYPE_STYLE[runType(b)].order;
          if (ta !== tb) return ta - tb;
          const byName = (a.group_name ?? "").localeCompare(b.group_name ?? "");
          return byName !== 0 ? byName : b.id - a.id;
        });
      }
      const all = campuses.flatMap((c) => c.runs);
      return {
        key,
        label: `${MONTHS[m - 1]} ${y}`,
        standard: standardPeriod(key),
        campuses,
        runCount: all.length,
        employees: campuses.reduce((n, c) => n + c.employees, 0),
        net: campuses.reduce((n, c) => n + c.net, 0),
        incomplete: all.filter((r) => r.status !== "FINALIZED").length,
        toPay: toPayOf(all),
      };
    });
}

export function PayrollRunList({ runs, onOpen }: { runs: PayrollRun[]; onOpen: (id: number) => void }) {
  const months = useMemo(() => groupRuns(runs), [runs]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="space-y-6">
      {/* What the colour bar on each row means */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
        {(Object.keys(TYPE_STYLE) as RunType[]).map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-1 rounded-full ${TYPE_STYLE[t].bar}`} />
            {TYPE_STYLE[t].label}
          </span>
        ))}
      </div>

      {months.map((month) => {
        const isCollapsed = collapsed.has(month.key);
        return (
          <section key={month.key} className="space-y-3">
            <button
              type="button"
              onClick={() => toggle(month.key)}
              aria-expanded={!isCollapsed}
              className="w-full flex flex-wrap items-center gap-x-4 gap-y-2 text-left group"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className={`h-4 w-4 text-zinc-400 transition-transform ${isCollapsed ? "-rotate-90" : ""}`}
                />
                <span className="text-lg font-bold text-zinc-900 dark:text-white">{month.label}</span>
                <span className="text-xs text-zinc-400">{formatPeriod(month.standard.start, month.standard.end)}</span>
              </span>
              <span className="flex-1 h-px bg-zinc-200 dark:bg-zinc-800 min-w-[2rem]" />
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                <span>{month.runCount} run{month.runCount === 1 ? "" : "s"}</span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>{month.employees} employees</span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums">{formatPkr(month.net)}</span>
                {month.incomplete > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
                    {month.incomplete} incomplete
                  </span>
                )}
                {month.toPay > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400">
                    {month.toPay} employee{month.toPay === 1 ? "" : "s"} to pay
                  </span>
                )}
              </span>
            </button>

            {!isCollapsed && (
              <div className="space-y-3">
                {month.campuses.map((campus) => (
                  <div
                    key={campus.id}
                    className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-800">
                      <span className="flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-200 min-w-0">
                        <Building2 className="h-4 w-4 text-zinc-400 flex-shrink-0" />
                        <span className="truncate">{campus.name}</span>
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                        {campus.runs.length} run{campus.runs.length === 1 ? "" : "s"} · {formatPkr(campus.net)}
                        {toPayOf(campus.runs) > 0 && (
                          <span className="ml-2 font-semibold text-sky-700 dark:text-sky-400">{toPayOf(campus.runs)} to pay</span>
                        )}
                      </span>
                    </div>
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {campus.runs.map((run) => (
                        <li key={run.id}>
                          <RunRow run={run} standard={month.standard} onOpen={onOpen} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function RunRow({
  run,
  standard,
  onOpen,
}: {
  run: PayrollRun;
  standard: { start: string; end: string };
  onOpen: (id: number) => void;
}) {
  const type = runType(run);
  const style = TYPE_STYLE[type];
  const TypeIcon = style.icon;
  const offCycle =
    run.period_start.slice(0, 10) !== standard.start.slice(0, 10) ||
    run.period_end.slice(0, 10) !== standard.end.slice(0, 10);
  const unresolved = run.totals?.unresolved_days ?? 0;
  const employees = run._count?.payroll_run_lines ?? 0;
  const title = runTitle(run, type);

  return (
    <button
      type="button"
      onClick={() => onOpen(run.id)}
      className="w-full text-left flex items-stretch gap-3 pl-3 pr-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors group"
    >
      <span className={`w-1 rounded-full flex-shrink-0 ${style.bar}`} aria-hidden />
      <span className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_12rem_8rem_9rem_8rem] items-center gap-x-4 gap-y-1.5">
        {/* Name and type */}
        <span className="min-w-0">
          <span className="flex items-center gap-2 min-w-0">
            {title ? (
              <span className="text-sm font-bold text-zinc-900 dark:text-white truncate">{title}</span>
            ) : (
              <span
                className="text-sm italic text-zinc-400 truncate"
                title="No name yet: holds whoever was generated without one. Name it from the run's page."
              >
                Unnamed run
              </span>
            )}
            <span className="text-[11px] font-mono text-zinc-400 flex-shrink-0">#{run.id}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-tight ${style.chip}`}>
              <TypeIcon className="h-3 w-3" /> {style.label}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Users className="h-3 w-3" /> {employees} employee{employees === 1 ? "" : "s"}
            </span>
            {offCycle && (
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">· {formatPeriod(run.period_start, run.period_end)}</span>
            )}
          </span>
        </span>

        {/* Status, on small screens next to the name */}
        <span className="md:hidden justify-self-end">
          <RunStatus run={run} />
        </span>

        {/* Paid / to pay / not finalized */}
        <span className="min-w-0">
          {run.progress && !run.is_test ? <PaymentBar counts={run.progress} /> : null}
        </span>

        <span className="hidden md:block">
          {unresolved > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400 px-2 py-0.5 rounded-full whitespace-nowrap">
              <AlertTriangle className="h-3 w-3" /> {unresolved} unresolved
            </span>
          )}
        </span>

        <span className="justify-self-end md:justify-self-end text-right">
          <span className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider md:hidden">Net pay</span>
          <span className="text-sm font-black text-zinc-900 dark:text-white tabular-nums whitespace-nowrap">
            {formatPkr(run.totals?.net_pay)}
          </span>
        </span>

        <span className="hidden md:flex justify-end">
          <RunStatus run={run} />
        </span>
      </span>
      <ChevronRight className="h-4 w-4 self-center text-zinc-300 group-hover:text-zinc-500 flex-shrink-0" />
    </button>
  );
}
