"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Wallet, Loader2, AlertCircle, CheckCircle2, ArrowLeft, Lock,
  Trash2, AlertTriangle, Building2, Calendar, LayoutGrid, List, Download,
  FlaskConical, FileText, HandCoins, RefreshCw, UserMinus, UserPlus, CalendarRange, LockOpen, Smartphone, EyeOff, PlusCircle,
  Search, X,
} from "lucide-react";
import { hrService, PayrollRun, PayrollRunLine } from "@/lib/hr.service";
import { StatutoryKey, StatutoryWaiverToggles, STATUTORY_LABELS } from "../_components/StatutoryWaiverToggles";
import { StatutoryBulkPanel } from "../_components/StatutoryBulkPanel";
import { ExcludeEmployeeModal } from "../_components/ExcludeEmployeeModal";
import { RunNameEditor } from "../_components/RunNameEditor";
import { PaymentBar, PaymentStatusBadge } from "../_components/PaymentProgress";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { serializeIds, toggleId } from "@/components/filters/filter-params";

/** TAFSD-723: where a line stands on being paid; the run page filters by it. */
type PaymentState = "paid" | "partly_paid" | "adjustment_due" | "to_pay" | "pending";
const PAYMENT_STATES: { id: PaymentState; label: string }[] = [
  { id: "paid", label: "Paid" },
  { id: "partly_paid", label: "Partly paid (balance owed)" },
  { id: "adjustment_due", label: "Paid, adjustment still to pay" },
  { id: "to_pay", label: "To pay (finalized, not paid)" },
  { id: "pending", label: "Not finalized" },
];
function paymentStateOf(line: PayrollRunLine): PaymentState {
  // TAFSD-814: salary taken in parts and a balance still owed.
  if (line.disbursed_at && line.salary_payments?.partly_paid) return "partly_paid";
  // TAFSD-726: salary paid, but an adjustment on top still isn't.
  if (line.disbursed_at && (line.adjustments ?? []).some((a) => a.status === "APPLIED")) return "adjustment_due";
  if (line.disbursed_at) return "paid";
  if (line.finalized_at) return "to_pay";
  return "pending";
}
import { usePayrollAccess } from "@/hooks/use-payroll-access";
import { PayrollLineDetailModal } from "../_components/PayrollLineDetailModal";
import { PayrollMatrixView } from "../_components/PayrollMatrixView";
import { AttendanceTagBadges } from "../_components/AttendanceTagBadges";
import { SettlePaymentModal } from "../_components/SettlePaymentModal";
import { LineAdjustmentsModal, adjustmentsDue, adjustmentsPaid } from "../_components/LineAdjustmentsModal";
import { ChangeNpdModal } from "../_components/ChangeNpdModal";
import { FlagReviewPanel } from "../_components/FlagReviewPanel";
import { SaturdayGapsPanel } from "../../_shared/MissingSaturdays";
import { useSaturdaySchedulesAccess } from "@/hooks/use-saturday-schedules-access";

/**
 * TAFSD-747: the dates adjustments on this line were paid on their own (not
 * together with the salary), oldest first, with what was paid on each.
 */
function adjustmentPaidDates(line: PayrollRunLine): { date: string; items: string[] }[] {
  const byDate = new Map<string, { at: number; items: string[] }>();
  for (const a of line.adjustments ?? []) {
    if (a.status !== "PAID" || a.paid_with_line || !a.paid_at) continue;
    const at = new Date(a.paid_at);
    const date = at.toLocaleDateString();
    const amount = `${a.amount < 0 ? "−" : "+"}Rs ${Math.abs(a.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const entry = byDate.get(date) ?? { at: at.getTime(), items: [] };
    entry.items.push(`${a.kind_label} ${amount}${a.paid_via ? ` (${a.paid_via === "IBFT" ? "IBFT" : a.paid_via.toLowerCase()})` : ""}`);
    byDate.set(date, entry);
  }
  return [...byDate.entries()].sort((x, y) => x[1].at - y[1].at).map(([date, e]) => ({ date, items: e.items }));
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function lineName(run: PayrollRun, employeeId: number): string {
  return run.payroll_run_lines?.find((l) => l.employee_id === employeeId)?.employee_profiles?.full_name ?? `Employee #${employeeId}`;
}

function formatPeriod(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const fmt = (d: Date, withYear: boolean) =>
    `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}${withYear ? ` ${d.getUTCFullYear()}` : ""}`;
  return `${fmt(s, s.getUTCFullYear() !== e.getUTCFullYear())} – ${fmt(e, true)}`;
}

function formatPkr(value: number | null | undefined): string {
  if (value == null) return "—";
  return `₨ ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * TAFSD-716: the checkbox and Employee cells stay pinned while the table
 * scrolls sideways. A pinned cell needs its own opaque background, or the
 * columns sliding under it show through.
 */
const STICKY_SELECT = "sticky left-0 z-10 w-10 min-w-[2.5rem] pl-4 pr-1 py-3";
const STICKY_EMPLOYEE = "sticky left-0 z-10 border-r border-zinc-200 dark:border-zinc-800";
const STICKY_EMPLOYEE_AFTER_SELECT = "sticky left-10 z-10 border-r border-zinc-200 dark:border-zinc-800";
/** The top-left header cells sit above both the sticky header row and the sticky column. */
const CORNER_Z: React.CSSProperties = { zIndex: 30 };

function stickyCellBg(line: PayrollRunLine): string {
  return line.unresolved_days > 0
    ? "bg-amber-50 dark:bg-zinc-950"
    : "bg-white dark:bg-zinc-950 group-hover:bg-zinc-50 dark:group-hover:bg-zinc-900";
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).map((n) => n[0]).slice(0, 2).join("").toUpperCase();
}

// A line stops being regenerate-able the moment it's finalized — SETTLED
// implies FINALIZED (settle can only happen on an already-finalized line).
function isLineFinal(line: PayrollRunLine): boolean {
  return line.line_status !== "PENDING";
}

function PaymentStat({
  dot,
  label,
  count,
  of,
  amount,
  hint,
  amountLabel = "net",
}: {
  dot: string;
  label: string;
  count: number;
  of: number;
  amount: number;
  hint?: string;
  amountLabel?: string;
}) {
  return (
    <div className={`rounded-xl px-3 py-2.5 ${count > 0 ? "bg-zinc-50 dark:bg-zinc-900/60" : "opacity-50"}`}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
        <span className={`h-2 w-2 rounded-full ${dot}`} /> {label}
      </p>
      <p className="mt-1 text-lg font-black text-zinc-900 dark:text-white tabular-nums">
        {count}
        <span className="text-xs font-semibold text-zinc-400"> / {of} employees</span>
      </p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">{formatPkr(amount)} {amountLabel}</p>
      {hint && count > 0 && <p className="mt-0.5 text-[11px] text-zinc-400">{hint}</p>}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  accent,
  sub,
  title,
}: {
  label: string;
  value: string;
  accent?: "amber" | "rose" | "emerald";
  /** A short line under the value, e.g. what an amount includes. */
  sub?: string;
  title?: string;
}) {
  const color =
    accent === "amber"
      ? "text-amber-600"
      : accent === "rose"
        ? "text-rose-600"
        : accent === "emerald"
          ? "text-emerald-600"
          : "text-zinc-900 dark:text-white";
  return (
    <div title={title} className="bg-white dark:bg-zinc-900/30 border border-zinc-100 dark:border-zinc-800 rounded-2xl p-4">
      <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{label}</p>
      <p className={`text-xl font-black mt-1 whitespace-nowrap ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-zinc-400">{sub}</p>}
    </div>
  );
}

