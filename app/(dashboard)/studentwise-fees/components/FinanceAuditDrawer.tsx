"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
    X,
    ClipboardList,
    RefreshCw,
    ChevronDown,
    Loader2,
    FileText,
    Wallet,
    PlusCircle,
    MinusCircle,
    RotateCcw,
    CheckCircle2,
    AlertCircle,
    Clock,
} from "lucide-react";
import { auditLogsService, AuditLog } from "@/lib/audit-logs.service";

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

const ACTION_CONFIG: Record<ActionKey, { label: string; icon: any; bg: string; text: string; border: string }> = {
    CREATED: {
        label: "Created",
        icon: PlusCircle,
        bg: "bg-ok-tint",
        text: "text-ok",
        border: "border-ok-tint",
    },
    DELETED: {
        label: "Deleted",
        icon: MinusCircle,
        bg: "bg-bad-tint",
        text: "text-bad",
        border: "border-bad-tint",
    },
    UPDATED: {
        label: "Updated",
        icon: RefreshCw,
        bg: "bg-brand-tint",
        text: "text-brand",
        border: "border-brand-tint",
    },
    STATUS_CHANGED: {
        label: "Status Changed",
        icon: RotateCcw,
        bg: "bg-warn-tint",
        text: "text-warn",
        border: "border-warn-tint",
    },
};

const ENTITY_CONFIG: Record<EntityKey, { label: string; icon: any; accent: string }> = {
    VOUCHER: {
        label: "Voucher",
        icon: FileText,
        accent: "text-brand",
    },
    DEPOSIT: {
        label: "Deposit",
        icon: Wallet,
        accent: "text-ok",
    },
};

type FilterEntity = "ALL" | "VOUCHER" | "DEPOSIT";

// ─── Entry Card ───────────────────────────────────────────────────────────────

