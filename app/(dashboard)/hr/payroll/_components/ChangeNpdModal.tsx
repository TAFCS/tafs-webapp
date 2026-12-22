"use client";

import { useEffect, useState } from "react";
import { X, Loader2, AlertCircle, CheckCircle2, PiggyBank } from "lucide-react";
import { hrService, NpdChangePreview, NpdExcessChoice, PaidOutside, PayrollRun } from "@/lib/hr.service";
import { usePayrollAccess } from "@/hooks/use-payroll-access";
import { PaidOutsideFields, emptyPaidOutside, paidOutsidePayload, paidOutsideReady } from "./PaidOutsideFields";
import {
  PayrollMonthPicker,
  checkMonthAmounts,
  monthAmountsToSchedule,
  scheduleToMonthAmounts,
  type MonthAmounts,
} from "../../_components/RecoveryScheduleEditor";
import { nextCollectionCycle } from "../../_components/payroll-cycle";

/**
 * TAFSD-727: change an employee's NPD (security deposit) monthly amount
 * partway through. Shows what was collected, what the new amount would have
 * taken, and lets the admin keep the extra in the deposit or give it back in
 * this payroll or the next.
 */

function formatPkr(value: number): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function errorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return (Array.isArray(msg) ? msg.join(" ") : msg) || fallback;
}
function describeSchedule(schedule: number[]): string {
  if (schedule.length === 0) return "nothing left to collect";
  const first = schedule[0];
  const same = schedule.filter((n) => n === first).length;
  const last = schedule[schedule.length - 1];
  return same === schedule.length
    ? `${schedule.length} month${schedule.length === 1 ? "" : "s"} of ${formatPkr(first)}`
    : `${same} month${same === 1 ? "" : "s"} of ${formatPkr(first)}, then ${formatPkr(last)}`;
}

/** Equal months of `monthly`, the last one smaller: the same split the server makes. */
function scheduleFor(remaining: number, monthly: number): number[] {
  const cents = Math.round(remaining * 100);
  const step = Math.round(monthly * 100);
  if (cents <= 0 || step <= 0) return [];
  const full = Math.floor(cents / step);
  const months = Array.from({ length: full }, () => step / 100);
  if (cents - full * step > 0) months.push((cents - full * step) / 100);
  return months;
}

const LINE_STATE_NOTE: Record<NonNullable<NpdChangePreview["line_state"]>, string> = {
  DRAFT: "This payroll isn't finalized yet, so its NPD is recalculated at the new amount.",
  FINALIZED: "This payroll is finalized but not paid: its NPD is redone at the new amount and it stays finalized.",
  PAID: "This payroll is already paid, so its NPD can't change. What it took above the new amount counts as extra below.",
};

interface Props {
  employeeId: number;
  employeeName: string;
  /** The payroll it's changed from; omitted = the employee's latest payroll. */
  runId?: number;
  onDone: (run: PayrollRun | null, message: string) => void;
  onClose: () => void;
}

