"use client";

// Mirror of app/(dashboard)/system/logs/page.tsx: a search
// with column prefixes (entity:, actor:, action:, field:, note:, value:, id:,
// section:), a Section filter, actor and dates in the All filters panel, and
// grouped rows that expand.
import { Fragment, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, ChevronDown, ChevronRight, RefreshCw, ScrollText } from "lucide-react";
import { Button, cx, inputCls } from "../../_components/ui";
import { AUDIT_LOGS, fmtDate, type AuditLog } from "../fixtures";
import {
    AllFiltersButton,
    CheckList,
    DateField,
    FilterChips,
    FilterDropdown,
    FilterGroup,
    FilterLayout,
    FiltersPanel,
    PageHeader,
    Panel,
    SearchPill,
    StatCard,
    toggleIn,
    useFiltersPanel,
    useToast,
    type FilterChip,
} from "../ui";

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
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium capitalize text-ink-2">
            <span className={cx("h-2 w-2 rounded-full", tone)} aria-hidden />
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
                    {log.old_value && <span className="rounded bg-bad-tint px-1.5 py-0.5 tabular-nums text-[12px] text-bad line-through decoration-bad/40">{log.old_value}</span>}
                    <ArrowRight className="h-3 w-3 text-ink-3" aria-hidden />
                    {log.new_value && <span className="rounded bg-ok-tint px-1.5 py-0.5 tabular-nums text-[12px] text-ok">{log.new_value}</span>}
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
            <span className={cx("rounded-lg px-1.5 py-0.5 text-[11px] font-medium capitalize", muted ? "bg-sunken text-ink-3" : "bg-fill text-ink-2")}>{log.entity_type.replace(/_/g, " ")}</span>
            {log.employee_name ? (
                <>
                    <span className="text-[13px] text-ink">{log.employee_name}</span>
                    <span className="tabular-nums text-[11px] text-ink-3">{log.employee_code}</span>
                </>
            ) : (
                <>
                    <span className="tabular-nums text-[12px] text-ink-3">#{log.entity_id}</span>
                    {log.student_id && <span className="tabular-nums text-[11px] text-ink-3">CC {log.student_id}</span>}
                </>
            )}
        </div>
    );
}

