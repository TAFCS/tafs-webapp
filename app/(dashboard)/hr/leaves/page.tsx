"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Building2, CalendarClock, CalendarPlus, CheckCircle2, ExternalLink, Filter, Layers, Loader2, ShieldAlert, UserCog, X, XCircle,
} from "lucide-react";
import { useAuthState } from "@/context/AuthContext";
import { campusesService, Campus } from "@/lib/campuses.service";
import {
  approverChoosesPaid,
  handSetHold,
  leaveDayLabel,
  leavesService,
  LeaveRequest,
  LeaveRequestStatus,
  paidChoiceHint,
  type HandSetChoice,
} from "@/lib/leaves.service";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { HandSetDaysWarning } from "@/components/attendance/HandSetDaysWarning";
import { toggleId, serializeIds } from "@/components/filters/filter-params";
import { useScopedCampusPicker } from "@/hooks/use-scoped-campus-picker";
import { useLeaveRequestsAccess } from "@/hooks/use-leave-requests-access";
import { useLockedCampusId } from "@/hooks/use-tile-access";
import { MarkLeaveModal } from "@/components/attendance/MarkLeaveModal";

const STATUS_OPTIONS: { id: LeaveRequestStatus; label: string }[] = [
  { id: "PENDING", label: "Pending" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
];

// TAFSD-461: Annual leave is no longer offered. Older Annual requests still
// list under "All Types" with their own name.
const TYPE_OPTIONS: { id: string; label: string }[] = [
  { id: "SICK", label: "Sick" },
  { id: "CASUAL", label: "Casual" },
  // TAFSD-889: shown as "Leave"; the approver chooses paid or unpaid.
  { id: "UNPAID", label: "Leave" },
];

// TAFSD-621: shown with every casual leave request; the backend enforces it.
const CASUAL_RULE = "Casual leave: permanent staff only, one day per request, at most once per pay cycle (26th to 25th).";

function formatDate(iso: string) {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function parseApiError(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(". ");
  if (typeof msg === "string" && msg.trim()) return msg;
  return fallback;
}

function statusPill(status: LeaveRequestStatus) {
  switch (status) {
    case "APPROVED":
      return "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400";
    case "REJECTED":
      return "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400";
    default:
      return "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400";
  }
}

export default function LeavesReviewPage() {
  const { user } = useAuthState();
  const lockedCampusId = useLockedCampusId();
  const access = useLeaveRequestsAccess();
  const canView = access.can("view");
  const canApprove = access.can("approve");
  // TAFSD-624: put an employee on leave without a request from them.
  const canMarkLeave = access.canMarkLeave;
  const [markOpen, setMarkOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<LeaveRequestStatus[]>(["PENDING"]);
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<LeaveRequest | null>(null);
  const [reviewReason, setReviewReason] = useState("");
  // TAFSD-462 / TAFSD-889: sick leave and Leave are approved as paid or
  // unpaid — no default, the approver picks.
  const [approvePaid, setApprovePaid] = useState<boolean | null>(null);
  // TAFSD-895: approving over days HR set by hand: change them to the leave, or keep them.
  const [handSetChoice, setHandSetChoice] = useState<HandSetChoice | null>(null);
  const [handSetReason, setHandSetReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const { options: scopedCampuses, isLocked: campusLocked, lockedCampus } = useScopedCampusPicker(campuses);
  const [campusIds, setCampusIds] = useState<number[]>(
    lockedCampusId ? [lockedCampusId] : [],
  );

  useEffect(() => {
    campusesService.list().then(setCampuses).catch(console.error);
  }, []);

  // Locked to a single campus by scope (or, absent that, the legacy
  // campusId) — see useScopedCampusPicker.
  useEffect(() => {
    if (lockedCampus) setCampusIds([lockedCampus.id]);
  }, [lockedCampus]);

  const campusOptions = useMemo(
    () => scopedCampuses.map((c) => ({ id: c.id, label: c.campus_name })),
    [scopedCampuses],
  );

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await leavesService.list({
        campusId: serializeIds(campusIds),
        status: serializeIds(statusFilter),
        leaveTypeCode: serializeIds(typeFilter),
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      });
      setItems(data);
    } catch (err: unknown) {
      console.error(err);
      setError(parseApiError(err, "Failed to load leave requests."));
    } finally {
      setLoading(false);
    }
  }, [campusIds, statusFilter, typeFilter, fromDate, toDate, canView]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => items, [items]);

  const openRequest = (item: LeaveRequest) => {
    setError(null);
    setSelected(item);
    setReviewReason("");
    setApprovePaid(null);
    setHandSetChoice(null);
    setHandSetReason("");
  };
  const selectedChoosesPaid = approverChoosesPaid(selected?.leave_types.code);
  const selectedIssues = selected?.rule_issues ?? [];
  const selectedHandSet = selected?.status === "PENDING" ? (selected.hand_set_days ?? []) : [];
  const handSetHeld = handSetHold(selectedHandSet, handSetChoice, handSetReason);

  const handleReview = async (decision: "APPROVED" | "REJECTED") => {
    if (!selected || !canApprove) return;
    if (decision === "REJECTED" && !reviewReason.trim()) {
      setError("Rejection reason is required.");
      return;
    }
    if (decision === "APPROVED" && selectedChoosesPaid && approvePaid === null) {
      setError("Choose Paid or Unpaid to approve this leave.");
      return;
    }
    if (decision === "APPROVED" && handSetHeld) {
      setError(`Some of these days were set by hand. ${handSetHeld}.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await leavesService.review(selected.id, {
        status: decision,
        reviewReason: reviewReason.trim() || undefined,
        ...(decision === "APPROVED" && selectedChoosesPaid ? { isPaid: approvePaid! } : {}),
        ...(decision === "APPROVED" && selectedHandSet.length
          ? { handSetReason: handSetReason.trim(), overrideHandSet: handSetChoice === "change" }
          : {}),
      });
      setSelected(null);
      setReviewReason("");
      setApprovePaid(null);
      setHandSetChoice(null);
      setHandSetReason("");
      await load();
    } catch (err: unknown) {
      console.error(err);
      setError(parseApiError(err, "Failed to review leave request."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!selected || !canApprove) return;
    if (!reviewReason.trim()) {
      setError("Revocation reason is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await leavesService.revoke(selected.id, reviewReason.trim());
      setSelected(null);
      setReviewReason("");
      await load();
    } catch (err: unknown) {
      console.error(err);
      setError(parseApiError(err, "Failed to revoke leave request."));
    } finally {
      setSubmitting(false);
    }
  };

  if (!canView) {
    return (
      <div className="p-12 text-center bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl m-4 md:m-8 max-w-4xl mx-auto">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center mb-4">
          <ShieldAlert className="h-6 w-6 text-amber-600 dark:text-amber-400" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Permission Denied</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
          Your access does not include Leave Requests. Ask an administrator to grant the tile in People &amp; Access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-primary/10 rounded-xl">
          <CalendarClock className="h-6 w-6 text-primary" />
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-bold tracking-tight">Leave Requests</h1>
          <p className="text-sm text-zinc-500">Review and approve employee leave applications</p>
        </div>
        {canMarkLeave && (
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setMarkOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 h-10 text-sm font-medium"
          >
            <CalendarPlus className="h-4 w-4" /> Mark leave
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 flex items-start justify-between gap-3">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {!campusLocked && (
          <div className="w-[200px]">
            <FilterDropdown
              label="Campus"
              icon={Building2}
              value={campusIds}
              options={campusOptions}
              placeholder="All Campuses"
              onToggle={(id) => setCampusIds((prev) => toggleId(prev, id))}
              onClear={() => setCampusIds([])}
            />
          </div>
        )}
        <div className="w-[180px]">
          <FilterDropdown
            label="Status"
            icon={Filter}
            value={statusFilter}
            options={STATUS_OPTIONS}
            placeholder="All Statuses"
            onToggle={(id) => setStatusFilter((prev) => toggleId(prev, id))}
            onClear={() => setStatusFilter([])}
          />
        </div>
        <div className="w-[180px]">
          <FilterDropdown
            label="Leave Type"
            icon={Layers}
            value={typeFilter}
            options={TYPE_OPTIONS}
            placeholder="All Types"
            onToggle={(id) => setTypeFilter((prev) => toggleId(prev, id))}
            onClear={() => setTypeFilter([])}
          />
        </div>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="h-11 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm"
          placeholder="From"
          aria-label="From date"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="h-11 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm"
          placeholder="To"
          aria-label="To date"
        />
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-zinc-500">No leave requests found.</div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openRequest(item)}
              className="text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 hover:border-primary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {item.employee_profiles.full_name ?? "Employee"}
                    {item.employee_profiles.employee_code && (
                      <span className="text-zinc-500 font-normal ml-2">
                        ({item.employee_profiles.employee_code})
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-zinc-500 mt-0.5">
                    {item.leave_types.name} · {formatDate(item.start_date)}
                    {item.end_date.slice(0, 10) !== item.start_date.slice(0, 10) && <> – {formatDate(item.end_date)}</>}
                  </p>
                  {item.entered_by && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400">
                      <UserCog className="h-3.5 w-3.5" /> Entered by HR{item.enterer?.full_name ? ` (${item.enterer.full_name})` : ""}
                    </p>
                  )}
                  {(item.rule_issues?.length ?? 0) > 0 && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" /> Breaks the {item.leave_types.name.toLowerCase()} leave rules
                    </p>
                  )}
                  {item.employee_profiles.campuses?.campus_name && (
                    <p className="text-xs text-zinc-400 mt-1">
                      {item.employee_profiles.campuses.campus_name}
                    </p>
                  )}
                </div>
                <span className={`text-xs font-semibold px-2 py-1 rounded-full ${statusPill(item.status)}`}>
                  {item.status}
                  {item.status === "APPROVED" && item.is_paid !== null && (item.is_paid ? " · PAID" : " · UNPAID")}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => setSelected(null)}
            aria-label="Close"
          />
          <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 h-full shadow-xl overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Leave detail</h2>
              <button type="button" onClick={() => setSelected(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <p><span className="text-zinc-500">Employee:</span> {selected.employee_profiles.full_name}</p>
              <p><span className="text-zinc-500">Type:</span> {selected.leave_types.name}</p>
              {selected.status === "APPROVED" && selected.is_paid !== null && (
                <p>
                  <span className="text-zinc-500">Pay:</span>{" "}
                  {selected.is_paid ? "Paid" : "Unpaid — deducted in payroll"}
                </p>
              )}
              <p>
                <span className="text-zinc-500">{selected.end_date.slice(0, 10) === selected.start_date.slice(0, 10) ? "Date:" : "Dates:"}</span>{" "}
                {formatDate(selected.start_date)}
                {selected.end_date.slice(0, 10) !== selected.start_date.slice(0, 10) && <> – {formatDate(selected.end_date)}</>}
              </p>
              {selected.leave_types.code === "CASUAL" && (
                <p className="text-xs text-zinc-500">{CASUAL_RULE}</p>
              )}
              {selected.reason && (
                <p><span className="text-zinc-500">Reason:</span> {selected.reason}</p>
              )}
              {selected.review_reason && (
                <p><span className="text-zinc-500">Review note:</span> {selected.review_reason}</p>
              )}
              {selected.entered_by ? (
                <p>
                  <span className="text-zinc-500">Entered by HR:</span>{" "}
                  {selected.enterer?.full_name ?? "HR"}, {formatDateTime(selected.created_at)} (no request from the employee)
                </p>
              ) : (
                <p><span className="text-zinc-500">Submitted:</span> {formatDateTime(selected.created_at)}</p>
              )}
              {selected.reviewer?.full_name && (!selected.entered_by || selected.status !== "APPROVED") && (
                <p><span className="text-zinc-500">Reviewed by:</span> {selected.reviewer.full_name}</p>
              )}
              {selected.reviewed_at && (!selected.entered_by || selected.status !== "APPROVED") && (
                <p><span className="text-zinc-500">Reviewed at:</span> {formatDateTime(selected.reviewed_at)}</p>
              )}
            </div>

            {selected.attachment_url && (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3">
                <p className="text-sm font-medium mb-2">Attachment</p>
                {selected.attachment_type === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selected.attachment_url}
                    alt="Leave attachment"
                    className="max-h-48 rounded-lg object-contain"
                  />
                ) : (
                  <a
                    href={selected.attachment_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary text-sm"
                  >
                    View PDF <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
            )}

            {selectedIssues.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                <p className="font-medium flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> This request can&apos;t be approved
                </p>
                <ul className="mt-1 list-disc pl-5 space-y-0.5">
                  {selectedIssues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              </div>
            )}

            <HandSetDaysWarning
              days={selectedHandSet}
              choice={handSetChoice}
              onChoice={canApprove && selectedIssues.length === 0 ? setHandSetChoice : undefined}
              changeTo={leaveDayLabel(
                selected?.leave_types.code,
                selectedChoosesPaid ? approvePaid : selected?.leave_types.is_paid,
              )}
              reason={handSetReason}
              onReason={setHandSetReason}
            />

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {selected.status === "PENDING" && canApprove && (
              <>
                {selectedChoosesPaid && (
                  <fieldset className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 space-y-2">
                    <legend className="px-1 text-sm font-medium">Approve as</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { value: true, label: "Paid", hint: paidChoiceHint(selected.leave_types.code) },
                        { value: false, label: "Unpaid", hint: "Deducted in payroll" },
                      ] as const).map((opt) => (
                        <label
                          key={opt.label}
                          className={`cursor-pointer rounded-lg border px-3 py-2 text-sm transition-colors ${
                            approvePaid === opt.value
                              ? "border-primary bg-primary/5"
                              : "border-zinc-200 dark:border-zinc-700 hover:border-primary/40"
                          }`}
                        >
                          <input
                            type="radio"
                            name="approve-paid"
                            className="sr-only"
                            checked={approvePaid === opt.value}
                            onChange={() => setApprovePaid(opt.value)}
                          />
                          <span className="block font-medium">{opt.label}</span>
                          <span className="block text-xs text-zinc-500">{opt.hint}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <textarea
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                  placeholder="Rejection reason (required if rejecting)"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm min-h-[80px]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      (selectedChoosesPaid && approvePaid === null) ||
                      selectedIssues.length > 0 ||
                      !!handSetHeld
                    }
                    title={
                      selectedIssues.length > 0
                        ? "This request breaks the leave rules. Reject it instead."
                        : selectedChoosesPaid && approvePaid === null
                          ? "Choose Paid or Unpaid first"
                          : (handSetHeld ?? undefined)
                    }
                    onClick={() => handleReview("APPROVED")}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-white py-2 text-sm font-medium disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleReview("REJECTED")}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 text-white py-2 text-sm font-medium disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" /> Reject
                  </button>
                </div>
              </>
            )}

            {selected.status === "APPROVED" && canApprove && (
              <>
                <textarea
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                  placeholder="Revocation reason (required)"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm min-h-[80px]"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRevoke}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 text-white py-2 text-sm font-medium disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" /> Revoke approval
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <MarkLeaveModal
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        onSaved={(r) => {
          setMarkOpen(false);
          setNotice(
            `${r.leave_types.name} marked for ${r.employee_profiles.full_name ?? "the employee"}: ${r.attendance_days} working day${r.attendance_days === 1 ? "" : "s"} in attendance.`,
          );
          // It is saved approved: make sure the list shows it (reloads via the filter change).
          if (statusFilter.length > 0 && !statusFilter.includes("APPROVED")) {
            setStatusFilter((prev) => [...prev, "APPROVED"]);
          } else {
            load();
          }
        }}
      />
    </div>
  );
}
