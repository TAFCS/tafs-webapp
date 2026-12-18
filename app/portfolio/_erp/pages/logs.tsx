"use client";

// Mirror of app/(dashboard)/system/logs/page.tsx: section tabs, a search
// with column prefixes (entity:, actor:, action:, field:, note:, value:, id:,
// section:), actor and date filters, and grouped rows that expand.
import { Fragment, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Calendar, ChevronDown, ChevronRight, RefreshCw, ScrollText, Search } from "lucide-react";
import { Button, cx, inputCls } from "../../_components/ui";
import { AUDIT_LOGS, type AuditLog } from "../fixtures";
import { FieldLabel, PageHeader, Panel, useToast } from "../ui";

const SECTIONS = ["house-balancer", "student", "finance", "communication", "hr", "attendance", "school-setup", "system", "app-config"];
const SECTION_LABELS: Record<string, string> = {
    "house-balancer": "House rebalancer",
    student: "Students",
    finance: "Finance",
    communication: "Communications",
    hr: "HR",
    attendance: "Attendance",
    "school-setup": "Setup",
    system: "System",
    "app-config": "App config",
};
const LIMIT = 10;

function fmt(iso: string) {
    const d = new Date(iso);
    return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
}
const friendly = (f?: string) => (f ?? "").replace(/\w+\./g, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Split on spaces but keep "quoted phrases" together. */
function terms(q: string) {
    return (q.match(/(\w+:)?"[^"]*"|\S+/g) ?? []).map((t) => t.replace(/"/g, "").toLowerCase());
}

function matches(log: AuditLog, q: string) {
    const cols: Record<string, string> = {
        entity: log.entity_type,
        actor: log.changed_by,
        action: log.action,
        field: log.field ?? "",
        note: log.note ?? "",
        value: `${log.old_value ?? ""} ${log.new_value ?? ""}`,
        id: `${log.entity_id} ${log.student_id ?? ""}`,
        section: `${log.section} ${SECTION_LABELS[log.section] ?? ""}`,
    };
    const everything = [...Object.values(cols), log.employee_name ?? "", log.employee_code ?? ""].join(" ").toLowerCase();
    return terms(q).every((t) => {
        const m = t.match(/^(\w+):(.*)$/);
        if (m && cols[m[1]] !== undefined) return cols[m[1]].toLowerCase().replace(/_/g, " ").includes(m[2].replace(/_/g, " ")) || cols[m[1]].toLowerCase().includes(m[2]);
        return everything.includes(t);
    });
}

function ActionBadge({ action }: { action: string }) {
    const a = action.toUpperCase();
    const tone = a === "CREATED" || a === "APPROVED" ? "bg-ok" : a === "DELETED" || a === "REJECTED" ? "bg-bad" : a === "UPDATED" ? "bg-warn" : "bg-brand";
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium uppercase tracking-wide text-ink-2">
            <span className={cx("h-1.5 w-1.5 rounded-full", tone)} aria-hidden />
            {action.replace(/_/g, " ")}
        </span>
    );
}

function Details({ log }: { log: AuditLog }) {
    if (log.field) {
        return (
            <div>
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] text-ink-3">{friendly(log.field)}:</span>
                    {log.old_value && <span className="rounded bg-bad-tint px-1.5 py-0.5 font-mono text-[12px] text-bad line-through decoration-bad/40">{log.old_value}</span>}
                    <ArrowRight className="h-3 w-3 text-ink-3" aria-hidden />
                    {log.new_value && <span className="rounded bg-ok-tint px-1.5 py-0.5 font-mono text-[12px] text-ok">{log.new_value}</span>}
                </div>
                {log.note && <p className="mt-0.5 text-[12px] text-ink-3">{log.note}</p>}
            </div>
        );
    }
    if (log.note) return <p className="text-[13px] text-ink-2">{log.note}</p>;
    return <span className="text-ink-3">—</span>;
}

function Entity({ log, muted }: { log: AuditLog; muted?: boolean }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <span className={cx("rounded border px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide", muted ? "border-line text-ink-3" : "border-line-strong text-ink-2")}>{log.entity_type.replace(/_/g, " ")}</span>
            {log.employee_name ? (
                <>
                    <span className="text-[13px] text-ink">{log.employee_name}</span>
                    <span className="font-mono text-[11px] text-ink-3">{log.employee_code}</span>
                </>
            ) : (
                <>
                    <span className="font-mono text-[12px] text-ink-3">#{log.entity_id}</span>
                    {log.student_id && <span className="font-mono text-[11px] text-ink-3">CC {log.student_id}</span>}
                </>
            )}
        </div>
    );
}

