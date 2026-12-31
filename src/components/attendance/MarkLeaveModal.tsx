"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarPlus, Loader2, Search, X, XCircle } from "lucide-react";
import { hrService } from "@/lib/hr.service";
import { HandSetDaysWarning } from "@/components/attendance/HandSetDaysWarning";
import {
  handSetDaysOf,
  handSetHold,
  leaveDayLabel,
  leavesService,
  paidChoiceHint,
  type HandSetChoice,
  MarkableLeaveType,
  MarkLeaveBody,
  MarkLeaveCheck,
  MarkLeaveResult,
} from "@/lib/leaves.service";

/**
 * TAFSD-624: HR puts an employee on leave of any type without a request from
 * them. Saved already approved; attendance is written the way approving a
 * request writes it. Used from the Leave Requests page (pick an employee) and
 * from an employee's attendance page (employee fixed).
 *
 * Every change is checked against POST /hr/leaves/mark/check, which saves
 * nothing: it says which days will be marked, what refuses the leave outright
 * (an overlapping leave, a finalised payroll), and which leave-type rules it
 * breaks. Those rules HR may override, but only after ticking the warning.
 *
 * TAFSD-895: days HR set by hand are listed with what they were set to, and HR
 * chooses whether the leave changes them or keeps them, with a reason.
 */

type PickedEmployee = { id: number; full_name: string | null; employee_code: string | null };

/** Today on the user's own calendar (Karachi), not UTC's: before 5 AM they differ. */
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
}

function parseApiError(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(". ");
  if (typeof msg === "string" && msg.trim()) return msg;
  return fallback;
}

const employeeLabel = (e: PickedEmployee) =>
  `${e.full_name ?? "Employee"}${e.employee_code ? ` (${e.employee_code})` : ""}`;

