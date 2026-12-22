"use client";

// Home's activity: one panel with two tabs, recent changes across modules and
// attendance changes (both load on mount, as before; the tab only picks which
// shows), and the support tickets in the person's queue.
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Avatar, Panel, Segmented, Status, type Tone } from "@/components/ui";
import { auditLogsService, type AuditLog } from "@/lib/audit-logs.service";
import { formatAuditActor } from "@/lib/audit-actor";
import { AuditLogSubjectLine, AuditLogSubjects, employeeSubjectFromLog } from "@/components/audit/AuditLogSubjectBadges";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchMyQueue, type SupportTicket } from "@/store/slices/supportTicketsSlice";

export function relativeTime(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60_000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

/** Static grey rows the shape of a list row, while it loads. */
export function SkeletonRows({ count = 4 }: { count?: number }) {
    return (
        <div aria-label="Loading" className="divide-y divide-line">
            {Array.from({ length: count }).map((_, i) => (
                <div key={i} className="space-y-1.5 px-4 py-3">
                    <div className="h-3 w-3/4 rounded bg-fill" />
                    <div className="h-2.5 w-1/3 rounded bg-fill" />
                </div>
            ))}
        </div>
    );
}

function PanelHead({ title, aside }: { title: string; aside?: ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {aside}
        </div>
    );
}

const linkCls = "text-[13px] font-semibold text-brand hover:underline";

// ── Recent activity ──────────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
    CREATED: "created",
    UPDATED: "updated",
    DELETED: "deleted",
    STATUS_CHANGED: "changed status on",
    READMITTED: "readmitted",
    PROMOTED: "promoted",
    REASSIGNED: "reassigned",
};

const ENTITY_LABELS: Record<string, { singular: string; plural: string }> = {
    VOUCHER: { singular: "voucher", plural: "vouchers" },
    DEPOSIT: { singular: "deposit", plural: "deposits" },
    STUDENT: { singular: "student", plural: "students" },
    GUARDIAN: { singular: "guardian", plural: "guardians" },
    FAMILY: { singular: "family", plural: "families" },
    NOTICE: { singular: "notice", plural: "notices" },
    EMPLOYEE_NOTICE: { singular: "staff notice", plural: "staff notices" },
    CHAT_MESSAGE: { singular: "announcement", plural: "announcements" },
    STAFF_ATTENDANCE: { singular: "staff attendance", plural: "staff attendance records" },
    STUDENT_ATTENDANCE: { singular: "student attendance", plural: "student attendance records" },
};

interface GroupedLog {
    key: string;
    action: string;
    entity_type: string;
    changed_by: string;
    changed_by_display?: string | null;
    changed_at: string;
    count: number;
    entityIds: string[];
    studentIds: number[];
    employeeSubjects: Array<{ id: string; name?: string | null; code?: string | null }>;
    field?: string | null;
    old_value?: string | null;
    new_value?: string | null;
}

/** Folds runs of the same action on the same kind of record, by the same person within five minutes, into one row. */
function groupLogs(logs: AuditLog[]): GroupedLog[] {
    const groups: GroupedLog[] = [];
    for (const log of logs) {
        const bucket = Math.floor(new Date(log.changed_at).getTime() / (5 * 60_000));
        const last = groups[groups.length - 1];
        if (
            last &&
            last.action === log.action &&
            last.entity_type === log.entity_type &&
            last.changed_by === log.changed_by &&
            Math.floor(new Date(last.changed_at).getTime() / (5 * 60_000)) === bucket &&
            !log.field
        ) {
            last.count++;
            if (!last.entityIds.includes(log.entity_id)) last.entityIds.push(log.entity_id);
            if (log.student_id && !last.studentIds.includes(log.student_id)) last.studentIds.push(log.student_id);
            const emp = employeeSubjectFromLog(log);
            if (emp && !last.employeeSubjects.some((e) => e.id === emp.id)) {
                last.employeeSubjects.push(emp);
            }
        } else {
            const emp = employeeSubjectFromLog(log);
            groups.push({
                key: String(log.id),
                action: log.action,
                entity_type: log.entity_type,
                changed_by: log.changed_by,
                changed_by_display: log.changed_by_display,
                changed_at: log.changed_at,
                count: 1,
                entityIds: [log.entity_id],
                studentIds: log.student_id ? [log.student_id] : [],
                employeeSubjects: emp ? [emp] : [],
                field: log.field,
                old_value: log.old_value,
                new_value: log.new_value,
            });
        }
    }
    return groups;
}