export function ActivityLogsPage() {
    const toast = useToast();
    const [panelOpen, setPanelOpen] = useFiltersPanel("logs");
    const [active, setActive] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    const [applied, setApplied] = useState("");
    const [actor, setActor] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [offset, setOffset] = useState(0);
    const [expanded, setExpanded] = useState<Set<number>>(new Set([AUDIT_LOGS[1].id]));

    // Everything but the section filter, so each section's count says what picking it would show.
    const others = useMemo(
        () =>
            AUDIT_LOGS.filter(
                (l) =>
                    (!actor.trim() || l.changed_by.toLowerCase().includes(actor.trim().toLowerCase())) &&
                    (!from || l.changed_at.slice(0, 10) >= from) &&
                    (!to || l.changed_at.slice(0, 10) <= to) &&
                    (!applied || matches(l, applied) || (l.children ?? []).some((c) => matches(c, applied))),
            ),
        [actor, from, to, applied],
    );
    const logs = others.filter((l) => active.length === 0 || active.includes(l.section));
    const page = logs.slice(offset, offset + LIMIT);
    const sectionOpts = SECTIONS.map((s) => ({ id: s, label: SECTION_LABELS[s], count: others.filter((l) => l.section === s).length }));

    const setCount = [active.length, actor.trim() ? 1 : 0, from || to ? 1 : 0].filter(Boolean).length;
    const submit = (e: FormEvent) => {
        e.preventDefault();
        setApplied(search.trim());
        setOffset(0);
    };
    const toggleSection = (s: string) => {
        setActive((a) => toggleIn(a, s));
        setOffset(0);
    };
    const clearAll = () => {
        setActive([]);
        setSearch("");
        setApplied("");
        setActor("");
        setFrom("");
        setTo("");
        setOffset(0);
    };
    const chips: FilterChip[] = [
        ...(applied ? [{ key: "q", label: `Search: ${applied}`, onRemove: () => { setSearch(""); setApplied(""); setOffset(0); } }] : []),
        ...active.map((s) => ({ key: `s-${s}`, label: SECTION_LABELS[s], onRemove: () => toggleSection(s) })),
        ...(actor.trim() ? [{ key: "actor", label: `Actor: ${actor.trim()}`, onRemove: () => { setActor(""); setOffset(0); } }] : []),
        ...(from ? [{ key: "from", label: `From ${fmtDate(from)}`, onRemove: () => { setFrom(""); setOffset(0); } }] : []),
        ...(to ? [{ key: "to", label: `To ${fmtDate(to)}`, onRemove: () => { setTo(""); setOffset(0); } }] : []),
    ];
    const examples = ["voucher deleted", "entity:VOUCHER action:UPDATED", 'note:"sick leave"', "actor:bilal field:status"];
    const actors = new Set(AUDIT_LOGS.map((l) => l.changed_by)).size;
    const removals = AUDIT_LOGS.filter((l) => /DELETED|REJECTED/i.test(l.action)).length;

    const panel = (
        <FiltersPanel id="log-filters" setCount={setCount} onClear={clearAll} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Section" empty="Every section" set={active.length > 0}>
                <CheckList options={sectionOpts} value={active} onToggle={toggleSection} />
            </FilterGroup>
            <FilterGroup label="Actor" empty="Anyone" set={Boolean(actor.trim())}>
                <label htmlFor="log-actor" className="sr-only">
                    Actor name or username
                </label>
                <input id="log-actor" className={inputCls} placeholder="Name or username, e.g. bilal" value={actor} onChange={(e) => { setActor(e.target.value); setOffset(0); }} />
            </FilterGroup>
            <FilterGroup label="Date" empty="Any date" set={Boolean(from || to)}>
                <div className="flex gap-2">
                    <DateField id="log-from" label="From" value={from} onChange={(d) => { setFrom(d); setOffset(0); }} />
                    <DateField id="log-to" label="To" value={to} onChange={(d) => { setTo(d); setOffset(0); }} />
                </div>
            </FilterGroup>
        </FiltersPanel>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="Activity Logs"
                subtitle="Full audit trail across all modules: who changed what, and when."
                actions={
                    <Button onClick={() => toast("Logs refreshed.", "info")}>
                        <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                    </Button>
                }
                side={
                    <>
                        <StatCard tone="blue" label="Entries this week" value={AUDIT_LOGS.length} sub={`Across ${new Set(AUDIT_LOGS.map((l) => l.section)).size} sections`} />
                        <StatCard tone="peach" label="People who made changes" value={actors} sub="Staff and admins" />
                        <StatCard label="Deletions and rejections" value={removals} valueTone={removals > 0 ? "bad" : undefined} sub="Worth a second look" />
                    </>
                }
            />

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
                        <SearchPill label="Search everything" value={search} onChange={setSearch} placeholder='voucher deleted  ·  entity:VOUCHER action:UPDATED' className="sm:max-w-[440px]" />
                        <Button type="submit">Search</Button>
                        <FilterDropdown label="Section" value={active} options={sectionOpts} placeholder="Every section" onToggle={toggleSection} onClear={() => { setActive([]); setOffset(0); }} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="log-filters" />
                    </form>
                    <p className="text-[12px] leading-5 text-ink-3">
                        Terms narrow each other. Prefix a term with <code className="tabular-nums text-ink-2">entity:</code> <code className="tabular-nums text-ink-2">actor:</code> <code className="tabular-nums text-ink-2">action:</code>{" "}
                        <code className="tabular-nums text-ink-2">field:</code> <code className="tabular-nums text-ink-2">note:</code> <code className="tabular-nums text-ink-2">value:</code> <code className="tabular-nums text-ink-2">id:</code> or{" "}
                        <code className="tabular-nums text-ink-2">section:</code> to target one column. Try:{" "}
                        {examples.map((ex, i) => (
                            <Fragment key={ex}>
                                {i > 0 && " · "}
                                <button
                                    type="button"
                                    className="tabular-nums text-brand hover:underline"
                                    onClick={() => {
                                        setSearch(ex);
                                        setApplied(ex);
                                        setOffset(0);
                                    }}
                                >
                                    {ex}
                                </button>
                            </Fragment>
                        ))}
                    </p>
                    <FilterChips chips={chips} onClearAll={clearAll} trailing={`${logs.length} of ${AUDIT_LOGS.length} entries`} />
                </div>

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
                                    <tr className="bg-canvas text-left text-[12px] font-medium text-ink-3">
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
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <Button variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - LIMIT))}>
                            ← Newer
                        </Button>
                        <span className="tabular-nums text-ink-3">
                            {offset + 1}–{Math.min(offset + LIMIT, logs.length)} of {logs.length}
                        </span>
                        <Button variant="ghost" disabled={offset + LIMIT >= logs.length} onClick={() => setOffset((o) => o + LIMIT)}>
                            Older →
                        </Button>
                    </div>
                )}
            </FilterLayout>
        </div>
    );
}
