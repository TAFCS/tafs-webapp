"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle, AlertTriangle, CheckCircle2, Download, EyeOff, FileText, HandCoins, Loader2, Lock, LockOpen,
  PlusCircle, RefreshCw, Search, Smartphone, Trash2, UserMinus, Wallet,
} from "lucide-react";
import { hrService, PayrollRun, PayrollRunLine } from "@/lib/hr.service";
import { StatutoryKey, StatutoryWaiverToggles, STATUTORY_LABELS } from "../_components/StatutoryWaiverToggles";
import { StatutoryBulkPanel } from "../_components/StatutoryBulkPanel";
import { ExcludeEmployeeModal } from "../_components/ExcludeEmployeeModal";
import { RunNameEditor } from "../_components/RunNameEditor";
import { PaymentBar, PaymentStatusBadge } from "../_components/PaymentProgress";
import { serializeIds, toggleId } from "@/components/filters/filter-params";
import { dayOf, salaryPaidDates } from "@/lib/payroll-paid-dates";
import {
  ActionMenu, Avatar, Banner, Button, Checkbox, cx, EmptyState, FilterChips, FilterPill, FoldPanel, PageHeader, Panel,
  SearchPill, StatCard, Tabs, Tag, type MenuAction,
} from "@/components/ui";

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
    const date = dayOf(at);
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
 * columns sliding under it show through. TAFSD-831: from `lg` the Payment
 * column is pinned to the right the same way.
 */
const STICKY_SELECT = "sm:sticky sm:left-0 z-10 w-10 min-w-[2.5rem] pl-4 pr-1 align-middle";
const STICKY_EMPLOYEE = "sticky left-0 z-10 border-r border-line";
const STICKY_EMPLOYEE_AFTER_SELECT = "sticky left-0 sm:left-10 z-10 border-r border-line";
const STICKY_BG = "bg-canvas group-hover:bg-sunken";
/** The top-left header cells sit above both the sticky header row and the sticky column. */
const CORNER_Z: React.CSSProperties = { zIndex: 30 };
const CRUMB = "HR / Payroll";

