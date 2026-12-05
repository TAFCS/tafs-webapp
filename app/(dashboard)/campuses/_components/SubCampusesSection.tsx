"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, Hash, Layers, Loader2, MapPin, Pencil, Phone, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import {
    campusesService,
    describeGrSeries,
    formatGrPrefix,
    formatUan,
    GR_PREFIX_MAX,
    GR_PREFIX_PATTERN,
    UAN_PATTERN,
    type Campus,
    type SubCampus,
} from "@/lib/campuses.service";

/**
 * TAFSD-672: the parts of a campus (Johar's Campus 2/3/4, TAFSAL). Students stay on the
 * campus; a sub-campus reaches them only through the classes it covers, and a class can
 * belong to one sub-campus of a campus at most. Address, UAN and G.R. prefix are
 * overrides: left blank, the campus's value applies.
 */

interface Draft {
    code: string;
    name: string;
    address: string;
    uan_number: string;
    gr_prefix: string;
    is_active: boolean;
    class_ids: number[];
}

const EMPTY_DRAFT: Draft = { code: "", name: "", address: "", uan_number: "", gr_prefix: "", is_active: true, class_ids: [] };

const draftFrom = (s: SubCampus): Draft => ({
    code: s.code,
    name: s.name,
    address: s.address ?? "",
    uan_number: s.uan_number ?? "",
    gr_prefix: s.gr_prefix ?? "",
    is_active: s.is_active,
    class_ids: [...s.class_ids],
});

function errorText(err: unknown, fallback: string): string {
    const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
    if (Array.isArray(msg)) return msg.join("; ");
    return msg || fallback;
}

/** What is wrong with a draft before it is sent, or null. */
function draftProblem(d: Draft): string | null {
    if (!d.code.trim()) return "A sub-campus needs a code.";
    if (d.code.trim().length > 10) return "The code can be 10 characters at most.";
    if (!d.name.trim()) return "A sub-campus needs a name.";
    if (d.uan_number && !UAN_PATTERN.test(d.uan_number)) return "The UAN must be written as 111-XXX-XXX (nine digits), or left blank to inherit.";
    if (d.gr_prefix && !GR_PREFIX_PATTERN.test(d.gr_prefix)) return "The G.R. prefix must be letters/digits in parts joined by hyphens, ending with a hyphen (e.g. K-2-), or left blank to inherit.";
    return null;
}

const inputCls = "w-full h-10 px-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400";
const labelCls = "text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1";

