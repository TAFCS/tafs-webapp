"use client";

// Cells of the Activity Logs table, in the design tokens. The entity cell is a
// token-only copy of src/components/audit/AuditLogEntityCell (shared with
// admin/audit-logs, which keeps the old look until it is redesigned).
import { ArrowRight } from "lucide-react";
import { Tag, TONE_DOT, cx, type Tone } from "@/components/ui";
import type { AuditLog } from "@/lib/audit-logs.service";
import { isEmployeeAuditLog } from "@/lib/audit-entity";
import { SECTION_LABELS } from "@/lib/log-colors";

const SECTION_NAMES: Record<string, string> = {
    "house-balancer": "House rebalancer",
    "app-config": "App config",
    "parent-requests": "Parent requests",
};

export function sectionLabel(section?: string | null) {
    if (!section) return "";
    return SECTION_NAMES[section] ?? SECTION_LABELS[section] ?? section;
}

/** "STATUS_CHANGED" → "Status changed". */
export function sentence(raw: string) {
    const s = raw.replace(/_/g, " ").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function actionTone(action: string): Tone {
    const a = action.toUpperCase();
    if (a === "CREATED" || a === "APPROVED" || a === "READMITTED") return "ok";
    if (a === "DELETED" || a === "REJECTED") return "bad";
    if (a === "UPDATED") return "warn";
    return "info";
}

/** The action as a dot and a word. */
export function ActionStatus({ action }: { action: string }) {
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-2">
            <span className={cx("h-2 w-2 shrink-0 rounded-full", TONE_DOT[actionTone(action)])} aria-hidden />
            {sentence(action)}
        </span>
    );
}

export function EntityCell({ log, muted = false }: { log: AuditLog; muted?: boolean }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <Tag title={sectionLabel(log.section) || undefined}>{sentence(log.entity_type)}</Tag>
            {isEmployeeAuditLog(log) ? (
                <>
                    {log.employee_name ? <span className={cx("text-[13px]", muted ? "text-ink-2" : "text-ink")}>{log.employee_name}</span> : null}
                    {log.employee_code ? <span className="text-[12px] font-medium tabular-nums text-ink-2">{log.employee_code}</span> : null}
                    <span className="text-[12px] tabular-nums text-ink-3">#{log.employee_id ?? log.entity_id}</span>
                </>
            ) : (
                <>
                    <span className="text-[12px] tabular-nums text-ink-3">#{log.entity_id}</span>
                    {log.student_id ? <span className="text-[12px] font-medium tabular-nums text-brand">C.C. # {log.student_id}</span> : null}
                </>
            )}
        </div>
    );
}

