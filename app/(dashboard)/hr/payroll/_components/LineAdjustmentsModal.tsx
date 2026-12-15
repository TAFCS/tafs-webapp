"use client";

import { useState } from "react";
import { X, Loader2, AlertCircle, Plus, Minus, CheckCircle2, Undo2, Pencil, Ban, ArrowRightCircle, PiggyBank, Calculator } from "lucide-react";
import { hrService, PaidOutside, PayrollAdjustment, PayrollAdjustmentKind, PayrollRun, PayrollRunLine } from "@/lib/hr.service";
import { PaidOutsideFields, emptyPaidOutside, paidOutsidePayload, paidOutsideReady } from "./PaidOutsideFields";
import { LineRecalculatePanel } from "./LineRecalculatePanel";

/**
 * TAFSD-726: everything paid or recovered on top of one employee's net pay:
 * in this payroll, or carried to the next. Opened from the run page's line row.
 */

const KIND_OPTIONS: { value: PayrollAdjustmentKind; label: string }[] = [
  { value: "OVERTIME", label: "Overtime" },
  { value: "DEDUCTION_CORRECTION", label: "Deduction correction" },
  { value: "NPD_RETURN", label: "NPD returned" },
  { value: "OTHER", label: "Other" },
];
// Giving NPD back goes through Change NPD, so the deposit goes down too; a plain adjustment wouldn't touch it.
const ADD_KIND_OPTIONS = KIND_OPTIONS.filter((o) => o.value !== "NPD_RETURN");

function formatPkr(value: number): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function signedPkr(value: number): string {
  return `${value < 0 ? "−" : "+"}${formatPkr(Math.abs(value))}`;
}
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function errorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return (Array.isArray(msg) ? msg.join(" ") : msg) || fallback;
}

/** Unpaid adjustments on this line (APPLIED), summed. */
export function adjustmentsDue(line: PayrollRunLine): number {
  return (line.adjustments ?? []).filter((a) => a.status === "APPLIED").reduce((s, a) => s + a.amount, 0);
}
export function adjustmentsPaid(line: PayrollRunLine): number {
  return (line.adjustments ?? []).filter((a) => a.status === "PAID").reduce((s, a) => s + a.amount, 0);
}

interface Props {
  run: PayrollRun;
  line: PayrollRunLine;
  canAdjust: boolean;
  canPay: boolean;
  isSuperAdmin: boolean;
  onChanged: (run: PayrollRun, message: string) => void;
  onChangeNpd: () => void;
  onClose: () => void;
}

type Pending = { id: number; mode: "cancel" | "undo" | "edit" | "pay" } | null;