function AuditEntryCard({ log }: { log: AuditLog }) {
    const [expanded, setExpanded] = useState(false);
    const action = ACTION_CONFIG[log.action as ActionKey] ?? ACTION_CONFIG.UPDATED;
    const entity = ENTITY_CONFIG[log.entity_type as EntityKey];
    const ActionIcon = action.icon;
    const EntityIcon = entity?.icon ?? ClipboardList;

    return (
        <div
            className={`rounded-xl border ${action.border} ${action.bg} transition-all duration-200`}
        >
            <button
                onClick={() => setExpanded((p) => !p)}
                className="w-full flex items-start gap-3 p-3.5 text-left"
            >
                {/* Action Icon */}
                <div className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 bg-canvas border ${action.border}`}>
                    <ActionIcon className={`h-3.5 w-3.5 ${action.text}`} />
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        {/* Entity badge */}
                        {entity && (
                            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${entity.accent}`}>
                                <EntityIcon className="h-2.5 w-2.5" />
                                {entity.label}
                            </span>
                        )}
                        {/* Divider */}
                        <span className="text-line-strong">·</span>
                        {/* Action label */}
                        <span className={`text-[11px] font-semibold ${action.text}`}>
                            {action.label}
                        </span>
                    </div>

                    {/* Note */}
                    {log.note && (
                        <p className="text-[12px] font-semibold text-ink-2 leading-snug line-clamp-2 pr-2">
                            {log.note}
                        </p>
                    )}

                    {/* Meta */}
                    <div className="flex items-center gap-3 mt-1.5">
                        <span className="text-[12px] font-semibold text-ink-3">{log.changed_by}</span>
                        <span className="text-line-strong text-[12px]">·</span>
                        <span className="text-[12px] font-medium text-ink-3" title={formatFullDate(log.changed_at)}>
                            {formatRelativeTime(log.changed_at)}
                        </span>
                    </div>
                </div>

                {/* Expand chevron if there's field-level detail */}
                {(log.field || log.old_value || log.new_value) && (
                    <ChevronDown className={`h-3.5 w-3.5 text-ink-3 shrink-0 mt-2 transition-transform duration-200 ${expanded ? "" : ""}`} />
                )}
            </button>

            {/* Expanded detail */}
            {expanded && (log.field || log.old_value || log.new_value) && (
                <div className="px-3.5 pb-3.5 pt-0 border-t border-current/10 space-y-1.5 duration-200">
                    {log.field && (
                        <div className="flex items-center gap-2 text-[12px]">
                            <span className="font-semibold text-ink-3 w-14 shrink-0">Field</span>
                            <span className="font-semibold text-ink-2">{log.field}</span>
                        </div>
                    )}
                    {log.old_value !== null && log.old_value !== undefined && (
                        <div className="flex items-center gap-2 text-[12px]">
                            <span className="font-semibold text-ink-3 w-14 shrink-0">Before</span>
                            <span className="font-mono font-semibold text-bad bg-bad-tint px-2 py-0.5 rounded-md">{log.old_value}</span>
                        </div>
                    )}
                    {log.new_value !== null && log.new_value !== undefined && (
                        <div className="flex items-center gap-2 text-[12px]">
                            <span className="font-semibold text-ink-3 w-14 shrink-0">After</span>
                            <span className="font-mono font-semibold text-ok bg-ok-tint px-2 py-0.5 rounded-md">{log.new_value}</span>
                        </div>
                    )}
                    <div className="flex items-center gap-2 text-[12px]">
                        <span className="font-semibold text-ink-3 w-14 shrink-0">Time</span>
                        <span className="font-medium text-ink-3">{formatFullDate(log.changed_at)}</span>
                    </div>
                </div>
            )}
        </div>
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

    // ── Overlay (click-outside to close) ─────────────────────────────────
    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 z-[90] bg-black/20 duration-300"
                onClick={onClose}
            />

            {/* Drawer Panel */}
            <div className="fixed right-0 top-0 bottom-0 z-[91] w-full max-w-md flex flex-col bg-canvas border-l border-line shadow-float duration-300">

                {/* ── Header ───────────────────────────────────────────────── */}
                <div className="flex items-center justify-between px-6 pt-6 pb-5 border-b border-line shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-brand-tint flex items-center justify-center">
                            <ClipboardList className="h-5 w-5 text-brand" />
                        </div>
                        <div>
                            <p className="text-[12px] font-semibold text-ink-3 leading-none mb-0.5">Finance Audit Log</p>
                            <p className="font-semibold text-ink text-sm leading-tight truncate max-w-[200px]">
                                {studentName || "Student"}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {/* Refresh */}
                        <button
                            onClick={() => { if (studentId) { setLogs([]); setOffset(0); fetchLogs(studentId, filter, 0, false); } }}
                            disabled={isLoading}
                            className="h-9 w-9 rounded-xl flex items-center justify-center hover:bg-fill text-ink-3 transition-all disabled:opacity-40"
                            title="Refresh"
                        >
                            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
                        </button>
                        {/* Close */}
                        <button
                            onClick={onClose}
                            className="h-9 w-9 rounded-xl flex items-center justify-center hover:bg-fill text-ink-3 hover:text-ink transition-all"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {/* ── Filter Pills ──────────────────────────────────────────── */}
                <div className="px-6 py-3 border-b border-line flex items-center gap-2 shrink-0">
                    {(["ALL", "VOUCHER", "DEPOSIT"] as FilterEntity[]).map((f) => {
                        const isActive = filter === f;
                        const config = f !== "ALL" ? ENTITY_CONFIG[f as EntityKey] : null;
                        const Icon = config?.icon ?? null;
                        return (
                            <button
                                key={f}
                                onClick={() => setFilter(f)}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-all border ${
                                    isActive
                                        ? "bg-brand-ink text-white border-brand-ink"
                                        : "bg-sunken text-ink-3 border-line hover:bg-fill"
                                }`}
                            >
                                {Icon && <Icon className="h-3 w-3" />}
                                {f === "ALL" ? "All" : config!.label}
                                {/* Count badge */}
                                {isActive && !isLoading && (
                                    <span className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold ${
                                        isActive ? "bg-white/20" : "bg-fill-2 text-ink-3"
                                    }`}>
                                        {total}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* ── Body ─────────────────────────────────────────────────── */}
                <div className="flex-1 overflow-y-auto p-5 space-y-3">

                    {/* Loading skeleton */}
                    {isLoading && (
                        <div className="space-y-3">
                            {[...Array(5)].map((_, i) => (
                                <div key={i} className="h-20 rounded-xl bg-fill" style={{ opacity: 1 - i * 0.15 }} />
                            ))}
                        </div>
                    )}

                    {/* Error */}
                    {!isLoading && error && (
                        <div className="flex flex-col items-center justify-center py-16 gap-4">
                            <div className="h-14 w-14 rounded-xl bg-bad-tint flex items-center justify-center">
                                <AlertCircle className="h-7 w-7 text-bad" />
                            </div>
                            <div className="text-center">
                                <p className="text-sm font-semibold text-ink-2">Failed to load logs</p>
                                <p className="text-xs text-ink-3 mt-1">{error}</p>
                            </div>
                            <button
                                onClick={() => { if (studentId) fetchLogs(studentId, filter, 0, false); }}
                                className="px-5 py-2 bg-brand-ink text-white rounded-xl text-xs font-semibold hover:opacity-80 transition-all"
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {/* No student selected */}
                    {!isLoading && !error && !studentId && (
                        <div className="flex flex-col items-center justify-center py-20 gap-4">
                            <div className="h-14 w-14 rounded-xl bg-fill flex items-center justify-center">
                                <ClipboardList className="h-7 w-7 text-line-strong" />
                            </div>
                            <p className="text-xs font-semibold text-ink-3 text-center">
                                Select a student to view<br />their finance audit trail
                            </p>
                        </div>
                    )}

                    {/* Empty state */}
                    {!isLoading && !error && studentId && logs.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-20 gap-4">
                            <div className="h-14 w-14 rounded-xl bg-fill flex items-center justify-center">
                                <CheckCircle2 className="h-7 w-7 text-line-strong" />
                            </div>
                            <div className="text-center">
                                <p className="text-sm font-semibold text-ink-2">No audit events found</p>
                                <p className="text-xs text-ink-3 mt-1">
                                    {filter !== "ALL" ? `No ${filter.toLowerCase()} events recorded.` : "No finance activities recorded for this student yet."}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Log entries */}
                    {!isLoading && logs.length > 0 && (
                        <>
                            {/* Total count badge */}
                            <div className="flex items-center gap-2 pb-1">
                                <div className="h-px flex-1 bg-fill" />
                                <span className="text-[11px] font-semibold text-ink-3">
                                    {total} event{total !== 1 ? "s" : ""}
                                </span>
                                <div className="h-px flex-1 bg-fill" />
                            </div>

                            {logs.map((log) => (
                                <AuditEntryCard key={log.id} log={log} />
                            ))}

                            {/* Load More */}
                            {hasMore && (
                                <div ref={loadMoreRef} className="pt-2 pb-4">
                                    <button
                                        onClick={handleLoadMore}
                                        disabled={isLoadingMore}
                                        className="w-full h-10 rounded-xl border border-line text-[12px] font-semibold text-ink-3 hover:bg-sunken transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                    >
                                        {isLoadingMore ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <>
                                                <ChevronDown className="h-3.5 w-3.5" />
                                                Load {Math.min(PAGE_SIZE, total - logs.length)} more
                                            </>
                                        )}
                                    </button>
                                </div>
                            )}

                            {/* End of log */}
                            {!hasMore && logs.length > 0 && (
                                <div className="flex items-center justify-center gap-2 py-4">
                                    <Clock className="h-3 w-3 text-line-strong" />
                                    <span className="text-[11px] font-semibold text-line-strong">End of audit trail</span>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* ── Footer ───────────────────────────────────────────────── */}
                <div className="px-6 py-4 border-t border-line flex items-center justify-between shrink-0 bg-sunken">
                    <p className="text-[11px] font-semibold text-ink-3 leading-tight">
                        Showing voucher &amp; deposit events only
                    </p>
                    <kbd className="px-2 py-1 bg-fill rounded border border-line text-[11px] font-semibold text-ink-3 tracking-tight">
                        ESC
                    </kbd>
                </div>
            </div>
        </>
    );
}
