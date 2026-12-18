"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
    ClipboardList,
    RefreshCw,
    ChevronDown,
    Loader2,
    FileText,
    Wallet,
    CheckCircle2,
    AlertCircle,
} from "lucide-react";
import { auditLogsService, AuditLog } from "@/lib/audit-logs.service";
import { Button, Drawer, EmptyState, Tabs, cx } from "@/components/ui";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Props {
    isOpen: boolean;
    onClose: () => void;
    studentId: number | null;
    studentName: string;
}

const PAGE_SIZE = 20;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatRelativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const s = Math.floor(diff / 1000);
    if (s < 60) return "just now";
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d}d ago`;
    return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
}

function formatFullDate(iso: string): string {
    return new Date(iso).toLocaleString("en-PK", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

// ─── Action Config ────────────────────────────────────────────────────────────

type ActionKey = "CREATED" | "DELETED" | "UPDATED" | "STATUS_CHANGED";
type EntityKey = "VOUCHER" | "DEPOSIT";

const ACTION_LABEL: Record<ActionKey, string> = {
    CREATED: "Created",
    DELETED: "Deleted",
    UPDATED: "Updated",
    STATUS_CHANGED: "Status changed",
};

const ENTITY_CONFIG: Record<EntityKey, { label: string; icon: typeof FileText }> = {
    VOUCHER: { label: "Voucher", icon: FileText },
    DEPOSIT: { label: "Deposit", icon: Wallet },
};

type FilterEntity = "ALL" | "VOUCHER" | "DEPOSIT";

const FILTERS: { id: FilterEntity; label: string }[] = [
    { id: "ALL", label: "All" },
    { id: "VOUCHER", label: "Vouchers" },
    { id: "DEPOSIT", label: "Deposits" },
];

// ─── Entry ───────────────────────────────────────────────────────────────────

function AuditEntry({ log }: { log: AuditLog }) {
    const [expanded, setExpanded] = useState(false);
    const action = ACTION_LABEL[log.action as ActionKey] ?? ACTION_LABEL.UPDATED;
    const entity = ENTITY_CONFIG[log.entity_type as EntityKey];
    const EntityIcon = entity?.icon ?? ClipboardList;
    const hasDetail = !!(log.field || log.old_value || log.new_value);

    return (
        <li className="py-3">
            <button
                type="button"
                onClick={() => setExpanded((p) => !p)}
                aria-expanded={hasDetail ? expanded : undefined}
                className="flex w-full items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-ink-2">
                    <EntityIcon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">
                        {entity ? `${entity.label} · ` : ""}
                        {action.toLowerCase()}
                    </span>
                    {log.note && <span className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{log.note}</span>}
                    <span className="mt-0.5 block text-[12px] text-ink-3">
                        {log.changed_by} · <span title={formatFullDate(log.changed_at)}>{formatRelativeTime(log.changed_at)}</span>
                    </span>
                </span>
                {hasDetail && <ChevronDown className={cx("mt-1.5 h-3.5 w-3.5 shrink-0 text-ink-3 transition-transform duration-100", expanded && "rotate-180")} aria-hidden />}
            </button>

            {expanded && hasDetail && (
                <dl className="ml-10 mt-2 grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12px] wrap-anywhere">
                    {log.field && (
                        <>
                            <dt className="text-ink-3">Field</dt>
                            <dd className="text-ink">{log.field}</dd>
                        </>
                    )}
                    {log.old_value !== null && log.old_value !== undefined && (
                        <>
                            <dt className="text-ink-3">Before</dt>
                            <dd><span className="rounded-md bg-bad-tint px-1.5 py-0.5 tabular-nums text-bad">{log.old_value}</span></dd>
                        </>
                    )}
                    {log.new_value !== null && log.new_value !== undefined && (
                        <>
                            <dt className="text-ink-3">After</dt>
                            <dd><span className="rounded-md bg-ok-tint px-1.5 py-0.5 tabular-nums text-ok">{log.new_value}</span></dd>
                        </>
                    )}
                    <dt className="text-ink-3">Time</dt>
                    <dd className="text-ink-2">{formatFullDate(log.changed_at)}</dd>
                </dl>
            )}
        </li>
    );
}

// ─── Main Drawer ──────────────────────────────────────────────────────────────

export function FinanceAuditDrawer({ isOpen, onClose, studentId, studentName }: Props) {
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<FilterEntity>("ALL");
    const [offset, setOffset] = useState(0);
    const loadMoreRef = useRef<HTMLDivElement>(null);

    const fetchLogs = useCallback(async (sid: number, entityFilter: FilterEntity, newOffset: number, append: boolean) => {
        if (newOffset === 0) setIsLoading(true);
        else setIsLoadingMore(true);
        setError(null);

        try {
            const params: Parameters<typeof auditLogsService.list>[0] = {
                student_id: sid,
                limit: PAGE_SIZE,
                offset: newOffset,
                entity_type: entityFilter !== "ALL" ? entityFilter : "VOUCHER,DEPOSIT",
            };

            const result = await auditLogsService.list(params);
            const incoming = result.data ?? [];
            setLogs((prev) => append ? [...prev, ...incoming] : incoming);
            setTotal(result.total ?? 0);
            setOffset(newOffset + incoming.length);
        } catch (e: any) {
            setError(e?.response?.data?.message ?? "Failed to load finance audit logs.");
        } finally {
            setIsLoading(false);
            setIsLoadingMore(false);
        }
    }, []);

    // Reset + load when drawer opens or filter/student changes
    useEffect(() => {
        if (!isOpen || !studentId) return;
        setLogs([]);
        setOffset(0);
        fetchLogs(studentId, filter, 0, false);
    }, [isOpen, studentId, filter, fetchLogs]);

    const handleLoadMore = () => {
        if (!studentId || isLoadingMore) return;
        fetchLogs(studentId, filter, offset, true);
    };

    const hasMore = logs.length < total;

    if (!isOpen) return null;

    const reload = () => {
        if (studentId) {
            setLogs([]);
            setOffset(0);
            fetchLogs(studentId, filter, 0, false);
        }
    };

    return (
        <Drawer
            title="Finance audit"
            subtitle={`${studentName || "Student"} · voucher and deposit events`}
            onClose={onClose}
            width={480}
            tabs={
                <div className="flex items-center justify-between gap-2">
                    <Tabs
                        tabs={FILTERS.map((f) => ({ id: f.id, label: f.label, count: filter === f.id && !isLoading ? total : undefined }))}
                        value={filter}
                        onChange={setFilter}
                    />
                    <button
                        type="button"
                        onClick={reload}
                        disabled={isLoading}
                        title="Refresh"
                        aria-label="Refresh"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-100 hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <RefreshCw className={cx("h-4 w-4", isLoading && "animate-spin")} aria-hidden />
                    </button>
                </div>
            }
        >
            {/* Loading */}
            {isLoading && (
                <div className="space-y-3" aria-label="Loading">
                    {[...Array(5)].map((_, i) => (
                        <div key={i} className="flex items-start gap-3">
                            <span className="h-7 w-7 shrink-0 rounded-full bg-fill" />
                            <span className="flex-1 space-y-2 pt-1">
                                <span className="block h-3 w-1/3 rounded bg-fill" />
                                <span className="block h-3 w-2/3 rounded bg-fill" />
                            </span>
                        </div>
                    ))}
                </div>
            )}

            {/* Error */}
            {!isLoading && error && (
                <EmptyState
                    icon={AlertCircle}
                    title="The audit log didn't load"
                    action={<Button onClick={() => { if (studentId) fetchLogs(studentId, filter, 0, false); }}>Try again</Button>}
                >
                    {error}
                </EmptyState>
            )}

            {/* No student selected */}
            {!isLoading && !error && !studentId && (
                <EmptyState icon={ClipboardList} title="Pick a student first">Their voucher and deposit history shows here.</EmptyState>
            )}

            {/* Empty */}
            {!isLoading && !error && studentId && logs.length === 0 && (
                <EmptyState icon={CheckCircle2} title="No audit events">
                    {filter !== "ALL" ? `No ${filter.toLowerCase()} events recorded.` : "No finance activity recorded for this student yet."}
                </EmptyState>
            )}

            {/* Entries */}
            {!isLoading && logs.length > 0 && (
                <>
                    <p className="text-[12px] tabular-nums text-ink-3">
                        {total} event{total !== 1 ? "s" : ""}
                    </p>
                    <ol className="divide-y divide-line">
                        {logs.map((log) => (
                            <AuditEntry key={log.id} log={log} />
                        ))}
                    </ol>

                    {hasMore && (
                        <div ref={loadMoreRef} className="pt-2">
                            <Button className="w-full" onClick={handleLoadMore} disabled={isLoadingMore}>
                                {isLoadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
                                Load {Math.min(PAGE_SIZE, total - logs.length)} more
                            </Button>
                        </div>
                    )}

                    {!hasMore && <p className="py-3 text-center text-[12px] text-ink-3">End of the audit trail</p>}
                </>
            )}
        </Drawer>
    );
}
