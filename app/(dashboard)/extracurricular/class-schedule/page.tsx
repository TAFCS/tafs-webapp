"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
    AlertCircle,
    Building2,
    CheckCircle,
    ChevronDown,
    ChevronUp,
    GraduationCap,
    Loader2,
    Lock,
    Plus,
    Receipt,
    RefreshCw,
    RotateCcw,
    Save,
    Search,
    Tags,
    Trash2,
    X,
} from "lucide-react";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { campusesService, type Campus, type CampusClassInfo } from "@/lib/campuses.service";
import { ecFeesService } from "@/lib/ec-fees.service";
import { ecErrMsg, type EcClassScheduleCell, type EcClassScheduleRow, type EcFeeHeadOption, type EcFeeHeadSearchHit } from "@/lib/ec-fees.types";
import { getAcademicYears, getCurrentAcademicYear } from "@/lib/fee-utils";
import { EC_TILES, useExtracurricularAccess } from "@/hooks/use-extracurricular-access";
import { useUserScope } from "@/hooks/use-tile-access";
import { parseIds, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { EcPageFallback } from "@/features/extracurricular/ui";

/**
 * TAFSD-605 / TAFSD-694: Extracurricular Fees → Class Fee Schedule, laid out
 * like Finance → Class Fee Schedule (/classwise-fees-schedule): one academic
 * year, rows grouped by campus and class, edited in place and saved with one
 * Save Changes, Add New / Add Fee rows, Copy History, Delete. "Global / All
 * Campuses" amounts apply everywhere; a campus row beats it for that campus.
 * What EC adds: a server-side fee type search and multi-select Campus, Class
 * and Fee Type filters (webapp rules 1 and 2). Amounts are whole rupees.
 */

const GLOBAL = "unassigned";

interface ExistingRow {
    type: "existing";
    base: EcClassScheduleRow;
    campus_id: string;
    class_id: string;
    fee_head_id: string;
    amount: string;
    dirty: boolean;
}
interface NewRow {
    type: "new";
    localId: string;
    campus_id: string;
    class_id: string;
    fee_head_id: string;
    amount: string;
}
type Row = ExistingRow | NewRow;

const rowId = (r: Row) => (r.type === "existing" ? `e${r.base.id}` : r.localId);
const keyOf = (r: { campus_id: string; class_id: string; fee_head_id: string }) => `${r.campus_id || GLOBAL}|${r.class_id}|${r.fee_head_id}`;

const fromServer = (s: EcClassScheduleRow): ExistingRow => ({
    type: "existing",
    base: s,
    campus_id: s.campus_id == null ? "" : String(s.campus_id),
    class_id: String(s.class_id),
    fee_head_id: String(s.fee_head_id),
    amount: String(s.amount),
    dirty: false,
});

const isDirty = (r: ExistingRow) =>
    r.campus_id !== (r.base.campus_id == null ? "" : String(r.base.campus_id)) ||
    r.class_id !== String(r.base.class_id) ||
    r.fee_head_id !== String(r.base.fee_head_id) ||
    r.amount.trim() !== String(r.base.amount);

/** Rows not yet saved: new ones and edited ones. */
const pending = (list: Row[]) => list.filter((r) => r.type === "new" || r.dirty);

const selectClass =
    "w-full min-w-[140px] px-3 py-1.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-lg text-sm outline-none transition-colors disabled:opacity-60 disabled:cursor-not-allowed";
const secondaryButton =
    "inline-flex items-center justify-center px-4 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-sm font-medium rounded-lg shadow-sm transition-all active:scale-95 disabled:opacity-50";

export default function EcClassSchedulePage() {
    return (
        <Suspense fallback={<EcPageFallback />}>
            <EcClassScheduleInner />
        </Suspense>
    );
}

function EcClassScheduleInner() {
    const access = useExtracurricularAccess(EC_TILES.classSchedule);
    const canEdit = access.can("edit");
    const userScope = useUserScope();
    const campusRestricted = userScope.isRestricted("campuses");
    const params = useSearchParams();
    const years = useMemo(() => getAcademicYears(2, 2), []);

    const [selectedYear, setSelectedYear] = useState(() => {
        const y = params.get("year");
        return y && /^\d{4}-\d{4}$/.test(y) ? y : getCurrentAcademicYear();
    });
    const [campusIds, setCampusIds] = useState<number[]>(parseIds(params.get("campuses")));
    const [classIds, setClassIds] = useState<number[]>(parseIds(params.get("classes")));
    const [headIds, setHeadIds] = useState<number[]>(parseIds(params.get("heads")));
    const [search, setSearch] = useState(params.get("q") ?? "");
    const q = useDebounced(search);
    useUrlSync({ year: selectedYear, campuses: campusIds, classes: classIds, heads: headIds, q: q.trim() });

    const [campuses, setCampuses] = useState<Campus[]>([]);
    const [classes, setClasses] = useState<CampusClassInfo[]>([]);
    const [heads, setHeads] = useState<EcFeeHeadOption[]>([]);
    const [searchHits, setSearchHits] = useState<EcFeeHeadSearchHit[] | null>(null);

    const [rows, setRows] = useState<Row[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [expandedCampuses, setExpandedCampuses] = useState<Record<string, boolean>>({});
    const [expandedClasses, setExpandedClasses] = useState<Record<string, boolean>>({});
    const [deleteRow, setDeleteRow] = useState<EcClassScheduleRow | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showCopyModal, setShowCopyModal] = useState(false);
    const reqId = useRef(0);

    useEffect(() => {
        campusesService.list().then(setCampuses).catch(() => setCampuses([]));
        campusesService.listAllClasses().then(setClasses).catch(() => setClasses([]));
        ecFeesService.feeHeadOptions().then(setHeads).catch((err) => setError(ecErrMsg(err, "Couldn't load the fee types")));
    }, []);

    // Server-side fee type search (rule 2) narrows which fee types are listed.
    useEffect(() => {
        if (!q.trim()) return;
        let cancelled = false;
        ecFeesService
            .searchFeeHeads(q)
            .then((h) => !cancelled && setSearchHits(h))
            .catch(() => !cancelled && setSearchHits([]));
        return () => {
            cancelled = true;
        };
    }, [q]);
    const hits = q.trim() ? searchHits : null;

    const visibleCampuses = useMemo(() => userScope.filterOptions("campuses", campuses, (c) => c.id), [userScope, campuses]);

    // Fee types the list is narrowed to: the Fee Type filter, intersected with the search hits.
    const headFilter = useMemo<number[] | "none">(() => {
        if (!hits) return headIds;
        const hitIds = hits.map((h) => h.id).filter((id) => headIds.length === 0 || headIds.includes(id));
        return hitIds.length ? hitIds : "none";
    }, [hits, headIds]);

    // Reloads keep unsaved rows: new ones and edited ones, even if the filters now hide them.
    const load = useCallback(
        async (keepPending = true) => {
            const id = ++reqId.current;
            setIsLoading(true);
            try {
                const data =
                    headFilter === "none"
                        ? []
                        : await ecFeesService.listClassSchedule({
                              academic_year: selectedYear,
                              campus_ids: campusIds,
                              class_ids: classIds,
                              fee_head_ids: headFilter,
                          });
                if (id !== reqId.current) return;
                setRows((prev) => {
                    const keep = keepPending ? pending(prev) : [];
                    const kept = new Set(keep.filter((r): r is ExistingRow => r.type === "existing").map((r) => r.base.id));
                    return [...keep, ...data.filter((s) => !kept.has(s.id)).map(fromServer)];
                });
            } catch (err) {
                if (id === reqId.current) setError(ecErrMsg(err, "Failed to load schedules. Please refresh and try again."));
            } finally {
                if (id === reqId.current) setIsLoading(false);
            }
        },
        [selectedYear, campusIds, classIds, headFilter],
    );

    useEffect(() => {
        void load();
    }, [load]);

    const pendingRows = pending(rows);
    const hasPendingChanges = pendingRows.length > 0;

    const clearFeedback = () => {
        if (successMessage) setSuccessMessage(null);
        if (error) setError(null);
    };

    /** Global rows are all-campus amounts: a campus-scoped user can't change them. */
    const canTouch = (r: Row) => canEdit && !(campusRestricted && r.type === "existing" && r.base.campus_id == null);

    const change = (target: Row, field: "campus_id" | "class_id" | "fee_head_id" | "amount", value: string) => {
        clearFeedback();
        const v = field === "amount" ? value.replace(/[^\d]/g, "") : value;
        setRows((prev) =>
            prev.map((r) => {
                if (rowId(r) !== rowId(target)) return r;
                if (r.type === "new") return { ...r, [field]: v };
                const next = { ...r, [field]: v };
                return { ...next, dirty: isDirty(next) };
            }),
        );
    };

    const addRow = (campusId = "", classId = "") => {
        if (!canEdit) return;
        clearFeedback();
        const campus = campusRestricted && !campusId ? String(visibleCampuses[0]?.id ?? "") : campusId;
        setRows((prev) => [{ type: "new", localId: `new-${Date.now()}`, campus_id: campus, class_id: classId, fee_head_id: "", amount: "" }, ...prev]);
    };

    const removeNew = (r: NewRow) => setRows((prev) => prev.filter((x) => rowId(x) !== r.localId));

    const changeYear = (y: string) => {
        if (hasPendingChanges && !window.confirm(`You have unsaved changes for ${selectedYear}. Switch to ${y} and discard them?`)) return;
        setRows([]);
        setSelectedYear(y);
    };

    const refresh = () => {
        if (hasPendingChanges && !window.confirm("Discard your unsaved changes and reload?")) return;
        clearFeedback();
        void load(false);
    };

    const handleSave = async () => {
        if (!canEdit || !hasPendingChanges) return;
        setError(null);
        setSuccessMessage(null);

        for (const r of pendingRows) {
            if (!r.class_id || !r.fee_head_id || !r.amount.trim()) {
                setError("Please fill in all fields (Class, Fee Type, Amount) for new and changed rows.");
                return;
            }
            if (!/^\d+$/.test(r.amount.trim()) || Number(r.amount) < 1) {
                setError("Amounts are whole rupees, 1 or more.");
                return;
            }
            if (campusRestricted && !r.campus_id) {
                setError("All-campus amounts can only be set by someone with every campus in scope. Pick a campus.");
                return;
            }
        }

        // Where every row will sit after the save; two rows in one place would overwrite each other.
        const landing = new Map<string, Row>();
        for (const r of rows) {
            const k = keyOf(r);
            if (landing.has(k)) {
                const className = classes.find((c) => String(c.id) === r.class_id)?.description ?? "A class";
                const headName = heads.find((h) => String(h.id) === r.fee_head_id)?.name ?? "a fee type";
                setError(`${className} already has ${headName} on ${r.campus_id ? campusName(r.campus_id) : "Global / All Campuses"} for ${selectedYear}. Change that row instead.`);
                return;
            }
            landing.set(k, r);
        }

        const cell = (k: { campus_id: string; class_id: string; fee_head_id: string }, amount: number | null): EcClassScheduleCell => ({
            campus_id: k.campus_id ? Number(k.campus_id) : null,
            class_id: Number(k.class_id),
            fee_head_id: Number(k.fee_head_id),
            amount,
        });
        const cells: EcClassScheduleCell[] = [];
        const setKeys = new Set(pendingRows.map(keyOf));
        for (const r of pendingRows) {
            cells.push(cell(r, Number(r.amount)));
            // A row moved to another campus, class or fee type leaves its old place empty.
            if (r.type === "existing") {
                const old = fromServer(r.base);
                if (keyOf(old) !== keyOf(r) && !setKeys.has(keyOf(old))) cells.push(cell(old, null));
            }
        }

        setIsSaving(true);
        try {
            const res = await ecFeesService.saveClassSchedule(selectedYear, cells);
            const created = pendingRows.filter((r) => r.type === "new").length;
            const updated = pendingRows.length - created;
            const parts: string[] = [];
            if (created) parts.push(`${created} record${created > 1 ? "s" : ""} created`);
            if (updated) parts.push(`${updated} record${updated > 1 ? "s" : ""} updated`);
            setSuccessMessage(`Success — ${parts.join(" and ")}${res.cleared ? `, ${res.cleared} cleared` : ""}.`);
            await load(false);
        } catch (err) {
            setError(ecErrMsg(err, "Failed to save changes. Please try again."));
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!deleteRow || !canEdit) return;
        setIsDeleting(true);
        setError(null);
        try {
            await ecFeesService.deleteClassScheduleRow(deleteRow.id);
            setSuccessMessage("Schedule deleted successfully.");
            setRows((prev) => prev.filter((r) => !(r.type === "existing" && r.base.id === deleteRow.id)));
            setDeleteRow(null);
        } catch (err) {
            setError(ecErrMsg(err, "Failed to delete schedule."));
        } finally {
            setIsDeleting(false);
        }
    };

    // ── Grouping: campus → class, fee types in their sort order ────────────
    const headOrder = useMemo(() => new Map(heads.map((h) => [String(h.id), h.sort_order])), [heads]);
    const groupedRows = useMemo(() => {
        const groups: Record<string, Record<string, Row[]>> = {};
        const sorted = [...rows].sort((a, b) => (headOrder.get(a.fee_head_id) ?? 999) - (headOrder.get(b.fee_head_id) ?? 999));
        for (const r of sorted) {
            const campusKey = r.campus_id || GLOBAL;
            const classKey = r.class_id || GLOBAL;
            groups[campusKey] ??= {};
            (groups[campusKey][classKey] ??= []).push(r);
        }
        return groups;
    }, [rows, headOrder]);

    function campusName(campusKey: string) {
        if (campusKey === GLOBAL || campusKey === "") return "Global / All Campuses";
        return campuses.find((c) => c.id === Number(campusKey))?.campus_name ?? `Campus ID: ${campusKey} (Unknown)`;
    }
    const className = (classKey: string) => {
        if (classKey === GLOBAL) return "Unassigned Class";
        const match = classes.find((c) => c.id === Number(classKey));
        return match ? `${match.description} (${match.class_code})` : `Class ID: ${classKey} (Unknown)`;
    };

    const filtersActive = campusIds.length > 0 || classIds.length > 0 || headIds.length > 0 || !!search.trim();
    const typing = search.trim() !== q.trim();

    const renderRow = (r: Row) => {
        const isExisting = r.type === "existing";
        const editable = canTouch(r);
        const headKnown = heads.some((h) => String(h.id) === r.fee_head_id);
        return (
            <tr
                key={rowId(r)}
                className={`border-b border-zinc-100 dark:border-zinc-800 transition-colors ${
                    !isExisting ? "bg-blue-50/40 dark:bg-blue-950/10" : r.dirty ? "bg-amber-50/50 dark:bg-amber-950/10" : "hover:bg-zinc-50 dark:hover:bg-zinc-900"
                }`}
            >
                <td className="px-4 py-3 font-medium text-zinc-400 text-xs w-20">
                    {!isExisting ? (
                        <span className="text-[10px] bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full font-semibold uppercase tracking-wide">New</span>
                    ) : (
                        r.base.id
                    )}
                </td>
                <td className="px-4 py-3">
                    <select
                        value={r.campus_id}
                        disabled={!editable}
                        aria-label="Campus"
                        onChange={(e) => change(r, "campus_id", e.target.value)}
                        className={selectClass}
                    >
                        {!campusRestricted && <option value="">Global / All Campuses</option>}
                        {campusRestricted && !r.campus_id && <option value="">Global / All Campuses (locked)</option>}
                        {visibleCampuses.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.campus_name}
                            </option>
                        ))}
                    </select>
                </td>
                <td className="px-4 py-3">
                    <select value={r.class_id} disabled={!editable} aria-label="Class" onChange={(e) => change(r, "class_id", e.target.value)} className={selectClass}>
                        <option value="" disabled>
                            Select Class
                        </option>
                        {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.description}
                            </option>
                        ))}
                    </select>
                </td>
                <td className="px-4 py-3">
                    <select value={r.fee_head_id} disabled={!editable} aria-label="Fee type" onChange={(e) => change(r, "fee_head_id", e.target.value)} className={selectClass}>
                        <option value="" disabled>
                            Select Fee Type
                        </option>
                        {/* An inactive fee type isn't offered, but a row already on it still shows its name. */}
                        {!headKnown && isExisting && r.fee_head_id === String(r.base.fee_head_id) && (
                            <option value={r.fee_head_id}>{r.base.fee_head_name} (inactive)</option>
                        )}
                        {heads.map((h) => (
                            <option key={h.id} value={h.id}>
                                {h.name}
                            </option>
                        ))}
                    </select>
                </td>
                <td className="px-4 py-3">
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 text-xs pointer-events-none">Rs.</span>
                        <input
                            inputMode="numeric"
                            value={r.amount}
                            disabled={!editable}
                            aria-label="Amount in whole rupees"
                            onChange={(e) => change(r, "amount", e.target.value)}
                            placeholder="0"
                            className="w-32 pl-9 pr-3 py-1.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-lg text-sm outline-none transition-colors tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                    </div>
                </td>
                <td className="px-4 py-3 text-center">
                    {!isExisting ? (
                        <button onClick={() => removeNew(r)} className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Discard new row">
                            <Trash2 className="h-4 w-4" />
                        </button>
                    ) : (
                        editable && (
                            <button
                                onClick={() => setDeleteRow(r.base)}
                                className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Delete this amount"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        )
                    )}
                </td>
            </tr>
        );
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <Link href="/extracurricular" className="text-[10px] font-black uppercase tracking-[0.2em] text-primary hover:underline">
                        Extracurricular Fees
                    </Link>
                    <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-1">EC Class Fee Schedule</h1>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1">Define and manage extracurricular fee amounts assigned to each class.</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 shadow-sm">
                        <label htmlFor="ec-year" className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                            Year:
                        </label>
                        <select
                            id="ec-year"
                            value={selectedYear}
                            onChange={(e) => changeYear(e.target.value)}
                            className="bg-transparent text-sm font-medium outline-none border-none focus:ring-0 p-0 pr-6"
                        >
                            {years.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    </div>

                    {access.can("copy_year") && (
                        <button
                            onClick={() => {
                                if (hasPendingChanges) {
                                    setError("Save or discard your changes before copying another year's rates.");
                                    return;
                                }
                                setShowCopyModal(true);
                            }}
                            className={secondaryButton}
                        >
                            <RefreshCw className="h-4 w-4 mr-2" />
                            Copy History
                        </button>
                    )}

                    {canEdit && (
                        <button onClick={() => addRow()} disabled={isSaving} className={secondaryButton}>
                            <Plus className="h-4 w-4 mr-2" />
                            Add New (Unassigned)
                        </button>
                    )}
                    <button onClick={refresh} disabled={isLoading || isSaving} className={secondaryButton}>
                        <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
                        Refresh
                    </button>
                    {canEdit && (
                        <button
                            onClick={handleSave}
                            disabled={isLoading || isSaving || !hasPendingChanges}
                            className="inline-flex items-center justify-center px-4 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg shadow-sm shadow-primary/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSaving ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Saving…
                                </>
                            ) : (
                                <>
                                    <Save className="h-4 w-4 mr-2" />
                                    Save Changes{hasPendingChanges ? ` (${pendingRows.length})` : ""}
                                </>
                            )}
                        </button>
                    )}
                </div>
            </div>

            {/* Search and filters (webapp rules 1 and 2): server-side, multi-select, empty = all. */}
            <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
                <div className="flex-1">
                    <label htmlFor="ec-schedule-search" className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1">
                        Search fee type
                    </label>
                    <div className="relative mt-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                        <input
                            id="ec-schedule-search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Part of a fee type's description"
                            className="w-full pl-9 pr-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-lg text-sm outline-none transition-colors"
                        />
                    </div>
                </div>
                <div className="w-full lg:w-52">
                    <FilterDropdown
                        label="Campuses"
                        icon={Building2}
                        value={campusIds}
                        options={visibleCampuses.map((c) => ({ id: c.id, label: c.campus_name }))}
                        placeholder="All campuses"
                        onToggle={(id) => setCampusIds((prev) => toggleId(prev, id))}
                        onClear={() => setCampusIds([])}
                        onSetValue={setCampusIds}
                    />
                </div>
                <div className="w-full lg:w-52">
                    <FilterDropdown
                        label="Classes"
                        icon={GraduationCap}
                        value={classIds}
                        options={classes.map((c) => ({ id: c.id, label: c.description }))}
                        placeholder="All classes"
                        onToggle={(id) => setClassIds((prev) => toggleId(prev, id))}
                        onClear={() => setClassIds([])}
                        onSetValue={setClassIds}
                    />
                </div>
                <div className="w-full lg:w-52">
                    <FilterDropdown
                        label="Fee types"
                        icon={Tags}
                        value={headIds}
                        options={heads.map((h) => ({ id: h.id, label: h.name }))}
                        placeholder="All fee types"
                        onToggle={(id) => setHeadIds((prev) => toggleId(prev, id))}
                        onClear={() => setHeadIds([])}
                        onSetValue={setHeadIds}
                    />
                </div>
                {filtersActive && (
                    <button
                        type="button"
                        onClick={() => {
                            setCampusIds([]);
                            setClassIds([]);
                            setHeadIds([]);
                            setSearch("");
                        }}
                        className="h-10 px-3 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1"
                    >
                        <RotateCcw className="h-4 w-4" /> Clear filters
                    </button>
                )}
            </div>

            {campusIds.length > 0 && (
                <p className="text-xs text-zinc-500">Global / All Campuses amounts are listed too: they apply to the campuses you picked unless a campus row overrides them.</p>
            )}
            {campusRestricted && (
                <p className="text-xs text-zinc-500 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" /> Global / All Campuses amounts can only be changed by someone with every campus in scope.
                </p>
            )}

            {error && (
                <div className="flex items-start gap-3 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                    <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                    <div className="flex-1">
                        <p className="font-semibold">Error</p>
                        <p className="text-red-700 mt-0.5">{error}</p>
                    </div>
                    <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600" aria-label="Dismiss">
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}

            {successMessage && (
                <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                    <CheckCircle className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <div className="flex-1">
                        <p className="font-semibold">Success</p>
                        <p className="text-emerald-700 mt-0.5">{successMessage}</p>
                    </div>
                    <button onClick={() => setSuccessMessage(null)} className="text-emerald-400 hover:text-emerald-600" aria-label="Dismiss">
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}

            {isLoading && rows.length === 0 ? (
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm flex flex-col items-center justify-center py-20 text-center">
                    <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                        <Loader2 className="text-primary h-6 w-6 animate-spin" />
                    </div>
                    <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Loading schedules…</h3>
                </div>
            ) : rows.length === 0 ? (
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm flex flex-col items-center justify-center py-20 text-center">
                    <div className="h-12 w-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
                        <Receipt className="text-zinc-400 h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{typing ? "Searching…" : "No schedules found"}</h3>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {typing
                            ? "Still typing."
                            : filtersActive
                              ? `No amount for ${selectedYear} matches these filters.`
                              : heads.length === 0
                                ? "There are no active extracurricular fee types yet. Add one on EC Fee Types first."
                                : `There are currently no extracurricular fee schedules defined for ${selectedYear}.`}
                    </p>
                    {canEdit && heads.length > 0 && !filtersActive && (
                        <button onClick={() => addRow()} className="mt-4 text-primary text-sm font-medium hover:underline">
                            Create your first schedule
                        </button>
                    )}
                </div>
            ) : (
                <div className={`space-y-8 ${isLoading ? "opacity-60" : ""}`}>
                    {Object.entries(groupedRows)
                        .sort(([a], [b]) => (a === GLOBAL ? -1 : b === GLOBAL ? 1 : campusName(a).localeCompare(campusName(b))))
                        .map(([campusKey, classesGroup]) => {
                            const isCampusExpanded = expandedCampuses[campusKey] !== false;
                            return (
                                <div key={`campus-${campusKey}`} className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
                                    <button
                                        onClick={() => setExpandedCampuses((p) => ({ ...p, [campusKey]: !isCampusExpanded }))}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-6 py-4 flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800/50 transition-colors"
                                    >
                                        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                                            <div className="h-2 w-2 rounded-full bg-violet-500" />
                                            {campusName(campusKey)}
                                            <span className="ml-2 text-xs font-medium text-zinc-400">({Object.keys(classesGroup).length} Classes)</span>
                                        </h2>
                                        {isCampusExpanded ? <ChevronUp className="h-5 w-5 text-zinc-400" /> : <ChevronDown className="h-5 w-5 text-zinc-400" />}
                                    </button>

                                    {isCampusExpanded && (
                                        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                            {Object.entries(classesGroup)
                                                .sort(([a], [b]) => (a === GLOBAL ? -1 : b === GLOBAL ? 1 : className(a).localeCompare(className(b))))
                                                .map(([classKey, classRows]) => {
                                                    const classFullKey = `${campusKey}-${classKey}`;
                                                    const isClassExpanded = expandedClasses[classFullKey] !== false;
                                                    const canAddHere = canEdit && !(campusRestricted && campusKey === GLOBAL);
                                                    return (
                                                        <div key={`class-${classKey}`} className="bg-white dark:bg-zinc-950/50">
                                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 md:px-6 bg-white dark:bg-zinc-950/30">
                                                                <button
                                                                    onClick={() => setExpandedClasses((p) => ({ ...p, [classFullKey]: !isClassExpanded }))}
                                                                    className="flex-1 flex items-center gap-2 text-base font-semibold text-zinc-800 dark:text-zinc-200 hover:opacity-70 transition-opacity"
                                                                >
                                                                    {isClassExpanded ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
                                                                    <div className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                                                                    {className(classKey)}
                                                                </button>
                                                                {canAddHere && (
                                                                    <button
                                                                        onClick={() => addRow(campusKey === GLOBAL ? "" : campusKey, classKey === GLOBAL ? "" : classKey)}
                                                                        className="inline-flex items-center justify-center px-3 py-1.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 hover:border-blue-200 text-blue-600 text-xs font-semibold rounded-lg shadow-sm transition-all active:scale-95"
                                                                    >
                                                                        <Plus className="h-3.5 w-3.5 mr-1" />
                                                                        Add Fee
                                                                    </button>
                                                                )}
                                                            </div>

                                                            {isClassExpanded && (
                                                                <div className="px-6 pb-6 pt-2">
                                                                    <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-x-auto shadow-sm">
                                                                        <table className="w-full text-sm text-left whitespace-nowrap">
                                                                            <thead className="text-xs uppercase bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                                                                                <tr>
                                                                                    <th className="px-4 py-3 font-semibold w-20">ID</th>
                                                                                    <th className="px-4 py-3 font-semibold">Campus</th>
                                                                                    <th className="px-4 py-3 font-semibold">Class</th>
                                                                                    <th className="px-4 py-3 font-semibold">Fee Type</th>
                                                                                    <th className="px-4 py-3 font-semibold">Amount (Rs, whole)</th>
                                                                                    <th className="px-4 py-3 font-semibold text-center w-16">Act</th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody>{classRows.map(renderRow)}</tbody>
                                                                        </table>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                </div>
            )}

            {rows.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="flex items-center gap-1.5">
                        <span className="h-3 w-3 rounded bg-amber-100 border border-amber-200 inline-block" />
                        Modified (unsaved)
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="h-3 w-3 rounded bg-blue-100 border border-blue-200 inline-block" />
                        New row (pending create)
                    </span>
                    <span>Students already charged keep their amounts; these amounts are what new charges start from.</span>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteRow && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/60 backdrop-blur-lg p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 text-center border border-zinc-200 dark:border-zinc-800">
                        <div className="p-8">
                            <div className="h-16 w-16 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <Trash2 className="h-8 w-8" />
                            </div>
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Delete Schedule?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm leading-relaxed">
                                This removes {deleteRow.fee_head_name} for {deleteRow.class_name} ({deleteRow.campus_name ?? "Global / All Campuses"}, {deleteRow.academic_year}). Students already charged keep their amounts.
                            </p>
                        </div>
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 flex gap-3">
                            <button
                                onClick={() => setDeleteRow(null)}
                                className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDelete}
                                disabled={isDeleting}
                                className="flex-1 h-12 font-bold text-white bg-rose-600 rounded-2xl hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-200 dark:shadow-rose-900/20 disabled:opacity-50 flex items-center justify-center gap-2"
                            >
                                {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showCopyModal && (
                <CopyHistoryModal
                    years={years}
                    targetYear={selectedYear}
                    onClose={() => setShowCopyModal(false)}
                    onDone={async (message) => {
                        setShowCopyModal(false);
                        setSuccessMessage(message);
                        await load(false);
                    }}
                    onError={setError}
                />
            )}
        </div>
    );
}

/** Copy History, as on the Finance page, plus EC's choice to keep or replace amounts already set. */
function CopyHistoryModal({
    years,
    targetYear,
    onClose,
    onDone,
    onError,
}: {
    years: string[];
    targetYear: string;
    onClose: () => void;
    onDone: (message: string) => void;
    onError: (message: string) => void;
}) {
    const [copyFromYear, setCopyFromYear] = useState("");
    const [overwrite, setOverwrite] = useState(false);
    const [busy, setBusy] = useState(false);

    const run = async () => {
        if (!copyFromYear) return;
        setBusy(true);
        try {
            const res = await ecFeesService.copyClassScheduleYear(copyFromYear, targetYear, overwrite);
            onDone(`Copied ${copyFromYear} into ${res.to}: ${res.created} added, ${res.updated} replaced, ${res.kept} kept.`);
        } catch (err) {
            onError(ecErrMsg(err, "Failed to copy history."));
            onClose();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/60 backdrop-blur-lg p-4 animate-in fade-in duration-300">
            <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 border border-zinc-200 dark:border-zinc-800">
                <div className="p-8">
                    <div className="h-16 w-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-6">
                        <RefreshCw className="h-8 w-8" />
                    </div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 text-center">Copy Fee History</h2>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm text-center">
                        Select the academic year you want to copy extracurricular fee rates FROM, into <strong>{targetYear}</strong>. Only amounts you can edit are copied.
                    </p>

                    <div className="mt-6">
                        <label htmlFor="ec-copy-from" className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                            Source Year
                        </label>
                        <select
                            id="ec-copy-from"
                            value={copyFromYear}
                            onChange={(e) => setCopyFromYear(e.target.value)}
                            className="w-full px-4 py-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-primary transition-colors text-sm"
                        >
                            <option value="" disabled>
                                Select Source Year
                            </option>
                            {years
                                .filter((y) => y !== targetYear)
                                .map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                        </select>
                    </div>
                    <label className="mt-4 flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                        <input type="checkbox" className="mt-0.5" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                        <span>
                            Replace amounts already set in {targetYear}
                            <span className="block text-xs text-zinc-400">Off: amounts already in {targetYear} are kept and only missing ones are added.</span>
                        </span>
                    </label>
                </div>
                <div className="p-6 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 flex gap-3">
                    <button
                        onClick={onClose}
                        className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={run}
                        disabled={busy || !copyFromYear}
                        className="flex-1 h-12 font-bold text-white bg-primary rounded-2xl hover:bg-primary/90 transition-all active:scale-95 shadow-lg shadow-primary/20 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Copy Rates"}
                    </button>
                </div>
            </div>
        </div>
    );
}