export function LineAdjustmentsModal({ run, line, canAdjust, canPay, isSuperAdmin, onChanged, onChangeNpd, onClose }: Props) {
  const name = line.employee_profiles?.full_name ?? `Employee #${line.employee_id}`;
  const salaryPaid = !!line.disbursed_at;
  // TAFSD-742: money sent outside payroll can be recorded once the line is final.
  const lineFinal = !!line.finalized_at;
  const adjustments = line.adjustments ?? [];
  const carried = (run.carried_adjustments ?? []).filter((a) => a.employee_id === line.employee_id);

  const [adding, setAdding] = useState(false);
  const [direction, setDirection] = useState<"pay" | "recover">("pay");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<PayrollAdjustmentKind>("OVERTIME");
  const [reason, setReason] = useState("");
  const [applyIn, setApplyIn] = useState<"THIS_RUN" | "NEXT_RUN">("THIS_RUN");
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [paidOutside, setPaidOutside] = useState<PaidOutside>(emptyPaidOutside);
  // Mark paid: now, or already sent outside payroll on an earlier day.
  const [payOutside, setPayOutside] = useState(false);
  const [payDetails, setPayDetails] = useState<PaidOutside>(emptyPaidOutside);

  const [pending, setPending] = useState<Pending>(null);
  const [actionReason, setActionReason] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editKind, setEditKind] = useState<PayrollAdjustmentKind>("OTHER");
  const [editNote, setEditNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // TAFSD-745: a finalized line's attendance deductions can be worked out again here.
  const canRecalculate = canAdjust && lineFinal;
  const [tab, setTab] = useState<"list" | "recalc">("list");
  const recalc = canRecalculate && tab === "recalc";

  const due = adjustmentsDue(line);
  const paid = adjustmentsPaid(line);
  const signedAmount = (direction === "recover" ? -1 : 1) * Number(amount || 0);
  const toPayNow = (salaryPaid ? 0 : Number(line.net_pay)) + due;

  const run_ = async (fn: () => Promise<PayrollRun>, message: string) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await fn();
      onChanged(updated, message);
      setPending(null);
      setActionReason("");
      return true;
    } catch (err) {
      setError(errorMessage(err, "That didn't work."));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const recordAsPaid = alreadyPaid && applyIn === "THIS_RUN" && canPay && lineFinal;
  const canAdd = !!amount && Number(amount) > 0 && !!reason.trim() && (!recordAsPaid || paidOutsideReady(paidOutside));

  const handleAdd = async () => {
    if (!canAdd) return;
    const ok = await run_(
      () =>
        hrService.addPayrollAdjustment(run.id, line.employee_id, {
          amount: signedAmount,
          kind,
          reason: reason.trim(),
          apply_in: applyIn,
          ...(recordAsPaid ? { paid_outside: paidOutsidePayload(paidOutside) } : {}),
        }),
      recordAsPaid
        ? `Recorded for ${name} as already ${signedAmount < 0 ? "recovered" : "paid"} outside payroll.`
        : applyIn === "THIS_RUN"
          ? `Adjustment added for ${name}.`
          : `Adjustment carried to next month's payroll for ${name}.`,
    );
    if (ok) {
      setAdding(false);
      setAmount("");
      setReason("");
      setAlreadyPaid(false);
      setPaidOutside(emptyPaidOutside());
    }
  };

  const startPay = (a: PayrollAdjustment) => {
    setPending({ id: a.id, mode: "pay" });
    // Before the salary is paid, the only way to mark one paid is that it already went out separately.
    setPayOutside(!salaryPaid);
    setPayDetails(emptyPaidOutside());
  };

  const startEdit = (a: PayrollAdjustment) => {
    setPending({ id: a.id, mode: "edit" });
    setEditAmount(String(Math.abs(a.amount)));
    setEditKind(a.kind);
    setEditNote(a.reason);
    setActionReason("");
  };

  const statusChip = (a: PayrollAdjustment) => {
    if (a.status === "PAID")
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">
          {a.amount < 0 ? "Recovered" : "Paid"} {a.paid_at ? formatDate(a.paid_at) : ""}
          {a.paid_with_line ? " · with salary" : ""}
          {a.paid_via ? ` · ${a.paid_via === "IBFT" ? "IBFT" : a.paid_via.toLowerCase()}${a.paid_reference ? `, ref ${a.paid_reference}` : ""}` : ""}
        </span>
      );
    if (a.status === "PENDING" || (a.payroll_run_id !== null && a.payroll_run_id !== run.id))
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400">
          Carried to {a.apply_month}
        </span>
      );
    return (
      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
        {salaryPaid ? (a.amount < 0 ? "To recover" : "To pay") : "Due with the salary"}
      </span>
    );
  };

  const renderRow = (a: PayrollAdjustment, onThisRun: boolean) => {
    const open = pending?.id === a.id;
    const editable = canAdjust && (a.status === "APPLIED" || a.status === "PENDING");
    return (
      <li key={a.id} className="rounded-xl border border-zinc-100 dark:border-zinc-800 p-3 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100 flex flex-wrap items-center gap-1.5">
              {a.kind_label} {statusChip(a)}
              {a.created_on_run_id !== null && a.created_on_run_id !== run.id && (
                <span className="text-[10px] text-zinc-400">from an earlier payroll</span>
              )}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">{a.reason}</p>
            {a.is_correction && (
              <p className="text-[10px] text-zinc-400 mt-0.5">Worked out by Recalculate. To change it, cancel it (latest first) and recalculate.</p>
            )}
          </div>
          <span className={`text-sm font-black whitespace-nowrap ${a.amount < 0 ? "text-rose-600" : "text-emerald-600"}`}>
            {signedPkr(a.amount)}
          </span>
        </div>

        {!open && (
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            {onThisRun && canPay && a.status === "APPLIED" && (salaryPaid || lineFinal) && (
              <button
                disabled={busy}
                onClick={() => startPay(a)}
                className="inline-flex items-center gap-1 text-emerald-700 hover:underline disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />{" "}
                {salaryPaid ? (a.amount < 0 ? "Mark recovered" : "Mark paid") : "Already paid outside payroll"}
              </button>
            )}
            {editable && !a.is_correction && (
              <button onClick={() => startEdit(a)} className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:underline">
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
            {editable && (
              <button
                onClick={() => {
                  setPending({ id: a.id, mode: "cancel" });
                  setActionReason("");
                }}
                className="inline-flex items-center gap-1 text-rose-600 hover:underline"
              >
                <Ban className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
            {isSuperAdmin && a.status === "PAID" && !a.paid_with_line && onThisRun && (
              <button
                onClick={() => {
                  setPending({ id: a.id, mode: "undo" });
                  setActionReason("");
                }}
                className="inline-flex items-center gap-1 text-rose-600 hover:underline"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo paid
              </button>
            )}
          </div>
        )}

        {open && pending.mode === "edit" && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor={`adj-amt-${a.id}`} className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                  Amount (₨, {a.amount < 0 ? "recover" : "pay"})
                </label>
                <input
                  id={`adj-amt-${a.id}`}
                  type="number"
                  min={0}
                  step="0.01"
                  value={editAmount}
                  disabled={a.linked_to_npd}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={`adj-kind-${a.id}`} className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                  Type
                </label>
                <select
                  id={`adj-kind-${a.id}`}
                  value={editKind}
                  onChange={(e) => setEditKind(e.target.value as PayrollAdjustmentKind)}
                  className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
                >
                  {(a.kind === "NPD_RETURN" ? KIND_OPTIONS : ADD_KIND_OPTIONS).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {a.linked_to_npd && <p className="text-[11px] text-zinc-500">This pays back NPD. Change its amount with Change NPD.</p>}
            <label htmlFor={`adj-note-${a.id}`} className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
              Description
            </label>
            <input
              id={`adj-note-${a.id}`}
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
            />
            <label htmlFor={`adj-why-${a.id}`} className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
              Reason for the change (required)
            </label>
            <input
              id={`adj-why-${a.id}`}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPending(null)} className="px-3 h-8 text-xs font-semibold text-zinc-500">
                Back
              </button>
              <button
                disabled={busy || !actionReason.trim() || !editAmount || Number(editAmount) <= 0}
                onClick={() =>
                  run_(
                    () =>
                      hrService.updatePayrollAdjustment(run.id, line.employee_id, a.id, {
                        amount: a.linked_to_npd ? undefined : (a.amount < 0 ? -1 : 1) * Number(editAmount),
                        kind: editKind,
                        reason: editNote.trim() || undefined,
                        edit_reason: actionReason.trim(),
                      }),
                    "Adjustment updated.",
                  )
                }
                className="px-3 h-8 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        )}

        {open && pending.mode === "pay" && (
          <div className="space-y-2 pt-1">
            {salaryPaid ? (
              <fieldset className="space-y-1.5">
                <legend className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">When was it {a.amount < 0 ? "recovered" : "paid"}?</legend>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="radio" name={`pay-when-${a.id}`} checked={!payOutside} onChange={() => setPayOutside(false)} />
                  Now
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="radio" name={`pay-when-${a.id}`} checked={payOutside} onChange={() => setPayOutside(true)} />
                  Already, outside payroll (IBFT, cash or cheque)
                </label>
              </fieldset>
            ) : (
              <p className="text-[11px] text-zinc-500">
                The salary isn&apos;t paid yet. Record this only if it already reached the employee separately; it won&apos;t be paid
                again with the salary.
              </p>
            )}
            {payOutside && <PaidOutsideFields idPrefix={`pay-${a.id}`} value={payDetails} onChange={setPayDetails} />}
            <div className="flex justify-end gap-2">
              <button onClick={() => setPending(null)} className="px-3 h-8 text-xs font-semibold text-zinc-500">
                Back
              </button>
              <button
                disabled={busy || (payOutside && !paidOutsideReady(payDetails))}
                onClick={() =>
                  run_(
                    () =>
                      hrService.markPayrollAdjustmentPaid(
                        run.id,
                        line.employee_id,
                        a.id,
                        payOutside ? paidOutsidePayload(payDetails) : undefined,
                      ),
                    `${a.kind_label} marked ${a.amount < 0 ? "recovered" : "paid"}.`,
                  )
                }
                className="px-3 h-8 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {a.amount < 0 ? "Mark recovered" : "Mark paid"}
              </button>
            </div>
          </div>
        )}

        {open && (pending.mode === "cancel" || pending.mode === "undo") && (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] text-zinc-500">
              {pending.mode === "cancel"
                ? a.linked_to_npd
                  ? "Cancelling keeps this money in the NPD deposit instead of giving it back."
                  : "The adjustment is kept on record as cancelled."
                : "It goes back to to pay. Only do this if it wasn't actually handed over."}
            </p>
            <label htmlFor={`adj-reason-${a.id}`} className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
              Reason (required)
            </label>
            <input
              id={`adj-reason-${a.id}`}
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPending(null)} className="px-3 h-8 text-xs font-semibold text-zinc-500">
                Back
              </button>
              <button
                disabled={busy || !actionReason.trim()}
                onClick={() =>
                  run_(
                    () =>
                      pending.mode === "cancel"
                        ? hrService.cancelPayrollAdjustment(run.id, line.employee_id, a.id, actionReason.trim())
                        : hrService.undoPayrollAdjustmentPaid(run.id, line.employee_id, a.id, actionReason.trim()),
                    pending.mode === "cancel" ? "Adjustment cancelled." : "Adjustment back to to pay.",
                  )
                }
                className="px-3 h-8 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {pending.mode === "cancel" ? "Cancel adjustment" : "Undo paid"}
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className={`w-full ${recalc ? "max-w-4xl h-[92vh]" : "max-w-lg max-h-[90vh]"} bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
          <div>
            <p className="text-[15px] font-black text-zinc-900 dark:text-zinc-100">Adjustments · {name}</p>
            <p className="text-[11px] text-zinc-400 font-mono">{line.employee_profiles?.employee_code ?? "—"}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-zinc-400" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {canRecalculate && (
          <div className="flex gap-1 px-6 pt-3 bg-white dark:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800 shrink-0" role="tablist">
            {(
              [
                { id: "list", label: "Adjustments", icon: Plus },
                { id: "recalc", label: "Recalculate", icon: Calculator },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 h-9 text-sm font-semibold border-b-2 -mb-px ${
                  tab === t.id ? "border-primary text-primary" : "border-transparent text-zinc-500 hover:text-zinc-700"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            ))}
          </div>
        )}

        {recalc ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <LineRecalculatePanel
              run={run}
              line={line}
              canPay={canPay}
              onRecorded={(updated, message) => {
                setTab("list");
                onChanged(updated, message);
              }}
            />
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
              <p className="text-[10px] font-bold text-zinc-400 uppercase">Net pay</p>
              <p className="text-sm font-black text-zinc-900 dark:text-white">{formatPkr(Number(line.net_pay))}</p>
              <p className="text-[10px] text-zinc-400">{salaryPaid ? `paid ${formatDate(line.disbursed_at!)}` : "not paid yet"}</p>
            </div>
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
              <p className="text-[10px] font-bold text-zinc-400 uppercase">Adjustments</p>
              <p className="text-sm font-black text-zinc-900 dark:text-white">{signedPkr(due + paid)}</p>
              <p className="text-[10px] text-zinc-400">{formatPkr(paid)} paid</p>
            </div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/20 p-2.5">
              <p className="text-[10px] font-bold text-amber-700/80 uppercase">{toPayNow < 0 ? "To recover" : "To pay now"}</p>
              <p className="text-sm font-black text-amber-800 dark:text-amber-300">{formatPkr(Math.abs(toPayNow))}</p>
              <p className="text-[10px] text-amber-700/70">{salaryPaid ? "adjustments only" : "salary + adjustments"}</p>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 px-4 py-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
            </div>
          )}

          <div>
            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">In this payroll</p>
            {adjustments.length === 0 ? (
              <p className="text-xs text-zinc-400">None.</p>
            ) : (
              <ul className="space-y-2">{adjustments.map((a) => renderRow(a, true))}</ul>
            )}
          </div>

          {carried.length > 0 && (
            <div>
              <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Carried to a later payroll</p>
              <ul className="space-y-2">{carried.map((a) => renderRow(a, false))}</ul>
            </div>
          )}

          {canAdjust && !run.is_test && !adding && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setAdding(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <Plus className="h-4 w-4" /> Add adjustment
              </button>
              <button
                onClick={onChangeNpd}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <PiggyBank className="h-4 w-4" /> Change NPD
              </button>
            </div>
          )}

          {adding && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl w-fit" role="radiogroup" aria-label="Direction">
                {(["pay", "recover"] as const).map((d) => (
                  <button
                    key={d}
                    role="radio"
                    aria-checked={direction === d}
                    onClick={() => setDirection(d)}
                    className={`inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold ${
                      direction === d ? "bg-white dark:bg-zinc-800 shadow-sm text-zinc-900 dark:text-white" : "text-zinc-500"
                    }`}
                  >
                    {d === "pay" ? <Plus className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    {d === "pay" ? "Pay more" : "Recover"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="new-adj-amount" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                    Amount (₨)
                  </label>
                  <input
                    id="new-adj-amount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="new-adj-kind" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                    Type
                  </label>
                  <select
                    id="new-adj-kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as PayrollAdjustmentKind)}
                    className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
                  >
                    {ADD_KIND_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-zinc-500">
                Giving NPD back? Use <strong>Change NPD</strong> instead, so the security deposit goes down too.
              </p>
              <div className="space-y-1">
                <label htmlFor="new-adj-reason" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                  Reason (required)
                </label>
                <input
                  id="new-adj-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Overtime on 14 Oct was left out"
                  className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
                />
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">Apply in</legend>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="apply-in" checked={applyIn === "THIS_RUN"} onChange={() => setApplyIn("THIS_RUN")} className="mt-1" />
                  <span>
                    <span className="font-semibold">This payroll</span>
                    <span className="block text-[11px] text-zinc-500">
                      {salaryPaid ? "Salary is already paid: this is paid on its own, then marked paid." : "Paid together with the salary."}
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="apply-in" checked={applyIn === "NEXT_RUN"} onChange={() => setApplyIn("NEXT_RUN")} className="mt-1" />
                  <span>
                    <span className="font-semibold inline-flex items-center gap-1">
                      Next payroll <ArrowRightCircle className="h-3.5 w-3.5 text-sky-500" />
                    </span>
                    <span className="block text-[11px] text-zinc-500">Added to this employee&apos;s line in next month&apos;s payroll.</span>
                  </span>
                </label>
              </fieldset>
              {applyIn === "THIS_RUN" && canPay && (
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-3 space-y-2">
                  <label className={`flex items-start gap-2 text-sm ${lineFinal ? "cursor-pointer" : "opacity-60"}`}>
                    <input
                      type="checkbox"
                      checked={alreadyPaid && lineFinal}
                      disabled={!lineFinal}
                      onChange={(e) => setAlreadyPaid(e.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-semibold">Already {direction === "recover" ? "recovered" : "paid"} outside payroll</span>
                      <span className="block text-[11px] text-zinc-500">
                        {lineFinal
                          ? "Sent by IBFT, cash or cheque already. It's recorded as paid on that day and won't be paid again."
                          : "Finalize this employee's line first."}
                      </span>
                    </span>
                  </label>
                  {recordAsPaid && <PaidOutsideFields idPrefix="new-adj-paid" value={paidOutside} onChange={setPaidOutside} />}
                </div>
              )}
              {applyIn === "THIS_RUN" && Number(amount) > 0 && recordAsPaid && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">Recorded as paid. Nothing more to pay on this line for it.</p>
              )}
              {applyIn === "THIS_RUN" && Number(amount) > 0 && !recordAsPaid && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  {salaryPaid ? "Still to settle on this line" : "Amount to pay on this line"} becomes{" "}
                  <strong>{formatPkr(Math.abs(toPayNow + signedAmount))}</strong>
                  {toPayNow + signedAmount < 0 ? " to recover" : ""}.
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button onClick={() => setAdding(false)} className="px-4 h-9 text-sm font-semibold text-zinc-500">
                  Back
                </button>
                <button
                  onClick={handleAdd}
                  disabled={busy || !canAdd}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Add
                </button>
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
