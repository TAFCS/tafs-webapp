"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, ClipboardPen, Plus, Settings2 } from "lucide-react";
import toast from "react-hot-toast";
import {
    AllFiltersButton,
    Button,
    CheckList,
    EmptyState,
    FilterChips,
    FilterGroup,
    FilterLayout,
    FilterPill,
    FiltersPanel,
    PageHeader,
    Panel,
    SearchPill,
    Tag,
    buttonCls,
    cx,
    rowCls,
    td,
    th,
    toggleIn,
    useFiltersPanel,
    type FilterChip,
    type FilterOption,
} from "@/components/ui";
import { useAdmissionTestsAccess } from "@/hooks/use-admission-tests-access";
import { useRegistrationAccess } from "@/hooks/use-registration-access";
import {
    APPLICATION_STATUSES,
    admissionErrMsg,
    admissionTestsService,
    shortDate,
    type ApplicationFilters,
    type ApplicationRow,
    type ApplicationStatus,
    type BookingOptions,
} from "@/lib/admission-tests.service";
import { ApplicationDrawer } from "./_components/application-drawer";
import { ApplicationStatusWord } from "./_components/application-status";

const LIMIT = 50;

/** Comma-joined lists in the URL (CLAUDE.md Rule 1): empty means all. */
const ints = (v: string | null) =>
    (v ?? "")
        .split(",")
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
const strs = (v: string | null) => (v ?? "").split(",").filter(Boolean);

/**
 * TAFSD-750: Admission Tests. Every booked child, newest first, with
 * multi-select filters in the URL and a server-side search. A row opens the
 * application; New booking books another.
 */
