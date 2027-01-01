"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import {
  hrService,
  DeductionWaivers,
  LineCorrectionComponents,
  LineCorrectionPreview,
  PaidOutside,
  PayrollRun,
  PayrollRunLine,
} from "@/lib/hr.service";
import { PayrollLineDetailModal } from "./PayrollLineDetailModal";
import { PaidOutsideFields, emptyPaidOutside, paidOutsidePayload, paidOutsideReady } from "./PaidOutsideFields";

/**
 * TAFSD-745: correct a finalized (or paid) line's attendance deductions
 * without un-finalizing it. The line is shown as attendance has it today;
 * switching deductions off, letting days off and fixing days only change what
 * is shown here. The difference from the line as it stands is then recorded
 * as an adjustment, paid in this payroll or the next, or already paid outside.
 */

const COMPONENT_LABEL: Record<keyof LineCorrectionComponents, string> = {
  absence_deduction: "Absence",
  half_day_deduction: "Half day",
  late_deduction: "Late arrival",
  early_leave_deduction: "Early leaving",
  break_deduction: "Break",
  vacation_deduction: "Vacation",
};

function formatPkr(value: number): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function errorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return (Array.isArray(msg) ? msg.join(" ") : msg) || fallback;
}

interface Props {
  run: PayrollRun;
  line: PayrollRunLine;
  canPay: boolean;
  onRecorded: (run: PayrollRun, message: string) => void;
}