function ExcludedEmployeesPanel({
  exclusions,
  includingId,
  onInclude,
  canInclude,
}: {
  exclusions: NonNullable<PayrollRun["payroll_run_exclusions"]>;
  includingId: number | null;
  onInclude: (employeeId: number) => void;
  canInclude: boolean;
}) {
  return (
    <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-3 px-5 py-4 bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-100 dark:border-zinc-800">
        <UserMinus className="h-5 w-5 text-zinc-400 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Excluded Employees</p>
          <p className="text-xs text-zinc-400">Left out of this cycle for now — not computed, not paid, until re-included.</p>
        </div>
      </div>
      <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {exclusions.map((ex) => {
          const name = ex.employee_profiles?.full_name ?? `Employee #${ex.employee_id}`;
          const including = includingId === ex.employee_id;
          return (
            <div key={ex.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{name}</p>
                <p className="text-[11px] text-zinc-400">
                  {ex.employee_profiles?.employee_code ?? "—"}
                  {` · excluded ${new Date(ex.excluded_at).toLocaleDateString()}`}
                  {ex.reason ? ` · ${ex.reason}` : " · no reason given"}
                </p>
              </div>
              {canInclude && (
                <button
                  onClick={() => onInclude(ex.employee_id)}
                  disabled={including}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all disabled:opacity-50 shrink-0"
                >
                  {including ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />} Include
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PayrollRunDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 flex justify-center">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
        </div>
      }
    >
      <PayrollRunDetail />
    </Suspense>
  );
}

function PayrollRunDetail() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = Number(params.id);
  const access = usePayrollAccess();

  const [run, setRun] = useState<PayrollRun | null>(null);
  // Only the very first fetch shows the full-page spinner. Every mutation
  // below (settle, finalize, disburse, flag decisions) applies the server's
  // response directly onto `run` in place instead of refetching, so nothing
  // after mount ever unmounts the page or flashes stale content.
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [finalizingAll, setFinalizingAll] = useState(false);
  const [regeneratingAll, setRegeneratingAll] = useState(false);
  const [regeneratingLineId, setRegeneratingLineId] = useState<number | null>(null);
  const [finalizingLineId, setFinalizingLineId] = useState<number | null>(null);
  const [unfinalizingAll, setUnfinalizingAll] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [unfinalizingLineId, setUnfinalizingLineId] = useState<number | null>(null);
  const [excludingLineId, setExcludingLineId] = useState<number | null>(null);
  const [fullPayLineId, setFullPayLineId] = useState<number | null>(null);
  const [excludeTarget, setExcludeTarget] = useState<{ employeeId: number; name: string; code: string | null } | null>(null);
  const [waiverBusy, setWaiverBusy] = useState<{ employeeId: number; key: StatutoryKey } | null>(null);
  // TAFSD-436: lines ticked for a bulk EOBI / SESSI / tax switch.
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);
  const [includingLineId, setIncludingLineId] = useState<number | null>(null);
  const [selectedLine, setSelectedLine] = useState<PayrollRunLine | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [tab, setTab] = useState<"lines" | "matrix">("lines");
  const [deleting, setDeleting] = useState(false);
  const [disbursingAll, setDisbursingAll] = useState(false);
  const [settlingLine, setSettlingLine] = useState<PayrollRunLine | null>(null);
  // TAFSD-726/727: by employee, so the modal reads the line fresh after each change.
  const [adjustingEmployeeId, setAdjustingEmployeeId] = useState<number | null>(null);
  const [npdEmployeeId, setNpdEmployeeId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const saturdayAccess = useSaturdaySchedulesAccess();

  const fetchRun = async () => {
    setInitialLoading(true);
    setError(null);
    try {
      const data = await hrService.getPayrollRun(id);
      setRun(data);
    } catch (err: any) {
      console.error(err);
      setError("Failed to load this payroll run.");
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    if (id) fetchRun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(null), 4000);
    return () => clearTimeout(t);
  }, [success]);

  // Memoized so the punch matrix (which pages and memoizes rows off this
  // array) isn't handed a fresh identity on every render of this page.
  const lines = useMemo(
    () =>
      [...(run?.payroll_run_lines ?? [])].sort((a, b) =>
        (a.employee_profiles?.full_name ?? "").localeCompare(b.employee_profiles?.full_name ?? ""),
      ),
    [run?.payroll_run_lines],
  );
  const totalUnresolved = lines.reduce((sum, l) => sum + l.unresolved_days, 0);
  const totalGross = lines.reduce((sum, l) => sum + Number(l.monthly_pay), 0);
  const totalDeductions = lines.reduce((sum, l) => sum + Number(l.total_deductions), 0);
  const totalNet = lines.reduce((sum, l) => sum + Number(l.net_pay), 0);
  // TAFSD-720: who's paid, who's finalized but waiting, who isn't finalized.
  const netOf = (pick: (l: PayrollRunLine) => boolean) =>
    lines.filter(pick).reduce((sum, l) => sum + Number(l.net_pay), 0);
  // TAFSD-726: adjustments are paid or recovered on top of net pay.
  const adjustmentsDueTotal = lines.reduce((sum, l) => sum + adjustmentsDue(l), 0);
  const adjustmentsPaidTotal = lines.reduce((sum, l) => sum + adjustmentsPaid(l), 0);
  const adjustmentDueLines = lines.filter((l) => paymentStateOf(l) === "adjustment_due").length;
  // TAFSD-814: a salary paid in transactions counts what the transactions add
  // up to (they already cover its paid adjustments); the rest is still owed.
  const paidInParts = lines.filter((l) => l.disbursed_at && l.salary_payments);
  const partlyPaidCount = lines.filter((l) => paymentStateOf(l) === "partly_paid").length;
  const partlyPaidOwed = paidInParts.reduce((sum, l) => sum + Math.max(l.salary_payments!.balance, 0), 0);
  const payment = {
    counts: {
      lines: lines.length,
      finalized: lines.filter((l) => l.finalized_at).length,
      // Fully paid: salary and every adjustment on the line.
      paid: lines.filter((l) => paymentStateOf(l) === "paid").length,
      partly_paid: partlyPaidCount,
    },
    paidNet: netOf((l) => !!l.disbursed_at),
    // What actually went out: a settlement can add overtime and a cash bonus
    // on top of the line's net pay. A line disbursed without a settlement
    // record (the older Disburse flow) paid its net pay. Paid adjustments too.
    paidOut:
      lines
        .filter((l) => l.disbursed_at)
        .reduce(
          (sum, l) =>
            sum +
            (l.salary_payments
              ? l.salary_payments.total_paid - adjustmentsPaid(l)
              : Number(l.payroll_settlements?.net_paid ?? l.net_pay)),
          0,
        ) + adjustmentsPaidTotal,
    adjustmentsPaid: adjustmentsPaidTotal,
    // Still owed: the net pay of everyone not paid yet, finalized or not,
    // adjustments not paid, and what is left on salaries paid in part.
    balance: netOf((l) => !l.disbursed_at) + adjustmentsDueTotal + partlyPaidOwed,
    toPayNet: netOf((l) => !!l.finalized_at && !l.disbursed_at) + lines.filter((l) => l.finalized_at).reduce((s, l) => s + adjustmentsDue(l), 0),
    pendingNet: netOf((l) => !l.finalized_at) + lines.filter((l) => !l.finalized_at).reduce((s, l) => s + adjustmentsDue(l), 0),
  };
  const undisbursedCount = lines.filter((l) => l.finalized_at && !l.disbursed_at).length;
  const carriedCount = run?.carried_adjustments?.length ?? 0;
  const pendingFlags = lines.reduce(
    (sum, l) => sum + (l.payroll_flags?.filter((f) => f.status === "PENDING").length ?? 0),
    0,
  );
  const pendingCount = lines.filter((l) => l.line_status === "PENDING").length;
  const lockedCount = lines.filter((l) => l.finalized_at).length;
  const canBulkWaive = access.can("line_manage") && !run?.is_test;
  // TAFSD-723: payment filter, multi-select, empty = every line, kept in the URL.
  const paymentFilter = useMemo(
    () =>
      (searchParams.get("payment") ?? "")
        .split(",")
        .filter((v): v is PaymentState => PAYMENT_STATES.some((o) => o.id === v)),
    [searchParams],
  );
  const setPaymentFilter = (values: PaymentState[]) => {
    const next = new URLSearchParams(searchParams.toString());
    const v = serializeIds(values);
    if (v) next.set("payment", v);
    else next.delete("payment");
    const qs = next.toString();
    router.replace(`/hr/payroll/${id}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  // TAFSD-738: search this run's employees on the server (name, code, CNIC,
  // device PIN). Kept in the URL as ?q= next to the payment filter.
  const urlQuery = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery.trim());
  const [matchIds, setMatchIds] = useState<Set<number> | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    if ((searchParams.get("q") ?? "") === debouncedQuery) return;
    const next = new URLSearchParams(searchParams.toString());
    if (debouncedQuery) next.set("q", debouncedQuery);
    else next.delete("q");
    const qs = next.toString();
    router.replace(`/hr/payroll/${id}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [debouncedQuery, searchParams, router, id]);
  useEffect(() => {
    if (!debouncedQuery || !id) {
      setMatchIds(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    hrService
      .searchPayrollRunEmployees(id, debouncedQuery)
      .then((hits) => { if (!cancelled) setMatchIds(new Set(hits.map((h) => h.employee_id))); })
      .catch((err) => { console.error(err); if (!cancelled) setMatchIds(new Set()); })
      .finally(() => { if (!cancelled) setSearching(false); });
    return () => { cancelled = true; };
  }, [debouncedQuery, id]);
  const searchActive = query.trim() !== "";
  const stillTyping = query.trim() !== debouncedQuery || searching;

  const filtering = paymentFilter.length > 0;
  const narrowing = filtering || searchActive;
  const visibleLines = useMemo(
    () =>
      lines.filter(
        (l) =>
          (!filtering || paymentFilter.includes(paymentStateOf(l))) &&
          (matchIds === null || matchIds.has(l.employee_id)),
      ),
    [lines, paymentFilter, filtering, matchIds],
  );
  const clearAll = () => {
    setQuery("");
    setDebouncedQuery("");
    setMatchIds(null);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("q");
    next.delete("payment");
    const qs = next.toString();
    router.replace(`/hr/payroll/${id}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  const paymentOptions = useMemo(
    () =>
      PAYMENT_STATES.map((o) => ({
        ...o,
        label: `${o.label} (${lines.filter((l) => paymentStateOf(l) === o.id).length})`,
      })),
    [lines],
  );
  // Bulk changes only ever reach lines that are on screen.
  const openIds = visibleLines.filter((l) => l.line_status === "PENDING").map((l) => l.employee_id);
  const pickedOpen = openIds.filter((id) => picked.has(id));
  const allOpenPicked = openIds.length > 0 && pickedOpen.length === openIds.length;

  const handleRegenerateAll = async () => {
    if (!run) return;
    setRegeneratingAll(true);
    setError(null);
    try {
      let updated: PayrollRun;
      if (run.kind === "CUSTOM") {
        // A custom run's roster is the employees on it; its dates are its own.
        await hrService.generateCustomPayrollRun({
          employee_ids: lines.map((l) => l.employee_id),
          period_start: run.period_start.slice(0, 10),
          period_end: run.period_end.slice(0, 10),
        });
        updated = await hrService.getPayrollRun(run.id);
      } else if (run.group_name && !run.is_test) {
        // TAFSD-641: a separate run's roster is the employees on it, so Regen
        // All recomputes just them and never touches the campus run.
        const end = new Date(run.period_end);
        const ids = lines.map((l) => l.employee_id);
        if (ids.length === 0) throw new Error("This run has no employees left to regenerate.");
        await hrService.generatePayrollRun({
          campus_id: run.campus_id,
          year: end.getUTCFullYear(),
          month: end.getUTCMonth() + 1,
          only_employee_ids: ids,
          group_name: run.group_name,
        });
        updated = await hrService.getPayrollRun(run.id);
      } else {
        const end = new Date(run.period_end);
        updated = await hrService.generatePayrollRun({
          campus_id: run.campus_id,
          year: end.getUTCFullYear(),
          month: end.getUTCMonth() + 1,
          // Test runs stay scoped to exactly the employees they were built
          // with — a real run's roster is re-derived live from the campus on
          // the backend (that's what auto-picks up a new hire).
          employee_ids: run.is_test ? lines.map((l) => l.employee_id) : undefined,
        });
      }
      setRun(updated);
      setSuccess("Regenerated every pending employee's line with the latest attendance data.");
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || err.message || "Failed to regenerate payroll run.");
    } finally {
      setRegeneratingAll(false);
    }
  };

  const handleFinalizeAll = async () => {
    if (!run) return;
    if (!confirm(`Finalize every eligible pending employee for ${formatPeriod(run.period_start, run.period_end)}? Locked lines won't be recomputable after this.`)) return;
    setFinalizingAll(true);
    setError(null);
    try {
      const updated = await hrService.finalizePayrollRun(run.id);
      setRun(updated);
      const summary = updated.finalize_summary;
      setSuccess(
        summary
          ? summary.skipped.length > 0
            ? `${summary.finalized} employee(s) finalized — ${summary.skipped.length} skipped (still have unresolved attendance or a pending flag).`
            : `${summary.finalized} employee(s) finalized.`
          : "Payroll finalized.",
      );
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to finalize payroll run.");
    } finally {
      setFinalizingAll(false);
    }
  };

  // TAFSD-478: finalizing no longer shows the run in the staff app; this does.
  const handleRelease = async (release: boolean) => {
    if (!run) return;
    const period = formatPeriod(run.period_start, run.period_end);
    if (!confirm(
      release
        ? `Release ${period} to the staff app?\n\nEmployees with a finalized line will see their payroll and get a notice.`
        : `Hide ${period} from the staff app?\n\nEmployees won't see it until it's released again. Notices already sent stay.`,
    )) return;
    setReleasing(true);
    setError(null);
    try {
      const updated = release ? await hrService.releasePayrollRun(run.id) : await hrService.unreleasePayrollRun(run.id);
      setRun(updated);
      setSuccess(release ? "Released to the staff app." : "Hidden from the staff app.");
    } catch (err) {
      console.error(err);
      setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Failed to change what the staff app shows.");
    } finally {
      setReleasing(false);
    }
  };

  // TAFSD-478: a finalized line goes back to pending, then is recomputed, in one step.
  const handleUnfinalizeAndRegenerate = async (employeeId: number, name: string) => {
    if (!run) return;
    if (!confirm(`Un-finalize and regenerate ${name}?\n\nTheir line goes back to pending (this cycle's loan / security deposit installment is taken back) and is recomputed from current attendance. Finalize it again afterwards.`)) return;
    setRegeneratingLineId(employeeId);
    setError(null);
    try {
      await hrService.unfinalizePayrollLine(run.id, employeeId);
      const updated = await hrService.regeneratePayrollLine(run.id, employeeId);
      setRun(updated);
      setSuccess(`${name} regenerated and back to pending. Finalize again when it looks right.`);
    } catch (err) {
      console.error(err);
      setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Failed to regenerate this employee's payroll line.");
      try {
        setRun(await hrService.getPayrollRun(run.id));
      } catch {
        // keep what's on screen
      }
    } finally {
      setRegeneratingLineId(null);
    }
  };

  const handleRegenerateLine = async (employeeId: number) => {
    if (!run) return;
    setRegeneratingLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.regeneratePayrollLine(run.id, employeeId);
      setRun(updated);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to regenerate this employee's payroll line.");
    } finally {
      setRegeneratingLineId(null);
    }
  };

  const handleFinalizeLine = async (employeeId: number) => {
    if (!run) return;
    setFinalizingLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.finalizePayrollLine(run.id, employeeId);
      setRun(updated);
      setSuccess("Employee payroll line finalized.");
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to finalize this employee's payroll line.");
    } finally {
      setFinalizingLineId(null);
    }
  };

  // TAFSD-394: back to pending, reversing the loan / security deposit postings
  // made at finalize. Paid (settled) lines stay locked.
  const handleUnfinalizeAll = async () => {
    if (!run) return;
    if (!confirm(
      `Un-finalize ${formatPeriod(run.period_start, run.period_end)}?\n\n` +
      `Every finalized employee who hasn't been paid yet goes back to pending. Their loan and security deposit installments for this cycle are taken back. ` +
      `You can then regenerate, exclude, or delete the run, and finalize again.`,
    )) return;
    setUnfinalizingAll(true);
    setError(null);
    try {
      const updated = await hrService.unfinalizePayrollRun(run.id);
      setRun(updated);
      const summary = updated.unfinalize_summary;
      if (summary && summary.skipped.length > 0) {
        setSuccess(`${summary.unfinalized} employee(s) un-finalized; ${summary.skipped.length} kept finalized.`);
        setError(summary.skipped.map((s) => `${lineName(updated, s.employee_id)}: ${s.reason}`).join("; "));
      } else {
        setSuccess(`${summary?.unfinalized ?? 0} employee(s) un-finalized. The run is back to draft.`);
      }
    } catch (err) {
      console.error(err);
      setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Failed to un-finalize payroll run.");
    } finally {
      setUnfinalizingAll(false);
    }
  };

  const handleUnfinalizeLine = async (employeeId: number, name: string) => {
    if (!run) return;
    if (!confirm(`Un-finalize ${name}? Their line goes back to pending and this cycle's loan / security deposit installment is taken back.`)) return;
    setUnfinalizingLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.unfinalizePayrollLine(run.id, employeeId);
      setRun(updated);
      setSuccess(`${name} un-finalized.`);
    } catch (err) {
      console.error(err);
      setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Failed to un-finalize this employee's payroll line.");
    } finally {
      setUnfinalizingLineId(null);
    }
  };

  const handleExcludeLine = async (reason: string | undefined) => {
    if (!run || !excludeTarget) return;
    const { employeeId, name } = excludeTarget;
    setExcludingLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.excludePayrollLine(run.id, employeeId, reason);
      setRun(updated);
      setExcludeTarget(null);
      setSuccess(`${name} excluded from this payroll run. They're listed under Excluded Employees.`);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to exclude this employee.");
    } finally {
      setExcludingLineId(null);
    }
  };

  // TAFSD-383: waive (or re-apply) EOBI / SESSI / income tax for one line, this cycle only.
  const handleToggleWaiver = async (employeeId: number, name: string, key: StatutoryKey, waive: boolean) => {
    if (!run) return;
    setWaiverBusy({ employeeId, key });
    setError(null);
    try {
      const updated = await hrService.setPayrollLineStatutoryWaivers(run.id, employeeId, { [key]: waive });
      setRun(updated);
      setSuccess(
        waive
          ? `${STATUTORY_LABELS[key]} waived for ${name} in this cycle only.`
          : `${STATUTORY_LABELS[key]} is charged for ${name} again in this cycle.`,
      );
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || `Failed to update ${STATUTORY_LABELS[key]} for this employee.`);
    } finally {
      setWaiverBusy(null);
    }
  };

  // TAFSD-436: the same switch for the ticked lines, or every open line when none are ticked.
  const handleBulkWaiver = async (key: StatutoryKey, waive: boolean) => {
    if (!run) return;
    const targets = pickedOpen.length > 0 ? pickedOpen : openIds;
    if (targets.length === 0) return;
    const who =
      pickedOpen.length > 0
        ? `${targets.length} selected employee(s)`
        : `all ${targets.length} unfinalized employee(s)${narrowing ? " shown by the search and filter" : ""}`;
    if (!confirm(`${waive ? "Waive" : "Charge"} ${STATUTORY_LABELS[key]} for ${who} in this cycle only?\n\nProfiles are not changed, and finalized lines are left alone.`)) return;
    setBulkBusy(`${key}:${waive}`);
    setError(null);
    try {
      const updated = await hrService.setPayrollRunStatutoryWaivers(run.id, {
        // No ids means every open line in the run, so a filtered view sends its own.
        employee_ids: pickedOpen.length > 0 || narrowing ? targets : undefined,
        [key]: waive,
      });
      setRun(updated);
      const done = updated.bulk_result?.updated ?? targets.length;
      const skipped = updated.bulk_result?.skipped ?? 0;
      setSuccess(
        `${STATUTORY_LABELS[key]} ${waive ? "waived" : "charged again"} for ${done} employee(s) in this cycle` +
          (skipped > 0 ? ` (${skipped} skipped: finalized, excluded or not yours to change).` : "."),
      );
      setPicked(new Set());
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || `Failed to update ${STATUTORY_LABELS[key]} for these employees.`);
    } finally {
      setBulkBusy(null);
    }
  };

  const togglePicked = (employeeId: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });

  const handleToggleFullPay = async (employeeId: number, name: string, enable: boolean) => {
    if (!run) return;
    if (
      enable &&
      !confirm(
        `Pay ${name} their full salary for this cycle?\n\nAbsence, half-day, late, break and sandwich deductions will not be counted. EOBI/income tax and any loan or deposit installments still apply.`,
      )
    ) {
      return;
    }
    setFullPayLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.setPayrollLineFullPay(run.id, employeeId, enable);
      setRun(updated);
      setSuccess(enable ? `${name} will be paid their full salary.` : `${name} is back on normal attendance-based pay.`);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to update full-salary setting.");
    } finally {
      setFullPayLineId(null);
    }
  };

  const handleIncludeLine = async (employeeId: number) => {
    if (!run) return;
    setIncludingLineId(employeeId);
    setError(null);
    try {
      const updated = await hrService.includePayrollLine(run.id, employeeId);
      setRun(updated);
      setSuccess("Employee re-included on this payroll run.");
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to re-include this employee.");
    } finally {
      setIncludingLineId(null);
    }
  };

  const handleDisburseAll = async () => {
    if (!run) return;
    const parts = [
      undisbursedCount > 0 ? `${undisbursedCount} undisbursed employee line(s)` : null,
      adjustmentDueLines > 0 ? `the adjustments still to pay on ${adjustmentDueLines} paid line(s)` : null,
    ].filter(Boolean);
    if (!confirm(`Mark ${parts.join(" and ")} as paid?`)) return;
    setDisbursingAll(true);
    setError(null);
    try {
      const updated = await hrService.disbursePayrollRunAll(run.id);
      setRun(updated);
      setSuccess("All undisbursed lines marked as disbursed.");
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to disburse payroll run.");
    } finally {
      setDisbursingAll(false);
    }
  };

  const handleSettled = (updatedLine: PayrollRunLine) => {
    setSuccess(`${updatedLine.employee_profiles?.full_name ?? "Employee"} settled — payslip generated.`);
    // Merge the single updated line in place rather than refetching the
    // whole run — a full refetch would flip initialLoading and unmount the
    // still-open settle modal underneath the user.
    setRun((prev) =>
      prev
        ? {
            ...prev,
            payroll_run_lines: prev.payroll_run_lines?.map((l) =>
              l.id === updatedLine.id ? { ...updatedLine, adjustments: l.adjustments } : l,
            ),
          }
        : prev,
    );
    // TAFSD-726: settling also pays the line's adjustments; refresh quietly
    // (no loading state, so the open modal stays mounted).
    hrService.getPayrollRun(id).then(setRun).catch(() => undefined);
  };

  const handleFlagsDecided = (updated: PayrollRun) => {
    setRun(updated);
  };

  const handleDelete = async () => {
    if (!run) return;
    const confirmMsg = run.is_test
      ? "Delete this test payroll run? This cannot be undone — you can generate a fresh one afterwards."
      : "Delete this draft payroll run? This cannot be undone.";
    if (!confirm(confirmMsg)) return;
    setDeleting(true);
    setError(null);
    try {
      await hrService.deletePayrollRun(run.id);
      router.push("/hr/payroll");
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to delete payroll run.");
      setDeleting(false);
    }
  };

  const handleExport = async () => {
    if (!run) return;
    setExporting(true);
    setError(null);
    try {
      await hrService.exportPayrollRun(run.id);
    } catch (err: any) {
      console.error(err);
      setError("Failed to export payroll run.");
    } finally {
      setExporting(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="max-w-[1800px] mx-auto flex flex-col items-center justify-center py-32 space-y-4">
        <Loader2 className="h-10 w-10 text-primary animate-spin" />
        <p className="text-zinc-500 dark:text-zinc-400 text-sm">Loading payroll run…</p>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="max-w-[1800px] mx-auto text-center py-32">
        <p className="text-zinc-500">{error || "Payroll run not found."}</p>
        <button onClick={() => router.push("/hr/payroll")} className="mt-4 text-primary font-semibold text-sm">← Back to Payroll</button>
      </div>
    );
  }

  // run.status is a derived rollup: FINALIZED only once every employee line
  // is finalized/settled (no one left pending). It's no longer a manually-set
  // switch — see recomputeRunStatus on the backend.
  const cycleComplete = run.status === "FINALIZED";

  return (
    <div className="space-y-6 max-w-[1800px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <button
            onClick={() => router.push("/hr/payroll")}
            className="inline-flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300 mb-3"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Payroll
          </button>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-primary/10 rounded-2xl">
              <Wallet className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
                <Calendar className="h-5 w-5 text-zinc-400" />
                {formatPeriod(run.period_start, run.period_end)}
              </h1>
              <RunNameEditor
                run={run}
                canRename={access.can("generate")}
                onRenamed={(updated) => {
                  setRun(updated);
                  setSuccess(updated.group_name ? `Run renamed to "${updated.group_name}".` : "This is now the campus's unnamed run.");
                }}
                onError={setError}
              />
              <div className="flex items-center gap-2 mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                <Building2 className="h-3.5 w-3.5" />
                {run.campuses?.campus_name ?? `Campus #${run.campus_id}`}
                {run.is_test && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ml-2 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400">
                    <FlaskConical className="h-3 w-3" /> Test
                  </span>
                )}
                {run.kind === "CUSTOM" && (
                  <span
                    title="Custom run: picked employees over their own dates, paid for the days in the range (a whole month or 26th–25th cycle pays the full month)"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ml-2 bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400"
                  >
                    <CalendarRange className="h-3 w-3" /> Custom dates
                  </span>
                )}
                {run.is_test ? (
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ml-2 ${
                      cycleComplete
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
                        : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
                    }`}
                  >
                    {cycleComplete ? "Complete" : "Incomplete"}
                  </span>
                ) : (
                  <span className="ml-2">
                    <PaymentStatusBadge counts={payment.counts} />
                  </span>
                )}
                {!run.is_test && (
                  <span
                    title={
                      run.released_to_staff_at
                        ? `Released${run.released_by ? ` by ${run.released_by}` : ""} on ${new Date(run.released_to_staff_at).toLocaleString()}`
                        : "Employees can't see this run in the staff app until it's released"
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ml-2 ${
                      run.released_to_staff_at
                        ? "bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400"
                        : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                    }`}
                  >
                    {run.released_to_staff_at ? <Smartphone className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    {run.released_to_staff_at ? "In staff app" : "Not in staff app"}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {access.can("export") && (
            <button
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all disabled:opacity-50"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Excel
            </button>
          )}
          {access.can("delete") && (lockedCount === 0 || run.is_test) && (
            <button
              onClick={handleDelete}
              disabled={deleting}
              title={lockedCount > 0 && run.is_test ? "Test runs can be deleted even after finalizing" : undefined}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-rose-200 dark:border-rose-900/30 text-rose-600 text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-all disabled:opacity-50"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete
            </button>
          )}
          {access.can("line_manage") && (
            <button
              onClick={handleRegenerateAll}
              disabled={regeneratingAll || pendingCount === 0}
              title={pendingCount === 0 ? "Every employee is already finalized — nothing pending to regenerate" : undefined}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {regeneratingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Regen All
            </button>
          )}
          {access.can("finalize") && pendingCount > 0 && (
            <button
              onClick={handleFinalizeAll}
              disabled={finalizingAll}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {finalizingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Finalize All
            </button>
          )}
          {access.can("unfinalize") && undisbursedCount > 0 && (
            <button
              onClick={handleUnfinalizeAll}
              disabled={unfinalizingAll}
              title="Put finalized, unpaid employees back to pending so the run can be edited or deleted"
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-amber-300 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-sm font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/20 transition-all disabled:opacity-50"
            >
              {unfinalizingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Un-finalize All
            </button>
          )}
          {access.can("finalize") && !run.is_test && (run.released_to_staff_at || lockedCount > 0) && (
            <button
              onClick={() => handleRelease(!run.released_to_staff_at)}
              disabled={releasing}
              title={
                run.released_to_staff_at
                  ? "Hide this run from the staff app"
                  : "Show this run in the staff app. Finalizing alone doesn't."
              }
              className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 ${
                run.released_to_staff_at
                  ? "border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  : "bg-sky-600 text-white hover:bg-sky-700"
              }`}
            >
              {releasing ? <Loader2 className="h-4 w-4 animate-spin" /> : run.released_to_staff_at ? <EyeOff className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
              {run.released_to_staff_at ? "Hide from staff app" : "Release to staff app"}
            </button>
          )}
          {access.can("disburse") && undisbursedCount + adjustmentDueLines > 0 && (
            <button
              onClick={handleDisburseAll}
              disabled={disbursingAll}
              title={adjustmentDueLines > 0 ? `Includes adjustments still to pay on ${adjustmentDueLines} paid line(s)` : undefined}
              className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-all disabled:opacity-50"
            >
              {disbursingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Disburse All ({undisbursedCount + adjustmentDueLines})
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="flex items-center gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400">
          <AlertCircle className="h-5 w-5 text-rose-500 flex-shrink-0" />
          <p className="flex-1">{error}</p>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0" />
          <p className="flex-1">{success}</p>
        </div>
      )}
      {totalUnresolved > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 text-amber-800 rounded-2xl p-4 text-sm dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0" />
          <p className="flex-1">
            <strong>{totalUnresolved}</strong> working day(s) across employees have no attendance record at all — neither present nor explicitly absent.
            Resolve them in the Staff Attendance register, then regenerate that employee's line (or use Regen All) before finalizing them.
          </p>
        </div>
      )}

      {/* TAFSD-445: someone without the working Saturdays their segment works is paid as if those were days off. */}
      {run.kind !== "CUSTOM" && !run.is_test && (
        <SaturdayGapsPanel
          month={run.period_end.slice(0, 7)}
          campusId={String(run.campus_id)}
          canWrite={saturdayAccess.can("manage")}
          title="Staff missing working Saturdays this cycle"
          defaultOpen={false}
          onAdded={() => setSuccess("Working Saturdays added. Regenerate those employees' lines (or Regen All) so payroll counts them.")}
        />
      )}

      <FlagReviewPanel
        run={run}
        lines={lines}
        onDecided={handleFlagsDecided}
        onOpenDay={(line, date) => { setSelectedLine(line); setSelectedDate(date); }}
      />

      {run.payroll_run_exclusions && run.payroll_run_exclusions.length > 0 && (
        <ExcludedEmployeesPanel
          exclusions={run.payroll_run_exclusions}
          includingId={includingLineId}
          onInclude={handleIncludeLine}
          canInclude={access.can("line_manage")}
        />
      )}

      {/* Summary cards */}
      <div className={`grid grid-cols-2 gap-3 ${run.is_test ? "sm:grid-cols-4" : "sm:grid-cols-3 xl:grid-cols-6"}`}>
        <SummaryCard label="Employees" value={String(lines.length)} />
        <SummaryCard label="Total Gross" value={formatPkr(totalGross)} />
        <SummaryCard label="Total Deductions" value={formatPkr(totalDeductions)} accent={totalDeductions > 0 ? "rose" : undefined} />
        <SummaryCard label="Total Net Pay" value={formatPkr(totalNet)} />
        {/* TAFSD-720: paid out so far, and what's still owed */}
        {!run.is_test && (
          <>
            <SummaryCard
              label="Paid"
              value={formatPkr(payment.paidOut)}
              accent={payment.paidOut > 0 ? "emerald" : undefined}
              sub={
                partlyPaidCount > 0
                  ? `${payment.counts.paid} paid in full, ${partlyPaidCount} partly paid`
                  : Math.abs(payment.paidOut - payment.paidNet) >= 0.01
                    ? `incl. ${formatPkr(payment.paidOut - payment.paidNet)} overtime / bonus / adjustments`
                    : `${payment.counts.paid} of ${lines.length} employees`
              }
              title="What has been paid out on settled lines, including any overtime or bonus added at settlement"
            />
            <SummaryCard
              label="Balance"
              value={formatPkr(payment.balance)}
              accent={payment.balance > 0 ? "amber" : "emerald"}
              sub={
                partlyPaidOwed > 0
                  ? `incl. ${formatPkr(partlyPaidOwed)} owed on ${partlyPaidCount} partly paid`
                  : adjustmentsDueTotal !== 0
                    ? `incl. ${formatPkr(adjustmentsDueTotal)} adjustments`
                    : `${lines.length - payment.counts.paid} employee${lines.length - payment.counts.paid === 1 ? "" : "s"} not paid yet`
              }
              title="Net pay of every employee not paid yet, finalized or not, plus adjustments still to pay and the balance on salaries paid in part"
            />
          </>
        )}
      </div>

      {/* TAFSD-720: who has been paid and who is still waiting */}
      {!run.is_test && lines.length > 0 && (
        <div className="bg-white dark:bg-zinc-900/30 border border-zinc-100 dark:border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Payments</p>
            <PaymentStatusBadge counts={payment.counts} />
          </div>
          <PaymentBar counts={payment.counts} showCounts={false} />
          {(adjustmentDueLines > 0 || carriedCount > 0 || partlyPaidCount > 0) && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {partlyPaidCount > 0 && (
                <span className="text-orange-700 dark:text-orange-400 font-semibold">
                  {partlyPaidCount} employee{partlyPaidCount === 1 ? " was" : "s were"} paid in part, {formatPkr(partlyPaidOwed)} still owed.
                  Disburse All does not pay it: record the rest as a salary transaction.{" "}
                </span>
              )}
              {adjustmentDueLines > 0 && (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  {adjustmentDueLines} paid employee{adjustmentDueLines === 1 ? " has" : "s have"} an adjustment still to pay.{" "}
                </span>
              )}
              {carriedCount > 0 && (
                <span>
                  {carriedCount} adjustment{carriedCount === 1 ? "" : "s"} carried to next month&apos;s payroll.
                </span>
              )}
            </p>
          )}
          <div className={`grid grid-cols-1 gap-3 ${partlyPaidCount > 0 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <PaymentStat
              dot="bg-emerald-500"
              label="Paid"
              count={payment.counts.paid}
              of={lines.length}
              amount={payment.paidOut}
              amountLabel="paid"
            />
            {partlyPaidCount > 0 && (
              <PaymentStat
                dot="bg-orange-400"
                label="Partly paid"
                count={partlyPaidCount}
                of={lines.length}
                amount={partlyPaidOwed}
                amountLabel="still owed"
                hint="Record the rest on each line's payment"
              />
            )}
            <PaymentStat
              dot="bg-sky-400"
              label="Finalized, to pay"
              count={payment.counts.finalized - payment.counts.paid - partlyPaidCount}
              of={lines.length}
              amount={payment.toPayNet}
              hint="Settle Payment on each line, or Disburse All"
            />
            <PaymentStat
              dot="bg-amber-400"
              label="Not finalized"
              count={lines.length - payment.counts.finalized}
              of={lines.length}
              amount={payment.pendingNet}
              hint="Finalize before paying"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* Tab switcher */}
        <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-2xl w-fit">
          <button
            onClick={() => setTab("lines")}
            className={`flex items-center gap-1.5 h-8 px-4 rounded-xl text-sm font-semibold transition-all ${
              tab === "lines"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700"
            }`}
          >
            <List className="h-3.5 w-3.5" /> Employee Lines
          </button>
          <button
            onClick={() => setTab("matrix")}
            className={`flex items-center gap-1.5 h-8 px-4 rounded-xl text-sm font-semibold transition-all ${
              tab === "matrix"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Punch Card Matrix
          </button>
        </div>

        {/* TAFSD-738: employee search; TAFSD-723: payment filter */}
        <div className="flex flex-wrap items-end gap-3">
          {narrowing && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 pb-3">
              {stillTyping && searchActive ? "Searching…" : `Showing ${visibleLines.length} of ${lines.length}`}
            </p>
          )}
          <div className="w-[300px]">
            <label htmlFor="payroll-line-search" className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
              Search employees on this run
            </label>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                id="payroll-line-search"
                type="text"
                placeholder="Name, code, CNIC or device PIN"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-11 pl-10 pr-9 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="w-[260px]">
            <FilterDropdown<PaymentState>
              label="Payment"
              icon={Wallet}
              value={paymentFilter}
              options={paymentOptions}
              placeholder="All employees"
              onToggle={(v) => setPaymentFilter(toggleId(paymentFilter, v))}
              onClear={() => setPaymentFilter([])}
              onSetValue={setPaymentFilter}
            />
          </div>
          {narrowing && (
            <button
              type="button"
              onClick={clearAll}
              className="h-11 px-4 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-xl transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {narrowing && visibleLines.length === 0 && (
        <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center text-sm text-zinc-500">
          {stillTyping && searchActive ? (
            "Searching this run…"
          ) : (
            <>
              {searchActive && filtering
                ? `No employees on this run match "${query.trim()}" with this payment filter.`
                : searchActive
                  ? `No employees on this run match "${query.trim()}".`
                  : "No employees on this run match the payment filter."}{" "}
              <button type="button" onClick={clearAll} className="font-semibold text-primary hover:underline">
                Clear filters
              </button>
            </>
          )}
        </div>
      )}

      {tab === "matrix" && run && (
        <PayrollMatrixView
          periodStart={run.period_start}
          periodEnd={run.period_end}
          lines={visibleLines}
          onOpenLine={(line, date) => {
            setSelectedLine(line as PayrollRunLine);
            setSelectedDate(date);
          }}
        />
      )}

      {/* Employee lines table */}
      {tab === "lines" && (
        <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          {/* TAFSD-470: same bulk action as before, shown with counts and the current state. */}
          <StatutoryBulkPanel
            targets={visibleLines.filter((l) => (pickedOpen.length > 0 ? pickedOpen : openIds).includes(l.employee_id))}
            selectedCount={pickedOpen.length}
            canAct={canBulkWaive && openIds.length > 0}
            busy={bulkBusy}
            onBulk={handleBulkWaiver}
            onClearSelection={() => setPicked(new Set())}
          />
          {/* TAFSD-716: the table scrolls on its own, so the header row and the
              Employee column (with its checkbox) stay put while scrolling. */}
          <div className="overflow-auto max-h-[calc(100vh-8rem)]">
            <table className="min-w-full text-left border-separate border-spacing-0 [&_th]:sticky [&_th]:top-0 [&_th]:z-20 [&_th]:bg-zinc-50 dark:[&_th]:bg-zinc-900 [&_th]:border-b [&_th]:border-zinc-200 dark:[&_th]:border-zinc-800 [&>tbody>tr>td]:border-b [&>tbody>tr>td]:border-zinc-100 dark:[&>tbody>tr>td]:border-zinc-800">
              <thead>
                <tr>
                  {canBulkWaive && (
                    <th className={STICKY_SELECT} style={CORNER_Z}>
                      <input
                        type="checkbox"
                        aria-label="Select every unfinalized employee"
                        checked={allOpenPicked}
                        disabled={openIds.length === 0}
                        onChange={() => setPicked(allOpenPicked ? new Set() : new Set(openIds))}
                      />
                    </th>
                  )}
                  <th className={`${canBulkWaive ? STICKY_EMPLOYEE_AFTER_SELECT : STICKY_EMPLOYEE} px-5 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest`} style={CORNER_Z}>Employee</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-center">Present</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-center">Absent / Unpaid</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-center">Unresolved</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-center">Late (min)</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-center">Break (min)</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-right">Daily Rate</th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-right">Total Pay</th>
                  <th
                    className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest text-center whitespace-nowrap"
                    title="EOBI, SESSI and income tax for this cycle. Click one to waive it for that employee in this cycle only."
                  >
                    Statutory · this cycle
                  </th>
                  <th className="px-4 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest whitespace-nowrap text-right">Deductions</th>
                  <th className="px-5 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest text-right whitespace-nowrap">Net Pay</th>
                  <th className="px-5 py-3 text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.map((line) => (
                  <PayrollLineRow
                    key={line.id}
                    line={line}
                    access={access}
                    regenerating={regeneratingLineId === line.employee_id}
                    finalizing={finalizingLineId === line.employee_id}
                    excluding={excludingLineId === line.employee_id}
                    togglingFullPay={fullPayLineId === line.employee_id}
                    onToggleFullPay={() => handleToggleFullPay(line.employee_id, line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`, !line.full_pay_override)}
                    onSettle={() => setSettlingLine(line)}
                    onAdjust={!run?.is_test && (access.can("adjust") || (line.adjustments?.length ?? 0) > 0) ? () => setAdjustingEmployeeId(line.employee_id) : undefined}
                    onRegenerate={() => handleRegenerateLine(line.employee_id)}
                    onUnfinalizeAndRegenerate={() => handleUnfinalizeAndRegenerate(line.employee_id, line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`)}
                    onFinalize={() => handleFinalizeLine(line.employee_id)}
                    onUnfinalize={() => handleUnfinalizeLine(line.employee_id, line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`)}
                    unfinalizing={unfinalizingLineId === line.employee_id}
                    onExclude={() =>
                      setExcludeTarget({
                        employeeId: line.employee_id,
                        name: line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`,
                        code: line.employee_profiles?.employee_code ?? null,
                      })
                    }
                    waivers={
                      <StatutoryWaiverToggles
                        line={line}
                        editable={access.can("line_manage") && line.line_status === "PENDING" && !run?.is_test}
                        lockedReason={
                          run?.is_test
                            ? "Test runs don't support per-employee changes."
                            : line.line_status !== "PENDING"
                              ? "This line is finalized, so its statutory deductions are locked."
                              : "You don't have permission to change payroll lines."
                        }
                        busyKey={waiverBusy?.employeeId === line.employee_id ? waiverBusy.key : null}
                        onToggle={(key, waive) =>
                          handleToggleWaiver(line.employee_id, line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`, key, waive)
                        }
                      />
                    }
                    onClick={() => { setSelectedLine(line); setSelectedDate(undefined); }}
                    stickyEmployee={canBulkWaive ? STICKY_EMPLOYEE_AFTER_SELECT : STICKY_EMPLOYEE}
                    select={
                      canBulkWaive ? (
                        <td className={`${STICKY_SELECT} ${stickyCellBg(line)}`} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${line.employee_profiles?.full_name ?? `employee #${line.employee_id}`}`}
                            checked={picked.has(line.employee_id)}
                            disabled={line.line_status !== "PENDING"}
                            title={line.line_status !== "PENDING" ? "Finalized lines can't be changed" : undefined}
                            onChange={() => togglePicked(line.employee_id)}
                          />
                        </td>
                      ) : null
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedLine && run && (
        <PayrollLineDetailModal
          campusId={run.campus_id}
          isFinal={isLineFinal(selectedLine)}
          line={selectedLine}
          initialDate={selectedDate}
          onClose={() => { setSelectedLine(null); setSelectedDate(undefined); }}
          regenerate={
            access.can("line_manage")
              ? {
                  runId: run.id,
                  onRegenerated: (updated) => {
                    setRun(updated);
                    const refreshedLine = updated.payroll_run_lines?.find(
                      (l) => l.employee_id === selectedLine.employee_id,
                    );
                    if (refreshedLine) setSelectedLine(refreshedLine);
                    setSuccess("Regenerated this employee's line with the latest attendance data.");
                  },
                }
              : undefined
          }
        />
      )}

      {excludeTarget && run && (
        <ExcludeEmployeeModal
          name={excludeTarget.name}
          code={excludeTarget.code}
          periodLabel={formatPeriod(run.period_start, run.period_end)}
          submitting={excludingLineId === excludeTarget.employeeId}
          onCancel={() => setExcludeTarget(null)}
          onConfirm={handleExcludeLine}
        />
      )}

      {adjustingEmployeeId !== null && run && (() => {
        const adjLine = lines.find((l) => l.employee_id === adjustingEmployeeId);
        if (!adjLine) return null;
        return (
          <LineAdjustmentsModal
            run={run}
            line={adjLine}
            canAdjust={access.can("adjust")}
            canPay={access.can("disburse")}
            isSuperAdmin={access.isSuperAdmin}
            onChanged={(updated, message) => {
              setRun(updated);
              setSuccess(message);
            }}
            onChangeNpd={() => setNpdEmployeeId(adjLine.employee_id)}
            onClose={() => setAdjustingEmployeeId(null)}
          />
        );
      })()}

      {npdEmployeeId !== null && run && (() => {
        const npdLine = lines.find((l) => l.employee_id === npdEmployeeId);
        return (
          <ChangeNpdModal
            employeeId={npdEmployeeId}
            employeeName={npdLine?.employee_profiles?.full_name ?? `Employee #${npdEmployeeId}`}
            runId={run.id}
            onDone={(updated, message) => {
              if (updated) setRun(updated);
              setSuccess(message);
              setNpdEmployeeId(null);
            }}
            onClose={() => setNpdEmployeeId(null)}
          />
        );
      })()}

      {settlingLine && run && (
        <SettlePaymentModal
          runId={run.id}
          line={settlingLine}
          canEdit={access.can("line_manage")}
          canUndo={access.isSuperAdmin}
          onPaymentsChanged={() => {
            hrService.getPayrollRun(run.id).then(setRun).catch(() => undefined);
          }}
          onClose={() => setSettlingLine(null)}
          onSettled={handleSettled}
          onUndone={(updated) => {
            setSuccess(
              `Payment undone. ${settlingLine.employee_profiles?.full_name ?? "The employee"} is back on the to-pay list.`,
            );
            setSettlingLine(null);
            setRun(updated);
          }}
        />
      )}
    </div>
  );
}

function PayrollLineRow({
  line,
  onClick,
  onSettle,
  onAdjust,
  onRegenerate,
  onUnfinalizeAndRegenerate,
  onFinalize,
  onUnfinalize,
  onExclude,
  onToggleFullPay,
  regenerating,
  finalizing,
  unfinalizing,
  excluding,
  togglingFullPay,
  access,
  waivers,
  select,
  stickyEmployee,
}: {
  line: PayrollRunLine;
  onClick: () => void;
  onSettle: () => void;
  /** TAFSD-726: opens the line's adjustments; absent when there's nothing to show or do. */
  onAdjust?: () => void;
  onRegenerate: () => void;
  onUnfinalizeAndRegenerate: () => void;
  onFinalize: () => void;
  onUnfinalize: () => void;
  unfinalizing: boolean;
  onExclude: () => void;
  onToggleFullPay: () => void;
  regenerating: boolean;
  finalizing: boolean;
  excluding: boolean;
  togglingFullPay: boolean;
  access: ReturnType<typeof usePayrollAccess>;
  waivers: React.ReactNode;
  /** TAFSD-436: the bulk-select checkbox cell, or null when bulk changes aren't allowed. */
  select?: React.ReactNode;
  /** TAFSD-716: classes that pin the Employee cell to the left edge. */
  stickyEmployee: string;
}) {
  const emp = line.employee_profiles;
  const name = emp?.full_name ?? `Employee #${line.employee_id}`;
  const hasIssue = line.unresolved_days > 0;
  const pendingFlagCount = line.payroll_flags?.filter((f) => f.status === "PENDING").length ?? 0;

  return (
    <tr
      onClick={onClick}
      className={`group cursor-pointer transition-colors ${hasIssue ? "bg-amber-50 dark:bg-amber-950/10" : "hover:bg-zinc-50 dark:hover:bg-zinc-900/40"}`}
    >
      {select}
      <td className={`${stickyEmployee} ${stickyCellBg(line)} px-5 py-3 min-w-[240px] max-w-[300px]`}>
        <div className="flex items-center gap-3 min-w-0">
          {emp?.photo_url ? (
            <img src={emp.photo_url.replace(/([^:])\/\//g, "$1/")} alt={name} className="h-8 w-8 rounded-lg object-cover bg-zinc-100 flex-shrink-0" />
          ) : (
            <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-xs font-bold flex-shrink-0">
              {initials(name)}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white leading-tight truncate" title={name}>{name}</p>
            <p className="text-[11px] text-zinc-400 font-mono">{emp?.employee_code ?? "—"}</p>
            <AttendanceTagBadges line={line} className="mt-1" />
            {line.full_pay_override && (
              <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-tight">
                Full salary
              </span>
            )}
            {line.always_full_pay && !line.full_pay_override && (
              <span
                title="Always full pay is on in this employee's profile: no attendance deductions in any cycle."
                className="inline-block mt-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-tight"
              >
                Always full pay
              </span>
            )}
            {/* TAFSD-476: the tenure badges above say Joined / Left / Rejoined. This only shows if the line came without tenure. */}
            {!line.tenure && Number(line.after_leaving_deduction ?? 0) > 0 && (
              <span className="inline-block mt-1 ml-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 text-[10px] font-bold uppercase tracking-tight">
                Not on staff part of cycle
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-center text-sm text-zinc-600 dark:text-zinc-300">{line.present_days}/{line.scheduled_working_days}</td>
      <td className="px-4 py-3 text-center text-sm">
        {(line.absent_days + (line.unpaid_leave_days ?? 0)) > 0 ? (
          <span className="font-semibold text-rose-600 whitespace-nowrap">
            {line.absent_days + (line.unpaid_leave_days ?? 0)}
            {(line.unpaid_leave_days ?? 0) > 0 && (
              <span className="text-[10px] font-normal text-zinc-400 ml-1">
                ({line.unpaid_leave_days} unpaid)
              </span>
            )}
          </span>
        ) : (
          <span className="text-zinc-300 dark:text-zinc-600">0</span>
        )}
      </td>
      <td className="px-4 py-3 text-center text-sm">
        {hasIssue ? (
          <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
            <AlertTriangle className="h-3 w-3" /> {line.unresolved_days}
          </span>
        ) : (
          <span className="text-zinc-300 dark:text-zinc-600">0</span>
        )}
      </td>
      <td className="px-4 py-3 text-center text-sm">
        {line.total_late_minutes > 0 ? <span className="font-semibold text-amber-600">{line.total_late_minutes}</span> : <span className="text-zinc-300 dark:text-zinc-600">0</span>}
      </td>
      <td className="px-4 py-3 text-center text-sm text-zinc-600 dark:text-zinc-300">{line.total_break_minutes}</td>
      <td
        className="whitespace-nowrap px-4 py-3 text-right text-sm font-mono text-zinc-600 dark:text-zinc-300"
        title={`Monthly pay ÷ ${line.total_calendar_days} calendar days in the period (weekends/holidays included). A custom range shorter than a pay month uses the days in its starting month instead.`}
      >
        {formatPkr(line.daily_rate)}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-mono text-zinc-600 dark:text-zinc-300">{formatPkr(line.monthly_pay)}</td>
      <td className="px-4 py-3">{waivers}</td>
      <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-mono text-rose-600">
        {Number(line.total_deductions) > 0 ? `-${formatPkr(line.total_deductions)}` : formatPkr(0)}
      </td>
      <td className="whitespace-nowrap px-5 py-3 text-right text-sm font-bold text-zinc-900 dark:text-white">
        {formatPkr(line.net_pay)}
        {(() => {
          const due = adjustmentsDue(line);
          const paidAdj = adjustmentsPaid(line);
          if (due === 0 && paidAdj === 0) return null;
          const total = due + paidAdj;
          return (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAdjust?.();
              }}
              title={due !== 0 ? `${formatPkr(due)} still to ${due < 0 ? "recover" : "pay"}` : "Adjustments paid"}
              className={`block ml-auto mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                due !== 0
                  ? "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
              }`}
            >
              adj {total < 0 ? "−" : "+"}
              {formatPkr(Math.abs(total))}
            </button>
          );
        })()}
      </td>
      <td className="px-5 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-3">
        {onAdjust && (
          <button
            onClick={onAdjust}
            title="Adjustments: pay or recover a difference, this payroll or next. Change NPD."
            className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-primary hover:underline"
          >
            <PlusCircle className="h-3.5 w-3.5" /> Adjust
          </button>
        )}
        {line.line_status === "SETTLED" ? (
          <div className="flex items-center justify-end gap-2">
            {line.payroll_settlements?.payslip_pdf_url && (
              <a
                href={line.payroll_settlements.payslip_pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                title="View payslip"
                className="text-zinc-400 hover:text-primary"
              >
                <FileText className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              onClick={onSettle}
              title="Salary paid on this date"
              className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 hover:opacity-80"
            >
              {new Date(line.disbursed_at!).toLocaleDateString()}
            </button>
            {/* TAFSD-814: paid in part, a balance still owed. */}
            {line.salary_payments?.partly_paid && (
              <button
                onClick={onSettle}
                title={`Partly paid: ${formatPkr(line.salary_payments.total_paid)} of ${formatPkr(line.salary_payments.due)} in ${line.salary_payments.count} transaction${line.salary_payments.count === 1 ? "" : "s"}`}
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400 hover:opacity-80"
              >
                partly paid · {formatPkr(line.salary_payments.balance)} owed
              </button>
            )}
            {/* TAFSD-747: adjustments paid on their own, after the salary, each on its own date. */}
            {adjustmentPaidDates(line).map((d) => (
              <button
                key={d.date}
                onClick={onAdjust}
                title={`Adjustments paid on ${d.date}: ${d.items.join(", ")}`}
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400 hover:opacity-80"
              >
                adj {d.date}
              </button>
            ))}
            {adjustmentsDue(line) !== 0 && (
              <button
                onClick={onAdjust}
                title="Adjustments on this line are still to be paid"
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 hover:opacity-80"
              >
                adj due
              </button>
            )}
          </div>
        ) : line.line_status === "FINALIZED" ? (
          <div className="flex items-center justify-end gap-3">
            {access.can("unfinalize") && (
              <button
                onClick={onUnfinalize}
                disabled={unfinalizing}
                title="Back to pending: reverses this cycle's loan / security deposit installment"
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50"
              >
                {unfinalizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LockOpen className="h-3.5 w-3.5" />} Un-finalize
              </button>
            )}
            {access.can("unfinalize") && access.can("line_manage") && (
              <button
                onClick={onUnfinalizeAndRegenerate}
                disabled={regenerating || unfinalizing}
                title="Un-finalize this employee and recompute their line from current attendance"
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-primary hover:underline disabled:opacity-50"
              >
                {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Regenerate
              </button>
            )}
            {access.can("line_manage") && (
              <button
                onClick={onSettle}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <HandCoins className="h-3.5 w-3.5" /> Settle Payment
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            {access.can("line_manage") && (
              <button
                onClick={onRegenerate}
                disabled={regenerating}
                title="Recompute this employee's line from current attendance"
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-primary hover:underline disabled:opacity-50"
              >
                {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Regenerate
              </button>
            )}
            {access.can("finalize") && (
              <button
                onClick={onFinalize}
                disabled={finalizing || hasIssue || pendingFlagCount > 0}
                title={
                  hasIssue
                    ? `Resolve ${line.unresolved_days} unresolved attendance day(s) first`
                    : pendingFlagCount > 0
                      ? `Decide ${pendingFlagCount} pending flag(s) first`
                      : undefined
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline disabled:text-zinc-400"
              >
                {finalizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />} Finalize
              </button>
            )}
            {access.can("line_manage") && (
              <button
                onClick={onToggleFullPay}
                disabled={togglingFullPay}
                title={
                  line.full_pay_override
                    ? "Paying full salary — click to go back to attendance-based deductions"
                    : "Pay this employee their full salary (skip attendance deductions)"
                }
                className={`inline-flex items-center disabled:opacity-50 ${line.full_pay_override ? "text-emerald-600" : "text-zinc-400 hover:text-emerald-600"}`}
              >
                {togglingFullPay ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HandCoins className="h-3.5 w-3.5" />}
              </button>
            )}
            {access.can("line_manage") && (
              <button
                onClick={onExclude}
                disabled={excluding}
                title="Leave this employee out of this payroll cycle (e.g. attendance wasn't tracked, or they're paid on a custom run)"
                className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
              >
                {excluding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserMinus className="h-3.5 w-3.5" />} Exclude
              </button>
            )}
          </div>
        )}
        </div>
      </td>
    </tr>
  );
}