function ApplicationsPage() {
    const access = useAdmissionTestsAccess();
    const canBook = access.can("book");
    const canRecord = access.can("record_results");
    const registration = useRegistrationAccess();
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();

    const campusIds = useMemo(() => ints(params.get("campus")), [params]);
    const classIds = useMemo(() => ints(params.get("class")), [params]);
    const statuses = useMemo(() => strs(params.get("status")) as ApplicationStatus[], [params]);
    const testDates = useMemo(() => strs(params.get("date")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), [params]);
    const openId = Number(params.get("app")) || null;
    const filters: ApplicationFilters = useMemo(() => ({ campus_id: campusIds, class_id: classIds, status: statuses, test_date: testDates }), [campusIds, classIds, statuses, testDates]);
    const filterKey = JSON.stringify(filters);

    const [panelOpen, setPanelOpen] = useFiltersPanel("admission-applications");
    const [rows, setRows] = useState<ApplicationRow[] | null>(null);
    const [total, setTotal] = useState(0);
    const [offset, setOffset] = useState(0);
    const [failed, setFailed] = useState(false);
    const [reload, setReload] = useState(0);
    const [options, setOptions] = useState<{ campuses: FilterOption<number>[]; classes: FilterOption<number>[] } | null>(null);
    const [dates, setDates] = useState<FilterOption<string>[]>([]);
    const [search, setSearch] = useState("");
    // The last search's answer, kept with the text and filters it was for.
    const [found, setFound] = useState<{ key: string; rows: ApplicationRow[] } | null>(null);
    const latest = useRef(0);

    const setParams = useCallback(
        (patch: Record<string, string | null>) => {
            const next = new URLSearchParams(params.toString());
            for (const [k, v] of Object.entries(patch)) {
                if (v) next.set(k, v);
                else next.delete(k);
            }
            const qs = next.toString();
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        },
        [params, pathname, router],
    );
    const setFilter = (key: "campus" | "class" | "status" | "date", list: Array<string | number>) => {
        setOffset(0);
        setParams({ [key]: list.length ? list.join(",") : null });
    };

    // Filter options: campuses and classes from the booking lookups (or the settings list without "book"), dates from the bookings.
    useEffect(() => {
        if (!access.hasTile) return;
        let live = true;
        const fromBooking = (o: BookingOptions) => ({
            campuses: o.campuses.map((c) => ({ id: c.id, label: c.name })),
            classes: o.classes.map((c) => ({ id: c.id, label: c.code, group: c.segment ?? undefined })),
        });
        const load = canBook
            ? admissionTestsService.bookingOptions().then(fromBooking)
            : Promise.all([admissionTestsService.listClasses(), admissionTestsService.listCampusRules()]).then(([cl, ca]) => ({
                  campuses: ca.map((c) => ({ id: c.campus_id, label: c.campus_name })),
                  classes: cl.map((c) => ({ id: c.class_id, label: c.class_code, group: c.segment?.name })),
              }));
        load.then((o) => live && setOptions(o)).catch(() => undefined);
        admissionTestsService
            .testDates()
            .then((ds) => live && setDates(ds.map((x) => ({ id: x.date, label: shortDate(x.date), count: x.count }))))
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [access.hasTile, canBook, reload]);

    // The list.
    useEffect(() => {
        if (!access.hasTile) return;
        const req = ++latest.current;
        admissionTestsService
            .listApplications(JSON.parse(filterKey) as ApplicationFilters, { limit: LIMIT, offset })
            .then((res) => {
                if (req !== latest.current) return;
                setFailed(false);
                setRows(res.rows);
                setTotal(res.total);
            })
            .catch((err) => {
                if (req !== latest.current) return;
                setFailed(true);
                toast.error(admissionErrMsg(err, "Couldn't load the applications"));
            });
    }, [access.hasTile, filterKey, offset, reload]);

    // The search (CLAUDE.md Rule 2): server-side, debounced, narrowed by the filters.
    const query = search.trim();
    const searchKey = `${query}|${filterKey}|${reload}`;
    useEffect(() => {
        if (!query) return;
        let live = true;
        const t = setTimeout(() => {
            admissionTestsService
                .searchApplications(query, JSON.parse(filterKey) as ApplicationFilters)
                .then((r) => live && setFound({ key: searchKey, rows: r }))
                .catch((err) => {
                    if (!live) return;
                    setFound({ key: searchKey, rows: [] });
                    toast.error(admissionErrMsg(err, "Search failed"));
                });
        }, 300);
        return () => {
            live = false;
            clearTimeout(t);
        };
    }, [query, filterKey, searchKey]);
    const searching = !!query && found?.key !== searchKey;
    const hits = query ? (found?.key === searchKey ? found.rows : (found?.rows ?? null)) : null;

    const label = (opts: FilterOption<number | string>[] | undefined, id: number | string) => opts?.find((o) => o.id === id)?.label ?? String(id);
    const statusOptions: FilterOption<ApplicationStatus>[] = APPLICATION_STATUSES.map((s) => ({ id: s.id, label: s.label }));
    const setCount = [campusIds.length, classIds.length, statuses.length, testDates.length].filter(Boolean).length;
    const clearAll = () => {
        setSearch("");
        setOffset(0);
        setParams({ campus: null, class: null, status: null, date: null });
    };
    const chips: FilterChip[] = [
        ...campusIds.map((id) => ({ key: `c${id}`, label: label(options?.campuses, id), onRemove: () => setFilter("campus", campusIds.filter((x) => x !== id)) })),
        ...classIds.map((id) => ({ key: `k${id}`, label: label(options?.classes, id), onRemove: () => setFilter("class", classIds.filter((x) => x !== id)) })),
        ...statuses.map((s) => ({ key: `s${s}`, label: label(statusOptions, s), onRemove: () => setFilter("status", statuses.filter((x) => x !== s)) })),
        ...testDates.map((d) => ({ key: `d${d}`, label: shortDate(d), onRemove: () => setFilter("date", testDates.filter((x) => x !== d)) })),
    ];

    const shown = query ? hits : rows;
    const searchingText = query.length > 0;
    const count = searchingText
        ? searching && !hits
            ? "Searching…"
            : `${hits?.length ?? 0} found${(hits?.length ?? 0) >= 20 ? " (first 20)" : ""}`
        : rows
          ? `${total.toLocaleString()} ${total === 1 ? "application" : "applications"}`
          : "Loading…";

    const header = (
        <PageHeader
            eyebrow="Student & Profiling / Admission Tests"
            title="Admission tests"
            subtitle="Children booked for a Saturday admission test, their slips and where each one stands."
            actions={
                <>
                    {canRecord && (
                        <Link href="/admission-tests/test-day" className={buttonCls("secondary")}>
                            <CalendarCheck className="h-4 w-4" aria-hidden />
                            Test day
                        </Link>
                    )}
                    <Link href="/admission-tests/settings" className={buttonCls("secondary")}>
                        <Settings2 className="h-4 w-4" aria-hidden />
                        Settings
                    </Link>
                    {canBook && (
                        <Link href="/admission-tests/book" className={buttonCls("cta")}>
                            <Plus className="h-4 w-4" aria-hidden />
                            New booking
                        </Link>
                    )}
                </>
            }
        />
    );

    if (!access.hasTile) {
        return (
            <div className="mx-auto max-w-[1200px] space-y-6">
                {header}
                <EmptyState icon={ClipboardPen} title="You don't have Admission Tests.">
                    Ask an administrator to grant it in People &amp; Access.
                </EmptyState>
            </div>
        );
    }

    const panel = (
        <FiltersPanel id="admission-application-filters" setCount={setCount} onClear={clearAll} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Campus" empty="Every campus" set={campusIds.length > 0}>
                <CheckList options={options?.campuses ?? []} value={campusIds} onToggle={(id) => setFilter("campus", toggleIn(campusIds, id))} />
            </FilterGroup>
            <FilterGroup label="Class" empty="Every class" set={classIds.length > 0}>
                <CheckList options={options?.classes ?? []} value={classIds} onToggle={(id) => setFilter("class", toggleIn(classIds, id))} />
            </FilterGroup>
            <FilterGroup label="Status" empty="Every status" set={statuses.length > 0}>
                <CheckList options={statusOptions} value={statuses} onToggle={(s) => setFilter("status", toggleIn(statuses, s))} />
            </FilterGroup>
            <FilterGroup label="Test date" empty={dates.length ? "Every date" : "No bookings yet"} set={testDates.length > 0}>
                <CheckList options={dates} value={testDates} onToggle={(d) => setFilter("date", toggleIn(testDates, d))} />
            </FilterGroup>
        </FiltersPanel>
    );

    return (
        <div className="mx-auto max-w-[1200px] space-y-6">
            {header}

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <SearchPill label="Search applications" value={search} onChange={setSearch} placeholder="AT number, name or parent phone" busy={searching} />
                        <FilterPill label="Test date" value={testDates} options={dates} placeholder="Every date" onToggle={(d) => setFilter("date", toggleIn(testDates, d))} onClear={() => setFilter("date", [])} />
                        <FilterPill label="Status" value={statuses} options={statusOptions} placeholder="Every status" onToggle={(s) => setFilter("status", toggleIn(statuses, s))} onClear={() => setFilter("status", [])} />
                        <FilterPill label="Class" value={classIds} options={options?.classes ?? []} placeholder="Every class" searchable onToggle={(id) => setFilter("class", toggleIn(classIds, id))} onClear={() => setFilter("class", [])} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="admission-application-filters" />
                    </div>
                    <FilterChips chips={chips} onClearAll={clearAll} trailing={count} />
                </div>

                <Panel className="overflow-hidden">
                    {failed && !rows ? (
                        <div className="px-4 py-6">
                            <p className="text-[13px] text-ink-2">Couldn&apos;t load the applications.</p>
                            <Button className="mt-3" onClick={() => setReload((r) => r + 1)}>
                                Try again
                            </Button>
                        </div>
                    ) : !shown ? (
                        <div aria-label="Loading applications" className="divide-y divide-line">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <div key={i} className="flex h-12 items-center gap-6 px-4">
                                    <span className="h-3 w-24 rounded bg-fill" />
                                    <span className="h-3 w-40 rounded bg-fill" />
                                    <span className="h-3 flex-1 rounded bg-fill" />
                                </div>
                            ))}
                        </div>
                    ) : shown.length === 0 ? (
                        searchingText ? (
                            searching ? (
                                <EmptyState icon={ClipboardPen} title="Searching…" />
                            ) : (
                                <EmptyState icon={ClipboardPen} title={`Nothing matches “${search.trim()}”`}>
                                    {setCount ? "The filters narrow the search too." : "Try the AT number, the child's name or the parent's phone."}
                                </EmptyState>
                            )
                        ) : setCount ? (
                            <EmptyState
                                icon={ClipboardPen}
                                title="No applications match these filters"
                                action={
                                    <Button variant="secondary" onClick={clearAll}>
                                        Clear all
                                    </Button>
                                }
                            />
                        ) : (
                            <EmptyState
                                icon={ClipboardPen}
                                title="No one is booked yet"
                                action={
                                    canBook ? (
                                        <Link href="/admission-tests/book" className={buttonCls("secondary")}>
                                            New booking
                                        </Link>
                                    ) : undefined
                                }
                            >
                                Bookings appear here with their AT number and test date.
                            </EmptyState>
                        )
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[860px] border-collapse [&>tbody>tr:last-child>td]:border-b-0">
                                <thead>
                                    <tr>
                                        <th className={th}>AT number</th>
                                        <th className={th}>Child</th>
                                        <th className={th}>Class</th>
                                        <th className={th}>Campus</th>
                                        <th className={th}>Test date</th>
                                        <th className={th}>Status</th>
                                        <th className={th}>Parent phone</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {shown.map((r) => (
                                        <tr key={r.id} className={cx(rowCls, "cursor-pointer")} onClick={() => setParams({ app: String(r.id) })}>
                                            <td className={cx(td, "whitespace-nowrap tabular-nums")}>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setParams({ app: String(r.id) });
                                                    }}
                                                    className="font-medium text-ink hover:text-brand focus:outline-none focus-visible:underline"
                                                >
                                                    {r.app_no}
                                                </button>
                                            </td>
                                            <td className={td}>
                                                <span className="font-medium">{r.full_name}</span>
                                                {r.is_retake && (
                                                    <span className="ml-2">
                                                        <Tag>Retake</Tag>
                                                    </span>
                                                )}
                                                {!r.photo_url && <span className="ml-2 text-[12px] text-ink-3">No photo</span>}
                                            </td>
                                            <td className={cx(td, "whitespace-nowrap")}>
                                                {r.class.code}
                                                {r.discipline && <span className="text-ink-3"> · {r.discipline}</span>}
                                            </td>
                                            <td className={cx(td, "whitespace-nowrap text-ink-2")}>{r.campus.name}</td>
                                            <td className={cx(td, "whitespace-nowrap tabular-nums")}>{shortDate(r.test_date)}</td>
                                            <td className={cx(td, "whitespace-nowrap")}>
                                                <ApplicationStatusWord status={r.status} />
                                            </td>
                                            <td className={cx(td, "whitespace-nowrap tabular-nums text-ink-2")}>{r.parent_phone ?? "—"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {!hits && rows && total > LIMIT && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
                            <Button variant="ghost" size="sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - LIMIT))}>
                                ← Newer
                            </Button>
                            <span className="text-[13px] tabular-nums text-ink-3">
                                {offset + 1}–{Math.min(offset + LIMIT, total)} of {total}
                            </span>
                            <Button variant="ghost" size="sm" disabled={offset + LIMIT >= total} onClick={() => setOffset((o) => o + LIMIT)}>
                                Older →
                            </Button>
                        </div>
                    )}
                </Panel>
            </FilterLayout>

            {openId && (
                <ApplicationDrawer
                    key={openId}
                    id={openId}
                    canBook={canBook}
                    canOverride={access.can("override")}
                    canIssueOffer={access.can("issue_offer")}
                    canRegister={registration.can("register")}
                    onClose={() => setParams({ app: null })}
                    onOpen={(id) => setParams({ app: String(id) })}
                    onChanged={() => setReload((r) => r + 1)}
                />
            )}
        </div>
    );
}

export default function AdmissionTestsPage() {
    return (
        <Suspense fallback={null}>
            <ApplicationsPage />
        </Suspense>
    );
}
