"use client";

// Vouchers (DESIGN.md §12, list page): stat tiles, a toolbar with the student
// search, three quick filter pills and All filters, chips for what is set, and
// the voucher table. Every filter is multi-select and lives in the URL
// (CLAUDE.md Rule 1); the search is the server-side student search (Rule 2).
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { AlertCircle, AlertTriangle, ChevronLeft, ChevronRight, Download, FileText, Loader2, Plus, Receipt, RefreshCw, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import { fetchClasses, type ClassItem } from "@/store/slices/classesSlice";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import { fetchSections } from "@/store/slices/sectionsSlice";
import { fetchVouchers, type VoucherFilters } from "@/store/slices/vouchersSlice";
import { useVouchersAccess } from "@/hooks/use-vouchers-access";
import { useTileAccess } from "@/hooks/use-tile-access";
import {
    AllFiltersButton,
    Banner,
    Button,
    CheckList,
    Checkbox,
    ChoicePills,
    DateField,
    EmptyState,
    FilterChips,
    FilterGroup,
    FilterLayout,
    FilterPill,
    FiltersPanel,
    IconButton,
    Modal,
    PageHeader,
    Panel,
    Segmented,
    Select,
    StatCard,
    ToggleTiles,
    buttonCls,
    cx,
    num,
    td,
    th,
    toggleIn,
    useFiltersPanel,
    type FilterChip,
    type FilterOption,
} from "@/components/ui";
import { StudentSearch } from "./_components/student-search";
import { VoucherRow } from "./_components/voucher-row";
import { formatDate } from "./_components/voucher-utils";
import {
    EMPTY_FILTERS,
    FEE_DATE_SHAPES,
    STUDENT_STATUSES,
    VOUCHER_STATUSES,
    filtersFromParams,
    generateGraduationYears,
    queryFor,
    setGroupCount,
    toVoucherFilters,
    type VoucherPageFilters,
} from "./_components/voucher-filters";

// Sentinel "fetch all" limit — larger than any realistic voucher count, so the
// backend (which has no max cap) returns every matching row in one page.
/** Soft cap for "All" — a million-row fetch freezes the tab on prod latency. */
const ALL_PAGE_SIZE = 2000;
const PAGE_SIZE_OPTIONS = [20, 50, 100, 250, 500, 1000, ALL_PAGE_SIZE];

const COLUMNS = ["ID", "Student", "Campus", "Class (at issue)", "Section (at issue)", "For the month(s) of", "Fee date", "Issue date", "Due date", "Validity", "Original", "Net", "Status", "Bank", "Actions"];

/** How long filter changes settle before the list is fetched, so ticking several boxes is one request. */
const APPLY_DELAY_MS = 250;

/** The classes API also returns each class's segment (Primary, Middle, O Level…). */
type ClassWithSegment = ClassItem & { segments?: { name?: string | null } | null };

type ListKey = "statuses" | "campusIds" | "classIds" | "sectionIds" | "studentStatuses" | "graduatedFromClassIds" | "graduatedYears" | "feeDateShapes";

/** Small pills under a heading per group, for classes in the filters panel. */
function GroupedPills<T extends string | number>({ options, value, onToggle }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void }) {
    const groups = [...new Set(options.map((o) => o.group ?? ""))];
    return (
        <div className="space-y-3">
            {groups.map((g) => (
                <div key={g || "all"}>
                    {g && <p className="mb-1.5 text-[12px] font-medium text-ink-3">{g}</p>}
                    <ChoicePills options={options.filter((o) => (o.group ?? "") === g)} value={value} onToggle={onToggle} />
                </div>
            ))}
        </div>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function VouchersPage() {
    // The filters are read from the URL, which needs a Suspense boundary.
    return (
        <Suspense fallback={null}>
            <Vouchers />
        </Suspense>
    );
}

function Vouchers() {
    const access = useVouchersAccess();
    const singleVoucher = useTileAccess("finance.single_voucher");
    const dispatch = useAppDispatch();
    const searchParams = useSearchParams();
    const pathname = usePathname();

    // Redux data
    const vouchers = useAppSelector(s => s.vouchers.items);
    const vouchersLoading = useAppSelector(s => s.vouchers.isLoading);
    const vouchersError = useAppSelector(s => s.vouchers.error);
    const pagination = useAppSelector(s => s.vouchers.pagination);
    const campuses = useAppSelector(s => s.campuses.items);
    const campusesLoading = useAppSelector(s => s.campuses.isLoading);
    const classes = useAppSelector(s => s.classes.items);
    const classesLoading = useAppSelector(s => s.classes.isLoading);
    const sections = useAppSelector(s => s.sections.items);
    const sectionsLoading = useAppSelector(s => s.sections.isLoading);

    // Filter state: arrays, empty = all, seeded from the URL.
    const [f, setF] = useState<VoucherPageFilters>(() => filtersFromParams(searchParams));
    const [studentName, setStudentName] = useState<string | null>(null);

    // Table state
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [panelOpen, setPanelOpen] = useFiltersPanel("vouchers");
    const [selectedVoucherIds, setSelectedVoucherIds] = useState<number[]>([]);
    const [isExporting, setIsExporting] = useState(false);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [isBulkDeleting, setIsBulkDeleting] = useState(false);

    // Load reference data
    useEffect(() => {
        if (campuses.length === 0) dispatch(fetchCampuses());
        if (classes.length === 0) dispatch(fetchClasses());
        if (sections.length === 0) dispatch(fetchSections());
        // Once on mount, as before: the store keeps them for the session.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dispatch]);

    // Keep the URL in step with the filters, so a filtered view can be shared
    // and reloaded. Params this page does not own are left alone.
    useEffect(() => {
        const qs = queryFor(window.location.search, f);
        const next = qs ? `${pathname}?${qs}` : pathname;
        if (next !== `${window.location.pathname}${window.location.search}`) {
            window.history.replaceState(null, "", next);
        }
    }, [f, pathname]);

    // Filters apply as they are made (no Apply button), after a short pause.
    const filtersKey = useMemo(() => JSON.stringify(toVoucherFilters(f)), [f]);
    const [appliedKey, setAppliedKey] = useState(filtersKey);
    useEffect(() => {
        if (filtersKey === appliedKey) return;
        const timer = setTimeout(() => {
            setAppliedKey(filtersKey);
            setPage(1);
        }, APPLY_DELAY_MS);
        return () => clearTimeout(timer);
    }, [filtersKey, appliedKey]);
    const activeFiltersApplied = useMemo(() => JSON.parse(appliedKey) as VoucherFilters, [appliedKey]);

    // Fetch vouchers on page/filter change
    useEffect(() => {
        dispatch(fetchVouchers({
            ...activeFiltersApplied,
            page,
            limit: pageSize,
        }));
    }, [dispatch, page, pageSize, activeFiltersApplied]);

    const update = (patch: Partial<VoucherPageFilters>) => setF((prev) => ({ ...prev, ...patch }));
    const toggler = useCallback(
        <K extends ListKey>(key: K) =>
            (id: VoucherPageFilters[K][number]) =>
                setF((prev) => ({ ...prev, [key]: toggleIn(prev[key] as Array<typeof id>, id) })),
        [],
    );
    const clearer = (key: ListKey) => () => setF((prev) => ({ ...prev, [key]: [] }));

    const pickStudent = (cc: number, name: string | null) => {
        update({ cc });
        setStudentName(name);
    };
    const clearStudent = () => {
        update({ cc: null });
        setStudentName(null);
    };

    const handleClearFilters = () => {
        setF(EMPTY_FILTERS);
        setStudentName(null);
        setAppliedKey(JSON.stringify(toVoucherFilters(EMPTY_FILTERS)));
        setPage(1);
    };

    // Reload the page in view. If deleting emptied it (the last rows of the
    // last page), step back to the new last page instead of showing it empty.
    const reloadPage = () => {
        dispatch(fetchVouchers({ ...activeFiltersApplied, page, limit: pageSize }))
            .unwrap()
            .then((r) => {
                if (r.items.length === 0 && r.pagination.total > 0 && page > 1) setPage(Math.max(1, r.pagination.totalPages));
            })
            .catch(() => {});
    };

    const handleRefresh = () => {
        reloadPage();
        setSelectedVoucherIds([]);
        toast.success("Vouchers refreshed");
    };

    // Pagination
    const displayedVouchers = vouchers;

    const toggleSelectAll = () => {
        if (selectedVoucherIds.length === displayedVouchers.length) {
            setSelectedVoucherIds([]);
        } else {
            setSelectedVoucherIds(displayedVouchers.map(v => v.id));
        }
    };

    const toggleSelect = (id: number) => {
        setSelectedVoucherIds(prev =>
            prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id]
        );
    };

    const handleBatchExport = async (type: 'zip' | 'merge') => {
        if (selectedVoucherIds.length === 0) return;
        setIsExporting(true);
        const loadingToast = toast.loading(`Preparing ${type === 'zip' ? 'ZIP' : 'Merged PDF'}…`);
        try {
            const endpoint = type === 'zip' ? '/v1/vouchers/batch-export' : '/v1/vouchers/batch-merge';
            const { data: buffer } = await api.post(
                endpoint,
                { ids: selectedVoucherIds },
                {
                    responseType: 'blob',
                    timeout: 300_000,
                },
            );

            const url = window.URL.createObjectURL(new Blob([buffer]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', type === 'zip' ? 'vouchers_batch.zip' : 'vouchers_merged.pdf');
            document.body.appendChild(link);
            link.click();
            link.remove();

            toast.dismiss(loadingToast);
            toast.success("Export complete.");
        } catch (err) {
            toast.dismiss(loadingToast);
            const e = err as { code?: string; message?: string; response?: { status?: number } };
            const isTimeout = e?.code === 'ECONNABORTED' || e?.message?.includes('timeout');
            toast.error(
                e?.response?.status === 403
                    ? "You don't have permission to download voucher PDFs."
                    : isTimeout
                    ? "Export timed out. Please try exporting fewer vouchers at a time."
                    : "Failed to export vouchers.",
            );
            console.error(err);
        } finally {
            setIsExporting(false);
        }
    };

    const handleBulkDelete = async () => {
        if (selectedVoucherIds.length === 0) return;

        // Only the topmost (most recent) voucher per student may ever be deleted —
        // mirrors the per-row restriction so the reactivation chain can't be broken
        // via bulk select. `is_latest_for_student` comes from the backend, so this
        // works correctly whether or not a single-student filter is applied.
        const deletableById = new Map(displayedVouchers.map(v => [v.id, v.is_latest_for_student === true]));
        const idsToDelete = selectedVoucherIds.filter(id => deletableById.get(id));
        const skippedForOrder = selectedVoucherIds.length - idsToDelete.length;
        if (idsToDelete.length === 0) {
            toast.error("Only the most recent voucher for each student can be deleted. Delete newer vouchers first.");
            setShowBulkDeleteModal(false);
            return;
        }
        if (skippedForOrder > 0) {
            toast(`${skippedForOrder} voucher(s) skipped — only the most recent voucher for each student can be deleted.`, { duration: 5000 });
        }

        setIsBulkDeleting(true);
        const loadingToast = toast.loading(`Deleting ${idsToDelete.length} vouchers…`);
        try {
            const { data } = await api.delete("/v1/vouchers/bulk", { data: { ids: idsToDelete, force: false } });
            toast.dismiss(loadingToast);
            if (data.data.skipped > 0) {
                toast.success(`${data.data.deleted} deleted, ${data.data.skipped} skipped (paid/partially paid).`, { duration: 5000 });
            } else {
                toast.success(`${data.data.deleted} vouchers deleted successfully.`);
            }
            setShowBulkDeleteModal(false);
            setSelectedVoucherIds([]);
            reloadPage();
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to delete vouchers.");
            console.error(err);
        } finally {
            setIsBulkDeleting(false);
        }
    };

    // Stat tiles. The API counts every voucher matching the applied filters,
    // one bucket per status, so the tiles add up to the total (TAFSD-617).
    const stats = {
        total: pagination.total,
        paid: pagination.paid || 0,
        unpaid: pagination.unpaid || 0,
        partiallyPaid: pagination.partially_paid || 0,
        overdue: pagination.overdue || 0,
        expired: pagination.expired || 0,
        waived: pagination.waived || 0,
        void: pagination.void || 0,
    };
    const statusCounts: Record<string, number> = {
        PAID: stats.paid,
        UNPAID: stats.unpaid,
        PARTIALLY_PAID: stats.partiallyPaid,
        OVERDUE: stats.overdue,
        EXPIRED: stats.expired,
        WAIVED: stats.waived,
        VOID: stats.void,
    };
    const onlyStatus = (s: string) => f.statuses.length === 1 && f.statuses[0] === s;
    const showOnlyStatus = (s: string) => update({ statuses: onlyStatus(s) ? [] : [s] });

    // Options. A status count is shown only where it is what picking it would
    // show: every status while none is picked, else the picked ones.
    const appliedStatuses = activeFiltersApplied.status ? activeFiltersApplied.status.split(",") : [];
    const statusOptions: Array<FilterOption<string>> = VOUCHER_STATUSES.map((s) => ({
        ...s,
        count: !vouchersLoading && (appliedStatuses.length === 0 || appliedStatuses.includes(s.id)) ? statusCounts[s.id] : undefined,
    }));
    const campusOptions: Array<FilterOption<number>> = campuses.map(c => ({ id: c.id, label: c.campus_name }));
    const classOptions: Array<FilterOption<number>> = classes.map(c => ({ id: c.id, label: c.description, group: (c as ClassWithSegment).segments?.name ?? undefined }));
    const sectionOptions: Array<FilterOption<number>> = sections.map(s => ({ id: s.id, label: s.description }));
    const graduationYearOptions: Array<FilterOption<string>> = generateGraduationYears().map((y) => ({ id: y, label: y }));

    const setCount = setGroupCount(f);
    const activeFilterCount = setCount + (f.cc ? 1 : 0);
    const studentLabel = studentName ?? vouchers.find((v) => v.students?.cc === f.cc)?.students?.full_name ?? null;

    const labelOf = <T,>(options: Array<{ id: T; label: string }>, id: T) => options.find((o) => o.id === id)?.label ?? String(id);
    const chips: FilterChip[] = [
        ...f.statuses.map((s) => ({ key: `status-${s}`, label: labelOf(VOUCHER_STATUSES, s), onRemove: () => toggler("statuses")(s) })),
        ...f.campusIds.map((id) => ({ key: `campus-${id}`, label: labelOf(campusOptions, id), onRemove: () => toggler("campusIds")(id) })),
        ...f.classIds.map((id) => ({ key: `class-${id}`, label: labelOf(classOptions, id), onRemove: () => toggler("classIds")(id) })),
        ...f.sectionIds.map((id) => ({ key: `section-${id}`, label: `Section ${labelOf(sectionOptions, id)}`, onRemove: () => toggler("sectionIds")(id) })),
        ...f.studentStatuses.map((s) => ({ key: `student-${s}`, label: `Student ${labelOf(STUDENT_STATUSES, s).toLowerCase()}`, onRemove: () => toggler("studentStatuses")(s) })),
        ...f.graduatedFromClassIds.map((id) => ({ key: `grad-class-${id}`, label: `Graduated from ${labelOf(classOptions, id)}`, onRemove: () => toggler("graduatedFromClassIds")(id) })),
        ...f.graduatedYears.map((y) => ({ key: `grad-year-${y}`, label: `Graduated ${y}`, onRemove: () => toggler("graduatedYears")(y) })),
        ...(f.dateFrom ? [{ key: "date-from", label: `Fee date from ${formatDate(f.dateFrom)}`, onRemove: () => update({ dateFrom: "" }) }] : []),
        ...(f.dateTo ? [{ key: "date-to", label: `Fee date to ${formatDate(f.dateTo)}`, onRemove: () => update({ dateTo: "" }) }] : []),
        ...f.feeDateShapes.map((s) => ({ key: `fee-dates-${s}`, label: labelOf(FEE_DATE_SHAPES, s), onRemove: () => toggler("feeDateShapes")(s) })),
    ];

    const panel = (
        <FiltersPanel id="voucher-filters" setCount={setCount} onClear={handleClearFilters} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Status" empty="Any status" set={f.statuses.length > 0}>
                <CheckList options={statusOptions} value={f.statuses} onToggle={toggler("statuses")} />
            </FilterGroup>
            <FilterGroup label="Campus" empty="Any campus" set={f.campusIds.length > 0}>
                {campusesLoading && campusOptions.length === 0 ? <p className="text-[13px] text-ink-3">Loading…</p> : <ToggleTiles options={campusOptions} value={f.campusIds} onToggle={toggler("campusIds")} />}
            </FilterGroup>
            <FilterGroup label="Class" empty="Any class" set={f.classIds.length > 0}>
                {classesLoading && classOptions.length === 0 ? <p className="text-[13px] text-ink-3">Loading…</p> : <GroupedPills options={classOptions} value={f.classIds} onToggle={toggler("classIds")} />}
            </FilterGroup>
            <FilterGroup label="Section" empty="Any section" set={f.sectionIds.length > 0}>
                {sectionsLoading && sectionOptions.length === 0 ? <p className="text-[13px] text-ink-3">Loading…</p> : <ChoicePills options={sectionOptions} value={f.sectionIds} onToggle={toggler("sectionIds")} />}
            </FilterGroup>
            {/* Placement scope — governs Campus, Class and Section above. A
                voucher freezes the student's campus/class/section at generation
                time and never rewrites them, so after a promotion the two
                readings genuinely differ. */}
            <FilterGroup label="Match campus, class and section by">
                <Segmented
                    label="Match campus, class and section by"
                    value={f.classScope}
                    onChange={(v) => update({ classScope: v })}
                    options={[
                        { value: "current", label: "Current" },
                        { value: "as_issued", label: "As issued" },
                    ]}
                />
                <p className="mt-1.5 text-[12px] text-ink-3">
                    {f.classScope === "current" ? "Where the student sits today, older vouchers included." : "Where the voucher was billed when it was generated."}
                </p>
            </FilterGroup>
            <FilterGroup label="Student status today" empty="Any" set={f.studentStatuses.length > 0}>
                <ChoicePills options={STUDENT_STATUSES} value={f.studentStatuses} onToggle={toggler("studentStatuses")} />
            </FilterGroup>
            <FilterGroup label="Graduated from" empty="Any class" set={f.graduatedFromClassIds.length > 0}>
                {classesLoading && classOptions.length === 0 ? <p className="text-[13px] text-ink-3">Loading…</p> : <GroupedPills options={classOptions} value={f.graduatedFromClassIds} onToggle={toggler("graduatedFromClassIds")} />}
            </FilterGroup>
            <FilterGroup label="Graduation year" empty="Any year" set={f.graduatedYears.length > 0}>
                <ChoicePills options={graduationYearOptions} value={f.graduatedYears} onToggle={toggler("graduatedYears")} />
            </FilterGroup>
            <FilterGroup label="Fee date" empty="Any date" set={Boolean(f.dateFrom || f.dateTo)}>
                <div className="flex gap-2">
                    <DateField id="filter-date-from" label="From" value={f.dateFrom} onChange={(v) => update({ dateFrom: v })} />
                    <DateField id="filter-date-to" label="To" value={f.dateTo} onChange={(v) => update({ dateTo: v })} />
                </div>
            </FilterGroup>
            <FilterGroup label="Fee dates on the voucher" empty="Any" set={f.feeDateShapes.length > 0}>
                <ChoicePills options={FEE_DATE_SHAPES} value={f.feeDateShapes} onToggle={toggler("feeDateShapes")} />
            </FilterGroup>
        </FiltersPanel>
    );

    const pageWindow = Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
        if (pagination.totalPages <= 5) return i + 1;
        if (page <= 3) return i + 1;
        if (page >= pagination.totalPages - 2) return pagination.totalPages - 4 + i;
        return page - 2 + i;
    });

    return (
        <div className="space-y-6 pb-8">
            <PageHeader
                title="Vouchers"
                subtitle="Every fee voucher across campuses and classes."
                actions={
                    <>
                        <Button id="btn-refresh-vouchers" onClick={handleRefresh} disabled={vouchersLoading} title={vouchersLoading ? "Loading vouchers" : undefined}>
                            <RefreshCw className={cx("h-4 w-4", vouchersLoading && "animate-spin")} aria-hidden />
                            Refresh
                        </Button>
                        {singleVoucher.can("create") && (
                            <Link href="/fee-challan" className={buttonCls("cta")}>
                                <Plus className="h-4 w-4" aria-hidden />
                                Issue a voucher
                            </Link>
                        )}
                    </>
                }
                tiles={
                    <>
                        <StatCard
                            tone="peach"
                            label="Vouchers"
                            loading={vouchersLoading}
                            value={stats.total.toLocaleString()}
                            progress={stats.total ? stats.paid / stats.total : 0}
                            sub={`${stats.paid.toLocaleString()} paid · ${stats.partiallyPaid.toLocaleString()} partially paid`}
                        />
                        <StatCard
                            tone="blue"
                            label="Unpaid"
                            loading={vouchersLoading}
                            value={stats.unpaid.toLocaleString()}
                            active={onlyStatus("UNPAID")}
                            onClick={() => showOnlyStatus("UNPAID")}
                            sub={onlyStatus("UNPAID") ? "Showing only these" : "Show only these"}
                        />
                        <StatCard
                            label="Overdue"
                            loading={vouchersLoading}
                            value={stats.overdue.toLocaleString()}
                            valueTone={stats.overdue > 0 ? "bad" : undefined}
                            active={onlyStatus("OVERDUE")}
                            onClick={() => showOnlyStatus("OVERDUE")}
                            sub={onlyStatus("OVERDUE") ? "Showing only these" : "Past the due date"}
                        />
                        <StatCard
                            label="Expired, waived or void"
                            loading={vouchersLoading}
                            value={(stats.expired + stats.waived + stats.void).toLocaleString()}
                            sub={`${stats.expired.toLocaleString()} expired · ${stats.waived.toLocaleString()} waived · ${stats.void.toLocaleString()} void`}
                        />
                    </>
                }
            />

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <StudentSearch
                            selected={f.cc ? { cc: f.cc, name: studentLabel } : null}
                            onPick={(s) => pickStudent(s.cc, s.full_name)}
                            onClear={clearStudent}
                        />
                        <FilterPill label="Status" value={f.statuses} options={statusOptions} placeholder="All statuses" onToggle={toggler("statuses")} onClear={clearer("statuses")} />
                        <FilterPill label="Campus" value={f.campusIds} options={campusOptions} placeholder="All campuses" loading={campusesLoading} onToggle={toggler("campusIds")} onClear={clearer("campusIds")} />
                        <FilterPill label="Class" value={f.classIds} options={classOptions} placeholder="All classes" loading={classesLoading} onToggle={toggler("classIds")} onClear={clearer("classIds")} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="voucher-filters" />
                    </div>
                    <FilterChips
                        chips={chips}
                        onClearAll={handleClearFilters}
                        trailing={vouchersLoading ? "Loading…" : `${pagination.total.toLocaleString()} voucher${pagination.total !== 1 ? "s" : ""}`}
                    />
                </div>

                {vouchersError && (
                    <Banner tone="bad" icon={AlertCircle}>
                        {vouchersError}
                    </Banner>
                )}

                {/* Single student: deletion has to go newest-first. */}
                {activeFiltersApplied.cc != null && (
                    <Banner tone="warn" icon={AlertTriangle} title="Single-student view: most recent voucher first.">
                        <span title="Never delete from the middle of the list — that breaks the reactivation chain.">
                            To delete, start with the topmost voucher so the previous one can be reactivated.
                        </span>
                    </Banner>
                )}

                <Panel className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                        <h2 className="text-[15px] font-semibold text-ink">
                            {activeFilterCount > 0 ? "Matching vouchers" : "All vouchers"}
                            {!vouchersLoading && <span className="ml-1.5 text-[13px] tabular-nums text-highlight-ink">{pagination.total.toLocaleString()}</span>}
                        </h2>
                        <label className="flex items-center gap-2 text-[12px] text-ink-2">
                            Per page
                            <Select id="select-page-size" value={pageSize} onChange={(v) => { setPageSize(Number(v)); setPage(1); }} className="w-24" aria-label="Vouchers per page">
                                {PAGE_SIZE_OPTIONS.map(n => (
                                    <option key={n} value={n}>{n === ALL_PAGE_SIZE ? "All" : n}</option>
                                ))}
                            </Select>
                        </label>
                    </div>

                    {!vouchersLoading && vouchers.length === 0 ? (
                        <EmptyState
                            icon={Receipt}
                            title="No vouchers found"
                            action={
                                activeFilterCount > 0 ? (
                                    <Button onClick={handleClearFilters}>
                                        <X className="h-4 w-4" aria-hidden />
                                        Clear filters
                                    </Button>
                                ) : singleVoucher.can("create") ? (
                                    <Link href="/fee-challan" className={buttonCls("secondary")}>
                                        Issue a voucher
                                    </Link>
                                ) : undefined
                            }
                        >
                            {activeFilterCount > 0 ? "Nothing matches these filters." : "No vouchers have been generated yet."}
                        </EmptyState>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr>
                                        <th className={cx(th, "w-10")}>
                                            <Checkbox
                                                label="Select every voucher on this page"
                                                checked={displayedVouchers.length > 0 && selectedVoucherIds.length === displayedVouchers.length}
                                                onChange={() => toggleSelectAll()}
                                                disabled={vouchersLoading}
                                            />
                                        </th>
                                        {COLUMNS.map(h => (
                                            <th key={h} className={cx(th, (h === "Original" || h === "Net") && num)}>
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {vouchersLoading
                                        ? Array.from({ length: 8 }, (_, i) => (
                                            <tr key={i} aria-hidden>
                                                <td className={td} />
                                                {COLUMNS.map((h) => (
                                                    <td key={h} className={td}>
                                                        <span className={cx("block h-3 rounded bg-fill", h === "Student" ? "w-32" : "w-14", (h === "Original" || h === "Net") && "ml-auto")} />
                                                    </td>
                                                ))}
                                            </tr>
                                        ))
                                        : displayedVouchers.map((v) => (
                                            <VoucherRow
                                                key={v.id}
                                                voucher={v}
                                                onRefresh={handleRefresh}
                                                isSelected={selectedVoucherIds.includes(v.id)}
                                                onToggleSelect={() => toggleSelect(v.id)}
                                                canDelete={v.is_latest_for_student === true}
                                                onPickStudent={() => v.students?.cc && pickStudent(v.students.cc, v.students.full_name ?? null)}
                                            />
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Pagination */}
                    {!vouchersLoading && pagination.totalPages > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                            <p className="text-[13px] tabular-nums text-ink-3">
                                Showing {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, pagination.total)} of {pagination.total}
                            </p>
                            <div className="flex items-center gap-1">
                                <IconButton
                                    id="btn-prev-page"
                                    icon={ChevronLeft}
                                    label="Previous page"
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    disabled={page === 1}
                                />
                                {pageWindow.map((p) => (
                                    <button
                                        key={p}
                                        id={`btn-page-${p}`}
                                        type="button"
                                        onClick={() => setPage(p)}
                                        aria-current={p === page ? "page" : undefined}
                                        className={cx(
                                            "h-8 min-w-8 rounded-full px-2 text-[13px] font-semibold tabular-nums transition-colors duration-100",
                                            p === page ? "bg-brand-ink text-white" : "text-ink-2 hover:bg-fill",
                                        )}
                                    >
                                        {p}
                                    </button>
                                ))}
                                <IconButton
                                    id="btn-next-page"
                                    icon={ChevronRight}
                                    label="Next page"
                                    onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
                                    disabled={page === pagination.totalPages}
                                />
                            </div>
                        </div>
                    )}
                </Panel>
            </FilterLayout>

            {/* ── Batch actions ───────────────────────────────────────────── */}
            {selectedVoucherIds.length > 0 && (
                <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-xl bg-brand-ink px-4 py-3 text-[13px] text-on-brand shadow-float">
                    <span className="font-semibold text-white">
                        {selectedVoucherIds.length} voucher{selectedVoucherIds.length !== 1 ? "s" : ""} selected
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                        {access.canBatchExport && (
                            <>
                                <Button size="sm" variant="onInk" onClick={() => handleBatchExport('zip')} disabled={isExporting || isBulkDeleting}>
                                    <Download className="h-3.5 w-3.5" aria-hidden />
                                    ZIP export
                                </Button>
                                <Button size="sm" variant="onInk" onClick={() => handleBatchExport('merge')} disabled={isExporting || isBulkDeleting}>
                                    <FileText className="h-3.5 w-3.5" aria-hidden />
                                    Merged PDF
                                </Button>
                            </>
                        )}
                        {access.can("delete") && (
                            <Button size="sm" variant="onInk" onClick={() => setShowBulkDeleteModal(true)} disabled={isExporting || isBulkDeleting}>
                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                Delete
                            </Button>
                        )}
                    </div>
                    <button type="button" onClick={() => setSelectedVoucherIds([])} className="ml-auto text-[12px] font-semibold text-on-brand hover:text-white">
                        Clear selection
                    </button>
                </div>
            )}

            {/* ── Bulk delete ─────────────────────────────────────────────── */}
            {showBulkDeleteModal && (
                <Modal
                    title="Delete vouchers?"
                    icon={Trash2}
                    width={460}
                    onClose={() => {
                        if (!isBulkDeleting) setShowBulkDeleteModal(false);
                    }}
                    footer={
                        <>
                            <Button onClick={() => setShowBulkDeleteModal(false)} disabled={isBulkDeleting}>
                                Cancel
                            </Button>
                            <Button variant="danger" onClick={handleBulkDelete} disabled={isBulkDeleting}>
                                {isBulkDeleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                                {isBulkDeleting ? "Deleting…" : `Delete ${selectedVoucherIds.length} vouchers`}
                            </Button>
                        </>
                    }
                >
                    <p className="text-[14px] text-ink-2">
                        You&apos;ve selected <span className="font-semibold text-ink">{selectedVoucherIds.length}</span> voucher{selectedVoucherIds.length !== 1 ? "s" : ""}. Paid and partially paid ones are skipped; the rest have their fee heads reset to <span className="font-medium text-ink">NOT_ISSUED</span>.
                    </p>
                    {activeFiltersApplied.cc != null && (
                        <p className="mt-2 text-[13px] text-warn">
                            Single-student view: only the most recent voucher for this student is deleted; the rest of the selection is skipped.
                        </p>
                    )}
                </Modal>
            )}
        </div>
    );
}
