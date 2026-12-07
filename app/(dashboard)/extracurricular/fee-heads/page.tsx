"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Banknote, CheckCircle, CircleDot, Loader2, Plus, RefreshCw, Repeat, RotateCcw, Save, Search, ShieldAlert, Trash2 } from "lucide-react";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { ecFeesService } from "@/lib/ec-fees.service";
import {
    EC_FREQUENCY_LABEL,
    EC_MONTHS,
    ecErrMsg,
    ecMonthShort,
    type EcCollectionDays,
    type EcFeeFrequency,
    type EcFeeHead,
    type EcFeeHeadState,
} from "@/lib/ec-fees.types";
import { EC_TILES, useExtracurricularAccess } from "@/hooks/use-extracurricular-access";
import { parseList, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { EcPageFallback } from "@/features/extracurricular/ui";

/**
 * TAFSD-605 / TAFSD-693: Extracurricular Fees → Fee Types, laid out like School
 * Setup → Fee Types (/fee-types): an editable table saved with one Save Changes,
 * an Add modal and a Delete modal. What EC adds: a server-side search and
 * multi-select filters (webapp rules 1 and 2), Active / Inactive, and a
 * collection day that may differ by month (blank = the 1st, TAFSD-687).
 * A head's amounts are set per class on Class Fee Schedule.
 */

const FREQUENCIES: EcFeeFrequency[] = ["MONTHLY", "ONE_TIME"];
const STATES: EcFeeHeadState[] = ["ACTIVE", "INACTIVE"];
const STATE_LABEL: Record<EcFeeHeadState, string> = { ACTIVE: "Active", INACTIVE: "Inactive" };
const SCHOOL_ORDER = EC_MONTHS.map((m) => m.num);

const cellInput =
    "w-full px-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-lg text-sm outline-none transition-colors disabled:opacity-60 disabled:cursor-not-allowed";
const modalInput =
    "w-full px-4 py-2 bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 focus:border-primary focus:ring-1 focus:ring-primary rounded-xl text-sm outline-none transition-all";

/** One head as the table edits it. Days are strings while typed; blank = the 1st. */
interface Draft {
    name: string;
    frequency: EcFeeFrequency;
    months: number[];
    days: Record<string, string>;
    sort_order: string;
    is_active: boolean;
}

const inSchoolOrder = (months: number[]) => SCHOOL_ORDER.filter((m) => months.includes(m));

const toDraft = (h: EcFeeHead): Draft => ({
    name: h.name,
    frequency: h.frequency,
    months: inSchoolOrder(h.months),
    days: Object.fromEntries(
        h.months.filter((m) => h.collection_days?.[String(m)]).map((m) => [String(m), String(h.collection_days[String(m)])]),
    ),
    sort_order: String(h.sort_order),
    is_active: h.is_active,
});

const emptyDraft = (): Draft => ({ name: "", frequency: "MONTHLY", months: [...SCHOOL_ORDER], days: {}, sort_order: "0", is_active: true });

/** The collection days the API takes: only chosen months with a day typed. */
const collectionDaysOf = (d: Draft): EcCollectionDays =>
    Object.fromEntries(d.months.filter((m) => /^\d+$/.test(d.days[String(m)] ?? "")).map((m) => [String(m), Number(d.days[String(m)])]));

const sameDraft = (a: Draft, b: Draft) =>
    a.name.trim() === b.name.trim() &&
    a.frequency === b.frequency &&
    inSchoolOrder(a.months).join() === inSchoolOrder(b.months).join() &&
    JSON.stringify(collectionDaysOf(a)) === JSON.stringify(collectionDaysOf(b)) &&
    a.sort_order.trim() === b.sort_order.trim() &&
    a.is_active === b.is_active;

/** The one day every chosen month shares, "" when blank everywhere or they differ. */
const sharedDay = (d: Draft) => {
    const values = [...new Set(d.months.map((m) => d.days[String(m)] ?? ""))];
    return values.length === 1 ? values[0] : "";
};
const daysDiffer = (d: Draft) => new Set(d.months.map((m) => d.days[String(m)] ?? "")).size > 1;

const digits = (raw: string) => raw.replace(/\D/g, "").slice(0, 2);

const withMonths = (d: Draft, months: number[]): Draft => {
    const shared = d.frequency === "MONTHLY" ? sharedDay(d) : "";
    const days: Record<string, string> = {};
    for (const m of months) {
        const v = d.days[String(m)] ?? shared;
        if (v) days[String(m)] = v;
    }
    return { ...d, months: inSchoolOrder(months), days };
};

const withSharedDay = (d: Draft, raw: string): Draft => {
    const v = digits(raw);
    return { ...d, days: v ? Object.fromEntries(d.months.map((m) => [String(m), v])) : {} };
};

const withFrequency = (d: Draft, frequency: EcFeeFrequency): Draft =>
    withMonths({ ...d, frequency }, frequency === "ONE_TIME" ? d.months.slice(0, 1) : d.months);

/** What is wrong with a draft, or null. `label` names the row in the message. */
function problemWith(d: Draft, label: string): string | null {
    const order = Number(d.sort_order);
    if (d.name.trim().length < 2) return `${label}: give it a description.`;
    if (d.months.length === 0) return `${label}: at least one month is required.`;
    if (d.frequency === "ONE_TIME" && d.months.length !== 1) return `${label}: a one-time fee falls in exactly one month.`;
    if (d.sort_order.trim() === "" || !Number.isInteger(order) || order < 0) return `${label}: priority must be a whole number, 0 or more.`;
    for (const m of d.months) {
        const v = d.days[String(m)];
        if (v && (Number(v) < 1 || Number(v) > 31)) return `${label}: invalid day for ${ecMonthShort(m)}. Use 1-31.`;
    }
    return null;
}

export default function EcFeeTypesPage() {
    return (
        <Suspense fallback={<EcPageFallback />}>
            <EcFeeTypesInner />
        </Suspense>
    );
}

function EcFeeTypesInner() {
    const access = useExtracurricularAccess(EC_TILES.feeHeads);
    const canEdit = access.can("edit");
    const params = useSearchParams();

    const [search, setSearch] = useState(params.get("q") ?? "");
    const [frequencies, setFrequencies] = useState<EcFeeFrequency[]>(parseList(params.get("frequency"), FREQUENCIES));
    const [states, setStates] = useState<EcFeeHeadState[]>(parseList(params.get("status"), STATES));
    const q = useDebounced(search);
    useUrlSync({ q: q.trim(), frequency: frequencies, status: states });

    const [rows, setRows] = useState<EcFeeHead[] | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    // Edits by head id, kept across searches and filters until saved.
    const [drafts, setDrafts] = useState<Record<number, { base: EcFeeHead; draft: Draft }>>({});
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newFeeType, setNewFeeType] = useState<Draft>(emptyDraft);
    const [isAdding, setIsAdding] = useState(false);
    const [deleting, setDeleting] = useState<EcFeeHead | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const reqId = useRef(0);

    const load = useCallback(async () => {
        const id = ++reqId.current;
        setIsLoading(true);
        try {
            const data = await ecFeesService.listFeeHeads({ q, frequencies, states });
            if (id === reqId.current) setRows(data);
        } catch (err) {
            if (id === reqId.current) setError(ecErrMsg(err, "Failed to load data. Please try again."));
        } finally {
            if (id === reqId.current) setIsLoading(false);
        }
    }, [q, frequencies, states]);

    useEffect(() => {
        void load();
    }, [load]);

    const changed = Object.values(drafts).filter((d) => !sameDraft(d.draft, toDraft(d.base)));
    const hasChanges = changed.length > 0;
    const filtersActive = !!search.trim() || frequencies.length > 0 || states.length > 0;
    const typing = search.trim() !== q.trim();

    const edit = (head: EcFeeHead, change: (d: Draft) => Draft) => {
        setDrafts((prev) => {
            const entry = prev[head.id] ?? { base: head, draft: toDraft(head) };
            return { ...prev, [head.id]: { base: entry.base, draft: change(entry.draft) } };
        });
        if (successMessage) setSuccessMessage(null);
    };

    const handleSave = async () => {
        if (!canEdit || !hasChanges) return;
        setError(null);
        setSuccessMessage(null);
        for (const { base, draft } of changed) {
            const problem = problemWith(draft, base.name);
            if (problem) {
                setError(problem);
                return;
            }
        }
        setIsSaving(true);
        const failed: string[] = [];
        const saved: number[] = [];
        // One PATCH per head: a head that fails keeps its edits, the rest are saved.
        for (const { base, draft } of changed) {
            try {
                await ecFeesService.updateFeeHead(base.id, {
                    name: draft.name.trim(),
                    frequency: draft.frequency,
                    months: draft.months,
                    collection_days: collectionDaysOf(draft),
                    sort_order: Number(draft.sort_order),
                    is_active: draft.is_active,
                });
                saved.push(base.id);
            } catch (err) {
                failed.push(`${base.name}: ${ecErrMsg(err, "couldn't be saved")}`);
            }
        }
        setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !saved.includes(Number(id)))));
        if (saved.length) setSuccessMessage(`Successfully updated ${saved.length} record${saved.length === 1 ? "" : "s"}.`);
        if (failed.length) setError(failed.join("; "));
        setIsSaving(false);
        await load();
    };

    const handleAddFeeType = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!access.can("create")) return;
        setError(null);
        setSuccessMessage(null);
        const problem = problemWith(newFeeType, "New fee type");
        if (problem) {
            setError(problem);
            return;
        }
        setIsAdding(true);
        try {
            await ecFeesService.createFeeHead({
                name: newFeeType.name.trim(),
                frequency: newFeeType.frequency,
                months: newFeeType.months,
                collection_days: collectionDaysOf(newFeeType),
                sort_order: Number(newFeeType.sort_order),
            });
            setSuccessMessage("Fee type added successfully.");
            setIsAddModalOpen(false);
            setNewFeeType(emptyDraft());
            await load();
        } catch (err) {
            setError(ecErrMsg(err, "Failed to add fee type."));
        } finally {
            setIsAdding(false);
        }
    };

    const handleDelete = async () => {
        if (!deleting || !access.can("delete")) return;
        setIsDeleting(true);
        setError(null);
        setSuccessMessage(null);
        try {
            await ecFeesService.deleteFeeHead(deleting.id);
            setSuccessMessage("Fee type deleted successfully.");
            setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => Number(id) !== deleting.id)));
            setDeleting(null);
            await load();
        } catch (err) {
            setError(ecErrMsg(err, "Failed to delete fee type. It might be in use."));
            setDeleting(null);
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div className="space-y-6 relative">
            <div className="flex items-center gap-3 px-4 py-3 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-2xl text-indigo-700 dark:text-indigo-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <p className="text-[11px] font-bold">
                    Setup zone — extracurricular fee types are referenced by the EC class fee schedule and student overrides, and billed on their own vouchers. A type charged to any student can&apos;t be deleted; set it Inactive instead.
                </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <Link href="/extracurricular" className="text-[10px] font-black uppercase tracking-[0.2em] text-primary hover:underline">
                        Extracurricular Fees
                    </Link>
                    <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 mt-1">EC Fee Types</h1>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1">Manage the specific types and frequencies of extracurricular fees.</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {access.can("create") && (
                        <button
                            onClick={() => setIsAddModalOpen(true)}
                            className="inline-flex items-center justify-center px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg shadow-sm transition-all active:scale-95"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Add Fee Type
                        </button>
                    )}
                    <button
                        onClick={() => void load()}
                        disabled={isLoading || isSaving}
                        className="inline-flex items-center justify-center px-4 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-sm font-medium rounded-lg shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
                        Refresh
                    </button>
                    {canEdit && (
                        <button
                            onClick={handleSave}
                            disabled={isLoading || isSaving || !hasChanges}
                            className="inline-flex items-center justify-center px-4 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg shadow-sm shadow-primary/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isSaving ? (
                                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                            ) : (
                                <><Save className="h-4 w-4 mr-2" /> Save Changes{hasChanges ? ` (${changed.length})` : ""}</>
                            )}
                        </button>
                    )}
                </div>
            </div>

            {/* Search and filters (webapp rules 1 and 2): server-side, multi-select, empty = all. */}
            <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
                <div className="flex-1">
                    <label htmlFor="ec-fee-type-search" className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1">
                        Search
                    </label>
                    <div className="relative mt-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                        <input
                            id="ec-fee-type-search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Part of a fee type's description"
                            className="w-full pl-9 pr-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-lg text-sm outline-none transition-colors"
                        />
                    </div>
                </div>
                <div className="w-full lg:w-56">
                    <FilterDropdown<EcFeeFrequency>
                        label="Frequency"
                        icon={Repeat}
                        value={frequencies}
                        options={FREQUENCIES.map((f) => ({ id: f, label: EC_FREQUENCY_LABEL[f] }))}
                        placeholder="Monthly and one-time"
                        onToggle={(id) => setFrequencies((prev) => toggleId(prev, id))}
                        onClear={() => setFrequencies([])}
                        onSetValue={setFrequencies}
                    />
                </div>
                <div className="w-full lg:w-56">
                    <FilterDropdown<EcFeeHeadState>
                        label="Status"
                        icon={CircleDot}
                        value={states}
                        options={STATES.map((s) => ({ id: s, label: STATE_LABEL[s] }))}
                        placeholder="Active and inactive"
                        onToggle={(id) => setStates((prev) => toggleId(prev, id))}
                        onClear={() => setStates([])}
                        onSetValue={setStates}
                    />
                </div>
                {filtersActive && (
                    <button
                        type="button"
                        onClick={() => {
                            setSearch("");
                            setFrequencies([]);
                            setStates([]);
                        }}
                        className="h-10 px-3 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1"
                    >
                        <RotateCcw className="h-4 w-4" /> Clear filters
                    </button>
                )}
            </div>

            {error && (
                <div className="flex items-start gap-3 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                    <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                    <div>
                        <p className="font-semibold">Error</p>
                        <p className="text-red-700 mt-0.5">{error}</p>
                    </div>
                </div>
            )}

            {successMessage && (
                <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm animate-in fade-in duration-300">
                    <CheckCircle className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <div>
                        <p className="font-semibold">Success</p>
                        <p className="text-emerald-700 mt-0.5">{successMessage}</p>
                    </div>
                </div>
            )}

            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden">
                {isLoading && !rows ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                        <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                            <Loader2 className="text-primary h-6 w-6 animate-spin" />
                        </div>
                        <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Loading data...</h3>
                    </div>
                ) : !rows || rows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                        <div className="h-12 w-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
                            <Banknote className="text-zinc-400 h-6 w-6" />
                        </div>
                        <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {typing || isLoading ? "Searching…" : "No data found"}
                        </h3>
                        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                            {typing || isLoading
                                ? "Still typing or loading."
                                : filtersActive
                                  ? "No fee type matches these filters."
                                  : "There are no extracurricular fee types yet."}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className={`w-full text-sm text-left whitespace-nowrap ${isLoading ? "opacity-60" : ""}`}>
                            <thead className="text-xs text-zinc-500 dark:text-zinc-400 uppercase bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                                <tr>
                                    <th className="px-6 py-4 font-semibold w-24">ID</th>
                                    <th className="px-6 py-4 font-semibold">Description</th>
                                    <th className="px-6 py-4 font-semibold w-24">Priority</th>
                                    <th className="px-6 py-4 font-semibold w-64">Breakup (Months)</th>
                                    <th className="px-6 py-4 font-semibold w-72">Collection Day (1-31)</th>
                                    <th className="px-6 py-4 font-semibold w-48">Frequency</th>
                                    <th className="px-6 py-4 font-semibold w-36">Status</th>
                                    <th className="px-6 py-4 font-semibold w-24 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((head) => {
                                    const entry = drafts[head.id];
                                    const item = entry?.draft ?? toDraft(head);
                                    const dirty = !!entry && !sameDraft(entry.draft, toDraft(entry.base));
                                    return (
                                        <tr
                                            key={head.id}
                                            className={`border-b border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors ${dirty ? "bg-amber-50/40 dark:bg-amber-950/10" : ""}`}
                                        >
                                            <td className="px-6 py-3 font-medium text-zinc-500 dark:text-zinc-400">
                                                {head.id}
                                                {dirty && <span className="block text-[10px] font-bold text-amber-600 normal-case">Unsaved</span>}
                                            </td>
                                            <td className="px-6 py-3">
                                                <input
                                                    type="text"
                                                    value={item.name}
                                                    disabled={!canEdit}
                                                    maxLength={100}
                                                    aria-label={`Description of fee type ${head.id}`}
                                                    onChange={(e) => edit(head, (d) => ({ ...d, name: e.target.value }))}
                                                    className={cellInput}
                                                    placeholder="Enter fee description..."
                                                />
                                            </td>
                                            <td className="px-6 py-3">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={item.sort_order}
                                                    disabled={!canEdit}
                                                    aria-label={`Priority order of ${head.name}`}
                                                    title="Priority Order (lower is listed first)"
                                                    onChange={(e) => edit(head, (d) => ({ ...d, sort_order: e.target.value }))}
                                                    className={`${cellInput} w-20`}
                                                />
                                            </td>
                                            <td className="px-6 py-3">
                                                {item.frequency === "ONE_TIME" ? (
                                                    <select
                                                        value={item.months[0] ?? ""}
                                                        disabled={!canEdit}
                                                        title="Breakup Month"
                                                        aria-label={`Month ${head.name} is charged in`}
                                                        onChange={(e) => edit(head, (d) => withMonths(d, e.target.value ? [Number(e.target.value)] : []))}
                                                        className={cellInput}
                                                    >
                                                        <option value="">Select Month...</option>
                                                        {EC_MONTHS.map((m) => (
                                                            <option key={m.num} value={m.num}>{m.long}</option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <div className="flex flex-wrap gap-1 max-w-[240px]">
                                                        {EC_MONTHS.map((m) => {
                                                            const isSelected = item.months.includes(m.num);
                                                            return (
                                                                <button
                                                                    key={m.num}
                                                                    type="button"
                                                                    disabled={!canEdit}
                                                                    aria-pressed={isSelected}
                                                                    onClick={() =>
                                                                        edit(head, (d) =>
                                                                            withMonths(d, isSelected ? d.months.filter((x) => x !== m.num) : [...d.months, m.num]),
                                                                        )
                                                                    }
                                                                    className={`px-2 py-1 text-[10px] font-medium rounded transition-colors disabled:cursor-not-allowed ${
                                                                        isSelected ? "bg-zinc-800 text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200"
                                                                    }`}
                                                                    title={m.long}
                                                                >
                                                                    {m.short}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-6 py-3">
                                                <CollectionDayCell draft={item} disabled={!canEdit} label={head.name} onChange={(next) => edit(head, () => next)} />
                                            </td>
                                            <td className="px-6 py-3">
                                                <select
                                                    value={item.frequency}
                                                    disabled={!canEdit}
                                                    title="Frequency"
                                                    aria-label={`Frequency of ${head.name}`}
                                                    onChange={(e) => edit(head, (d) => withFrequency(d, e.target.value as EcFeeFrequency))}
                                                    className={cellInput}
                                                >
                                                    <option value="MONTHLY">Monthly</option>
                                                    <option value="ONE_TIME">One Time</option>
                                                </select>
                                            </td>
                                            <td className="px-6 py-3">
                                                <select
                                                    value={item.is_active ? "ACTIVE" : "INACTIVE"}
                                                    disabled={!canEdit}
                                                    title="An inactive fee type can't be charged to students"
                                                    aria-label={`Status of ${head.name}`}
                                                    onChange={(e) => edit(head, (d) => ({ ...d, is_active: e.target.value === "ACTIVE" }))}
                                                    className={`${cellInput} ${item.is_active ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500"}`}
                                                >
                                                    <option value="ACTIVE">Active</option>
                                                    <option value="INACTIVE">Inactive</option>
                                                </select>
                                            </td>
                                            <td className="px-6 py-3 text-right">
                                                {access.can("delete") && (
                                                    <button
                                                        onClick={() => setDeleting(head)}
                                                        className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-90"
                                                        title="Delete Fee Type"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Add Fee Type Modal */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-zinc-950 rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 duration-300">
                        <form onSubmit={handleAddFeeType}>
                            <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/50">
                                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Add New Fee Type</h2>
                                <button type="button" onClick={() => setIsAddModalOpen(false)} className="text-zinc-400 hover:text-zinc-600 dark:text-zinc-400 p-1">
                                    <span className="sr-only">Close</span>
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                </button>
                            </div>

                            <div className="p-6 space-y-4">
                                <div>
                                    <label htmlFor="ec-new-desc" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Description</label>
                                    <input
                                        id="ec-new-desc"
                                        type="text"
                                        required
                                        maxLength={100}
                                        value={newFeeType.name}
                                        onChange={(e) => setNewFeeType({ ...newFeeType, name: e.target.value })}
                                        className={modalInput}
                                        placeholder="e.g. Scouts Registration"
                                    />
                                </div>
                                <div>
                                    <label htmlFor="ec-new-freq" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Frequency</label>
                                    <select
                                        id="ec-new-freq"
                                        value={newFeeType.frequency}
                                        onChange={(e) => {
                                            const f = e.target.value as EcFeeFrequency;
                                            setNewFeeType(withMonths({ ...newFeeType, frequency: f }, f === "MONTHLY" ? SCHOOL_ORDER : [8]));
                                        }}
                                        className={modalInput}
                                    >
                                        <option value="MONTHLY">Monthly</option>
                                        <option value="ONE_TIME">One Time</option>
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="ec-new-order" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Priority Order</label>
                                    <input
                                        id="ec-new-order"
                                        type="number"
                                        min={0}
                                        step={1}
                                        required
                                        value={newFeeType.sort_order}
                                        onChange={(e) => setNewFeeType({ ...newFeeType, sort_order: e.target.value })}
                                        className={modalInput}
                                        placeholder="Order (e.g. 1, 2, 3)"
                                    />
                                </div>
                                <div className="pt-2">
                                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Breakup (Applicable Months)</label>
                                    {newFeeType.frequency === "ONE_TIME" ? (
                                        <select
                                            value={newFeeType.months[0] ?? ""}
                                            aria-label="Month it is charged in"
                                            onChange={(e) => setNewFeeType(withMonths(newFeeType, e.target.value ? [Number(e.target.value)] : []))}
                                            className={modalInput}
                                        >
                                            <option value="">Select Month</option>
                                            {EC_MONTHS.map((m) => (
                                                <option key={m.num} value={m.num}>{m.long}</option>
                                            ))}
                                        </select>
                                    ) : (
                                        <div className="flex flex-wrap gap-2 pt-1 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-900/50">
                                            {EC_MONTHS.map((m) => {
                                                const isSelected = newFeeType.months.includes(m.num);
                                                return (
                                                    <button
                                                        key={m.num}
                                                        type="button"
                                                        aria-pressed={isSelected}
                                                        onClick={() =>
                                                            setNewFeeType(
                                                                withMonths(newFeeType, isSelected ? newFeeType.months.filter((x) => x !== m.num) : [...newFeeType.months, m.num]),
                                                            )
                                                        }
                                                        className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors border select-none ${
                                                            isSelected
                                                                ? "bg-zinc-800 border-zinc-800 text-white"
                                                                : "bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                                                        }`}
                                                    >
                                                        {m.long}
                                                    </button>
                                                );
                                            })}
                                            <div className="w-full flex gap-3 pt-2 mt-1 border-t border-zinc-200 dark:border-zinc-800">
                                                <button type="button" onClick={() => setNewFeeType(withMonths(newFeeType, SCHOOL_ORDER))} className="text-xs text-primary hover:text-primary/80 font-medium">
                                                    Select All
                                                </button>
                                                <button type="button" onClick={() => setNewFeeType({ ...newFeeType, months: [], days: {} })} className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 font-medium">
                                                    Clear All
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="pt-2">
                                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">Collection Day (day of the month, 1-31)</label>
                                    <div className="space-y-2 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 bg-zinc-50 dark:bg-zinc-900/50">
                                        {newFeeType.months.length === 0 ? (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Select month(s) first.</p>
                                        ) : (
                                            <CollectionDayCell draft={newFeeType} disabled={false} label="the new fee type" onChange={setNewFeeType} />
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="px-6 py-4 border-t border-zinc-100 flex justify-end gap-3 bg-zinc-50 dark:bg-zinc-900/50">
                                <button type="button" onClick={() => setIsAddModalOpen(false)} className="px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 transition-colors">
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isAdding}
                                    className="inline-flex items-center justify-center px-6 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-xl shadow-sm shadow-primary/20 transition-all active:scale-95 disabled:opacity-50"
                                >
                                    {isAdding ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Adding...</> : "Add Fee Type"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleting && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 text-sm">
                    <div className="bg-white dark:bg-zinc-950 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="p-6 text-center">
                            <div className="h-14 w-14 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
                                <Trash2 className="h-7 w-7" />
                            </div>
                            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Delete {deleting.name}?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2">
                                {deleting.charges_count > 0
                                    ? `It is charged to ${deleting.charges_count.toLocaleString()} student month(s), so it can't be deleted. Set it Inactive instead: it stays on those records but can't be charged again.`
                                    : `This action cannot be undone. Its ${deleting.schedule_rows_count.toLocaleString()} class fee schedule amount(s) will be removed. No student is charged for it.`}
                            </p>
                        </div>
                        <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 flex gap-3">
                            <button
                                onClick={() => setDeleting(null)}
                                className="flex-1 py-2.5 font-medium text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all"
                            >
                                Cancel
                            </button>
                            {deleting.charges_count === 0 && (
                                <button
                                    onClick={handleDelete}
                                    disabled={isDeleting}
                                    className="flex-1 py-2.5 font-medium text-white bg-rose-600 rounded-xl hover:bg-rose-700 transition-all active:scale-95 shadow-sm shadow-rose-200 disabled:opacity-50"
                                >
                                    {isDeleting ? "Deleting..." : "Delete"}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * Collection day, as Fee Types has it: one shared day for a monthly fee, the
 * month's day for a one-time fee. EC also lets a monthly fee differ by month;
 * "Set per month" opens a day for each. Blank is the 1st.
 */
function CollectionDayCell({ draft, disabled, label, onChange }: { draft: Draft; disabled: boolean; label: string; onChange: (d: Draft) => void }) {
    const [perMonth, setPerMonth] = useState(false);
    if (draft.months.length === 0) return <span className="text-xs text-zinc-400">Select month(s) first</span>;

    if (draft.frequency === "ONE_TIME") {
        const m = draft.months[0];
        return (
            <div className="flex items-center gap-2">
                <input
                    type="number"
                    min={1}
                    max={31}
                    value={draft.days[String(m)] ?? ""}
                    disabled={disabled}
                    aria-label={`Collection day in ${ecMonthShort(m)} for ${label}`}
                    title={`Collection Day ${ecMonthShort(m)}`}
                    placeholder="DD"
                    onChange={(e) => {
                        const v = digits(e.target.value);
                        onChange({ ...draft, days: v ? { [String(m)]: v } : {} });
                    }}
                    className={cellInput}
                />
                <span className="text-[11px] text-zinc-400 shrink-0">day</span>
            </div>
        );
    }

    if (perMonth || daysDiffer(draft)) {
        return (
            <div className="min-w-[240px] space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5">
                    {draft.months.map((m) => (
                        <label key={m} className="block">
                            <span className="block text-[9px] font-black uppercase tracking-widest text-zinc-400">{ecMonthShort(m)} (day)</span>
                            <input
                                type="number"
                                min={1}
                                max={31}
                                value={draft.days[String(m)] ?? ""}
                                disabled={disabled}
                                placeholder="1"
                                onChange={(e) => {
                                    const v = digits(e.target.value);
                                    const days = { ...draft.days };
                                    if (v) days[String(m)] = v;
                                    else delete days[String(m)];
                                    onChange({ ...draft, days });
                                }}
                                className="w-full px-2 py-1 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-primary rounded-md text-xs outline-none disabled:opacity-60"
                            />
                        </label>
                    ))}
                </div>
                {!disabled && (
                    <button
                        type="button"
                        className="text-[11px] font-medium text-primary hover:underline"
                        onClick={() => {
                            setPerMonth(false);
                            onChange(withSharedDay(draft, draft.days[String(draft.months[0])] ?? ""));
                        }}
                    >
                        Use one day for all months
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-2 min-w-[240px]">
            <div className="flex items-center gap-2">
                <input
                    type="number"
                    min={1}
                    max={31}
                    value={sharedDay(draft)}
                    disabled={disabled}
                    aria-label={`Collection day for ${label}, every month`}
                    title="Shared Collection Day"
                    placeholder="DD"
                    onChange={(e) => onChange(withSharedDay(draft, e.target.value))}
                    className={cellInput}
                />
                <span className="text-[11px] text-zinc-400 shrink-0">day</span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Applied to all selected months; blank is the 1st.
                {!disabled && draft.months.length > 1 && (
                    <>
                        {" "}
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setPerMonth(true)}>
                            Set per month
                        </button>
                    </>
                )}
            </p>
        </div>
    );
}
