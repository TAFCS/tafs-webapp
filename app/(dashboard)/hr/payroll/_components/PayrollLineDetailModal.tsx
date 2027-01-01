"use client";

import { useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import {
  X, Loader2, AlertTriangle, RefreshCw, Coffee,
  CheckCircle2, Clock, AlertCircle, Timer, History, MapPin, UserCog, Plus, Trash2,
} from "lucide-react";
import { hrService, PayrollRun, PayrollRunLine, AttendanceLineBase, DayBreakdownEntry, DayClassification, DeductionKind, DeductionWaivers, CycleTenure } from "@/lib/hr.service";
import { BASE_KINDS, CycleDeductionSwitches, DayDeductionLetOff, applyWaiverChange, emptyWaivers } from "./DeductionWaivers";
import { Tag } from "@/components/ui";
import { attendanceService, StaffAttendanceStatus, StaffDayHistory } from "@/lib/attendance.service";
import { AttendanceTagBadges } from "./AttendanceTagBadges";
import { PayrollRecoveryCyclePanel } from "./PayrollRecoveryCyclePanel";
import { isDayOverridable, useOverrideCutoff } from "@/lib/attendance-override-cutoff";

// ── Segment types & styles ────────────────────────────────────────────────────

type SegType = "WORK" | "BREAK" | "OVERTIME" | "DAY_OFF";

const SEG: Record<SegType, { bg: string; label: string }> = {
  WORK:     { bg: "bg-emerald-500",               label: "Working" },
  BREAK:    { bg: "bg-blue-400",                  label: "Break" },
  OVERTIME: { bg: "bg-amber-500",                 label: "Overtime" },
  DAY_OFF:  { bg: "bg-zinc-300 dark:bg-zinc-700", label: "Day Off" },
};

const PILL: Record<DayClassification, { cls: string; label: string }> = {
  PRESENT:      { cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", label: "Present" },
  LATE:         { cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",         label: "Late" },
  HALF_DAY:     { cls: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",     label: "Half Day" },
  ABSENT:       { cls: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",             label: "Absent" },
  EXCUSED:      { cls: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400",                 label: "Excused" },
  SICK_LEAVE:   { cls: "bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400",     label: "Sick Leave" },
  CASUAL_LEAVE: { cls: "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",             label: "Casual Leave" },
  ANNUAL_LEAVE: { cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400",     label: "Annual Leave" },
  UNPAID_LEAVE: { cls: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",             label: "Unpaid Leave" },
  UNRESOLVED:   { cls: "bg-amber-200 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300",         label: "Unresolved" },
  DAY_OFF:      { cls: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",                label: "Day Off" },
};

const ALT_STATUSES: { value: StaffAttendanceStatus; label: string }[] = [
  { value: "LATE",     label: "Late" },
  { value: "HALF_DAY", label: "Half Day" },
  { value: "ABSENT",   label: "Absent" },
  { value: "EXCUSED",  label: "Excused" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(value: string): number {
  if (value === "00:00") return 0;
  if (value === "24:00") return 100;
  const d = new Date(value);
  return ((d.getUTCHours() * 60 + d.getUTCMinutes()) / 1440) * 100;
}

function formatPkr(value: number | string): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtT(value: string): string {
  if (value === "00:00" || value === "24:00") return value;
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  });
}

function fmtISO(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit", minute: "2-digit", timeZone: "UTC",
  });
}

/** A real instant (audit/override timestamp), shown in Pakistan time. Punch times use fmtISO. */
function fmtStamp(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi",
  });
}

function fmtDate(s: string): string {
  return new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
}

function dur(start: string, end: string): string {
  if (start === "00:00" || end === "24:00") return "";
  const m = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
  if (m <= 0) return "";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), rm = m % 60;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

function timeToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00.000Z`).toISOString();
}

function buildPreviewSegments(
  status: StaffAttendanceStatus,
  checkInAt: string | null,
  checkOutAt: string | null,
  breaks: Seg[],
): Seg[] {
  if (status === "EXCUSED" || status === "SICK_LEAVE" || status === "CASUAL_LEAVE" || status === "ANNUAL_LEAVE") {
    return [{ type: "DAY_OFF", start: "00:00", end: "24:00" }];
  }
  if (status === "UNPAID_LEAVE" || status === "ABSENT") return [];
  if (!checkInAt) return [];
  if (!checkOutAt || breaks.length === 0) return [{ type: "WORK", start: checkInAt, end: checkOutAt ?? checkInAt }];
  // Same cut as the backend's manualDaySegments: work, broken by each break.
  const segs: Seg[] = [];
  let cursor = checkInAt;
  for (const b of breaks) {
    if (b.start > cursor) segs.push({ type: "WORK", start: cursor, end: b.start });
    segs.push(b);
    cursor = b.end;
  }
  if (checkOutAt > cursor) segs.push({ type: "WORK", start: cursor, end: checkOutAt });
  return segs;
}

/** A break row in the override form: "HH:mm" times as typed. */
interface BreakInput { start: string; end: string; reason: string }

/** The breaks a day already has, as form rows: the override's own, or the punch gaps. */
function breakInputsFrom(day: DayBreakdownEntry): BreakInput[] {
  return ((day.segments ?? []) as Seg[])
    .filter(s => s.type === "BREAK")
    .map(s => ({ start: s.start.slice(11, 16), end: s.end.slice(11, 16), reason: s.reason ?? "" }));
}

function applyManualOverridePreview(
  day: DayBreakdownEntry,
  status: StaffAttendanceStatus,
  checkInTime?: string,
  checkOutTime?: string,
  breaks?: BreakInput[],
): DayBreakdownEntry {
  const clearsPunches = status === "ABSENT" || status === "EXCUSED";
  const checkInAt = clearsPunches
    ? null
    : checkInTime
      ? timeToIso(day.date, checkInTime)
      : day.check_in_at;
  const checkOutAt = clearsPunches
    ? null
    : checkOutTime
      ? timeToIso(day.date, checkOutTime)
      : day.check_out_at;
  const manualWithTimes = !clearsPunches && !!(checkInTime || checkOutTime);
  const breakSegs: Seg[] = clearsPunches
    ? []
    : breaks
      ? breaks
          .map(b => ({ type: "BREAK", start: timeToIso(day.date, b.start), end: timeToIso(day.date, b.end), reason: b.reason.trim() || null }))
          .sort((a, b) => a.start.localeCompare(b.start))
      : ((day.segments ?? []) as Seg[]).filter(s => s.type === "BREAK");
  const breakMinutes = breaks
    ? breakSegs.reduce((sum, b) => sum + Math.round((new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000), 0)
    : clearsPunches || manualWithTimes ? 0 : day.break_minutes;

  return {
    ...day,
    classification: status as DayClassification,
    check_in_at: checkInAt,
    check_out_at: checkOutAt,
    source: "MANUAL",
    // The real name and time arrive with the next load; until then it's this save.
    overridden_by: null,
    overridden_at: new Date().toISOString(),
    segments: buildPreviewSegments(status, checkInAt, checkOutAt, breakSegs),
    break_minutes: clearsPunches ? 0 : breakMinutes,
    late_minutes: 0,
  };
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Seg { type: string; start: string; end: string; isMissingOut?: boolean; reason?: string | null }
interface Tooltip { lines: string[]; x: number; y: number }
type HistoryState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: StaffDayHistory };

type PayFields = Partial<
  Pick<
    PayrollRunLine,
    | "monthly_pay"
    | "total_deductions"
    | "net_pay"
    | "absence_deduction"
    | "half_day_deduction"
    | "late_deduction"
    | "early_leave_deduction"
    | "break_deduction"
    | "sandwich_deduction"
    | "vacation_deduction"
    | "vacation_days"
    | "vacation_pay_percent"
    | "after_leaving_deduction"
    | "consecutive_late_deduction"
    | "eobi_deduction"
    | "income_tax_deduction"
    | "eobi_carried_in"
    | "income_tax_carried_in"
    | "eobi_carried_out"
    | "income_tax_carried_out"
    | "security_deposit_deduction"
    | "loan_deduction"
    | "eobi_employer_cost"
    | "sessi_employer_cost"
    | "eobi_exempt"
    | "sessi_exempt"
    | "deduction_waivers"
  >
>;

/** Names the days a line was not on staff, which payroll does not pay for. */
function offStaffLabel(tenure: CycleTenure | undefined): string {
  if (!tenure) return "Days not on staff";
  const days = tenure.period_days - tenure.in_tenure_days;
  const count = days > 0 ? ` (${days} day${days === 1 ? "" : "s"})` : "";
  if (tenure.rejoined) return `Days not on staff${count}`;
  if (tenure.joined_on && tenure.left_on) return `Before joining & after leaving${count}`;
  if (tenure.joined_on) return `Before joining${count}`;
  if (tenure.left_on) return `After leaving${count}`;
  return `Days not on staff${count}`;
}

interface Props {
  campusId: number;
  isFinal: boolean;
  /** Pay fields are only present when this line belongs to a persisted payroll run (not a bare attendance view). */
  line: AttendanceLineBase & PayFields;
  onClose: () => void;
  initialDate?: string;
  /** Called after a resolve is saved, so a run-less caller (e.g. a dashboard widget) can refetch. */
  onResolved?: () => void;
  /** Whether the user has permission to resolve/override attendance (default: true) */
  canResolve?: boolean;
  /** Only present when this line belongs to a persisted payroll run — offers the "regenerate" banner. */
  regenerate?: {
    runId: number;
    onRegenerated: (run: PayrollRun) => void;
  };
  /** TAFSD-745: drawn inside another window (the Adjustments Recalculate tab): no backdrop, no header. */
  embedded?: boolean;
  /**
   * TAFSD-745: recalculating a finalized line. Let-offs are proposals held by
   * the caller (nothing is saved on the line), and day overrides stay open; the
   * caller works the line out again after each change.
   */
  correction?: {
    waivers: DeductionWaivers;
    onWaiversChange: (next: DeductionWaivers) => void;
    onAttendanceSaved: () => void;
    busy?: boolean;
  };
}

/** The modal frame, or a plain column when embedded in another window. */
function LineShell({ embedded, onClose, children }: { embedded?: boolean; onClose: () => void; children: ReactNode }) {
  if (embedded) {
    return <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-zinc-50 dark:bg-zinc-950">{children}</div>;
  }
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl h-[88vh] bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PayrollLineDetailModal({ campusId, isFinal, line, onClose, onResolved, regenerate, initialDate, canResolve = true, embedded, correction }: Props) {
  const overrideCutoff = useOverrideCutoff();
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [localBreakdown, setLocalBreakdown] = useState(line.daily_breakdown);
  const [resolvingDate, setResolvingDate] = useState<string | null>(null);
  const [form, setForm] = useState<{ checkIn: string; checkOut: string; breaks: BreakInput[] }>({ checkIn: "", checkOut: "", breaks: [] });
  // Override status is picked first and saved with the Save button, so the
  // times typed alongside it are sent together. (The status buttons used to
  // save on click, which recorded the day before any times were entered.)
  const [overrideStatus, setOverrideStatus] = useState<StaffAttendanceStatus>("PRESENT");
  const [saving, setSaving] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [historyOpen, setHistoryOpen] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<Record<string, HistoryState>>({});

  useEffect(() => {
    setLocalBreakdown(line.daily_breakdown);
    setDirty(false);
  }, [line]);

  useEffect(() => {
    if (!initialDate) return;
    const el = scrollContainerRef.current?.querySelector(`[data-date="${initialDate}"]`);
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  }, [initialDate]);

  const emp = line.employee_profiles;
  const name = emp?.full_name ?? `Employee #${line.employee_id}`;

  // ── Tooltip ──────────────────────────────────────────────────────────────────

  const showTip = useCallback((e: React.MouseEvent<HTMLDivElement>, lines: string[]) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTooltip({ lines, x: r.left + r.width / 2, y: r.top });
  }, []);

  const hideTip = useCallback(() => setTooltip(null), []);

  // ── Day history (lazy) ────────────────────────────────────────────────────────

  const loadHistory = useCallback(async (date: string) => {
    setHistory(h => ({ ...h, [date]: { status: "loading" } }));
    try {
      const data = await attendanceService.getStaffDayHistory(line.employee_id, date);
      setHistory(h => ({ ...h, [date]: { status: "ready", data } }));
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setHistory(h => ({ ...h, [date]: { status: "error", message: message ?? "Failed to load history." } }));
    }
  }, [line.employee_id]);

  const toggleHistory = (date: string) => {
    const opening = !historyOpen.has(date);
    setHistoryOpen(prev => {
      const next = new Set(prev);
      if (opening) next.add(date);
      else next.delete(date);
      return next;
    });
    if (opening && (!history[date] || history[date].status === "error")) loadHistory(date);
  };

  // ── Resolve ───────────────────────────────────────────────────────────────────

  const openResolve = (day: DayBreakdownEntry) => {
    setForm({
      checkIn:  day.check_in_at  ? new Date(day.check_in_at).toISOString().slice(11, 16)  : "",
      checkOut: day.check_out_at ? new Date(day.check_out_at).toISOString().slice(11, 16) : "",
      breaks: breakInputsFrom(day),
    });
    setOverrideStatus(
      (["PRESENT", "LATE", "HALF_DAY", "ABSENT", "EXCUSED"] as string[]).includes(day.classification)
        ? (day.classification as StaffAttendanceStatus)
        : "PRESENT",
    );
    setResolvingDate(day.date);
    setError(null);
  };

  const doResolve = async (date: string, status: StaffAttendanceStatus) => {
    const day = localBreakdown.find(d => d.date === date);
    if (!day) return;

    setSaving(date);
    setError(null);
    try {
      const clearsPunches = status === "ABSENT" || status === "EXCUSED" || status === "SICK_LEAVE" || status === "CASUAL_LEAVE" || status === "ANNUAL_LEAVE" || status === "UNPAID_LEAVE";
      const checkInTime = clearsPunches ? undefined : (form.checkIn || undefined);
      const checkOutTime = clearsPunches ? undefined : (form.checkOut || undefined);
      // TAFSD-484: the override's breaks replace the punch gaps. On a missing
      // clock-out fix they're sent only if HR added some, so an untouched
      // form keeps the breaks worked out from the punches.
      const entered = form.breaks.filter(b => b.start || b.end);
      const sendBreaks = !clearsPunches && (day.classification !== "UNRESOLVED" || entered.length > 0);
      const breaks = sendBreaks ? entered : undefined;
      if (breaks?.some(b => !b.start || !b.end)) {
        setError("Each break needs a start and an end time.");
        setSaving(null);
        return;
      }

      const result = await attendanceService.bulkMarkStaff({
        date,
        campus_id: campusId,
        records: [{
          employee_id: line.employee_id,
          status,
          check_in_time: checkInTime,
          check_out_time: checkOutTime,
          breaks: breaks?.map(b => ({ start_time: b.start, end_time: b.end, reason: b.reason.trim() || undefined })),
        }],
      });

      // The server may store a different status than picked (LATE with an
      // on-time clock-in is saved as PRESENT) — show what was actually saved.
      const savedStatus = result.records?.find(r => r.employee_id === line.employee_id)?.status ?? status;
      setLocalBreakdown(prev =>
        prev.map(d =>
          d.date === date
            ? applyManualOverridePreview(d, savedStatus, checkInTime, checkOutTime, breaks)
            : d,
        ),
      );
      if (historyOpen.has(date)) loadHistory(date);
      else setHistory(h => { const next = { ...h }; delete next[date]; return next; });
      // TAFSD-745: recalculating a finalized line: the caller works it out again.
      if (correction) correction.onAttendanceSaved();
      else if (regenerate) setDirty(true);
      setResolvingDate(null);
      onResolved?.();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      const detail = err.message && !err.response ? err.message : null;
      setError(Array.isArray(msg) ? msg.join('. ') : (msg ?? detail ?? "Failed to save attendance."));
    } finally {
      setSaving(null);
    }
  };

  const doRegenerate = async () => {
    if (!regenerate) return;
    setRegenerating(true);
    setError(null);
    try {
      const updated = await hrService.regeneratePayrollLine(regenerate.runId, line.employee_id);
      regenerate.onRegenerated(updated);
      const refreshedLine = updated.payroll_run_lines?.find(l => l.employee_id === line.employee_id);
      if (refreshedLine) {
        setLocalBreakdown(refreshedLine.daily_breakdown);
        setDirty(false);
      }
    } catch (err: any) {
      setError(err.response?.data?.message ?? "Failed to regenerate.");
    } finally {
      setRegenerating(false);
    }
  };

  // TAFSD-471/472: deductions switched off on this run, for the cycle or one day.
  const waivers = correction ? correction.waivers : emptyWaivers(line.deduction_waivers);
  const canWaive = correction ? true : !!regenerate && !isFinal && line.total_deductions !== undefined;
  const waiveBusy = dirty || !!correction?.busy;
  const saveWaivers = async (body: { types?: DeductionKind[]; date?: string; day_kinds?: DeductionKind[]; reason?: string }) => {
    // TAFSD-745: a proposal only; the caller recalculates and shows the difference.
    if (correction) {
      correction.onWaiversChange(applyWaiverChange(waivers, body));
      return;
    }
    if (!regenerate) return;
    setError(null);
    try {
      const updated = await hrService.setPayrollLineDeductionWaivers(regenerate.runId, line.employee_id, body);
      regenerate.onRegenerated(updated);
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Failed to update deductions.");
      throw err;
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Tooltip — fixed above everything, z-200 */}
      {tooltip && (
        <div
          className="fixed z-[200] pointer-events-none"
          style={{ left: tooltip.x, top: tooltip.y, transform: "translate(-50%, calc(-100% - 10px))" }}
        >
          <div className="bg-zinc-950 text-white text-[11px] px-3 py-2 rounded-xl shadow-2xl border border-zinc-800 max-w-[240px]">
            {tooltip.lines.map((l, i) => (
              <div key={i} className={i === 0 ? "font-semibold" : "text-zinc-400 mt-0.5"}>{l}</div>
            ))}
            <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-zinc-950" />
          </div>
        </div>
      )}

      <LineShell embedded={embedded} onClose={onClose}>
          {/* Header */}
          {!embedded && (
          <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {emp?.photo_url ? (
                <img
                  src={emp.photo_url.replace(/([^:])\/\//g, "$1/")}
                  alt={name}
                  className="h-10 w-10 rounded-xl object-cover flex-shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-sm flex-shrink-0">
                  {name.split(" ").filter(Boolean).slice(0, 2).map(n => n[0]).join("").toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[15px] font-black text-zinc-900 dark:text-zinc-100 truncate">{name}</p>
                <p className="text-[11px] text-zinc-400 font-mono">
                  {emp?.employee_code ?? "—"} · {emp?.job_title ?? ""}{line.campus_name ? ` · ${line.campus_name}` : ""}
                </p>
                <AttendanceTagBadges line={line} className="mt-1" />
              </div>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              {/* TAFSD-478: regenerate this one employee any time while their line is pending. */}
              {regenerate && !isFinal && (
                <button
                  onClick={doRegenerate}
                  disabled={regenerating}
                  title="Recompute this employee's line from current attendance"
                  className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Regenerate
                </button>
              )}
              <button
                onClick={onClose}
                className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-zinc-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          )}

          {/* Everything below the header scrolls as one, so the day list gets
              the modal's full height instead of what the panels above leave. */}
          <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto">
          {/* Period summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-6 py-3 bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-100 dark:border-zinc-800 shrink-0">
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">Present</p>
              <p className="text-sm font-bold text-emerald-600">{line.present_days}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">Excused</p>
              <p className="text-sm font-bold text-sky-600">{line.excused_days}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">Absent</p>
              <p className="text-sm font-bold text-rose-600">{line.absent_days}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">Unpaid Leave</p>
              <p className="text-sm font-bold text-rose-600">{line.unpaid_leave_days ?? 0}</p>
            </div>
          </div>

          {/* Pay breakdown — only present when this line belongs to a persisted payroll run */}
          {line.total_deductions !== undefined && line.net_pay !== undefined && (
            <div className="px-6 py-3 bg-white dark:bg-zinc-900/80 border-b border-zinc-100 dark:border-zinc-800 shrink-0">
              <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold mb-2">Pay Breakdown</p>
              {"always_full_pay" in line && line.always_full_pay === true && (
                <p className="mb-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Always full pay is on in this employee&apos;s profile, so absences, late, early leave and breaks are not deducted.
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
                <div className="flex justify-between sm:block">
                  <span className="text-zinc-400">Monthly Pay</span>
                  <span className="sm:block font-semibold text-zinc-700 dark:text-zinc-300">{formatPkr(line.monthly_pay ?? 0)}</span>
                </div>
                {/* TAFSD-714: pay for the cycle's days off staff. It is in Total Deductions, so it is listed too. */}
                {Number(line.after_leaving_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">{offStaffLabel(line.tenure)}</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.after_leaving_deduction!)}</span>
                  </div>
                )}
                {Number(line.absence_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Absence</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.absence_deduction!)}</span>
                  </div>
                )}
                {Number(line.half_day_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Half Day</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.half_day_deduction!)}</span>
                  </div>
                )}
                {Number(line.late_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Late</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.late_deduction!)}</span>
                  </div>
                )}
                {Number(line.early_leave_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Left Early</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.early_leave_deduction!)}</span>
                  </div>
                )}
                {Number(line.break_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Break</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.break_deduction!)}</span>
                  </div>
                )}
                {Number(line.sandwich_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Off-Day (Sandwich)</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.sandwich_deduction!)}</span>
                  </div>
                )}
                {Number(line.vacation_deduction) > 0 && (
                  <div className="flex justify-between sm:block" title={`${line.vacation_days ?? 0} vacation ${line.vacation_days === 1 ? "day" : "days"} paid at part pay: under 10 months of service`}>
                    <span className="text-zinc-400">Vacation{line.vacation_pay_percent != null ? ` (${line.vacation_pay_percent}%)` : ""}</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.vacation_deduction!)}</span>
                  </div>
                )}
                {Number(line.consecutive_late_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">3 Consecutive Lates</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.consecutive_late_deduction!)}</span>
                  </div>
                )}
                {Number(line.eobi_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">EOBI</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.eobi_deduction!)}</span>
                    {Number(line.eobi_carried_in) > 0 && (
                      <span className="sm:block text-[11px] text-zinc-400">incl. {formatPkr(line.eobi_carried_in!)} from last month</span>
                    )}
                  </div>
                )}
                {Number(line.income_tax_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Income Tax</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.income_tax_deduction!)}</span>
                    {Number(line.income_tax_carried_in) > 0 && (
                      <span className="sm:block text-[11px] text-zinc-400">incl. {formatPkr(line.income_tax_carried_in!)} from last month</span>
                    )}
                  </div>
                )}
                {/* TAFSD-500: no pay left after attendance cuts, so these move to next month's payroll. */}
                {Number(line.eobi_carried_out) + Number(line.income_tax_carried_out) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Carried to next month</span>
                    <span className="sm:block font-semibold text-amber-600">
                      {[
                        Number(line.eobi_carried_out) > 0 ? `EOBI ${formatPkr(line.eobi_carried_out!)}` : null,
                        Number(line.income_tax_carried_out) > 0 ? `Tax ${formatPkr(line.income_tax_carried_out!)}` : null,
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                )}
                {Number(line.loan_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Loan</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.loan_deduction!)}</span>
                  </div>
                )}
                {Number(line.security_deposit_deduction) > 0 && (
                  <div className="flex justify-between sm:block">
                    <span className="text-zinc-400">Security Deposit</span>
                    <span className="sm:block font-semibold text-rose-600">-{formatPkr(line.security_deposit_deduction!)}</span>
                  </div>
                )}
                <div className="flex justify-between sm:block">
                  <span className="text-zinc-400">Total Deductions</span>
                  <span className="sm:block font-semibold text-rose-700">-{formatPkr(line.total_deductions)}</span>
                </div>
                <div className="flex justify-between sm:block">
                  <span className="text-zinc-400">Net Pay</span>
                  <span className="sm:block font-bold text-emerald-600">{formatPkr(line.net_pay)}</span>
                </div>
              </div>
              {canWaive && !("always_full_pay" in line && line.always_full_pay === true) && (
                <CycleDeductionSwitches
                  waivers={waivers}
                  disabled={waiveBusy}
                  kinds={(line.vacation_days ?? 0) > 0 || waivers.types.includes("VACATION") ? [...BASE_KINDS, "VACATION"] : BASE_KINDS}
                  onChange={(types) => saveWaivers({ types }).catch(() => undefined)}
                />
              )}
              {(line.eobi_exempt || line.sessi_exempt) && (
                <p className="mt-2.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  {line.eobi_exempt && line.sessi_exempt
                    ? "EOBI and SESSI exempt"
                    : line.eobi_exempt
                      ? "EOBI exempt"
                      : "SESSI exempt"}{" "}
                  <span className="font-normal text-zinc-500">
                    — set on the employee&apos;s profile, so {line.eobi_exempt && line.sessi_exempt ? "neither was" : "it was not"} calculated for this line.
                  </span>
                </p>
              )}
              {(Number(line.eobi_employer_cost) > 0 || Number(line.sessi_employer_cost) > 0) && (
                <div className="mt-2.5 pt-2.5 border-t border-dashed border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold w-full">
                    Employer Cost — internal only, never on payslip
                  </span>
                  {Number(line.eobi_employer_cost) > 0 && (
                    <span className="text-zinc-500">EOBI (employer): <span className="font-semibold text-zinc-700 dark:text-zinc-300">{formatPkr(line.eobi_employer_cost!)}</span></span>
                  )}
                  {Number(line.sessi_employer_cost) > 0 && (
                    <span className="text-zinc-500">SESSI (employer): <span className="font-semibold text-zinc-700 dark:text-zinc-300">{formatPkr(line.sessi_employer_cost!)}</span></span>
                  )}
                </div>
              )}
            </div>
          )}

          {line.total_deductions !== undefined && line.net_pay !== undefined && (
            <PayrollRecoveryCyclePanel
              employeeId={line.employee_id}
              locked={isFinal}
              loanDeduction={line.loan_deduction}
              depositDeduction={line.security_deposit_deduction}
              regenerate={isFinal ? undefined : regenerate}
              onError={setError}
            />
          )}

          {/* Banners */}
          {dirty && !isFinal && regenerate && (
            <div className="flex items-center gap-3 px-6 py-3 bg-amber-50 border-b border-amber-100 dark:bg-amber-950/20 dark:border-amber-900/30 text-amber-800 dark:text-amber-300 shrink-0">
              <RefreshCw className="h-4 w-4 shrink-0" />
              <p className="flex-1 text-xs">Attendance updated — regenerate to reflect changes in payroll numbers.</p>
              <button
                onClick={doRegenerate}
                disabled={regenerating}
                className="h-7 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 shrink-0"
              >
                {regenerating ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                Regenerate
              </button>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 px-6 py-3 bg-rose-50 border-b border-rose-100 dark:bg-rose-950/20 dark:border-rose-900/30 text-rose-700 dark:text-rose-400 text-xs shrink-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={() => setError(null)}><X className="h-3.5 w-3.5 opacity-60 hover:opacity-100" /></button>
            </div>
          )}

          {/* Legend — stays pinned while the days scroll under it */}
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 px-6 py-2.5 bg-white dark:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800">
            {(Object.entries(SEG) as [SegType, typeof SEG[SegType]][]).map(([k, v]) => (
              <div key={k} className="flex items-center gap-1.5">
                <span className={`w-3 h-3 rounded-sm flex-shrink-0 ${v.bg}`} />
                <span className="text-[11px] text-zinc-500">{v.label}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-zinc-200 dark:bg-zinc-700 flex-shrink-0" />
              <span className="text-[11px] text-zinc-500">Unaccounted</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-amber-400 flex-shrink-0 animate-pulse" />
              <span className="text-[11px] text-zinc-500">Missing clock-out</span>
            </div>
          </div>

          {/* Day list */}
          <div className="p-4 space-y-2">
            {localBreakdown.map(day => {
              const effClass = day.classification;
              const pill = PILL[effClass];
              const isUnresolved = effClass === "UNRESOLVED";
              const isResolving = resolvingDate === day.date;
              const wasOverridden = day.source === "MANUAL";
              // A day marked present/late/half day by hand without times has
              // nothing to draw — the backend's grey full-day bar reads as a
              // day off, so show it as an explicit "no times" label instead.
              const manualNoTimes =
                day.source === "MANUAL" && !day.check_in_at &&
                ["PRESENT", "LATE", "HALF_DAY"].includes(day.classification);
              const segs = manualNoTimes ? [] : ((day.segments ?? []) as Seg[]);
              // A holiday/off day can still have real punches on it (source
              // BIOMETRIC) — surface those and let HR override the day even
              // though the calendar says it's not a working day.
              const hasPunches = segs.some(s => s.type === "WORK") || !!day.check_in_at;
              const cameOnOff = !day.is_working_day && hasPunches;
              // Past days are actionable. Today is too once it's complete
              // (clocked in AND out), or from the override cut-off (Developer
              // Settings, default 3 PM PKT) whatever the punches.
              const dateOk = isDayOverridable(day.date, {
                cutoff: overrideCutoff,
                hasCheckIn: !!day.check_in_at,
                hasCheckOut: !!day.check_out_at,
              });
              // TAFSD-745: a finalized line's days can still be fixed while recalculating it.
              const canAct = (!isFinal || !!correction) && canResolve && (day.is_working_day || hasPunches) && dateOk;
              const needsClock = isUnresolved && canAct;
              // Raw device punches — shown when they aren't what the bar
              // draws (overridden day) or when the bar hides where they came
              // from (several devices / campuses).
              const punches = day.punches ?? [];
              const multiDevice = new Set(punches.map(p => p.device_sn)).size > 1;
              const punchCampuses = [...new Set(punches.map(p => p.campus_code ?? "Unknown"))];
              const multiCampus = punchCampuses.length > 1;
              const showPunches = punches.length > 0 && (wasOverridden || multiDevice || multiCampus);
              const isHistoryOpen = historyOpen.has(day.date);

              return (
                <div
                  key={day.date}
                  data-date={day.date}
                  className={`rounded-xl border p-3 transition-colors ${
                    needsClock && !isResolving
                      ? "border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/10"
                      : "border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900/30"
                  }`}
                >
                  {/* Row header */}
                  <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 w-[5.5rem] shrink-0">
                        {fmtDate(day.date)}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${pill.cls}`}>
                        {isUnresolved && !wasOverridden && <AlertTriangle className="h-2.5 w-2.5" />}
                        {wasOverridden && <CheckCircle2 className="h-2.5 w-2.5" />}
                        {pill.label}
                      </span>
                      {(effClass !== "DAY_OFF" || cameOnOff) &&
                        effClass !== "UNRESOLVED" &&
                        effClass !== "ABSENT" &&
                        effClass !== "EXCUSED" && (
                        <span className="text-[11px] text-zinc-400 truncate flex items-center gap-1">
                          {fmtISO(day.check_in_at)} – {fmtISO(day.check_out_at)}
                          {day.late_minutes > 0 && (
                            <span className="inline-flex items-center gap-0.5 ml-1 text-amber-600 dark:text-amber-400">
                              <Timer className="h-2.5 w-2.5" />+{day.late_minutes}m late
                            </span>
                          )}
                          {(day.early_leave_minutes ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 ml-1 text-amber-600 dark:text-amber-400">
                              <Timer className="h-2.5 w-2.5" />{day.early_leave_minutes}m early
                            </span>
                          )}
                          {day.break_minutes > 0 && (
                            <span className="inline-flex items-center gap-0.5 ml-1">
                              <Coffee className="h-2.5 w-2.5" />{day.break_minutes}m
                            </span>
                          )}
                        </span>
                      )}
                      {day.day_description && (
                        <span className="text-[11px] text-zinc-400 italic truncate">{day.day_description}</span>
                      )}
                      {day.vacation_pay_percent != null && (
                        <Tag tone="brand" title="Vacation day: under 10 months of service, so paid at part of a normal day">
                          Vacation · paid {day.vacation_pay_percent}%
                        </Tag>
                      )}
                      {cameOnOff && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          Punched on day off
                        </span>
                      )}
                      {multiCampus && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400"
                          title={`Punched at ${punchCampuses.join(" and ")}`}
                        >
                          <MapPin className="h-2.5 w-2.5" />
                          {punchCampuses.length} campuses
                        </span>
                      )}
                    </div>

                    {/* Override button — non-UNRESOLVED working days, or a day off with punches on it */}
                    {canAct && !isUnresolved && (
                      isResolving ? (
                        <button
                          onClick={() => setResolvingDate(null)}
                          className="text-[11px] text-zinc-400 hover:text-zinc-600 shrink-0"
                        >
                          Cancel
                        </button>
                      ) : (
                        <button
                          onClick={() => openResolve(day)}
                          className="h-6 px-2.5 text-[11px] font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-400 rounded-lg hover:border-primary hover:text-primary transition-colors shrink-0"
                        >
                          Override
                        </button>
                      )
                    )}
                  </div>

                  {(canWaive || (day.waived_deductions?.length ?? 0) > 0) && (
                    <DayDeductionLetOff
                      key={`${day.date}-${(waivers.days[day.date] ?? []).join()}`}
                      day={day}
                      waivers={waivers}
                      disabled={!canWaive || waiveBusy}
                      onSave={(kinds, reason) => saveWaivers({ date: day.date, day_kinds: kinds, reason })}
                    />
                  )}

                  {/* Timeline bar */}
                  <div className="relative h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800">
                    {segs.length === 0 ? (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-[11px] text-zinc-400">
                          {manualNoTimes
                            ? `Marked ${pill.label.toLowerCase()} — no times entered`
                            : day.check_in_at
                            ? "No timeline for this status"
                            : day.is_working_day
                            ? "No scans recorded"
                            : "Non-working day"}
                        </span>
                      </div>
                    ) : (
                      segs.map((seg, i) => {
                        const left = pct(seg.start);
                        const w = Math.max(pct(seg.end) - left, seg.isMissingOut ? 1.5 : 0.5);
                        const style = SEG[seg.type as SegType] ?? { bg: "bg-zinc-400", label: seg.type };
                        const d = dur(seg.start, seg.end);
                        const tipLines = seg.isMissingOut
                          ? [`Clocked in at ${fmtT(seg.start)}`, "No clock-out — resolve below"]
                          : [
                              `${style.label}: ${fmtT(seg.start)} – ${fmtT(seg.end)}`,
                              ...(d ? [`Duration: ${d}`] : []),
                              ...(seg.reason ? [`Reason: ${seg.reason}`] : []),
                            ];

                        return (
                          <div
                            key={i}
                            className={`absolute top-0 bottom-0 cursor-default ${
                              seg.isMissingOut
                                ? "bg-amber-400 dark:bg-amber-500 animate-pulse rounded-r-sm"
                                : `${style.bg} rounded-sm`
                            }`}
                            style={{ left: `${left}%`, width: `${w}%` }}
                            onMouseEnter={e => showTip(e, tipLines)}
                            onMouseLeave={hideTip}
                          />
                        );
                      })
                    )}
                  </div>
                  {/* Time axis */}
                  <div className="flex justify-between mt-1 text-[10px] text-zinc-400 select-none">
                    <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
                  </div>

                  {/* Raw punches — device / campus when they differ */}
                  {showPunches && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-zinc-400 mr-0.5">
                        {wasOverridden ? "Original punches" : "Punches"}
                      </span>
                      {punches.map((p, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 ${
                            wasOverridden ? "line-through decoration-zinc-400/60" : ""
                          }`}
                        >
                          <span className="font-mono">{fmtISO(p.at)}</span>
                          {(multiDevice || multiCampus) && (
                            <span className="text-zinc-400">
                              · {p.device_name}{multiCampus && p.campus_code ? ` (${p.campus_code})` : ""}
                            </span>
                          )}
                        </span>
                      ))}
                      {!multiDevice && !multiCampus && (
                        <span className="text-zinc-400">via {punches[0].device_name}</span>
                      )}
                    </div>
                  )}

                  {/* Override attribution + history toggle */}
                  {(wasOverridden || showPunches) && (
                    <div className="mt-2 flex items-center gap-2 flex-wrap text-[11px] text-zinc-500 dark:text-zinc-400">
                      {wasOverridden && (
                        <span className="inline-flex items-center gap-1">
                          <UserCog className="h-3 w-3 shrink-0" />
                          Overridden
                          {day.overridden_by && <> by <span className="font-semibold text-zinc-700 dark:text-zinc-200">{day.overridden_by}</span></>}
                          {day.overridden_at && <> · {fmtStamp(day.overridden_at)}</>}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleHistory(day.date)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <History className="h-3 w-3" />
                        {isHistoryOpen ? "Hide history" : "View history"}
                      </button>
                    </div>
                  )}

                  {isHistoryOpen && <DayHistoryPanel state={history[day.date]} />}

                  {/* ── UNRESOLVED: missing clock-out section ── */}
                  {needsClock && (
                    <div className={`mt-2.5 rounded-xl border p-3 ${
                      isResolving
                        ? "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                        : "border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/20"
                    }`}>
                      {isResolving ? (
                        <div className="space-y-3">
                          <p className="text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-amber-500" />
                            Enter the correct punch times
                          </p>

                          <div className="flex flex-wrap items-end gap-3">
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">
                                Clock In
                              </label>
                              <input
                                type="time"
                                value={form.checkIn}
                                onChange={e => setForm(f => ({ ...f, checkIn: e.target.value }))}
                                className="h-8 px-2 w-[6.5rem] border rounded-lg text-xs bg-white dark:bg-zinc-800 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-primary/20"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1">
                                Clock Out <span className="normal-case font-normal text-zinc-400">(optional)</span>
                              </label>
                              <input
                                type="time"
                                autoFocus
                                value={form.checkOut}
                                onChange={e => setForm(f => ({ ...f, checkOut: e.target.value }))}
                                className="h-8 px-2 w-[6.5rem] border rounded-lg text-xs bg-white dark:bg-zinc-800 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-primary/20"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => doResolve(day.date, "PRESENT")}
                                disabled={saving === day.date}
                                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                              >
                                {saving === day.date
                                  ? <Loader2 className="h-3 w-3 animate-spin" />
                                  : <CheckCircle2 className="h-3 w-3" />}
                                Save & Mark Present
                              </button>
                              <button
                                onClick={() => setResolvingDate(null)}
                                className="h-8 px-2.5 text-xs text-zinc-400 hover:text-zinc-600"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>

                          <BreaksEditor
                            breaks={form.breaks}
                            disabled={saving === day.date}
                            onChange={breaks => setForm(f => ({ ...f, breaks }))}
                          />

                          {/* Alt status row */}
                          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-zinc-400 mr-1">Or mark as:</span>
                            {ALT_STATUSES.map(opt => (
                              <button
                                key={opt.value}
                                onClick={() => doResolve(day.date, opt.value)}
                                disabled={saving === day.date}
                                className="h-6 px-2.5 rounded-lg text-[10px] font-bold border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:border-rose-300 hover:text-rose-600 transition-colors disabled:opacity-50"
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                              Clocked in at {fmtISO(day.check_in_at)} — no clock-out recorded
                            </p>
                            <p className="text-[11px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">
                              Blocking payroll finalization — enter the actual clock-out time or override status
                            </p>
                          </div>
                          <button
                            onClick={() => openResolve(day)}
                            className="h-7 px-3 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors shrink-0 flex items-center gap-1"
                          >
                            <Clock className="h-3 w-3" /> Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Override panel — non-UNRESOLVED working days */}
                  {isResolving && !isUnresolved && (
                    <div className="mt-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900/60 p-3 space-y-3">
                      <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide">
                        Attendance Override
                      </p>
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wide mb-1">Clock In <span className="normal-case font-normal">(optional)</span></label>
                          <input
                            type="time"
                            disabled={overrideStatus === "ABSENT" || overrideStatus === "EXCUSED"}
                            value={form.checkIn}
                            onChange={e => setForm(f => ({ ...f, checkIn: e.target.value }))}
                            className="h-7 px-2 w-[6.5rem] border rounded-lg text-xs bg-white dark:bg-zinc-800 dark:border-zinc-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wide mb-1">Clock Out <span className="normal-case font-normal">(optional)</span></label>
                          <input
                            type="time"
                            disabled={overrideStatus === "ABSENT" || overrideStatus === "EXCUSED"}
                            value={form.checkOut}
                            onChange={e => setForm(f => ({ ...f, checkOut: e.target.value }))}
                            className="h-7 px-2 w-[6.5rem] border rounded-lg text-xs bg-white dark:bg-zinc-800 dark:border-zinc-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wide mb-1">Status</label>
                          <div className="flex gap-1 flex-wrap">
                            {(["PRESENT", "LATE", "HALF_DAY", "ABSENT", "EXCUSED"] as StaffAttendanceStatus[]).map(s => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setOverrideStatus(s)}
                                disabled={saving === day.date}
                                aria-pressed={overrideStatus === s}
                                className={`h-7 px-2.5 text-[11px] font-bold border rounded-lg transition-colors disabled:opacity-50 ${
                                  overrideStatus === s
                                    ? "bg-primary text-white border-transparent"
                                    : "border-zinc-200 dark:border-zinc-700 text-zinc-600 hover:border-primary hover:text-primary"
                                }`}
                              >
                                {s === "HALF_DAY" ? "Half Day" : s.charAt(0) + s.slice(1).toLowerCase()}
                              </button>
                            ))}
                          </div>
                        </div>
                        {overrideStatus === "LATE" && (
                          <p className="w-full text-[10px] text-zinc-400 -mt-1">
                            Saved as Present if the clock-in is within the grace time.
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => doResolve(day.date, overrideStatus)}
                          disabled={saving === day.date}
                          className="h-7 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                        >
                          {saving === day.date
                            ? <Loader2 className="h-3 w-3 animate-spin" />
                            : <CheckCircle2 className="h-3 w-3" />}
                          Save
                        </button>
                      </div>
                      {!(overrideStatus === "ABSENT" || overrideStatus === "EXCUSED") && (
                        <BreaksEditor
                          breaks={form.breaks}
                          disabled={saving === day.date}
                          onChange={breaks => setForm(f => ({ ...f, breaks }))}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </div>
      </LineShell>
    </>
  );
}

// ── Breaks editor (TAFSD-484) ─────────────────────────────────────────────────

function BreaksEditor({ breaks, disabled, onChange }: { breaks: BreakInput[]; disabled: boolean; onChange: (b: BreakInput[]) => void }) {
  const set = (i: number, patch: Partial<BreakInput>) => onChange(breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const input = "h-7 px-2 border rounded-lg text-xs bg-white dark:bg-zinc-800 dark:border-zinc-700 focus:outline-none";
  return (
    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wide flex items-center gap-1">
          <Coffee className="h-3 w-3" /> Breaks
          <span className="normal-case font-normal">— replace the gaps between punches; deducted per minute</span>
        </p>
        <button
          type="button"
          disabled={disabled || breaks.length >= 10}
          onClick={() => onChange([...breaks, { start: "", end: "", reason: "" }])}
          className="h-6 px-2 text-[11px] font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-500 rounded-lg hover:border-primary hover:text-primary transition-colors disabled:opacity-50 inline-flex items-center gap-1"
        >
          <Plus className="h-3 w-3" /> Add break
        </button>
      </div>
      {breaks.length === 0 ? (
        <p className="text-[11px] text-zinc-400">No breaks on this day.</p>
      ) : (
        breaks.map((b, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input type="time" aria-label={`Break ${i + 1} start`} value={b.start} disabled={disabled}
              onChange={e => set(i, { start: e.target.value })} className={`${input} w-[6.5rem]`} />
            <span className="text-[11px] text-zinc-400">to</span>
            <input type="time" aria-label={`Break ${i + 1} end`} value={b.end} disabled={disabled}
              onChange={e => set(i, { end: e.target.value })} className={`${input} w-[6.5rem]`} />
            <input type="text" placeholder="Reason (optional)" maxLength={200} value={b.reason} disabled={disabled}
              onChange={e => set(i, { reason: e.target.value })} className={`${input} flex-1 min-w-[10rem]`} />
            <button type="button" aria-label={`Remove break ${i + 1}`} disabled={disabled}
              onClick={() => onChange(breaks.filter((_, j) => j !== i))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-rose-600 disabled:opacity-50">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))
      )}
    </div>
  );
}

// ── Day history panel ─────────────────────────────────────────────────────────

function DayHistoryPanel({ state }: { state: HistoryState | undefined }) {
  if (!state || state.status === "loading") {
    return (
      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-400">
        <Loader2 className="h-3 w-3 animate-spin" /> Loading history…
      </div>
    );
  }
  if (state.status === "error") {
    return <p className="mt-2.5 text-[11px] text-rose-600">{state.message}</p>;
  }

  const { record, punches, audit } = state.data;
  const campuses = new Set(punches.map(p => p.campus_code ?? "?"));
  const devices = new Set(punches.map(p => p.device_sn));

  return (
    <div className="mt-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/60 p-3 space-y-3">
      <div>
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1.5">
          Device punches
          {punches.length > 0 && (
            <span className="normal-case font-normal text-zinc-400">
              {" "}· {devices.size} device{devices.size !== 1 ? "s" : ""}, {campuses.size} campus{campuses.size !== 1 ? "es" : ""}
            </span>
          )}
        </p>
        {punches.length === 0 ? (
          <p className="text-[11px] text-zinc-400">No punches recorded on any device.</p>
        ) : (
          <table className="w-full text-[11px]">
            <tbody>
              {punches.map((p, i) => (
                <tr key={i} className="border-t border-zinc-100 dark:border-zinc-800 first:border-0">
                  <td className="py-1 pr-3 font-mono text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{fmtISO(p.at)}</td>
                  <td className="py-1 pr-3 text-zinc-600 dark:text-zinc-300">{p.device_name}</td>
                  <td className="py-1 pr-3 text-zinc-500">{p.campus_name ?? "Unknown campus"}</td>
                  <td className="py-1 text-right">
                    {p.is_duplicate && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-500">duplicate, ignored</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div>
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-wide mb-1.5">Audit trail</p>
        {audit.length === 0 ? (
          <p className="text-[11px] text-zinc-400">
            {record?.source === "MANUAL"
              ? `No change history recorded — this override was saved before per-day history was kept. Last set${record.marked_by ? ` by ${record.marked_by}` : ""} on ${fmtStamp(record.updated_at)}.`
              : "No changes recorded for this day."}
          </p>
        ) : (
          <ol className="space-y-2">
            {audit.map(a => (
              <li key={a.id} className="relative pl-4">
                <span className={`absolute left-0 top-1.5 h-2 w-2 rounded-full ${a.field === "override" ? "bg-primary" : "bg-zinc-300 dark:bg-zinc-600"}`} />
                <p className="text-[11px] text-zinc-500">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">{a.changed_by ?? "Unknown"}</span>
                  {" · "}{fmtStamp(a.changed_at)}
                  {a.field === "override" && <span className="ml-1.5 text-[10px] font-bold text-primary">OVERRIDE</span>}
                </p>
                {(a.old_value || a.new_value) && (
                  <p className="text-[11px] font-mono mt-0.5">
                    {a.old_value && <span className="text-zinc-400 line-through">{a.old_value}</span>}
                    {a.old_value && a.new_value && <span className="text-zinc-400"> → </span>}
                    {a.new_value && <span className="text-zinc-700 dark:text-zinc-200">{a.new_value}</span>}
                  </p>
                )}
                {a.note && <p className="text-[10px] text-zinc-400 mt-0.5">{a.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