export function MarkLeaveModal({
  open,
  onClose,
  onSaved,
  employee: fixedEmployee,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (result: MarkLeaveResult) => void;
  /** Fixes the employee (attendance page). Omit to pick one. */
  employee?: PickedEmployee | null;
}) {
  const [types, setTypes] = useState<MarkableLeaveType[]>([]);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [picked, setPicked] = useState<PickedEmployee | null>(fixedEmployee ?? null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedEmployee[]>([]);
  const [searching, setSearching] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const [typeCode, setTypeCode] = useState("");
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(todayIso());
  const [isPaid, setIsPaid] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [handSetChoice, setHandSetChoice] = useState<HandSetChoice | null>(null);
  const [handSetReason, setHandSetReason] = useState("");

  const [check, setCheck] = useState<MarkLeaveCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const type = types.find((t) => t.code === typeCode) ?? null;

  // Fresh form every time it opens.
  useEffect(() => {
    if (!open) return;
    setPicked(fixedEmployee ?? null);
    setQuery("");
    setResults([]);
    setTypeCode("");
    setStartDate(todayIso());
    setEndDate(todayIso());
    setIsPaid(null);
    setReason("");
    setOverride(false);
    setHandSetChoice(null);
    setHandSetReason("");
    setCheck(null);
    setCheckError(null);
    setSaveError(null);
  }, [open, fixedEmployee]);

  useEffect(() => {
    if (!open || types.length) return;
    leavesService
      .markTypes()
      .then(setTypes)
      .catch((err) => setTypesError(parseApiError(err, "Could not load leave types.")));
  }, [open, types.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setResultsOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [open, saving, onClose]);

  // Employee search (server-side, scoped), debounced.
  useEffect(() => {
    const q = query.trim();
    if (!open || picked || q.length < 1) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await hrService.searchSimple(q);
        if (!cancelled) {
          setResults(data);
          setResultsOpen(true);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, picked]);

  const body = useMemo<MarkLeaveBody | null>(() => {
    if (!picked || !typeCode || !startDate || !endDate || endDate < startDate) return null;
    return {
      employeeId: picked.id,
      leaveTypeCode: typeCode,
      startDate,
      endDate,
      reason: reason.trim(),
      ...(type?.paid_choice && isPaid !== null ? { isPaid } : {}),
    };
  }, [picked, typeCode, startDate, endDate, reason, type, isPaid]);

  // Re-check whenever who, what or when changes (not on every reason keystroke).
  const checkKey = body ? `${body.employeeId}|${body.leaveTypeCode}|${body.startDate}|${body.endDate}` : "";
  useEffect(() => {
    if (!open || !body) {
      setCheck(null);
      setCheckError(null);
      return;
    }
    let cancelled = false;
    setOverride(false);
    setHandSetChoice(null);
    const timer = setTimeout(async () => {
      setChecking(true);
      setCheckError(null);
      try {
        const data = await leavesService.checkMark({ ...body, reason: body.reason || "-" });
        if (!cancelled) setCheck(data);
      } catch (err) {
        if (!cancelled) {
          setCheck(null);
          setCheckError(parseApiError(err, "Could not check these dates."));
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, checkKey]);

  const issues = check?.rule_issues ?? [];
  const blocking = check?.blocking ?? [];
  const handSet = check ? handSetDaysOf(check) : [];
  // An older backend sends only manual_days and cannot save the reason.
  const askHandSetReason = !!check?.hand_set_days;
  const handSetHeld = handSetHold(handSet, handSetChoice, handSetReason, askHandSetReason);
  const changeHandSet = handSetChoice === "change" && askHandSetReason;
  // The days the leave writes: the working days, plus the hand-set ones if HR changes them.
  const markedDays = check
    ? changeHandSet
      ? [...check.working_days, ...handSet.map((day) => day.date)].sort()
      : check.working_days
    : [];
  const missing = !picked
    ? "Choose an employee"
    : !typeCode
      ? "Choose a leave type"
      : endDate < startDate
        ? "End date must be on or after the start date"
        : type?.paid_choice && isPaid === null
          ? "Choose Paid or Unpaid"
          : !reason.trim()
            ? "Write a reason"
            : null;
  const canSave =
    !missing &&
    !!check &&
    !checking &&
    !saving &&
    blocking.length === 0 &&
    (issues.length === 0 || override) &&
    !handSetHeld;

  const save = async () => {
    if (!body || !canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await leavesService.mark({
        ...body,
        ...(issues.length ? { overrideRules: true } : {}),
        ...(handSet.length && askHandSetReason
          ? { handSetReason: handSetReason.trim(), overrideHandSet: changeHandSet }
          : {}),
      });
      onSaved(result);
    } catch (err) {
      setSaveError(parseApiError(err, "Could not mark the leave."));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const field = "w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="mark-leave-title">
      <button type="button" className="absolute inset-0 bg-black/40" onClick={() => !saving && onClose()} aria-label="Close" />
      <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 h-full shadow-xl overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="mark-leave-title" className="text-lg font-bold flex items-center gap-2">
              <CalendarPlus className="h-5 w-5 text-primary" /> Mark leave
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Saved as approved, without a request from the employee. They get a notice.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Employee */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="mark-leave-employee">Employee</label>
          {picked ? (
            <div className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 h-10 text-sm">
              <span className="truncate">{employeeLabel(picked)}</span>
              {!fixedEmployee && (
                <button type="button" className="text-xs text-primary font-medium" onClick={() => setPicked(null)}>
                  Change
                </button>
              )}
            </div>
          ) : (
            <div className="relative" ref={searchRef}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                id="mark-leave-employee"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => results.length && setResultsOpen(true)}
                placeholder="Search by name or employee code"
                className={`${field} pl-9`}
                autoComplete="off"
              />
              {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-zinc-400" />}
              {resultsOpen && query.trim() && !searching && (
                <div className="absolute z-10 mt-1 w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg max-h-60 overflow-y-auto">
                  {results.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-zinc-500">No employee in your scope matches.</p>
                  ) : (
                    results.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setPicked(r);
                          setQuery("");
                          setResultsOpen(false);
                        }}
                        className="block w-full text-left px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        {employeeLabel(r)}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Leave type */}
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium mb-1.5">Leave type</legend>
          {typesError ? (
            <p className="text-sm text-rose-600">{typesError}</p>
          ) : types.length === 0 ? (
            <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {types.map((t) => (
                <label
                  key={t.code}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-sm text-center transition-colors ${
                    typeCode === t.code
                      ? "border-primary bg-primary/5 font-medium"
                      : "border-zinc-200 dark:border-zinc-700 hover:border-primary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="mark-leave-type"
                    className="sr-only"
                    checked={typeCode === t.code}
                    onChange={() => {
                      setTypeCode(t.code);
                      setIsPaid(null);
                      if (t.single_day) setEndDate(startDate);
                    }}
                  />
                  {t.name.replace(/ leave$/i, "")}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        {type?.paid_choice && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium mb-1.5">Pay</legend>
            <div className="grid grid-cols-2 gap-2">
              {([
                { value: true, label: "Paid", hint: paidChoiceHint(type?.code) },
                { value: false, label: "Unpaid", hint: "Deducted in payroll" },
              ] as const).map((opt) => (
                <label
                  key={opt.label}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-sm transition-colors ${
                    isPaid === opt.value
                      ? "border-primary bg-primary/5"
                      : "border-zinc-200 dark:border-zinc-700 hover:border-primary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="mark-leave-paid"
                    className="sr-only"
                    checked={isPaid === opt.value}
                    onChange={() => setIsPaid(opt.value)}
                  />
                  <span className="block font-medium">{opt.label}</span>
                  <span className="block text-xs text-zinc-500">{opt.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {/* Dates */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="mark-leave-start">From</label>
            <input
              id="mark-leave-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                const v = e.target.value;
                // Keep a one-day leave one day, and the range the right way round.
                if (endDate === startDate || endDate < v) setEndDate(v);
                setStartDate(v);
              }}
              className={field}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="mark-leave-end">To</label>
            <input
              id="mark-leave-end"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={field}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="mark-leave-reason">Reason</label>
          <textarea
            id="mark-leave-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
            placeholder="Why HR is entering it. The employee sees this."
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm min-h-[80px] focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        {/* What it will do */}
        {checking && (
          <p className="flex items-center gap-2 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking these dates…
          </p>
        )}
        {checkError && !checking && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
            {checkError}
          </div>
        )}
        {check && !checking && (
          <div className="space-y-3">
            {blocking.length > 0 ? (
              <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
                <p className="font-medium flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" /> Can&apos;t mark this leave
                </p>
                <ul className="mt-1 list-disc pl-5 space-y-0.5">
                  {blocking.map((b) => <li key={b}>{b}</li>)}
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-sm">
                {markedDays.length === 0 ? (
                  <p className="text-zinc-600 dark:text-zinc-300">
                    {handSet.length > 0
                      ? "No attendance day changes yet: every working day in these dates was already set by hand. The leave is still recorded."
                      : "None of these dates is a working day for this employee, so no attendance day changes. The leave is still recorded."}
                  </p>
                ) : (
                  <>
                    <p className="font-medium">
                      {markedDays.length} working day{markedDays.length === 1 ? "" : "s"} marked as {check.leave_type.name.toLowerCase()}
                      {check.is_paid === false ? " (unpaid)" : ""}
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5">{markedDays.map(fmtDay).join(", ")}</p>
                  </>
                )}
              </div>
            )}

            {blocking.length === 0 && (
              <HandSetDaysWarning
                days={handSet}
                choice={handSetChoice}
                onChoice={setHandSetChoice}
                changeTo={leaveDayLabel(type?.code, type?.paid_choice ? isPaid : type?.is_paid)}
                reason={handSetReason}
                onReason={askHandSetReason ? setHandSetReason : undefined}
              />
            )}

            {blocking.length === 0 && issues.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300 space-y-2">
                <p className="font-medium flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Breaks the {check.leave_type.name.toLowerCase()} rules
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {issues.map((i) => <li key={i}>{i}</li>)}
                </ul>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={override}
                    onChange={(e) => setOverride(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Enter it anyway. The override is recorded in the audit log.</span>
                </label>
              </div>
            )}
          </div>
        )}

        {saveError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
            {saveError}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 py-2 text-sm font-medium disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            title={
              missing ??
              (issues.length && !override
                ? "Tick the override to enter it anyway"
                : (handSetHeld ?? undefined))
            }
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground py-2 text-sm font-medium disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
            Mark leave
          </button>
        </div>
        {missing && <p className="text-xs text-zinc-500 text-right -mt-3">{missing}</p>}
      </div>
    </div>
  );
}