export function SubCampusesSection({
    campus,
    canEdit,
    onMessage,
}: {
    /** The campus as last saved: what a blank override inherits. */
    campus: Campus;
    canEdit: boolean;
    onMessage: (text: string) => void;
}) {
    const [items, setItems] = useState<SubCampus[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [adding, setAdding] = useState(false);
    const [addDraft, setAddDraft] = useState<Draft>(EMPTY_DRAFT);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const [confirmDelete, setConfirmDelete] = useState<SubCampus | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const offered = useMemo(() => campus.offered_classes ?? [], [campus.offered_classes]);
    // Removing a class from the campus also drops it from its sub-campus: reload then.
    const offeredKey = offered.map((c) => c.id).join(",");

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            setItems(await campusesService.listSubCampuses(campus.id));
        } catch (err) {
            setLoadError(errorText(err, "Could not load sub-campuses."));
        } finally {
            setLoading(false);
        }
    }, [campus.id]);

    useEffect(() => {
        setAdding(false);
        setEditingId(null);
        setFormError(null);
        load();
    }, [load, offeredKey]);

    // The campus's series in words. While gr_prefix is null the legacy rules apply,
    // and A-Level students there are numbered A-… whatever the campus.
    const campusSeriesText = campus.gr_prefix
        ? `${campus.gr_prefix}…`
        : campus.legacy_gr_prefix === undefined
            ? "legacy"
            : `${describeGrSeries(campus.legacy_gr_prefix)}, A-Level A-… (legacy)`;
    const inherit = {
        address: campus.address?.trim() ? `Inherits: ${campus.address.trim()}` : "Inherits the campus address (none set)",
        uan: campus.uan_number ? `Inherits: ${campus.uan_number}` : "Inherits the campus UAN (none set)",
        gr: campus.gr_prefix
            ? `Inherits: ${campus.gr_prefix}`
            : `Inherits: ${campus.legacy_gr_prefix === undefined ? "the campus series" : `${describeGrSeries(campus.legacy_gr_prefix)} (legacy)`}`,
    };

    /** Which sub-campus holds each class, so a class is never offered to two. */
    const holderOf = useMemo(() => {
        const m = new Map<number, SubCampus>();
        for (const s of items) for (const id of s.class_ids) m.set(id, s);
        return m;
    }, [items]);

    const className = (id: number) => {
        const c = offered.find((o) => o.id === id);
        return c ? c.description : `Class #${id}`;
    };

    const startAdd = () => {
        setEditingId(null);
        setAddDraft(EMPTY_DRAFT);
        setFormError(null);
        setAdding(true);
    };

    const startEdit = (s: SubCampus) => {
        setAdding(false);
        setEditDraft(draftFrom(s));
        setFormError(null);
        setEditingId(s.id);
    };

    const submitAdd = async () => {
        const problem = draftProblem(addDraft);
        if (problem) { setFormError(problem); return; }
        setSaving(true);
        setFormError(null);
        try {
            const created = await campusesService.createSubCampus(campus.id, {
                code: addDraft.code.trim(),
                name: addDraft.name.trim(),
                address: addDraft.address.trim() || undefined,
                uan_number: addDraft.uan_number || undefined,
                gr_prefix: addDraft.gr_prefix || undefined,
                class_ids: addDraft.class_ids,
            });
            setItems((prev) => [...prev, created]);
            setAdding(false);
            onMessage(`Sub-campus ${created.name} added.`);
        } catch (err) {
            setFormError(errorText(err, "Could not add the sub-campus."));
        } finally {
            setSaving(false);
        }
    };

    const submitEdit = async () => {
        if (editingId == null) return;
        const problem = draftProblem(editDraft);
        if (problem) { setFormError(problem); return; }
        setSaving(true);
        setFormError(null);
        try {
            // '' on an override puts it back on the campus's value.
            const updated = await campusesService.updateSubCampus(editingId, {
                code: editDraft.code.trim(),
                name: editDraft.name.trim(),
                address: editDraft.address.trim(),
                uan_number: editDraft.uan_number,
                gr_prefix: editDraft.gr_prefix,
                is_active: editDraft.is_active,
                class_ids: editDraft.class_ids,
            });
            setItems((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            setEditingId(null);
            onMessage(`Sub-campus ${updated.name} saved.`);
        } catch (err) {
            setFormError(errorText(err, "Could not save the sub-campus."));
        } finally {
            setSaving(false);
        }
    };

    const submitDelete = async () => {
        if (!confirmDelete) return;
        setDeleting(true);
        setDeleteError(null);
        try {
            await campusesService.deleteSubCampus(confirmDelete.id);
            setItems((prev) => prev.filter((s) => s.id !== confirmDelete.id));
            if (editingId === confirmDelete.id) setEditingId(null);
            onMessage(`Sub-campus ${confirmDelete.name} deleted.`);
            setConfirmDelete(null);
        } catch (err) {
            setDeleteError(errorText(err, "Could not delete the sub-campus."));
        } finally {
            setDeleting(false);
        }
    };

    const renderForm = (draft: Draft, setDraft: (d: Draft) => void, selfId: number | null, onSubmit: () => void, onCancel: () => void) => (
        <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                    <label className={labelCls}>Code</label>
                    <input
                        value={draft.code}
                        maxLength={10}
                        onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                        className={`${inputCls} font-mono uppercase`}
                        placeholder="e.g. C2"
                    />
                </div>
                <div className="space-y-1.5 col-span-2">
                    <label className={labelCls}>Name</label>
                    <input
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className={inputCls}
                        placeholder="e.g. Campus 2"
                    />
                </div>
            </div>
            <div className="space-y-1.5">
                <label className={labelCls}>Address</label>
                <textarea
                    value={draft.address}
                    rows={2}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                    className={`${inputCls} h-auto py-2 resize-none`}
                    placeholder={inherit.address}
                />
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <label className={labelCls}>UAN</label>
                    <input
                        inputMode="numeric"
                        value={draft.uan_number}
                        maxLength={11}
                        onChange={(e) => setDraft({ ...draft, uan_number: formatUan(e.target.value) })}
                        className={`${inputCls} font-mono ${draft.uan_number && !UAN_PATTERN.test(draft.uan_number) ? "border-rose-300 text-rose-600" : ""}`}
                        placeholder={inherit.uan}
                    />
                </div>
                <div className="space-y-1.5">
                    <label className={labelCls}>Student G.R. prefix</label>
                    <input
                        value={draft.gr_prefix}
                        maxLength={GR_PREFIX_MAX}
                        onChange={(e) => setDraft({ ...draft, gr_prefix: formatGrPrefix(e.target.value) })}
                        className={`${inputCls} font-mono uppercase ${draft.gr_prefix && !GR_PREFIX_PATTERN.test(draft.gr_prefix) ? "border-rose-300 text-rose-600" : ""}`}
                        placeholder={inherit.gr}
                    />
                </div>
            </div>
            <div className="space-y-1.5">
                <label className={labelCls}>Covered classes</label>
                {offered.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 ml-1">This campus offers no classes yet. Add classes above first.</p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {offered.map((c) => {
                            const holder = holderOf.get(c.id);
                            const heldElsewhere = holder && holder.id !== selfId;
                            const on = draft.class_ids.includes(c.id);
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    disabled={!!heldElsewhere}
                                    aria-pressed={on}
                                    title={heldElsewhere ? `${c.description} is covered by ${holder.name}. Remove it there first.` : undefined}
                                    onClick={() =>
                                        setDraft({
                                            ...draft,
                                            class_ids: on ? draft.class_ids.filter((id) => id !== c.id) : [...draft.class_ids, c.id],
                                        })
                                    }
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all disabled:cursor-not-allowed ${
                                        on
                                            ? "border-primary bg-primary/10 text-primary"
                                            : heldElsewhere
                                                ? "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-400"
                                                : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-primary/40"
                                    }`}
                                >
                                    {on && <Check className="h-3 w-3" />}
                                    {c.description}
                                    {heldElsewhere && <span className="font-normal">· {holder.name}</span>}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
            {selfId != null && (
                <label className="flex items-center gap-2 ml-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    <input
                        type="checkbox"
                        checked={draft.is_active}
                        onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
                        className="rounded border-zinc-300 dark:border-zinc-700"
                    />
                    Active
                </label>
            )}
            {formError && (
                <div className="flex items-start gap-2 p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 text-rose-800 dark:text-rose-300 rounded-xl text-xs font-semibold">
                    <AlertCircle className="h-4 w-4 text-rose-500 flex-shrink-0" />
                    <p className="flex-1">{formError}</p>
                </div>
            )}
            <div className="flex justify-end gap-2">
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={saving}
                    className="px-4 h-9 text-xs font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all disabled:opacity-50"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={onSubmit}
                    disabled={saving}
                    className="px-4 h-9 text-xs font-bold text-white bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    {selfId == null ? "Add sub-campus" : "Save"}
                </button>
            </div>
        </div>
    );

    return (
        <section>
            <div className="flex items-center gap-2 mb-1">
                <div className="h-1 w-4 bg-indigo-500 rounded-full" />
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">Sub-campuses</h3>
                {canEdit && !adding && !loading && !loadError && (
                    <button
                        type="button"
                        onClick={startAdd}
                        className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:border-primary hover:text-primary transition-all"
                    >
                        <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-4">
                Students stay on this campus; a sub-campus covers classes. Blank address, UAN or G.R. prefix uses the campus&apos;s.
                Campus G.R. series: <span className="font-mono font-semibold">{campusSeriesText}</span>
            </p>

            {loading ? (
                <div className="space-y-2">
                    {[1, 2].map((i) => (
                        <div key={i} className="h-16 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl animate-pulse" />
                    ))}
                </div>
            ) : loadError ? (
                <div className="flex items-center gap-3 p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 text-rose-800 dark:text-rose-300 rounded-2xl text-xs">
                    <AlertCircle className="h-4 w-4 text-rose-500 flex-shrink-0" />
                    <p className="flex-1">{loadError}</p>
                    <button type="button" onClick={load} className="inline-flex items-center gap-1 font-bold hover:underline">
                        <RefreshCw className="h-3.5 w-3.5" /> Retry
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {items.length === 0 && !adding && (
                        <div className="text-center py-8 bg-zinc-50 dark:bg-zinc-900 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-3xl">
                            <Layers className="h-8 w-8 text-zinc-300 mx-auto mb-2" />
                            <p className="text-zinc-500 dark:text-zinc-400 text-sm">No sub-campuses.</p>
                        </div>
                    )}

                    {items.map((s) =>
                        editingId === s.id ? (
                            <div key={s.id} className="p-4 bg-zinc-50 dark:bg-zinc-900/50 border border-primary/30 rounded-2xl">
                                {renderForm(editDraft, setEditDraft, s.id, submitEdit, () => { setEditingId(null); setFormError(null); })}
                            </div>
                        ) : (
                            <div key={s.id} className={`p-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm ${s.is_active ? "" : "opacity-60"}`}>
                                <div className="flex items-start gap-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-[10px] font-mono font-bold tracking-widest text-primary/70">{s.code}</span>
                                            <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{s.name}</span>
                                            {!s.is_active && (
                                                <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500">Inactive</span>
                                            )}
                                        </div>
                                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                                            <Hash className="h-3 w-3 flex-shrink-0" />
                                            G.R. series: <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">{s.effective.gr_prefix ? `${s.effective.gr_prefix}…` : campusSeriesText}</span>
                                            {!s.gr_prefix && <span className="text-zinc-400">(campus)</span>}
                                        </p>
                                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                                            <MapPin className="h-3 w-3 flex-shrink-0" />
                                            <span className="truncate">{s.effective.address || "No address"}</span>
                                            {!s.address && s.effective.address && <span className="text-zinc-400 shrink-0">(campus)</span>}
                                        </p>
                                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 font-mono">
                                            <Phone className="h-3 w-3 flex-shrink-0" />
                                            {s.effective.uan_number ? `UAN ${s.effective.uan_number}` : "No UAN"}
                                            {!s.uan_number && s.effective.uan_number && <span className="text-zinc-400 font-sans">(campus)</span>}
                                        </p>
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {s.class_ids.length === 0 ? (
                                                <span className="text-[11px] text-zinc-400">Covers no classes yet.</span>
                                            ) : (
                                                s.class_ids.map((id) => (
                                                    <span key={id} className="px-2 py-0.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                                                        {className(id)}
                                                    </span>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                    {canEdit && (
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => startEdit(s)}
                                                disabled={saving}
                                                aria-label={`Edit ${s.name}`}
                                                className="p-2 text-zinc-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-all disabled:opacity-30"
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setDeleteError(null); setConfirmDelete(s); }}
                                                disabled={saving}
                                                aria-label={`Delete ${s.name}`}
                                                className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-all disabled:opacity-30"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ),
                    )}

                    {adding && (
                        <div className="p-4 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900 rounded-2xl">
                            {renderForm(addDraft, setAddDraft, null, submitAdd, () => { setAdding(false); setFormError(null); })}
                        </div>
                    )}
                </div>
            )}

            {/* Portalled: the drawer this sits in animates with a transform, which would trap a fixed overlay. */}
            {confirmDelete && typeof document !== "undefined" && createPortal(
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 text-center border border-zinc-200 dark:border-zinc-800">
                        <div className="p-8">
                            <div className="h-16 w-16 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <Trash2 className="h-8 w-8" />
                            </div>
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Delete Sub-campus?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm leading-relaxed">
                                Delete <span className="font-bold text-zinc-900 dark:text-zinc-100">{confirmDelete.name}</span>? Its classes go back to the campus&apos;s own address, UAN and G.R. series. Students are not moved.
                            </p>
                            {deleteError && (
                                <div className="mt-4 p-4 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5 text-left">
                                    <AlertCircle className="h-4 w-4 text-rose-500 flex-shrink-0 mt-0.5" />
                                    <p className="flex-1">{deleteError}</p>
                                </div>
                            )}
                        </div>
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 flex gap-3">
                            <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                disabled={deleting}
                                className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={submitDelete}
                                disabled={deleting}
                                className="flex-1 h-12 font-bold text-white bg-rose-600 rounded-2xl hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-200 dark:shadow-rose-900/20 disabled:opacity-50 inline-flex items-center justify-center"
                            >
                                {deleting ? <Loader2 className="h-5 w-5 animate-spin" /> : "Delete"}
                            </button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}
        </section>
    );
}
