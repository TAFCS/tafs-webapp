"use client";

import { useEffect, useMemo, useState } from "react";
import { X, Loader2, AlertCircle, CheckCircle2, Clock, Banknote, FileText, ExternalLink, History, Undo2 } from "lucide-react";
import { Field, inputCls, Select } from "@/components/ui";
import { hrService, OvertimeRateType, PayrollLineHistoryEntry, PayrollRun, PayrollRunLine, SALARY_PAYMENT_METHODS, SalaryPaymentMethod } from "@/lib/hr.service";
import { adjustmentsDue, adjustmentsPaid } from "./LineAdjustmentsModal";
import { SalaryTransactionsPanel } from "./SalaryTransactionsPanel";

interface Props {
  runId: number;
  line: PayrollRunLine;
  onClose: () => void;
  onSettled: (line: PayrollRunLine) => void;
  /** TAFSD-722: may settle or edit a settlement (hr.payroll#line_manage). Without it a paid line is view-only. */
  canEdit: boolean;
  /** TAFSD-722: super admins may undo a payment recorded by mistake. */
  canUndo: boolean;
  onUndone: (run: PayrollRun) => void;
  /** TAFSD-814: a salary transaction was recorded or removed; the run's paid / owed figures changed. */
  onPaymentsChanged?: () => void;
}