export function ActivityLogsPage() {
    const toast = useToast();
    const [active, setActive] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    const [actor, setActor] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [applied, setApplied] = useState({ search: "", actor: "", from: "", to: "" });
    const [offset, setOffset] = useState(0);
    const [expanded, setExpanded] = useState<Set<number>>(new Set([AUDIT_LOGS[1].id]));

    const logs = useMemo(
        () =>
            AUDIT_LOGS.filter(
                (l) =>
                    (active.length === 0 || active.includes(l.section)) &&
                    (!applied.actor || l.changed_by.toLowerCase().includes(applied.actor.toLowerCase())) &&
                    (!applied.from || l.changed_at.slice(0, 10) >= applied.from) &&
                    (!applied.to || l.changed_at.slice(0, 10) <= applied.to) &&
                    (!applied.search || matches(l, applied.search) || (l.children ?? []).some((c) => matches(c, applied.search))),
            ),
        [active, applied],
    );
    const page = logs.slice(offset, offset + LIMIT);

    const submit = (e: FormEvent) => {
        e.preventDefault();
        setApplied({ search, actor, from, to });
        setOffset(0);
    };
    const toggleSection = (s: string) => {
        setActive((a) => (s === "" ? [] : a.includes(s) ? a.filter((x) => x !== s) : [...a, s]));
        setOffset(0);
    };
    const examples = ["voucher deleted", "entity:VOUCHER action:UPDATED", 'note:"sick leave"', "actor:bilal field:status"];

    return (
        <div className="space-y-4">
            <PageHeader
                icon={ScrollText}
                title="Activity Logs"
                subtitle="Full audit trail across all modules."
                actions={
                    <Button onClick={() => toast("Logs refreshed.", "info")}>
                        <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                    </Button>
                }
            />

            <div className="flex gap-5 overflow-x-auto border-b border-line" role="tablist" aria-label="Sections">
                {["", ...SECTIONS].map((s) => {
                    const on = s === "" ? active.length === 0 : active.includes(s);
                    const n = s === "" ? AUDIT_LOGS.length : AUDIT_LOGS.filter((l) => l.section === s).length;
                    return (
                        <button
                            key={s || "all"}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            onClick={() => toggleSection(s)}
                            className={cx("-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-[14px] font-medium transition-colors duration-100", on ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink")}
                        >
                            {s === "" ? "All" : SECTION_LABELS[s]}
                            <span className="font-mono text-[12px] text-ink-3">{n}</span>
                        </button>
                    );
                })}
            </div>

            <Panel className="p-4">
                <form onSubmit={submit} className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_160px_150px_150px_auto]">
                    <div>
                        <FieldLabel htmlFor="log-q">Search everything</FieldLabel>
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                            <input id="log-q" className={cx(inputCls, "pl-8 font-mono text-[12px]")} placeholder='voucher deleted  ·  entity:VOUCHER action:UPDATED  ·  note:"sick leave"' value={search} onChange={(e) => setSearch(e.target.value)} />
                        </div>
                    </div>
                    <div>
                        <FieldLabel htmlFor="log-actor">Actor</FieldLabel>
                        <input id="log-actor" className={inputCls} placeholder="Name" value={actor} onChange={(e) => setActor(e.target.value)} />
                    </div>
                    <div>
                        <FieldLabel htmlFor="log-from" icon={Calendar}>
                            From
                        </FieldLabel>
                        <input id="log-from" type="date" className={cx(inputCls, "font-mono")} value={from} onChange={(e) => setFrom(e.target.value)} />
                    </div>
                    <div>
                        <FieldLabel htmlFor="log-to" icon={Calendar}>
                            To
                        </FieldLabel>
                        <input id="log-to" type="date" className={cx(inputCls, "font-mono")} value={to} onChange={(e) => setTo(e.target.value)} />
                    </div>
                    <div className="flex items-end gap-2">
                        <Button type="submit" variant="primary">
                            Apply
                        </Button>
                        <Button
                            onClick={() => {
                                setSearch("");
                                setActor("");
                                setFrom("");
                                setTo("");
                                setApplied({ search: "", actor: "", from: "", to: "" });
                                setOffset(0);
                            }}
                        >
                            Clear
                        </Button>
                    </div>
                </form>
                <p className="mt-2 text-[12px] leading-5 text-ink-3">
                    Terms narrow each other. Prefix a term with <code className="font-mono text-ink-2">entity:</code> <code className="font-mono text-ink-2">actor:</code> <code className="font-mono text-ink-2">action:</code>{" "}
                    <code className="font-mono text-ink-2">field:</code> <code className="font-mono text-ink-2">note:</code> <code className="font-mono text-ink-2">value:</code> <code className="font-mono text-ink-2">id:</code> or{" "}
                    <code className="font-mono text-ink-2">section:</code> to target one column. Try:{" "}
                    {examples.map((ex, i) => (
                        <Fragment key={ex}>
                            {i > 0 && " · "}
                            <button
                                type="button"
                                className="font-mono text-brand hover:underline"
                                onClick={() => {
                                    setSearch(ex);
                                    setApplied((a) => ({ ...a, search: ex }));
                                    setOffset(0);
                                }}
                            >
                                {ex}
                            </button>
                        </Fragment>
                    ))}
                </p>
            </Panel>

            <Panel className="overflow-hidden">
                {logs.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                        <ScrollText className="mx-auto h-6 w-6 text-ink-3" aria-hidden />
                        <p className="mt-2 text-[14px] font-semibold text-ink">No logs found</p>
                        <p className="text-[13px] text-ink-2">Nothing matches these filters. Clear them to see the full trail.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[960px] text-[13px]">
                            <thead>
                                <tr className="bg-sunken text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
                                    <th className="h-9 w-10 border-b border-line" />
                                    <th className="border-b border-line px-3">Date &amp; time</th>
                                    <th className="border-b border-line px-3">Actor</th>
                                    <th className="border-b border-line px-3">Entity</th>
                                    <th className="border-b border-line px-3">Action</th>
                                    <th className="border-b border-line px-3">Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                {page.map((log) => {
                                    const kids = log.children ?? [];
                                    const open = expanded.has(log.id);
                                    return (
                                        <Fragment key={log.id}>
                                            <tr className="border-b border-line align-top hover:bg-sunken">
                                                <td className="py-2.5 pl-3">
                                                    {kids.length > 0 ? (
                                                        <button
                                                            type="button"
                                                            aria-label={open ? "Collapse details" : "Expand details"}
                                                            onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(log.id)) n.delete(log.id); else n.add(log.id); return n; })}
                                                            className="rounded p-0.5 text-ink-3 hover:bg-canvas hover:text-ink"
                                                        >
                                                            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                                        </button>
                                                    ) : null}
                                                </td>
                                                <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">
                                                    {fmt(log.changed_at)}
                                                    {kids.length > 0 && !open && <span className="ml-2 text-[11px] text-brand">{kids.length} details</span>}
                                                </td>
                                                <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink">{log.changed_by}</td>
                                                <td className="px-3 py-2.5">
                                                    <Entity log={log} />
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <ActionBadge action={log.action} />
                                                </td>
                                                <td className="px-3 py-2.5">
                                                    <Details log={log} />
                                                </td>
                                            </tr>
                                            {open &&
                                                kids.map((c) => (
                                                    <tr key={c.id} className="border-b border-line bg-sunken/60 align-top">
                                                        <td className="py-2 pl-6">
                                                            <span className="block h-4 w-px bg-line-strong" aria-hidden />
                                                        </td>
                                                        <td className="whitespace-nowrap px-3 py-2 text-[12px] text-ink-3">{fmt(c.changed_at)}</td>
                                                        <td className="px-3 py-2 text-[12px] text-ink-3">{c.changed_by}</td>
                                                        <td className="px-3 py-2">
                                                            <Entity log={c} muted />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <ActionBadge action={c.action} />
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            <Details log={c} />
                                                        </td>
                                                    </tr>
                                                ))}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Panel>

            {logs.length > LIMIT && (
                <div className="flex items-center justify-between text-[13px]">
                    <Button variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - LIMIT))}>
                        ← Newer
                    </Button>
                    <span className="font-mono text-ink-3">
                        {offset + 1}–{Math.min(offset + LIMIT, logs.length)} of {logs.length}
                    </span>
                    <Button variant="ghost" disabled={offset + LIMIT >= logs.length} onClick={() => setOffset((o) => o + LIMIT)}>
                        Older →
                    </Button>
                </div>
            )}
        </div>
    );
}