export function LineRecalculatePanel({ run, line, canPay, onRecorded }: Props) {
  // null until the first answer says which let-offs are in effect now.
  const [waivers, setWaivers] = useState<DeductionWaivers | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${reloadKey}|${waivers ? JSON.stringify(waivers) : ""}`;
  const fetched = useRef<string | null>(null);
  // The last answer, tagged with what it was for, so a stale one is never shown.
  const [result, setResult] = useState<{ key: string; preview: LineCorrectionPreview | null; error: string | null } | null>(null);

  const [reason, setReason] = useState("");
  const [applyIn, setApplyIn] = useState<"THIS_RUN" | "NEXT_RUN">("NEXT_RUN");
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [paid, setPaid] = useState<PaidOutside>(emptyPaidOutside);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (fetched.current === key) return;
    fetched.current = key;
    let cancelled = false;
    hrService
      .previewLineCorrection(run.id, line.employee_id, waivers ?? undefined)
      .then((p) => {
        if (cancelled) return;
        if (waivers) {
          setResult({ key, preview: p, error: null });
          return;
        }
        // First answer: start from the let-offs in effect, filed under that key so it isn't asked twice.
        const next = `${key}${JSON.stringify(p.current.waivers)}`;
        fetched.current = next;
        setResult({ key: next, preview: p, error: null });
        setWaivers(p.current.waivers);
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, preview: null, error: errorMessage(err, "Couldn't work the line out again.") });
      });
    return () => {
      cancelled = true;
    };
  }, [key, run.id, line.employee_id, waivers]);

  const answer = result?.key === key ? result : null;
  const preview = answer?.preview ?? null;
  const loading = !answer;
  // Keep the last preview on screen while the next one loads, so the day list doesn't jump.
  const shown = preview ?? result?.preview ?? null;

  const diff = preview?.difference ?? 0;
  const hasDiff = Math.abs(diff) >= 0.005;
  const recordPaid = alreadyPaid && applyIn === "THIS_RUN" && canPay;
  const canRecord = !!preview && hasDiff && !!reason.trim() && (!recordPaid || paidOutsideReady(paid));

  const handleRecord = async () => {
    if (!preview || !waivers || !canRecord) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await hrService.recordLineCorrection(run.id, line.employee_id, {
        waivers,
        expected_amount: Math.round(diff * 100) / 100,
        reason: reason.trim(),
        apply_in: applyIn,
        ...(recordPaid ? { paid_outside: paidOutsidePayload(paid) } : {}),
      });
      const what = diff > 0 ? `${formatPkr(diff)} more to pay` : `${formatPkr(-diff)} to recover`;
      onRecorded(
        updated,
        `Correction recorded: ${what}${
          recordPaid ? ", already paid outside payroll" : applyIn === "THIS_RUN" ? " in this payroll" : " in next month's payroll"
        }.`,
      );
    } catch (err) {
      setSaveError(errorMessage(err, "Couldn't record the correction."));
      // The numbers may have moved (attendance changed, or someone else recorded one): ask again.
      setReloadKey((k) => k + 1);
    } finally {
      setSaving(false);
    }
  };

  // The line as it would read after this correction: the finalized line with these deductions instead.
  // Memoised: the day list resets whenever it gets a new line object.
  const shownLine: PayrollRunLine = useMemo(
    () =>
      shown
        ? {
            ...line,
            ...shown.attendance,
            deduction_waivers: shown.proposed.waivers,
            total_deductions: Number(line.total_deductions) - (shown.finalized.total - shown.proposed.total),
            net_pay: Number(line.net_pay) + (shown.finalized.total - shown.proposed.total),
          }
        : line,
    [shown, line],
  );

  const changed = shown
    ? (Object.keys(COMPONENT_LABEL) as (keyof LineCorrectionComponents)[]).filter(
        (k) => Math.abs(shown.current.components[k] - shown.proposed.components[k]) >= 0.005,
      )
    : [];

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* What changes */}
      <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3 shrink-0">
        <p className="flex items-start gap-1.5 text-[11px] text-zinc-500">
          <Info className="h-3.5 w-3.5 mt-px shrink-0" />
          <span>
            Switch deductions off, let days off or fix a day below. The finalized line stays as it is; only the difference is
            recorded, as an adjustment. Absence, half day, late, early leaving and break are worked out again. NPD has its own
            Change NPD; EOBI, tax, loans, sandwich and consecutive-late stay as finalized.
          </span>
        </p>

        {(answer?.error || saveError) && (
          <div className="flex items-center gap-2 px-3 py-2 bg-rose-50 border border-rose-100 rounded-xl text-rose-700 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="flex-1">{saveError ?? answer?.error}</span>
          </div>
        )}

        {shown && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
              <p className="text-[10px] font-bold text-zinc-400 uppercase">
                {shown.current.correction_id ? `Deductions after ${shown.corrections} correction${shown.corrections === 1 ? "" : "s"}` : "Deductions as finalized"}
              </p>
              <p className="text-sm font-black text-zinc-900 dark:text-white">{formatPkr(shown.current.total)}</p>
            </div>
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/50 p-2.5">
              <p className="text-[10px] font-bold text-zinc-400 uppercase">Worked out again</p>
              <p className="text-sm font-black text-zinc-900 dark:text-white flex items-center justify-center gap-1.5">
                {loading && <Loader2 className="h-3 w-3 animate-spin text-zinc-400" />}
                {formatPkr(shown.proposed.total)}
              </p>
            </div>
            <div
              className={`rounded-xl p-2.5 ${
                !hasDiff || loading ? "bg-zinc-50 dark:bg-zinc-900/50" : diff > 0 ? "bg-emerald-50 dark:bg-emerald-950/20" : "bg-rose-50 dark:bg-rose-950/20"
              }`}
            >
              <p className="text-[10px] font-bold text-zinc-400 uppercase">
                {loading ? "Difference" : !hasDiff ? "No difference" : diff > 0 ? "Pay more" : "Recover"}
              </p>
              <p
                className={`text-sm font-black ${
                  !hasDiff || loading ? "text-zinc-500" : diff > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                }`}
              >
                {formatPkr(Math.abs(loading ? 0 : diff))}
              </p>
            </div>
          </div>
        )}

        {shown && changed.length > 0 && (
          <ul className="text-[11px] text-zinc-600 dark:text-zinc-300 flex flex-wrap gap-x-4 gap-y-0.5">
            {changed.map((k) => (
              <li key={k}>
                {COMPONENT_LABEL[k]}: {formatPkr(shown.current.components[k])} → <strong>{formatPkr(shown.proposed.components[k])}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The line, day by day. A flex chain, not h-full, so the line's own
          scroll area gets a real height in every browser. */}
      <div className="flex-1 min-h-0 flex flex-col">
        {shown ? (
          <PayrollLineDetailModal
            campusId={run.campus_id}
            isFinal
            line={shownLine}
            onClose={() => undefined}
            embedded
            correction={{
              waivers: waivers ?? shown.proposed.waivers,
              onWaiversChange: (next) => {
                setSaveError(null);
                setWaivers(next);
              },
              onAttendanceSaved: () => {
                setSaveError(null);
                setReloadKey((k) => k + 1);
              },
              busy: loading || saving,
            }}
          />
        ) : (
          <p className="p-6 text-xs text-zinc-400 flex items-center gap-1.5">
            {answer?.error ? null : (
              <>
                <Loader2 className="h-3 w-3 animate-spin" /> Working the line out again…
              </>
            )}
          </p>
        )}
      </div>

      {/* Record the difference */}
      {preview && hasDiff && (
        <div className="px-6 py-4 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3 shrink-0 max-h-[40%] overflow-y-auto">
          <div className="space-y-1">
            <label htmlFor="recalc-reason" className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
              Reason (required)
            </label>
            <input
              id="recalc-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder="e.g. Break was wrongly counted after shift end"
              className="w-full h-9 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
            />
          </div>
          <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
            <legend className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">
              {diff > 0 ? "Pay it" : "Recover it"}
            </legend>
            {(
              [
                { id: "THIS_RUN", label: "In this payroll" },
                { id: "NEXT_RUN", label: "In next month's payroll" },
              ] as const
            ).map((o) => (
              <label key={o.id} className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                <input type="radio" name="recalc-apply" checked={applyIn === o.id} onChange={() => setApplyIn(o.id)} />
                {o.label}
              </label>
            ))}
          </fieldset>
          {applyIn === "THIS_RUN" && canPay && (
            <>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={alreadyPaid} onChange={(e) => setAlreadyPaid(e.target.checked)} className="mt-1" />
                <span>
                  <span className="font-semibold">Already {diff > 0 ? "paid" : "recovered"} outside payroll</span>
                  <span className="block text-[11px] text-zinc-500">
                    Sent by IBFT, cash or cheque already. It&apos;s recorded as paid on that day and won&apos;t be paid again.
                  </span>
                </span>
              </label>
              {recordPaid && <PaidOutsideFields idPrefix="recalc-paid" value={paid} onChange={setPaid} />}
            </>
          )}
          <div className="flex justify-end">
            <button
              onClick={handleRecord}
              disabled={saving || loading || !canRecord}
              className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Record {diff > 0 ? `${formatPkr(diff)} to pay` : `${formatPkr(-diff)} to recover`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