// A line stops being regenerate-able the moment it's finalized — SETTLED
// implies FINALIZED (settle can only happen on an already-finalized line).
function isLineFinal(line: PayrollRunLine): boolean {
  return line.line_status !== "PENDING";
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
  const [open, setOpen] = useState(false);
  return (
    <FoldPanel
      icon={UserMinus}
      title="Excluded employees"
      summary={`${exclusions.length} · not computed and not paid this cycle until re-included`}
      open={open}
      onToggle={() => setOpen((o) => !o)}
    >
      <ul className="divide-y divide-line">
        {exclusions.map((ex) => (
          <li key={ex.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ink">{ex.employee_profiles?.full_name ?? `Employee #${ex.employee_id}`}</p>
              <p className="text-[12px] text-ink-3">
                {ex.employee_profiles?.employee_code ?? "—"}
                {` · excluded ${dayOf(ex.excluded_at)}`}
                {ex.reason ? ` · ${ex.reason}` : " · no reason given"}
              </p>
            </div>
            {canInclude && (
              <Button size="sm" onClick={() => onInclude(ex.employee_id)} disabled={includingId === ex.employee_id}>
                {includingId === ex.employee_id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Include
              </Button>
            )}
          </li>
        ))}
      </ul>
    </FoldPanel>
  );
}

export default function PayrollRunDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-ink-3" />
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
        count: lines.filter((l) => paymentStateOf(l) === o.id).length,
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
      setSuccess(`${name} excluded from this payroll run. They're listed under Excluded employees.`);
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
    const who = updatedLine.employee_profiles?.full_name ?? "Employee";
    const parts = updatedLine.salary_payments;
    setSuccess(
      parts?.partly_paid
        ? `${who}: ${formatPkr(parts.total_paid)} paid, ${formatPkr(parts.balance)} left to pay. Payslip generated.`
        : `${who} settled — payslip generated.`,
    );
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
      <div className="mx-auto max-w-[1800px] space-y-6" aria-busy>
        <PageHeader title="Payroll run" eyebrow={CRUMB} subtitle="Loading payroll run…" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[68px] rounded-xl bg-sunken" />)}
        </div>
        <div className="h-96 rounded-xl bg-sunken" />
      </div>
    );
  }

  if (!run) {
    return (
      <div className="mx-auto max-w-[1800px] space-y-6">
        <PageHeader title="Payroll run" eyebrow={CRUMB} />
        <Panel>
          <EmptyState icon={Wallet} title={error || "Payroll run not found."} />
        </Panel>
      </div>
    );
  }

  // run.status is a derived rollup: FINALIZED only once every employee line
  // is finalized/settled (no one left pending). It's no longer a manually-set
  // switch — see recomputeRunStatus on the backend.
  const cycleComplete = run.status === "FINALIZED";

  const canFinalizeAll = access.can("finalize") && pendingCount > 0;
  const toDisburse = undisbursedCount + adjustmentDueLines;
  const canDisburseAll = access.can("disburse") && toDisburse > 0;
  const canRelease = access.can("finalize") && !run.is_test && (!!run.released_to_staff_at || lockedCount > 0);
  // One orange button: the run's next step.
  const next = canFinalizeAll ? "finalize" : canDisburseAll ? "disburse" : "release";

  const runMenu: MenuAction[] = [];
  if (access.can("line_manage")) {
    runMenu.push({
      key: "regen",
      label: "Regenerate all",
      hint: pendingCount === 0 ? "Every employee is already finalized, nothing pending to regenerate" : "Recompute every pending employee from current attendance",
      icon: RefreshCw,
      onSelect: handleRegenerateAll,
      disabled: regeneratingAll || pendingCount === 0,
    });
  }
  if (access.can("unfinalize") && undisbursedCount > 0) {
    runMenu.push({
      key: "unfinalize",
      label: "Un-finalize all",
      hint: "Put finalized, unpaid employees back to pending so the run can be edited or deleted",
      icon: LockOpen,
      onSelect: handleUnfinalizeAll,
      disabled: unfinalizingAll,
    });
  }
  if (canRelease && run.released_to_staff_at) {
    runMenu.push({ key: "hide", label: "Hide from staff app", hint: "Hide this run from the staff app", icon: EyeOff, onSelect: () => handleRelease(false), disabled: releasing });
  }
  if (access.can("delete") && (lockedCount === 0 || run.is_test)) {
    runMenu.push({
      key: "delete",
      label: "Delete run",
      hint: lockedCount > 0 && run.is_test ? "Test runs can be deleted even after finalizing" : undefined,
      icon: Trash2,
      onSelect: handleDelete,
      disabled: deleting,
      tone: "bad",
    });
  }

  const legend: { tone: string; label: string; count: number; amount: string; hint?: string }[] = [
    { tone: "bg-ok", label: "Paid", count: payment.counts.paid, amount: `${formatPkr(payment.paidOut)} paid` },
    ...(partlyPaidCount > 0
      ? [{ tone: "bg-highlight", label: "Partly paid", count: partlyPaidCount, amount: `${formatPkr(partlyPaidOwed)} still owed`, hint: "Record the rest on each line's payment" }]
      : []),
    {
      tone: "bg-brand",
      label: "Finalized, to pay",
      count: payment.counts.finalized - payment.counts.paid - partlyPaidCount,
      amount: `${formatPkr(payment.toPayNet)} net`,
      hint: "Settle payment on each line, or Disburse all",
    },
    { tone: "bg-line-strong", label: "Not finalized", count: lines.length - payment.counts.finalized, amount: `${formatPkr(payment.pendingNet)} net`, hint: "Finalize before paying" },
  ];

  // Two-line labels keep the attendance columns narrow, so the money and the payment stay in view.
  const headTh = "sticky top-0 z-20 h-12 whitespace-nowrap border-b border-line bg-canvas px-2.5 text-left text-[12px] font-medium leading-4 text-ink-3";
  const headNum = "sticky top-0 z-20 h-12 border-b border-line bg-canvas px-2.5 text-right text-[12px] font-medium leading-4 text-ink-3";

  return (
    <div className="mx-auto max-w-[1800px] space-y-6">
      <div className="space-y-2">
      <PageHeader
        eyebrow={CRUMB}
        title={formatPeriod(run.period_start, run.period_end)}
        aside={
          run.is_test ? (
            <Tag tone={cycleComplete ? "ok" : "warn"}>{cycleComplete ? "Complete" : "Incomplete"}</Tag>
          ) : (
            <PaymentStatusBadge counts={payment.counts} />
          )
        }
        actions={
          <>
            {access.can("export") && (
              <Button onClick={handleExport} disabled={exporting}>
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} Excel
              </Button>
            )}
            <ActionMenu label="More actions for this run" text="More" items={runMenu} busy={regeneratingAll || unfinalizingAll || deleting || (releasing && !!run.released_to_staff_at)} />
            {canRelease && !run.released_to_staff_at && (
              <Button
                variant={next === "release" ? "cta" : "secondary"}
                onClick={() => handleRelease(true)}
                disabled={releasing}
                title="Show this run in the staff app. Finalizing alone doesn't."
              >
                {releasing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Smartphone className="h-4 w-4" aria-hidden />} Release to staff app
              </Button>
            )}
            {canDisburseAll && (
              <Button
                variant={next === "disburse" ? "cta" : "secondary"}
                onClick={handleDisburseAll}
                disabled={disbursingAll}
                title={adjustmentDueLines > 0 ? `Includes adjustments still to pay on ${adjustmentDueLines} paid line(s)` : undefined}
              >
                {disbursingAll ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />} Disburse all ({toDisburse})
              </Button>
            )}
            {canFinalizeAll && (
              <Button variant="cta" onClick={handleFinalizeAll} disabled={finalizingAll}>
                {finalizingAll ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />} Finalize all
              </Button>
            )}
          </>
        }
      />

      {/* Where the run is and what kind it is, in one line. */}
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1.5 text-[14px] text-ink-2">
        <span>{run.campuses?.campus_name ?? `Campus #${run.campus_id}`}</span>
        <RunNameEditor
          run={run}
          canRename={access.can("generate")}
          onRenamed={(updated) => {
            setRun(updated);
            setSuccess(updated.group_name ? `Run renamed to "${updated.group_name}".` : "This is now the campus's unnamed run.");
          }}
          onError={setError}
        />
        {run.is_test && <Tag tone="highlight">Test</Tag>}
        {run.kind === "CUSTOM" && (
          <Tag tone="brand" title="Custom run: picked employees over their own dates, paid for the days in the range (a whole month or 26th–25th cycle pays the full month)">
            Custom dates
          </Tag>
        )}
        {!run.is_test && (
          <Tag
            tone={run.released_to_staff_at ? "brand" : "neutral"}
            title={
              run.released_to_staff_at
                ? `Released${run.released_by ? ` by ${run.released_by}` : ""} on ${new Date(run.released_to_staff_at).toLocaleString()}`
                : "Employees can't see this run in the staff app until it's released"
            }
          >
            {run.released_to_staff_at ? "In staff app" : "Not in staff app"}
          </Tag>
        )}
      </div>
      </div>

      {error && <Banner tone="bad" icon={AlertCircle}>{error}</Banner>}
      {success && <Banner tone="ok" icon={CheckCircle2}>{success}</Banner>}

      {/* What is paid, what is left, and out of how much. */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {!run.is_test && (
            <>
              <StatCard
                label="Balance"
                tone={payment.balance > 0 ? "peach" : "green"}
                value={formatPkr(payment.balance)}
                sub={
                  partlyPaidOwed > 0
                    ? `incl. ${formatPkr(partlyPaidOwed)} owed on ${partlyPaidCount} partly paid`
                    : adjustmentsDueTotal !== 0
                      ? `incl. ${formatPkr(adjustmentsDueTotal)} adjustments`
                      : `${lines.length - payment.counts.paid} employee${lines.length - payment.counts.paid === 1 ? "" : "s"} not paid yet`
                }
                title="Net pay of every employee not paid yet, finalized or not, plus adjustments still to pay and the balance on salaries paid in part"
              />
              <StatCard
                label="Paid"
                tone="blue"
                value={formatPkr(payment.paidOut)}
                sub={
                  partlyPaidCount > 0
                    ? `${payment.counts.paid} paid in full, ${partlyPaidCount} partly paid`
                    : Math.abs(payment.paidOut - payment.paidNet) >= 0.01
                      ? `incl. ${formatPkr(payment.paidOut - payment.paidNet)} overtime / bonus / adjustments`
                      : `${payment.counts.paid} of ${lines.length} employees`
                }
                title="What has been paid out on settled lines, including any overtime or bonus added at settlement"
              />
            </>
          )}
          <StatCard
            label="Total net pay"
            value={formatPkr(totalNet)}
            sub={<>{formatPkr(totalGross)} gross − <span className={totalDeductions > 0 ? "text-bad" : undefined}>{formatPkr(totalDeductions)} deductions</span></>}
          />
          <StatCard label="Employees" value={lines.length} />
        </div>

        {/* TAFSD-720: who has been paid and who is still waiting */}
        {!run.is_test && lines.length > 0 && (
          <div>
            <PaymentBar counts={payment.counts} showCounts={false} />
            <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px] tabular-nums text-ink-2">
              {legend.map((s) => (
                <li key={s.label} title={s.hint} className="inline-flex items-center gap-1.5">
                  <span className={cx("h-2 w-2 shrink-0 rounded-full", s.tone)} aria-hidden />
                  <span>
                    {s.label} <span className="font-semibold text-ink">{s.count}</span>
                    {s.count > 0 && <span className="text-ink-3"> · {s.amount}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {(adjustmentDueLines > 0 || carriedCount > 0 || partlyPaidCount > 0) && (
              <p className="mt-1.5 text-[13px] text-ink-3">
                {[
                  partlyPaidCount > 0 && "Disburse all does not pay the rest of a partly paid salary: record it on the employee's row.",
                  adjustmentDueLines > 0 && `${adjustmentDueLines} paid employee${adjustmentDueLines === 1 ? " has" : "s have"} an adjustment still to pay.`,
                  carriedCount > 0 && `${carriedCount} adjustment${carriedCount === 1 ? "" : "s"} carried to next month's payroll.`,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            )}
          </div>
        )}
      </div>

      {/* What needs a look before finalizing: one line each until opened. */}
      <div className="space-y-2 empty:hidden">
        {totalUnresolved > 0 && (
          <Banner tone="warn" icon={AlertTriangle}>
            <strong className="text-ink">{totalUnresolved}</strong> working day(s) have no attendance record, neither present nor absent. Resolve them in
            Staff Attendance, then regenerate those employees before finalizing.
          </Banner>
        )}

        {/* TAFSD-445: someone without the working Saturdays their segment works is paid as if those were days off. */}
        {run.kind !== "CUSTOM" && !run.is_test && (
          <SaturdayGapsPanel
            month={run.period_end.slice(0, 7)}
            campusId={String(run.campus_id)}
            canWrite={saturdayAccess.can("manage")}
            title="Staff missing working Saturdays this cycle"
            defaultOpen={false}
            onAdded={() => setSuccess("Working Saturdays added. Regenerate those employees' lines (or Regenerate all) so payroll counts them.")}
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
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<"lines" | "matrix">
            tabs={[{ id: "lines", label: "Employee lines" }, { id: "matrix", label: "Punch card matrix" }]}
            value={tab}
            onChange={setTab}
            className="mr-auto"
          />
          {/* TAFSD-738: employee search; TAFSD-723: payment filter */}
          <SearchPill
            value={query}
            onChange={setQuery}
            label="Search employees on this run"
            placeholder="Name, code, CNIC or device PIN"
            busy={stillTyping && searchActive}
          />
          <FilterPill<PaymentState>
            label="Payment"
            value={paymentFilter}
            options={paymentOptions}
            placeholder="All employees"
            onToggle={(v) => setPaymentFilter(toggleId(paymentFilter, v))}
            onClear={() => setPaymentFilter([])}
          />
        </div>
        {narrowing && (
          <FilterChips
            chips={[
              ...(searchActive ? [{ key: "q", label: `Search: ${query.trim()}`, onRemove: () => setQuery("") }] : []),
              ...paymentFilter.map((v) => ({
                key: v,
                label: PAYMENT_STATES.find((o) => o.id === v)!.label,
                onRemove: () => setPaymentFilter(toggleId(paymentFilter, v)),
              })),
            ]}
            onClearAll={clearAll}
            trailing={stillTyping && searchActive ? "Searching…" : `Showing ${visibleLines.length} of ${lines.length}`}
          />
        )}

        {narrowing && visibleLines.length === 0 && (
          <Panel>
            {stillTyping && searchActive ? (
              <EmptyState title="Searching this run…" />
            ) : (
              <EmptyState
                icon={Search}
                title={
                  searchActive && filtering
                    ? `No employees on this run match "${query.trim()}" with this payment filter.`
                    : searchActive
                      ? `No employees on this run match "${query.trim()}".`
                      : "No employees on this run match the payment filter."
                }
                action={<Button onClick={clearAll}>Clear filters</Button>}
              />
            )}
          </Panel>
        )}

        {tab === "matrix" && (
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

        {tab === "lines" && (
          <>
            {/* TAFSD-470: same bulk action as before, shown with counts and the current state. */}
            <StatutoryBulkPanel
              targets={visibleLines.filter((l) => (pickedOpen.length > 0 ? pickedOpen : openIds).includes(l.employee_id))}
              selectedCount={pickedOpen.length}
              canAct={canBulkWaive && openIds.length > 0}
              busy={bulkBusy}
              onBulk={handleBulkWaiver}
              onClearSelection={() => setPicked(new Set())}
            />
            {visibleLines.length > 0 && (
            <Panel className="overflow-hidden">
              {/* TAFSD-716: the table scrolls on its own, so the header row and the
                  Employee column (with its checkbox) stay put while scrolling. */}
              <div className="max-h-[calc(100vh-8rem)] overflow-auto">
                <table className="min-w-full border-separate border-spacing-0 text-left [&>tbody>tr:not(:last-child)>td]:border-b [&>tbody>tr>td]:border-line">
                  <thead>
                    <tr>
                      {canBulkWaive && (
                        <th className={cx(STICKY_SELECT, "sticky top-0 border-b border-line bg-canvas")} style={CORNER_Z}>
                          <Checkbox
                            label="Select every unfinalized employee"
                            checked={allOpenPicked}
                            disabled={openIds.length === 0}
                            title={openIds.length === 0 ? "Every employee shown is finalized" : undefined}
                            onChange={() => setPicked(allOpenPicked ? new Set() : new Set(openIds))}
                          />
                        </th>
                      )}
                      <th className={cx("top-0 h-12 border-b border-line bg-canvas pl-3 text-left text-[12px] font-medium text-ink-3", canBulkWaive ? STICKY_EMPLOYEE_AFTER_SELECT : STICKY_EMPLOYEE)} style={CORNER_Z}>Employee</th>
                      <th className={headNum}>Total pay (₨)</th>
                      <th className={headNum}>Deductions (₨)</th>
                      <th className={headNum}>Net pay (₨)</th>
                      <th className={headNum}>Present</th>
                      <th className={headNum}>Absent / unpaid</th>
                      <th className={headNum}>Unresolved</th>
                      <th className={headNum}>Late (min)</th>
                      <th className={headNum}>Break (min)</th>
                      <th className={headNum}>Daily rate (₨)</th>
                      <th className={headTh} title="EOBI, SESSI and income tax for this cycle. Click one to waive it for that employee in this cycle only.">
                        Statutory, this cycle
                      </th>
                      <th className="sticky top-0 z-20 h-12 whitespace-nowrap border-b border-line bg-canvas px-3 text-right text-[12px] font-medium text-ink-3 lg:right-0 lg:z-30 lg:border-l">Payment and actions</th>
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
                            <td className={cx(STICKY_SELECT, STICKY_BG)} onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                label={`Select ${line.employee_profiles?.full_name ?? `employee #${line.employee_id}`}`}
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
            </Panel>
            )}
          </>
        )}
      </div>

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
  const unpaidDays = line.absent_days + (line.unpaid_leave_days ?? 0);
  const canManage = access.can("line_manage");
  const pending = line.line_status === "PENDING";
  const finalized = line.line_status === "FINALIZED";
  const settled = line.line_status === "SETTLED";
  const adjDue = adjustmentsDue(line);
  const adjPaid = adjustmentsPaid(line);
  const adjTotal = adjDue + adjPaid;

  // TAFSD-831: the row keeps its next step; everything else is in the "…" menu.
  const more: MenuAction[] = [];
  if (onAdjust) {
    more.push({ key: "adjust", label: "Adjustments", hint: "Pay or recover a difference, this payroll or next. Change NPD.", icon: PlusCircle, onSelect: onAdjust });
  }
  if (pending && canManage) {
    more.push(
      { key: "regen", label: "Regenerate", hint: "Recompute from current attendance", icon: RefreshCw, onSelect: onRegenerate, disabled: regenerating },
      line.full_pay_override
        ? { key: "fullpay", label: "Stop paying full salary", hint: "Go back to attendance-based deductions", icon: HandCoins, onSelect: onToggleFullPay, disabled: togglingFullPay }
        : { key: "fullpay", label: "Pay full salary", hint: "Skip attendance deductions", icon: HandCoins, onSelect: onToggleFullPay, disabled: togglingFullPay },
      { key: "exclude", label: "Exclude", hint: "Leave them out of this cycle, e.g. attendance wasn't tracked or they're on a custom run", icon: UserMinus, onSelect: onExclude, disabled: excluding, tone: "bad" },
    );
  }
  if (finalized && access.can("unfinalize")) {
    more.push({ key: "unfinalize", label: "Un-finalize", hint: "Back to pending; reverses this cycle's loan / security deposit installment", icon: LockOpen, onSelect: onUnfinalize, disabled: unfinalizing });
    if (canManage) {
      more.push({ key: "regen", label: "Regenerate", hint: "Un-finalize, then recompute from current attendance", icon: RefreshCw, onSelect: onUnfinalizeAndRegenerate, disabled: regenerating || unfinalizing });
    }
  }

  return (
    <tr onClick={onClick} className="group cursor-pointer hover:bg-sunken">
      {select}
      <td className={cx(stickyEmployee, STICKY_BG, "w-[132px] min-w-[132px] max-w-[132px] py-2 pl-3 pr-3 sm:w-auto sm:min-w-[220px] sm:max-w-[260px]")}>
        <div className="flex min-w-0 items-center gap-3">
          {emp?.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={emp.photo_url.replace(/([^:])\/\//g, "$1/")} alt="" className="hidden h-8 w-8 shrink-0 rounded-full bg-fill object-cover sm:block" />
          ) : (
            <span className="hidden sm:inline-flex"><Avatar name={name} /></span>
          )}
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-5 text-ink" title={name}>{name}</p>
            <p className="text-[12px] leading-4 text-ink-3">{emp?.employee_code ?? "—"}</p>
            <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
              <AttendanceTagBadges line={line} />
              {line.full_pay_override && <Tag tone="ok">Full salary</Tag>}
              {line.always_full_pay && !line.full_pay_override && (
                <Tag tone="ok" title="Always full pay is on in this employee's profile: no attendance deductions in any cycle.">
                  Always full pay
                </Tag>
              )}
              {/* TAFSD-476: the tenure badges above say Joined / Left / Rejoined. This only shows if the line came without tenure. */}
              {!line.tenure && Number(line.after_leaving_deduction ?? 0) > 0 && <Tag tone="warn">Not on staff part of cycle</Tag>}
            </div>
          </div>
        </div>
      </td>
      <td className={cell}><Money value={line.monthly_pay} /></td>
      <td className={cell}>
        {Number(line.total_deductions) > 0 ? <span className="text-bad">−<Money value={line.total_deductions} /></span> : <Zero />}
      </td>
      <td className={cx(cell, "font-semibold text-ink")}>
        <Money value={line.net_pay} />
        {(adjDue !== 0 || adjPaid !== 0) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAdjust?.();
            }}
            title={adjDue !== 0 ? `${formatPkr(adjDue)} still to ${adjDue < 0 ? "recover" : "pay"}` : "Adjustments paid"}
            className={cx("ml-auto block text-[12px] font-medium hover:underline", adjDue !== 0 ? "text-warn" : "text-ok")}
          >
            adj {adjTotal < 0 ? "−" : "+"}
            {formatPkr(Math.abs(adjTotal))}
          </button>
        )}
      </td>
      <td className={cell}>{line.present_days}/{line.scheduled_working_days}</td>
      <td className={cell}>
        {unpaidDays > 0 ? (
          <span className="font-semibold text-bad">
            {unpaidDays}
            {(line.unpaid_leave_days ?? 0) > 0 && <span className="ml-1 text-[12px] font-normal text-ink-3">({line.unpaid_leave_days} unpaid)</span>}
          </span>
        ) : (
          <Zero />
        )}
      </td>
      <td className={cell}>
        {hasIssue ? (
          <span className="inline-flex items-center gap-1 font-semibold text-warn">
            <AlertTriangle className="h-3 w-3" aria-hidden /> {line.unresolved_days}
          </span>
        ) : (
          <Zero />
        )}
      </td>
      <td className={cell}>{line.total_late_minutes > 0 ? <span className="font-semibold text-warn">{line.total_late_minutes}</span> : <Zero />}</td>
      <td className={cell}>{line.total_break_minutes > 0 ? line.total_break_minutes : <Zero />}</td>
      <td
        className={cell}
        title={`Monthly pay ÷ ${line.total_calendar_days} calendar days in the period (weekends/holidays included). A custom range shorter than a pay month uses the days in its starting month instead.`}
      >
        <Money value={line.daily_rate} />
      </td>
      <td className="px-2.5 py-2">{waivers}</td>
      <td className={cx(STICKY_BG, "whitespace-nowrap px-3 py-2 lg:sticky lg:right-0 lg:z-10 lg:border-l")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-1.5">
          {settled && (
            <>
              <div className="flex flex-col items-end gap-1">
                {salaryPaidDates(line).map((d) => (
                  <PaidChip
                    key={d.key}
                    tone="ok"
                    onClick={onSettle}
                    title={d.amount == null ? "Salary paid on this date" : `${formatPkr(d.amount)} paid by ${(d.method ?? "").toLowerCase()}${d.partly ? ", part of the salary" : ", which cleared the salary"}`}
                  >
                    {d.date}
                    {d.partly && " · partly paid"}
                  </PaidChip>
                ))}
                {/* TAFSD-814: paid in part, a balance still owed. */}
                {line.salary_payments?.partly_paid && (
                  <PaidChip
                    tone="highlight"
                    onClick={onSettle}
                    title={`Partly paid: ${formatPkr(line.salary_payments.total_paid)} of ${formatPkr(line.salary_payments.due)} in ${line.salary_payments.count} transaction${line.salary_payments.count === 1 ? "" : "s"}`}
                  >
                    {formatPkr(line.salary_payments.balance)} owed
                  </PaidChip>
                )}
                {/* TAFSD-747: adjustments paid on their own, after the salary, each on its own date. */}
                {adjustmentPaidDates(line).map((d) => (
                  <PaidChip key={d.date} tone="brand" onClick={onAdjust} title={`Adjustments paid on ${d.date}: ${d.items.join(", ")}`}>
                    adj {d.date}
                  </PaidChip>
                ))}
                {adjDue !== 0 && (
                  <PaidChip tone="warn" onClick={onAdjust} title="Adjustments on this line are still to be paid">
                    adj due
                  </PaidChip>
                )}
              </div>
              {line.payroll_settlements?.payslip_pdf_url && (
                <a
                  href={line.payroll_settlements.payslip_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="View payslip"
                  aria-label="View payslip"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-fill hover:text-ink"
                >
                  <FileText className="h-4 w-4" aria-hidden />
                </a>
              )}
            </>
          )}
          {finalized && canManage && (
            <Button size="sm" onClick={onSettle}>Settle payment</Button>
          )}
          {pending && access.can("finalize") && (
            <Button
              size="sm"
              onClick={onFinalize}
              disabled={finalizing || hasIssue || pendingFlagCount > 0}
              title={
                hasIssue
                  ? `Resolve ${line.unresolved_days} unresolved attendance day(s) first`
                  : pendingFlagCount > 0
                    ? `Decide ${pendingFlagCount} pending flag(s) first`
                    : undefined
              }
            >
              {finalizing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Finalize
            </Button>
          )}
          <ActionMenu label={`More for ${name}`} items={more} busy={regenerating || unfinalizing || excluding || togglingFullPay} />
        </div>
      </td>
    </tr>
  );
}

const cell = "whitespace-nowrap px-2.5 py-2 text-right text-[13px] tabular-nums text-ink-2";

/** Nothing to report: grey, so the figures that matter stand out. */
function Zero() {
  return <span className="text-ink-3">0</span>;
}

/** An amount in the table: the unit is in the header and the paisa are quiet. */
function Money({ value }: { value: number }) {
  const [whole, paisa] = Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  return <>{whole}<span className="text-[11px] font-normal opacity-60">.{paisa}</span></>;
}

const CHIP_TONES = {
  ok: "bg-ok-tint text-ok",
  highlight: "bg-highlight-tint text-highlight-ink",
  brand: "bg-brand-tint text-brand",
  warn: "bg-warn-tint text-warn",
} as const;

/** A date or amount in the Payment column that opens its details. */
function PaidChip({ tone, onClick, title, children }: { tone: keyof typeof CHIP_TONES; onClick?: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cx("inline-flex h-6 items-center whitespace-pre rounded-full px-2.5 text-[12px] font-medium tabular-nums hover:ring-1 hover:ring-inset hover:ring-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand", CHIP_TONES[tone])}
    >
      {children}
    </button>
  );
}
