"use client";

import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, RefreshCw, ScrollText, ShieldAlert } from "lucide-react";
import { toast } from "react-hot-toast";
import {
    AllFiltersButton,
    Button,
    CheckList,
    DateField,
    EmptyState,
    FieldLabel,
    FilterChips,
    FilterGroup,
    FilterLayout,
    FilterPill,
    FiltersPanel,
    PageHeader,
    Panel,
    SearchPill,
    cx,
    inputCls,
    td,
    th,
    toggleIn,
    useFiltersPanel,
    type FilterChip,
} from "@/components/ui";
import { serializeIds } from "@/components/filters/filter-params";
import { auditLogsService, type AuditLog } from "@/lib/audit-logs.service";
import { useAuthState } from "@/context/AuthContext";
import { useActivityLogsAccess } from "@/hooks/use-activity-logs-access";
import { formatAuditActor } from "@/lib/audit-actor";
import { ActionStatus, EntityCell, LogDetails, sectionLabel } from "./_components/log-cells";

function formatDate(value?: string | null) {
    if (!value) return "N/A";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "N/A";
    return new Intl.DateTimeFormat(undefined, {
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    }).format(date);
}

function formatDay(value: string) {
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function getChildCount(log: AuditLog): number {
    return log.child_count ?? log.children?.length ?? 0;
}

// Roles AuditLogsGuard admits to the whole feed without the tile.
const FEED_ROLES = ["SUPER_ADMIN", "CAMPUS_ADMIN", "PRINCIPAL"];

const BASE_SECTIONS = ["house-balancer", "student", "finance", "communication", "hr", "attendance", "school-setup", "system", "app-config"];

const LIMIT = 50;

/** The filters live in the URL (CLAUDE.md Rule 1), so a filtered view can be shared and reloaded. */
const P = { q: "q", section: "section", actor: "actor", from: "from", to: "to" } as const;

function SystemLogsContent() {
    const { user } = useAuthState();
    const isSuperAdmin = user?.role === "SUPER_ADMIN";
    const access = useActivityLogsAccess();
    const canOpen = access.can("view") || FEED_ROLES.includes(user?.role ?? "");
    const sections = isSuperAdmin ? [...BASE_SECTIONS, "parent-requests"] : BASE_SECTIONS;

    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const appliedSearch = searchParams.get(P.q) ?? "";
    const sectionParam = searchParams.get(P.section) ?? "";
    // Multi-select per CLAUDE.md Rule 1 — empty means every section, not none.
    const activeSections = useMemo(() => sectionParam.split(",").filter(Boolean), [sectionParam]);
    const actorSearch = searchParams.get(P.actor) ?? "";
    const dateFrom = searchParams.get(P.from) ?? "";
    const dateTo = searchParams.get(P.to) ?? "";

    const [panelOpen, setPanelOpen] = useFiltersPanel("activity-logs");
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [total, setTotal] = useState(0);
    const [totalCapped, setTotalCapped] = useState(false);
    const [loading, setLoading] = useState(true);
    // What is typed; the search runs on Enter / Search, the actor filter after a pause.
    const [search, setSearch] = useState(appliedSearch);
    const [actorDraft, setActorDraft] = useState(actorSearch);
    const [offset, setOffset] = useState(0);
    const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
    const latest = useRef(0);

    const toggleExpanded = (id: number) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const fetchLogs = useCallback(async () => {
        if (!canOpen) {
            setLoading(false);
            return;
        }
        const req = ++latest.current;
        setLoading(true);
        try {
            const res = await auditLogsService.list({
                q: appliedSearch || undefined,
                section: sectionParam || undefined,
                changed_by: actorSearch || undefined,
                from: dateFrom || undefined,
                to: dateTo || undefined,
                limit: LIMIT,
                offset,
            });
            // A slower, older request must not overwrite a newer one.
            if (req !== latest.current) return;
            setLogs(res.data || []);
            setTotal(res.total || 0);
            setTotalCapped(res.total_capped === true);
            setExpandedIds(new Set());
        } catch {
            if (req === latest.current) toast.error("Failed to load logs");
        } finally {
            if (req === latest.current) setLoading(false);
        }
    }, [canOpen, appliedSearch, sectionParam, actorSearch, dateFrom, dateTo, offset]);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    /** Writes filters to the URL (empty removes the param) and goes back to the first page. */
    const setParams = useCallback(
        (patch: Partial<Record<keyof typeof P, string | undefined>>) => {
            const next = new URLSearchParams(searchParams.toString());
            for (const [k, v] of Object.entries(patch)) {
                if (v) next.set(k, v);
                else next.delete(k);
            }
            const qs = next.toString();
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
            setOffset(0);
            setExpandedIds(new Set());
        },
        [searchParams, router, pathname],
    );

    // The actor filter applies as it is typed, once typing pauses.
    useEffect(() => {
        const next = actorDraft.trim();
        if (next === actorSearch) return;
        const t = setTimeout(() => setParams({ actor: next || undefined }), 400);
        return () => clearTimeout(t);
    }, [actorDraft, actorSearch, setParams]);

    const toggleSection = (s: string) => setParams({ section: serializeIds(toggleIn(activeSections, s)) });

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setParams({ q: search.trim() || undefined });
    };

    const clearFilters = () => {
        setSearch("");
        setActorDraft("");
        setParams({ q: undefined, section: undefined, actor: undefined, from: undefined, to: undefined });
    };

    const header = (
        <PageHeader
            title="Activity Logs"
            subtitle="Full audit trail across all modules."
            actions={
                canOpen && (
                    <Button onClick={fetchLogs}>
                        <RefreshCw className={cx("h-4 w-4", loading && "animate-spin")} aria-hidden />
                        Refresh
                    </Button>
                )
            }
        />
    );

    if (!canOpen) {
        return (
            <div className="space-y-6">
                {header}
                <Panel>
                    <EmptyState icon={ShieldAlert} title="Permission denied">
                        Your access does not include Activity Logs. Ask an administrator to grant the tile in People &amp; Access.
                    </EmptyState>
                </Panel>
            </div>
        );
    }

    const sectionOptions = sections.map((s) => ({ id: s, label: sectionLabel(s) }));
    const setCount = [activeSections.length > 0, Boolean(actorSearch), Boolean(dateFrom || dateTo)].filter(Boolean).length;
    const hasFilters = setCount > 0 || Boolean(appliedSearch);
    const chips: FilterChip[] = [
        ...(appliedSearch
            ? [
                  {
                      key: "q",
                      label: `Search: ${appliedSearch}`,
                      onRemove: () => {
                          setSearch("");
                          setParams({ q: undefined });
                      },
                  },
              ]
            : []),
        ...activeSections.map((s) => ({ key: `s-${s}`, label: sectionLabel(s), onRemove: () => toggleSection(s) })),
        ...(actorSearch
            ? [
                  {
                      key: "actor",
                      label: `Actor: ${actorSearch}`,
                      onRemove: () => {
                          setActorDraft("");
                          setParams({ actor: undefined });
                      },
                  },
              ]
            : []),
        ...(dateFrom ? [{ key: "from", label: `From ${formatDay(dateFrom)}`, onRemove: () => setParams({ from: undefined }) }] : []),
        ...(dateTo ? [{ key: "to", label: `To ${formatDay(dateTo)}`, onRemove: () => setParams({ to: undefined }) }] : []),
    ];
    const count = loading ? "Loading…" : `${total.toLocaleString()}${totalCapped ? "+" : ""} ${total === 1 ? "entry" : "entries"}`;

    const panel = (
        <FiltersPanel id="activity-log-filters" setCount={setCount} onClear={clearFilters} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Section" empty="Every section" set={activeSections.length > 0}>
                <CheckList options={sectionOptions} value={activeSections} onToggle={toggleSection} />
            </FilterGroup>
            <FilterGroup label="Actor" empty="Anyone" set={Boolean(actorSearch)}>
                <FieldLabel htmlFor="log-actor">Name or username</FieldLabel>
                <input id="log-actor" className={inputCls} placeholder="e.g. bilal" value={actorDraft} onChange={(e) => setActorDraft(e.target.value)} />
            </FilterGroup>
            <FilterGroup label="Date" empty="Any date" set={Boolean(dateFrom || dateTo)}>
                <div className="flex gap-2">
                    <DateField id="log-from" label="From" value={dateFrom} onChange={(v) => setParams({ from: v || undefined })} />
                    <DateField id="log-to" label="To" value={dateTo} onChange={(v) => setParams({ to: v || undefined })} />
                </div>
            </FilterGroup>
        </FiltersPanel>
    );

    return (
        <div className="space-y-6">
            {header}

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                        <SearchPill label="Search everything" value={search} onChange={setSearch} placeholder="voucher deleted · entity:EMPLOYEE action:UPDATED" className="sm:max-w-[440px]" />
                        <Button type="submit">Search</Button>
                        <FilterPill label="Section" value={activeSections} options={sectionOptions} placeholder="Every section" onToggle={toggleSection} onClear={() => setParams({ section: undefined })} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="activity-log-filters" />
                    </form>
                    <p className="text-[12px] text-ink-3">
                        Terms narrow each other. Prefix one with <code className="text-ink-2">entity:</code> <code className="text-ink-2">actor:</code> <code className="text-ink-2">action:</code>{" "}
                        <code className="text-ink-2">field:</code> <code className="text-ink-2">note:</code> <code className="text-ink-2">value:</code> <code className="text-ink-2">id:</code> or{" "}
                        <code className="text-ink-2">section:</code> to search one column.
                    </p>
                    <FilterChips chips={chips} onClearAll={clearFilters} trailing={count} />
                </div>

                <Panel className="overflow-hidden">
                    {loading ? (
                        <div aria-label="Loading logs" className="divide-y divide-line">
                            {Array.from({ length: 8 }).map((_, i) => (
                                <div key={i} className="flex h-12 items-center gap-6 px-4">
                                    <span className="h-3 w-32 rounded bg-fill" />
                                    <span className="h-3 w-24 rounded bg-fill" />
                                    <span className="h-3 w-40 rounded bg-fill max-sm:hidden" />
                                    <span className="h-3 w-16 rounded bg-fill max-sm:hidden" />
                                    <span className="h-3 flex-1 rounded bg-fill" />
                                </div>
                            ))}
                        </div>
                    ) : logs.length === 0 ? (
                        hasFilters ? (
                            <EmptyState
                                icon={ScrollText}
                                title="No logs match these filters"
                                action={
                                    <Button variant="secondary" onClick={clearFilters}>
                                        Clear all
                                    </Button>
                                }
                            />
                        ) : (
                            <EmptyState icon={ScrollText} title="No logs found" />
                        )
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left [&>tbody>tr:last-child>td]:border-b-0">
                                <thead>
                                    <tr>
                                        <th className={cx(th, "w-10")}>
                                            <span className="sr-only">Details</span>
                                        </th>
                                        <th className={th}>Date &amp; time</th>
                                        <th className={th}>Actor</th>
                                        <th className={th}>Entity</th>
                                        <th className={th}>Action</th>
                                        <th className={th}>Details</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map((log) => {
                                        const childCount = getChildCount(log);
                                        const hasChildren = childCount > 0;
                                        const isExpanded = expandedIds.has(log.id);
                                        const children = log.children ?? [];

                                        return (
                                            <Fragment key={log.id}>
                                                <tr className="align-top transition-colors duration-100 hover:bg-sunken">
                                                    <td className={cx(td, "py-2.5 pl-3 pr-0")}>
                                                        {hasChildren && (
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleExpanded(log.id)}
                                                                className="flex h-6 w-6 items-center justify-center rounded-full text-ink-3 transition-colors duration-100 hover:bg-fill hover:text-ink"
                                                                aria-label={isExpanded ? "Collapse details" : "Expand details"}
                                                                aria-expanded={isExpanded}
                                                            >
                                                                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                                            </button>
                                                        )}
                                                    </td>
                                                    <td className={cx(td, "whitespace-nowrap py-2.5 tabular-nums text-ink-2")}>
                                                        {formatDate(log.changed_at)}
                                                        {hasChildren && !isExpanded && (
                                                            <span className="ml-2 text-[12px] text-brand">
                                                                {childCount} detail{childCount === 1 ? "" : "s"}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className={cx(td, "whitespace-nowrap py-2.5 font-medium")}>{formatAuditActor(log)}</td>
                                                    <td className={cx(td, "whitespace-nowrap py-2.5")}>
                                                        <EntityCell log={log} />
                                                    </td>
                                                    <td className={cx(td, "whitespace-nowrap py-2.5")}>
                                                        <ActionStatus action={log.action} />
                                                    </td>
                                                    <td className={cx(td, "min-w-[320px] py-2.5")}>
                                                        <LogDetails log={log} />
                                                    </td>
                                                </tr>
                                                {isExpanded &&
                                                    children.map((child) => (
                                                        <tr key={child.id} className="bg-sunken align-top">
                                                            <td className={cx(td, "py-2 pl-6 pr-0")}>
                                                                <span className="block h-5 w-px bg-line-strong" aria-hidden />
                                                            </td>
                                                            <td className={cx(td, "whitespace-nowrap py-2 text-[12px] tabular-nums text-ink-3")}>{formatDate(child.changed_at)}</td>
                                                            <td className={cx(td, "whitespace-nowrap py-2 text-[12px] text-ink-2")}>{formatAuditActor(child)}</td>
                                                            <td className={cx(td, "whitespace-nowrap py-2")}>
                                                                <EntityCell log={child} muted />
                                                            </td>
                                                            <td className={cx(td, "whitespace-nowrap py-2")}>
                                                                <ActionStatus action={child.action} />
                                                            </td>
                                                            <td className={cx(td, "min-w-[320px] py-2")}>
                                                                <LogDetails log={child} />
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

                    {!loading && total > LIMIT && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={offset === 0}
                                title={offset === 0 ? "Already on the newest entries" : undefined}
                                onClick={() => {
                                    setOffset((o) => Math.max(0, o - LIMIT));
                                    setExpandedIds(new Set());
                                }}
                            >
                                ← Newer
                            </Button>
                            <span className="text-[13px] tabular-nums text-ink-3">
                                {offset + 1}–{Math.min(offset + LIMIT, total)} of {totalCapped ? `${total.toLocaleString()}+` : total}
                            </span>
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={offset + LIMIT >= total}
                                title={offset + LIMIT >= total ? "No older entries" : undefined}
                                onClick={() => {
                                    setOffset((o) => o + LIMIT);
                                    setExpandedIds(new Set());
                                }}
                            >
                                Older →
                            </Button>
                        </div>
                    )}
                </Panel>
            </FilterLayout>
        </div>
    );
}

export default function SystemLogsPage() {
    return (
        <Suspense fallback={null}>
            <SystemLogsContent />
        </Suspense>
    );
}