function RecentActivityList({ currentUsername, currentFullName }: { currentUsername?: string; currentFullName?: string }) {
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        auditLogsService
            .list({ limit: 50 })
            .then((res) => setLogs(res.data.filter((l) => l.section !== "attendance")))
            .catch(() => setError(true))
            .finally(() => setLoading(false));
    }, []);

    function displayName(log: { changed_by: string; changed_by_display?: string | null }) {
        if (log.changed_by_display) return log.changed_by_display;
        if (currentUsername && log.changed_by === currentUsername) return currentFullName ?? "You";
        return log.changed_by;
    }

    const groups = groupLogs(logs);

    return (
        <>
            {loading && <SkeletonRows count={5} />}
            {error && <p className="px-4 py-6 text-center text-[13px] text-ink-3">Could not load activity.</p>}
            {!loading && !error && groups.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-3">No recent activity.</p>}
            {!loading && !error && groups.length > 0 && (
                <ul className="max-h-[440px] divide-y divide-line overflow-y-auto">
                    {groups.map((log) => {
                        const entity = ENTITY_LABELS[log.entity_type];
                        const fallback = log.entity_type.toLowerCase().replace(/_/g, " ");
                        const entityLabel = log.count > 1 ? `${log.count} ${entity?.plural ?? fallback}` : (entity?.singular ?? fallback);
                        const who = displayName(log);
                        return (
                            <li key={log.key} className="flex items-start gap-3 px-4 py-3">
                                <Avatar name={who} size={28} />
                                <div className="min-w-0 flex-1">
                                    <p className="text-[13px] leading-5 text-ink-2">
                                        <span className="font-medium text-ink">{who}</span> {ACTION_LABELS[log.action] ?? ACTION_LABELS.UPDATED} <span className="font-medium text-ink">{entityLabel}</span>
                                    </p>
                                    <AuditLogSubjects
                                        employees={log.employeeSubjects}
                                        entityIds={log.employeeSubjects.length > 0 ? [] : log.entityIds}
                                        studentIds={log.employeeSubjects.length > 0 ? [] : log.studentIds}
                                    />
                                    {log.field && log.old_value != null && log.new_value != null && (
                                        <p className="mt-0.5 truncate text-[12px] text-ink-3">
                                            {log.field}: <span className="line-through">{log.old_value}</span>
                                            <span className="mx-1">→</span>
                                            <span className="text-ink-2">{log.new_value}</span>
                                        </p>
                                    )}
                                </div>
                                <span className="shrink-0 whitespace-nowrap pt-0.5 text-[12px] tabular-nums text-ink-3">{relativeTime(log.changed_at)}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </>
    );
}

// ── Attendance activity ──────────────────────────────────────────────────────

function renderAttendanceNote(note: string | null | undefined, fallback: string) {
    if (!note) return fallback;
    const match = note.match(/^\*\*(.*?)\*\*(.*)$/);
    if (match) {
        return (
            <>
                <span className="font-medium text-ink">{match[1]}</span>
                {match[2]}
            </>
        );
    }
    return note;
}

function AttendanceActivityList() {
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        auditLogsService
            .list({ section: "attendance", limit: 15 })
            .then((res) => setLogs(res.data))
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    return (
        <>
            {loading && <SkeletonRows count={3} />}
            {!loading && logs.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-3">No attendance changes yet.</p>}
            {!loading && logs.length > 0 && (
                <ul className="max-h-[440px] divide-y divide-line overflow-y-auto">
                    {logs.slice(0, 8).map((log) => {
                        const who = formatAuditActor(log);
                        return (
                            <li key={log.id} className="flex items-start gap-3 px-4 py-3">
                                <Avatar name={who} size={28} />
                                <div className="min-w-0 flex-1">
                                    <p className="text-[13px] leading-5 text-ink-2">
                                        <span className="font-medium text-ink">{who}</span>
                                        {" · "}
                                        {renderAttendanceNote(log.note, `${log.entity_type.toLowerCase().replace(/_/g, " ")} marked`)}
                                    </p>
                                    <div className="mt-0.5">
                                        <AuditLogSubjectLine log={log} />
                                    </div>
                                </div>
                                <span className="shrink-0 whitespace-nowrap pt-0.5 text-[12px] tabular-nums text-ink-3">{relativeTime(log.changed_at)}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </>
    );
}

/**
 * Recent changes and attendance changes in one card, switched by pill tabs.
 * Both lists stay mounted, so each loads once on arrival as it always did.
 */
export function ActivityPanel({ currentUsername, currentFullName }: { currentUsername?: string; currentFullName?: string }) {
    const [tab, setTab] = useState<"changes" | "attendance">("changes");
    return (
        <Panel className="overflow-hidden">
            <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                <h2 className="text-[15px] font-semibold text-ink">Activity</h2>
                <Segmented
                    label="Which activity"
                    value={tab}
                    onChange={setTab}
                    options={[
                        { value: "changes", label: "Changes" },
                        { value: "attendance", label: "Attendance" },
                    ]}
                />
            </div>
            <div hidden={tab !== "changes"}>
                <RecentActivityList currentUsername={currentUsername} currentFullName={currentFullName} />
            </div>
            <div hidden={tab !== "attendance"}>
                <AttendanceActivityList />
            </div>
            <Link
                href={tab === "changes" ? "/system/logs" : "/system/logs?section=attendance"}
                className="flex items-center justify-center gap-1 border-t border-line px-4 py-2.5 text-[13px] font-semibold text-brand transition-colors duration-100 hover:bg-sunken"
            >
                Open activity logs
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
        </Panel>
    );
}

// ── Support tickets ──────────────────────────────────────────────────────────

const TICKET_STATUS: Record<SupportTicket["status"], { tone: Tone; label: string }> = {
    OPEN: { tone: "warn", label: "Open" },
    ASSIGNED: { tone: "info", label: "Assigned" },
    CLOSED: { tone: "muted", label: "Closed" },
};

export function TicketsPanel() {
    const dispatch = useAppDispatch();
    const tickets = useAppSelector((s) => s.supportTickets.queueItems);
    const loading = useAppSelector((s) => s.supportTickets.isLoadingQueue);

    useEffect(() => {
        dispatch(fetchMyQueue());
    }, [dispatch]);

    return (
        <Panel className="overflow-hidden">
            <PanelHead
                title="Open tickets"
                aside={
                    !loading && (
                        <Link href="/support-tickets" className={linkCls}>
                            View all
                        </Link>
                    )
                }
            />
            {loading && <SkeletonRows count={4} />}
            {!loading && tickets.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-3">No open tickets.</p>}
            {!loading && tickets.length > 0 && (
                <ul className="divide-y divide-line">
                    {tickets.map((t) => {
                        const st = TICKET_STATUS[t.status] ?? { tone: "muted" as Tone, label: t.status };
                        return (
                            <li key={t.id}>
                                <Link href={`/support-tickets?ticket=${t.id}`} className="flex items-start gap-3 px-4 py-3 transition-colors duration-100 hover:bg-sunken">
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[13px] font-medium text-ink">{t.families?.household_name ?? "Unknown family"}</span>
                                        {t.students?.full_name && <span className="block truncate text-[12px] text-ink-3">{t.students.full_name}</span>}
                                    </span>
                                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                                        <Status tone={st.tone}>{st.label}</Status>
                                        <span className="text-[12px] tabular-nums text-ink-3">{relativeTime(t.last_message_at)}</span>
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Panel>
    );
}