export function ChangeNpdModal({ employeeId, employeeName, runId, onDone, onClose }: Props) {
  const [mode, setMode] = useState<"amount" | "percent">("amount");
  // The plan as it stands: target (one month's salary) and current monthly amount.
  const [base, setBase] = useState<NpdChangePreview | null>(null);
  const [value, setValue] = useState("");
  // The last preview answer, tagged with the amount it was for, so a stale one is never shown.
  const [result, setResult] = useState<{ amount: number; preview: NpdChangePreview | null; error: string | null } | null>(null);
  const [excess, setExcess] = useState<NpdExcessChoice>("KEEP");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // TAFSD-742: how much actually goes back ("" = all of the extra), and whether it already went out by IBFT etc.
  const [returnValue, setReturnValue] = useState("");
  const [alreadySent, setAlreadySent] = useState(false);
  const [sent, setSent] = useState<PaidOutside>(emptyPaidOutside);
  const canRecordPaid = usePayrollAccess().can("disburse");
  // TAFSD-743: the remaining months set by hand instead of equal months of the new amount.
  const [customMonths, setCustomMonths] = useState(false);
  const [months, setMonths] = useState<MonthAmounts>({});

  // NPD's target is one month's salary, so a percentage is of that.
  const monthlyPay = base?.total_amount;
  const newMonthly =
    mode === "percent" && monthlyPay ? Math.round(((Number(value) || 0) / 100) * monthlyPay * 100) / 100 : Number(value) || 0;
  const answer = newMonthly > 0 && result?.amount === newMonthly ? result : null;
  const preview = answer?.preview ?? null;
  const loading = newMonthly > 0 && !answer;
  const shownError = error ?? answer?.error ?? null;

  useEffect(() => {
    let cancelled = false;
    hrService
      .previewNpdChange(employeeId, { run_id: runId })
      .then((p) => {
        if (!cancelled) setBase(p);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, "Couldn't load this employee's NPD."));
      });
    return () => {
      cancelled = true;
    };
  }, [employeeId, runId]);

  // Debounced preview as the amount is typed.
  useEffect(() => {
    if (!(newMonthly > 0)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      hrService
        .previewNpdChange(employeeId, { run_id: runId, new_monthly: newMonthly })
        .then((p) => {
          if (cancelled) return;
          setResult({ amount: newMonthly, preview: p, error: null });
          if (p.over_collected <= 0) setExcess("KEEP");
        })
        .catch((err) => {
          if (cancelled) return;
          setResult({ amount: newMonthly, preview: null, error: errorMessage(err, "Couldn't work out the change.") });
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [employeeId, runId, newMonthly]);

  const over = preview?.over_collected ?? 0;
  const givingBack = over > 0 && excess !== "KEEP";
  const giveBack = givingBack ? (returnValue === "" ? over : Number(returnValue) || 0) : 0;
  const giveBackValid = !givingBack || (giveBack > 0 && giveBack <= over + 0.001);
  // A draft line can still change; record money already sent once the payroll is finalized.
  const sentAllowed = excess === "RETURN_THIS_RUN" && canRecordPaid && !!preview && preview.line_state !== "DRAFT";
  const recordSent = alreadySent && sentAllowed;

  const schedule = preview
    ? (() => {
        const remaining = Math.round((preview.keep.remaining + giveBack) * 100) / 100;
        return { remaining, schedule: scheduleFor(remaining, newMonthly) };
      })()
    : null;
  const firstCycle = preview ? nextCollectionCycle(preview.first_cycle_start, true) : null;
  const useCustom = customMonths && !!schedule && schedule.remaining > 0 && !!firstCycle;
  const monthCheck = useCustom ? checkMonthAmounts(months, schedule.remaining, firstCycle) : null;
  const customSchedule = useCustom && monthCheck?.ok ? monthAmountsToSchedule(months, firstCycle)?.amounts ?? null : null;

  const startCustom = () => {
    if (schedule && firstCycle) setMonths(scheduleToMonthAmounts(schedule.schedule, firstCycle));
    setCustomMonths(true);
  };

  const canSave =
    !!preview &&
    !!reason.trim() &&
    giveBackValid &&
    (!recordSent || paidOutsideReady(sent)) &&
    (!useCustom || !!customSchedule);

  const handleSave = async () => {
    if (!preview || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      const partial = givingBack && Math.abs(giveBack - over) > 0.001;
      const run = await hrService.changeNpd(employeeId, {
        run_id: runId,
        new_monthly: newMonthly,
        excess: over > 0 ? excess : "KEEP",
        reason: reason.trim(),
        ...(partial ? { return_amount: Math.round(giveBack * 100) / 100 } : {}),
        ...(recordSent ? { paid_outside: paidOutsidePayload(sent) } : {}),
        ...(customSchedule ? { schedule: customSchedule } : {}),
      });
      const kept = over - giveBack;
      const extra =
        over > 0
          ? excess === "KEEP"
            ? ` ${formatPkr(over)} stays in the deposit.`
            : ` ${formatPkr(giveBack)} ${
                recordSent ? "recorded as already given back" : `will be given back in ${excess === "RETURN_THIS_RUN" ? "this" : "next month's"} payroll`
              }${kept > 0.001 ? `; ${formatPkr(kept)} stays in the deposit` : ""}.`
          : "";
      const monthsNote = customSchedule ? ` The rest is collected over the ${customSchedule.length} month${customSchedule.length === 1 ? "" : "s"} you set.` : "";
      onDone(run, `NPD for ${employeeName} changed to ${formatPkr(newMonthly)} a month.${extra}${monthsNote}`);
    } catch (err) {
      setError(errorMessage(err, "Failed to change NPD."));
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className={`w-full ${useCustom ? "max-w-2xl" : "max-w-lg"} bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
          <div className="flex items-center gap-2">
            <PiggyBank className="h-5 w-5 text-zinc-400" />
            <div>
              <p className="text-[15px] font-black text-zinc-900 dark:text-zinc-100">Change NPD · {employeeName}</p>
              {base && (
                <p className="text-[11px] text-zinc-400">
                  Deposit target {formatPkr(base.total_amount)} · now {formatPkr(base.current_monthly)} a month (
                  {Math.round((base.current_monthly / base.total_amount) * 1000) / 10}%)
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-zinc-400" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <label htmlFor="npd-new" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                  New monthly NPD {mode === "amount" ? "(₨)" : "(% of salary)"}
                </label>
                <input
                  id="npd-new"
                  type="number"
                  min={0}
                  step={mode === "amount" ? "0.01" : "0.5"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={mode === "amount" ? "e.g. 4000" : "e.g. 10"}
                  className="w-full h-10 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
                />
              </div>
              {monthlyPay ? (
                <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl" role="radiogroup" aria-label="Enter as">
                  {(["amount", "percent"] as const).map((m) => (
                    <button
                      key={m}
                      role="radio"
                      aria-checked={mode === m}
                      onClick={() => {
                        setMode(m);
                        setValue("");
                      }}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold ${mode === m ? "bg-white dark:bg-zinc-800 shadow-sm" : "text-zinc-500"}`}
                    >
                      {m === "amount" ? "₨" : "%"}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            {mode === "percent" && newMonthly > 0 && (
              <p className="text-[11px] text-zinc-500">
                = {formatPkr(newMonthly)} a month ({value}% of the {formatPkr(monthlyPay ?? 0)} target, one month&apos;s salary)
              </p>
            )}
          </div>

          {loading && (
            <p className="text-xs text-zinc-400 flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> Working it out…
            </p>
          )}

          {shownError && (
            <div className="flex items-center gap-2 px-4 py-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{shownError}</span>
            </div>
          )}

          {preview && !loading && (
            <>
              {preview.line_state && (
                <p className="text-[11px] text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/20 rounded-xl px-3 py-2">
                  {preview.cycle_label}: {LINE_STATE_NOTE[preview.line_state]}
                </p>
              )}

              <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-zinc-500">
                    <tr>
                      <th className="text-left font-semibold px-3 py-2">Collected</th>
                      <th className="text-right font-semibold px-3 py-2">Taken (₨)</th>
                      <th className="text-right font-semibold px-3 py-2">At new amount (₨)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.collected.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-2 text-zinc-400">
                          Nothing collected yet.
                        </td>
                      </tr>
                    ) : (
                      preview.collected.map((c, i) => (
                        <tr key={i} className="border-t border-zinc-100 dark:border-zinc-800">
                          <td className="px-3 py-1.5">{c.cycle}</td>
                          <td className="px-3 py-1.5 text-right font-mono">{c.amount.toLocaleString()}</td>
                          <td className="px-3 py-1.5 text-right font-mono">{c.at_new_rate.toLocaleString()}</td>
                        </tr>
                      ))
                    )}
                    <tr className="border-t border-zinc-200 dark:border-zinc-700 font-bold">
                      <td className="px-3 py-2">Extra collected</td>
                      <td colSpan={2} className={`px-3 py-2 text-right ${preview.over_collected > 0 ? "text-amber-600" : "text-zinc-500"}`}>
                        {formatPkr(preview.over_collected)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {preview.over_collected > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">
                    What happens to the extra {formatPkr(preview.over_collected)}
                  </legend>
                  {(
                    [
                      { id: "KEEP", label: "Keep it in the deposit", sub: `NPD finishes sooner: ${describeSchedule(preview.keep.schedule)}.` },
                      {
                        id: "RETURN_THIS_RUN",
                        label: "Give it back in this payroll",
                        sub: `Added to this payroll as "NPD returned". The deposit then collects ${describeSchedule(preview.give_back.schedule)}.`,
                        disabled: !preview.run_id,
                      },
                      {
                        id: "RETURN_NEXT_RUN",
                        label: "Give it back in next month's payroll",
                        sub: `Added to next month's line. The deposit then collects ${describeSchedule(preview.give_back.schedule)}.`,
                        disabled: !preview.run_id,
                      },
                    ] as { id: NpdExcessChoice; label: string; sub: string; disabled?: boolean }[]
                  ).map((o) => (
                    <label key={o.id} className={`flex items-start gap-2 text-sm ${o.disabled ? "opacity-50" : "cursor-pointer"}`}>
                      <input
                        type="radio"
                        name="npd-excess"
                        checked={excess === o.id}
                        disabled={o.disabled}
                        onChange={() => setExcess(o.id)}
                        className="mt-1"
                      />
                      <span>
                        <span className="font-semibold">{o.label}</span>
                        <span className="block text-[11px] text-zinc-500">{o.sub}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}

              {givingBack && (
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-3 space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="npd-return-amount" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                      Amount given back (₨)
                    </label>
                    <input
                      id="npd-return-amount"
                      type="number"
                      min={0}
                      max={over}
                      step="0.01"
                      value={returnValue}
                      onChange={(e) => setReturnValue(e.target.value)}
                      placeholder={over.toFixed(2)}
                      className="w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm"
                    />
                    <p className={`text-[11px] ${giveBackValid ? "text-zinc-500" : "text-rose-600"}`}>
                      {giveBackValid
                        ? giveBack < over - 0.001
                          ? `${formatPkr(over - giveBack)} of the extra stays in the deposit.`
                          : "All of the extra. Enter less if less was actually given back."
                        : `Between ₨ 0.01 and ${formatPkr(over)}.`}
                    </p>
                  </div>
                  {excess === "RETURN_THIS_RUN" && canRecordPaid && (
                    <>
                      <label className={`flex items-start gap-2 text-sm ${sentAllowed ? "cursor-pointer" : "opacity-60"}`}>
                        <input
                          type="checkbox"
                          checked={recordSent}
                          disabled={!sentAllowed}
                          onChange={(e) => setAlreadySent(e.target.checked)}
                          className="mt-1"
                        />
                        <span>
                          <span className="font-semibold">Already given back outside payroll</span>
                          <span className="block text-[11px] text-zinc-500">
                            {sentAllowed
                              ? "Sent by IBFT, cash or cheque already. It's recorded as paid on that day and won't be paid again."
                              : "Finalize this payroll first."}
                          </span>
                        </span>
                      </label>
                      {recordSent && <PaidOutsideFields idPrefix="npd-sent" value={sent} onChange={setSent} />}
                    </>
                  )}
                </div>
              )}

              {schedule && schedule.remaining > 0 ? (
                <fieldset className="space-y-2">
                  <legend className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">
                    Remaining months · {formatPkr(schedule.remaining)} left to collect
                  </legend>
                  <label className="flex items-start gap-2 text-sm cursor-pointer">
                    <input type="radio" name="npd-months" checked={!customMonths} onChange={() => setCustomMonths(false)} className="mt-1" />
                    <span>
                      <span className="font-semibold">Equal months of {formatPkr(newMonthly)}</span>
                      <span className="block text-[11px] text-zinc-500">{describeSchedule(schedule.schedule)}.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-sm cursor-pointer">
                    <input type="radio" name="npd-months" checked={customMonths} onChange={startCustom} className="mt-1" />
                    <span>
                      <span className="font-semibold">Set the months myself</span>
                      <span className="block text-[11px] text-zinc-500">
                        Pick which payroll months collect and how much in each. They must add up to {formatPkr(schedule.remaining)}.
                      </span>
                    </span>
                  </label>
                  {useCustom && firstCycle && (
                    <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 p-3 space-y-2">
                      <PayrollMonthPicker
                        total={schedule.remaining}
                        value={months}
                        onChange={setMonths}
                        minMonth={firstCycle}
                        totalLabel="amount left"
                      />
                      {monthCheck && !monthCheck.ok && monthCheck.problem && (
                        <p className="text-xs font-semibold text-rose-600">{monthCheck.problem}</p>
                      )}
                    </div>
                  )}
                </fieldset>
              ) : schedule ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-300">Nothing is left to collect after this change.</p>
              ) : null}

              <div className="space-y-1">
                <label htmlFor="npd-reason" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                  Reason (required)
                </label>
                <input
                  id="npd-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Asked to reduce NPD to 10% from October"
                  className="w-full h-10 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
                />
              </div>
            </>
          )}
        </div>

        <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3 shrink-0">
          <button onClick={onClose} className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || loading || !canSave}
            className="px-6 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm flex items-center gap-2 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {saving ? "Saving…" : "Change NPD"}
          </button>
        </div>
      </div>
    </div>
  );
}