function friendlyField(field?: string | null) {
    if (!field) return "";
    return field
        .replace(/\w+\./g, "")
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseHouseRebalancePayload(newValue?: string | null): {
    moves_count: number;
    student_count?: number;
    group_count?: number;
    scope?: { campus_name?: string | null; class_name?: string | null; section_name?: string | null };
    houses?: Array<{ id: number; house_name: string | null; house_color: string | null }>;
    before_counts?: Record<string, number>;
    after_counts?: Record<string, number>;
} | null {
    if (!newValue || !newValue.trim().startsWith("{")) return null;
    try {
        const parsed = JSON.parse(newValue) as {
            moves_count?: number;
            moves?: unknown[];
            student_count?: number;
            group_count?: number;
            scope?: { campus_name?: string | null; class_name?: string | null; section_name?: string | null };
            houses?: Array<{ id: number; house_name: string | null; house_color: string | null }>;
            before_counts?: Record<string, number>;
            after_counts?: Record<string, number>;
        };
        const moves_count = typeof parsed.moves_count === "number" ? parsed.moves_count : Array.isArray(parsed.moves) ? parsed.moves.length : 0;
        return {
            moves_count,
            student_count: parsed.student_count,
            group_count: parsed.group_count,
            scope: parsed.scope,
            houses: parsed.houses,
            before_counts: parsed.before_counts,
            after_counts: parsed.after_counts,
        };
    } catch {
        return null;
    }
}

const oldCls = "rounded bg-bad-tint px-1.5 py-0.5 tabular-nums text-bad line-through";
const newCls = "rounded bg-ok-tint px-1.5 py-0.5 tabular-nums text-ok";

function Diff({ from, to }: { from?: string | null; to?: string | null }) {
    return (
        <>
            {from && <span className={oldCls}>{from}</span>}
            {from && to && <ArrowRight className="h-3 w-3 shrink-0 text-ink-3" aria-hidden />}
            {to && <span className={newCls}>{to}</span>}
        </>
    );
}

export function LogDetails({ log }: { log: AuditLog }) {
    const isHouseRebalance = log.entity_type === "HOUSE" && (log.action === "REBALANCED" || log.action === "CAMPUS_REBALANCED");

    if (isHouseRebalance) {
        const parsed = parseHouseRebalancePayload(log.new_value);
        const scopeParts = [parsed?.scope?.campus_name, parsed?.scope?.class_name, parsed?.scope?.section_name ? `Section ${parsed.scope.section_name}` : null].filter(Boolean);

        return (
            <div className="flex flex-col gap-1.5">
                <p className="text-[13px] font-medium text-ink">
                    House rebalance
                    {parsed ? (
                        <span className="font-normal text-ink-2">
                            {" · "}
                            {parsed.moves_count} student move{parsed.moves_count === 1 ? "" : "s"}
                        </span>
                    ) : null}
                </p>
                {scopeParts.length > 0 ? (
                    <p className="text-[12px] text-ink-2">
                        {scopeParts.join(" · ")}
                        {parsed?.student_count != null ? ` · ${parsed.student_count} students` : ""}
                        {parsed?.group_count != null ? ` · ${parsed.group_count} groups` : ""}
                    </p>
                ) : null}
                {parsed?.houses && parsed.before_counts && parsed.after_counts ? (
                    <div className="flex flex-wrap gap-1.5">
                        {parsed.houses.map((house) => {
                            const before = parsed.before_counts?.[String(house.id)] ?? 0;
                            const after = parsed.after_counts?.[String(house.id)] ?? 0;
                            return (
                                <span key={house.id} className="inline-flex h-5 items-center gap-1 rounded-md bg-fill px-1.5 text-[11px] font-medium tabular-nums text-ink-2">
                                    {/* The house's own colour, from its record. */}
                                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: house.house_color || "var(--color-line-strong)" }} aria-hidden />
                                    {house.house_name || `House #${house.id}`}
                                    <span className="text-ink-3">{before}</span>
                                    <ArrowRight className="h-2.5 w-2.5 text-ink-3" aria-hidden />
                                    <span className="text-ok">{after}</span>
                                </span>
                            );
                        })}
                    </div>
                ) : log.note ? (
                    <p className="line-clamp-3 text-[12px] text-ink-3">{log.note}</p>
                ) : null}
            </div>
        );
    }

    if (log.field) {
        return (
            <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 whitespace-nowrap text-[12px]">
                    <span className="text-ink-3">{friendlyField(log.field)}:</span>
                    {log.old_value && <span className={oldCls}>{log.old_value}</span>}
                    <ArrowRight className="h-3 w-3 shrink-0 text-ink-3" aria-hidden />
                    {log.new_value && <span className={newCls}>{log.new_value}</span>}
                </div>
                {log.note && <p className="whitespace-nowrap text-[12px] text-ink-3">{log.note}</p>}
            </div>
        );
    }

    if (log.note) {
        return <p className="whitespace-nowrap text-[13px] text-ink-2">{log.note}</p>;
    }

    if (log.new_value || log.old_value) {
        return (
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[12px]">
                <Diff from={log.old_value} to={log.new_value} />
            </div>
        );
    }

    return <span className="text-ink-3">—</span>;
}