const HISTORY_LABEL: Record<PayrollLineHistoryEntry["action"], string> = {
  DISBURSED: "Marked paid",
  SETTLED: "Settled",
  SETTLEMENT_ADDED: "Details & payslip added",
  SETTLEMENT_EDITED: "Settlement corrected",
  PAYMENT_UNDONE: "Payment undone",
  SALARY_PAYMENT_RECORDED: "Transaction recorded",
  SALARY_PAYMENT_REMOVED: "Transaction removed",
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const RATE_OPTIONS: { value: OvertimeRateType; label: string }[] = [
  { value: "PER_MINUTE", label: "Per minute" },
  { value: "PER_HOUR", label: "Per hour" },
  { value: "PER_DAY", label: "Per day" },
];

function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m <= 0) return "0m";
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h === 0) return `${rm}m`;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatPkr(value: number): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function SettlePaymentModal({ runId, line, onClose, onSettled, canEdit, canUndo, onUndone, onPaymentsChanged }: Props) {
  const emp = line.employee_profiles;
  const name = emp?.full_name ?? `Employee #${line.employee_id}`;
  // TAFSD-722: paid means disbursed_at is set. A line paid with Disburse All
  // has no settlement record, so that can't be the test.
  const paidOn = line.disbursed_at ?? null;
  // A paid line opens on its payment details; the form is one click away.
  const [editing, setEditing] = useState(!paidOn);
  // A settlement that was already recorded is being corrected: needs a reason.
  // A Disburse All line getting its details for the first time is not.
  const isCorrection = !!paidOn && !!line.payroll_settlements;
  const [editReason, setEditReason] = useState("");
  const [undoing, setUndoing] = useState(false);
  const [undoReason, setUndoReason] = useState("");
  const [history, setHistory] = useState<PayrollLineHistoryEntry[] | null>(null);
  // TAFSD-814: a recorded or removed transaction adds a history entry.
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!paidOn) return;
    let cancelled = false;
    hrService
      .getPayrollLineHistory(runId, line.employee_id)
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [paidOn, runId, line.employee_id, historyVersion]);

  const [addOvertime, setAddOvertime] = useState(!!line.payroll_settlements?.overtime_rate_type);
  const [rateType, setRateType] = useState<OvertimeRateType>(line.payroll_settlements?.overtime_rate_type ?? "PER_HOUR");
  const [rateAmount, setRateAmount] = useState<string>(
    line.payroll_settlements?.overtime_rate_amount != null ? String(line.payroll_settlements.overtime_rate_amount) : "",
  );
  const [addBonus, setAddBonus] = useState(!!line.payroll_settlements && line.payroll_settlements.cash_bonus_amount > 0);
  const [cashBonus, setCashBonus] = useState<string>(
    line.payroll_settlements && line.payroll_settlements.cash_bonus_amount > 0 ? String(line.payroll_settlements.cash_bonus_amount) : "",
  );
  // TAFSD-829: null until changed, so it follows the total as overtime is added.
  const [payingNow, setPayingNow] = useState<string | null>(null);
  const [method, setMethod] = useState<SalaryPaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState(line.disbursement_notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PayrollRunLine | null>(null);

  const overtimeMinutes = line.total_overtime_minutes ?? 0;
  const overtimeDays = line.overtime_days ?? 0;

  const previewReward = useMemo(() => {
    if (!addOvertime) return 0;
    const rate = Number(rateAmount);
    if (!rate || rate < 0) return 0;
    if (rateType === "PER_MINUTE") return rate * overtimeMinutes;
    if (rateType === "PER_HOUR") return (rate * overtimeMinutes) / 60;
    return rate * overtimeDays;
  }, [addOvertime, rateType, rateAmount, overtimeMinutes, overtimeDays]);

  const previewNetPaid = Number(line.net_pay) + previewReward;
  // TAFSD-726: adjustments on the line are paid with the salary on a first payment.
  const dueAdjustments = paidOn ? 0 : adjustmentsDue(line);
  const totalToPay = Math.round((previewNetPaid + dueAdjustments) * 100) / 100;
  const payingAmount = payingNow === null ? totalToPay : Number(payingNow);
  const leftToPay = Math.round((totalToPay - payingAmount) * 100) / 100;
  const amountProblem =
    paidOn || payingNow === null
      ? null
      : !(payingAmount > 0)
        ? "Enter the amount being paid now."
        : leftToPay < 0
          ? `That is more than the ${formatPkr(totalToPay)} to pay.`
          : null;
  const isPart = !paidOn && payingNow !== null && !amountProblem && leftToPay > 0;
  // The settle response carries no adjustments: on a first payment the line's
  // unpaid ones were paid with it.
  const paidAdjustments = adjustmentsPaid(line) + (result && !paidOn ? adjustmentsDue(line) : 0);

  const handleConfirm = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await hrService.settlePayrollLine(runId, line.employee_id, {
        notes: notes || undefined,
        overtime:
          addOvertime && rateAmount
            ? { rate_type: rateType, rate_amount: Number(rateAmount) }
            : undefined,
        cash_bonus_amount: addBonus && cashBonus ? Number(cashBonus) : undefined,
        first_payment: isPart ? { amount: payingAmount, method, reference: reference.trim() || undefined } : undefined,
        edit_reason: isCorrection ? editReason.trim() : undefined,
      });
      setResult(updated);
      onSettled(updated);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to settle payment.");
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = async () => {
    setSaving(true);
    setError(null);
    try {
      const run = await hrService.undoPayrollPayment(runId, line.employee_id, undoReason.trim());
      onUndone(run);
    } catch (err) {
      console.error(err);
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setError(message || "Failed to undo the payment.");
      setSaving(false);
    }
  };

  const correctionCount = history?.filter((h) => h.action === "SETTLEMENT_EDITED").length ?? 0;
  const partPaid = result?.salary_payments?.partly_paid ? result.salary_payments : null;
  const settlement = result?.payroll_settlements ?? line.payroll_settlements;
  const totalPaid = Number(settlement?.net_paid ?? line.net_pay) + paidAdjustments;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
          <div>
            <p className="text-[15px] font-black text-zinc-900 dark:text-zinc-100">{name}</p>
            <p className="text-[11px] text-zinc-400 font-mono">{emp?.employee_code ?? "—"}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-zinc-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {result ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0" />
                <p className="flex-1">
                  {isCorrection
                    ? `Settlement corrected. The payslip was regenerated and marked Revised. Still paid on ${formatDate(paidOn!)}.`
                    : paidOn
                      ? `Details added and payslip generated. Still paid on ${formatDate(paidOn)}.`
                      : partPaid
                        ? `${formatPkr(partPaid.total_paid)} paid and payslip generated. When you pay the rest, tap the green date on this employee's row to record it.`
                        : "Payment settled and payslip generated."}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-500 dark:text-zinc-400">Net pay</span>
                  <span className="font-semibold text-zinc-900 dark:text-white">{formatPkr(Number(line.net_pay))}</span>
                </div>
                {settlement && settlement.overtime_reward_amount > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-500 dark:text-zinc-400">Overtime reward</span>
                    <span className="font-semibold text-amber-600">+{formatPkr(settlement.overtime_reward_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{partPaid ? "Total due" : "Total paid"}</span>
                  <span className="font-black text-zinc-900 dark:text-white">
                    {formatPkr(Number(settlement?.net_paid ?? previewNetPaid) + paidAdjustments)}
                  </span>
                </div>
                {partPaid && (
                  <>
                    <div className="flex justify-between text-[13px]">
                      <span className="text-ink-2">Paid now</span>
                      <span className="tabular-nums text-ink">{formatPkr(partPaid.total_paid)}</span>
                    </div>
                    <div className="flex justify-between text-[13px] font-semibold">
                      <span className="text-ink">Left to pay</span>
                      <span className="tabular-nums text-bad">{formatPkr(partPaid.balance)}</span>
                    </div>
                  </>
                )}
                {settlement && settlement.cash_bonus_amount > 0 && (
                  <p className="text-[11px] text-violet-600 dark:text-violet-400 pt-1">
                    Cash bonus of {formatPkr(settlement.cash_bonus_amount)} recorded internally — not shown on the payslip.
                  </p>
                )}
              </div>
              {settlement?.payslip_pdf_url ? (
                <a
                  href={settlement.payslip_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200"
                >
                  <FileText className="h-4 w-4" /> View Payslip <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <p className="text-xs text-amber-600 text-center">
                  Settled, but the payslip PDF failed to generate — try settling again to retry.
                </p>
              )}
            </div>
          ) : undoing && paidOn ? (
            <div className="space-y-4">
              <div className="flex gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-300">
                <Undo2 className="h-5 w-5 text-rose-500 flex-shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-semibold">Undo the payment of {formatPkr(totalPaid)} made on {formatDate(paidOn)}?</p>
                  <p className="text-xs">
                    Use this only if {name} was marked paid by mistake. The line goes back to <strong>To pay</strong>,
                    the settlement details and payslip link are removed, and the run&apos;s Paid and Balance totals change.
                    You can then settle it again properly. The old figures and your reason are kept in the history.
                  </p>
                </div>
              </div>
              {error && (
                <div className="flex items-center gap-2 px-4 py-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{error}</span>
                </div>
              )}
              <div className="space-y-1.5">
                <label htmlFor="undo-reason" className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                  Reason (required)
                </label>
                <textarea
                  id="undo-reason"
                  rows={2}
                  placeholder="e.g. Disburse All included him but he hasn't been paid yet"
                  value={undoReason}
                  onChange={(e) => setUndoReason(e.target.value)}
                  className="w-full p-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-rose-200 text-sm resize-none focus:border-rose-400"
                />
              </div>
            </div>
          ) : !editing && paidOn ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0" />
                <p className="flex-1">
                  {/* TAFSD-814: taken in parts with a balance left: not paid yet. */}
                  {line.salary_payments?.partly_paid ? "Partly paid. Marked paid on " : "Paid on "}
                  <strong>{formatDate(paidOn)}</strong>
                  {settlement ? " with Settle Payment." : " with Disburse All."}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-500 dark:text-zinc-400">Net pay</span>
                  <span className="font-semibold text-zinc-900 dark:text-white">{formatPkr(Number(line.net_pay))}</span>
                </div>
                {settlement && settlement.overtime_reward_amount > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-500 dark:text-zinc-400">Overtime reward</span>
                    <span className="font-semibold text-amber-600">+{formatPkr(settlement.overtime_reward_amount)}</span>
                  </div>
                )}
                {paidAdjustments !== 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-500 dark:text-zinc-400">Adjustments paid</span>
                    <span className="font-semibold text-zinc-900 dark:text-white">
                      {paidAdjustments < 0 ? "−" : "+"}
                      {formatPkr(Math.abs(paidAdjustments))}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{line.salary_payments ? "Total due" : "Total paid"}</span>
                  <span className="font-black text-zinc-900 dark:text-white">{formatPkr(totalPaid)}</span>
                </div>
                {settlement && settlement.cash_bonus_amount > 0 && (
                  <p className="text-[11px] text-violet-600 dark:text-violet-400 pt-1">
                    Cash bonus of {formatPkr(settlement.cash_bonus_amount)} recorded internally — not shown on the payslip.
                  </p>
                )}
              </div>
              <SalaryTransactionsPanel
                runId={runId}
                employeeId={line.employee_id}
                canManage={canUndo}
                onChanged={() => {
                  setHistoryVersion((v) => v + 1);
                  onPaymentsChanged?.();
                }}
              />
              {line.disbursement_notes && (
                <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 p-3">
                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Notes</p>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-0.5">{line.disbursement_notes}</p>
                </div>
              )}
              {settlement?.payslip_pdf_url ? (
                <a
                  href={settlement.payslip_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900"
                >
                  <FileText className="h-4 w-4" /> View Payslip <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
                  {settlement
                    ? "The payslip PDF failed to generate. Use Correct settlement and save to try again."
                    : "No payslip yet: Disburse All only marks the line paid."}
                </p>
              )}
              <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 p-4">
                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <History className="h-3 w-3" /> Payment history
                  {correctionCount > 0 && (
                    <span className="ml-auto normal-case tracking-normal font-semibold text-amber-600">
                      Corrected {correctionCount} {correctionCount === 1 ? "time" : "times"}
                    </span>
                  )}
                </p>
                {history === null ? (
                  <p className="text-xs text-zinc-400 mt-2 flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" /> Loading…
                  </p>
                ) : history.length === 0 ? (
                  <p className="text-xs text-zinc-400 mt-2">
                    No individual entries. This line was probably paid with Disburse All, which is logged once for the whole run.
                  </p>
                ) : (
                  <ol className="mt-2 space-y-2.5">
                    {history.map((h) => (
                      <li key={h.id} className="text-xs">
                        <p className="flex flex-wrap gap-x-1.5">
                          <span
                            className={`font-semibold ${
                              h.action === "PAYMENT_UNDONE"
                                ? "text-rose-600"
                                : h.action === "SETTLEMENT_EDITED"
                                  ? "text-amber-600"
                                  : "text-zinc-800 dark:text-zinc-200"
                            }`}
                          >
                            {HISTORY_LABEL[h.action] ?? h.action}
                          </span>
                          <span className="text-zinc-400">
                            {formatDateTime(h.changed_at)} · {h.changed_by}
                          </span>
                        </p>
                        {h.note && <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">{h.note}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Breakdown */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-3">
                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Net Pay</p>
                  <p className="text-lg font-black text-zinc-900 dark:text-white">{formatPkr(Number(line.net_pay))}</p>
                </div>
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-3">
                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                    <Clock className="h-3 w-3" /> Overtime Worked
                  </p>
                  <p className="text-lg font-black text-zinc-900 dark:text-white">{formatMinutes(overtimeMinutes)}</p>
                </div>
              </div>

              {paidOn && (
                <div className="flex items-center gap-2 px-3 py-2 bg-sky-50 border border-sky-100 text-sky-700 rounded-xl text-xs dark:bg-sky-950/20 dark:border-sky-900/30 dark:text-sky-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {isCorrection
                    ? `Already paid on ${formatDate(paidOn)}. Saving corrects the overtime, bonus and notes, regenerates the payslip marked Revised, and records the old and new amounts with your reason. The paid date stays ${formatDate(paidOn)}.`
                    : `Paid on ${formatDate(paidOn)} with Disburse All. Saving records the overtime, bonus and notes and generates the payslip; the paid date stays ${formatDate(paidOn)}.`}
                </div>
              )}

              {error && (
                <div className="flex items-center gap-2 px-4 py-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{error}</span>
                </div>
              )}

              {/* Overtime reward */}
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/10 p-3.5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                    <Clock className="h-4 w-4" /> Add overtime reward
                  </span>
                  <input
                    type="checkbox"
                    checked={addOvertime}
                    onChange={(e) => setAddOvertime(e.target.checked)}
                    disabled={overtimeMinutes === 0}
                    className="h-4 w-4 accent-amber-600"
                  />
                </label>
                {overtimeMinutes === 0 && (
                  <p className="text-[11px] text-amber-700/70 dark:text-amber-400/70">No overtime recorded for this period.</p>
                )}
                {addOvertime && overtimeMinutes > 0 && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-amber-700/80 dark:text-amber-400/80 uppercase tracking-wide">
                          Rate Type
                        </label>
                        <select
                          value={rateType}
                          onChange={(e) => setRateType(e.target.value as OvertimeRateType)}
                          className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-300"
                        >
                          {RATE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-amber-700/80 dark:text-amber-400/80 uppercase tracking-wide">
                          Rate Amount (₨)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={rateAmount}
                          onChange={(e) => setRateAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-300"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      {rateType === "PER_DAY"
                        ? `${overtimeDays} day(s) worked overtime`
                        : `${formatMinutes(overtimeMinutes)} of overtime`}
                      {" "}→ reward ≈ <strong>{formatPkr(previewReward)}</strong>
                    </p>
                  </div>
                )}
              </div>

              {/* Cash bonus */}
              <div className="rounded-xl border border-violet-200 dark:border-violet-900/40 bg-violet-50/50 dark:bg-violet-950/10 p-3.5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-sm font-semibold text-violet-800 dark:text-violet-300">
                    <Banknote className="h-4 w-4" /> Add cash bonus
                  </span>
                  <input
                    type="checkbox"
                    checked={addBonus}
                    onChange={(e) => setAddBonus(e.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                </label>
                <p className="text-[11px] text-violet-700/80 dark:text-violet-400/80">
                  Paid by hand, off the books — recorded only for internal bookkeeping. Never appears on the payslip or to the employee.
                </p>
                {addBonus && (
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={cashBonus}
                    onChange={(e) => setCashBonus(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-800 rounded-lg text-xs outline-none focus:ring-2 focus:ring-violet-300"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Notes (optional)</label>
                <textarea
                  rows={2}
                  placeholder="Internal notes about this settlement…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full p-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm resize-none focus:border-primary"
                />
              </div>

              {isCorrection && (
                <div className="space-y-1.5">
                  <label htmlFor="edit-reason" className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    Reason for the correction (required)
                  </label>
                  <textarea
                    id="edit-reason"
                    rows={2}
                    placeholder="e.g. Overtime was left out when settling"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="w-full p-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm resize-none focus:border-primary"
                  />
                </div>
              )}

              {dueAdjustments !== 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/10 px-3.5 py-2.5 flex items-center justify-between text-sm">
                  <span className="text-amber-800 dark:text-amber-300">Adjustments, paid with the salary</span>
                  <span className="font-semibold text-amber-800 dark:text-amber-300">
                    {dueAdjustments < 0 ? "−" : "+"}
                    {formatPkr(Math.abs(dueAdjustments))}
                  </span>
                </div>
              )}
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-3.5 flex items-center justify-between">
                <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">{paidOn ? "Total paid" : "Total to pay"}</span>
                <span className="text-lg font-black text-zinc-900 dark:text-white">{formatPkr(previewNetPaid + dueAdjustments)}</span>
              </div>
              {!paidOn && totalToPay > 0 && (
                <div className="space-y-3 rounded-xl border border-line-strong bg-canvas p-3.5">
                  <Field
                    label="Paying now (₨)"
                    htmlFor="settle-paying-now"
                    hint={canUndo ? "Paying only part of it? Change this amount." : "Only a super admin can pay part of a salary."}
                  >
                    <input
                      id="settle-paying-now"
                      type="number"
                      inputMode="decimal"
                      min={0.01}
                      max={totalToPay}
                      step="0.01"
                      className={inputCls}
                      value={payingNow ?? String(totalToPay)}
                      onChange={(e) => setPayingNow(e.target.value)}
                      disabled={!canUndo}
                      title={canUndo ? undefined : "Only a super admin can pay part of a salary"}
                      aria-invalid={!!amountProblem}
                    />
                  </Field>
                  {amountProblem && <p className="text-[12px] text-bad">{amountProblem}</p>}
                  {isPart && (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="Method" htmlFor="settle-method">
                          <Select id="settle-method" value={method} onChange={(v) => setMethod(v as SalaryPaymentMethod)}>
                            {SALARY_PAYMENT_METHODS.map((m) => (
                              <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Reference (optional)" htmlFor="settle-reference">
                          <input
                            id="settle-reference"
                            className={inputCls}
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Cheque or transfer no."
                            maxLength={120}
                          />
                        </Field>
                      </div>
                      <div className="flex items-center justify-between border-t border-line pt-3 text-[13px] font-semibold">
                        <span className="text-ink">Left to pay</span>
                        <span className="tabular-nums text-bad">{formatPkr(leftToPay)}</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {!result && undoing && (
          <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setUndoing(false);
                setError(null);
              }}
              className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={saving || !undoReason.trim()}
              className="px-6 h-11 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl text-sm flex items-center gap-2 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
              {saving ? "Undoing…" : "Undo payment"}
            </button>
          </div>
        )}
        {!result && !editing && !undoing && (
          <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3 shrink-0">
            {canUndo && paidOn && (
              <button
                type="button"
                onClick={() => setUndoing(true)}
                className="mr-auto px-3 h-11 rounded-xl text-rose-600 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/20 text-sm inline-flex items-center gap-1.5"
              >
                <Undo2 className="h-4 w-4" /> Undo payment
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
            >
              Close
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="px-5 h-11 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 font-semibold hover:bg-white dark:hover:bg-zinc-800 text-sm"
              >
                {settlement ? "Correct settlement" : "Add details & payslip"}
              </button>
            )}
          </div>
        )}
        {!result && editing && (
          <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={
                paidOn
                  ? () => {
                      setEditing(false);
                      setError(null);
                    }
                  : onClose
              }
              className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={saving || !!amountProblem || (isCorrection && !editReason.trim())}
              className="px-6 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm flex items-center gap-2 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {saving ? "Saving…" : isCorrection ? "Save correction" : paidOn ? "Save details" : "Confirm & Settle"}
            </button>
          </div>
        )}
        {result && (
          <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-6 h-11 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold rounded-xl text-sm"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
