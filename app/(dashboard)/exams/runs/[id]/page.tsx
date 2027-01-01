"use client";

import { JuniorTabulation } from "@/components/exams/JuniorTabulation";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarDays, CheckCircle2, Copy, Loader2, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import toast from "react-hot-toast";
import { ExamStaffButton } from "@/components/exams/ExamStaffButton";
import { ExamMaximumDialog } from "@/components/exams/ExamMaximumDialog";
import { StatusChip } from "@/components/exams/StatusChip";
import { useExamsAccess } from "@/hooks/use-exams-access";
import {
    examErrMsg,
    examRunsService,
    fmtDate,
    fmtMarks,
    fmtTime,
    type CheckResult,
    type CopyResult,
    type RowChange,
    type RunDetail,
    type RunRow,
} from "@/lib/exam-runs.service";

const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const input = "h-8 rounded-lg border border-zinc-200 bg-white px-2 text-sm disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:disabled:bg-zinc-800";

/**
 * TAFSD-762: one exam for one class. The class's subject tree, with a tick, a
 * paper date and time, and marks on each row. Parts sit in their subject's
 * paper unless given their own date; a campus can have its own dates.
 */
export default function ExamRunPage({ params }: { params: Promise<{ id: string }> }) {
    const { id: idParam } = use(params);
    const id = Number(idParam);
    const router = useRouter();
    const access = useExamsAccess();
    const canManage = access.can("runs.manage");
    const canPublish = access.can("runs.publish");
    const [campusId, setCampusId] = useState<number | null>(null);
    const [detail, setDetail] = useState<RunDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [check, setCheck] = useState<CheckResult | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [copyOpen, setCopyOpen] = useState(false);
    const [renaming, setRenaming] = useState(false);

    const load = useCallback(async (cid: number | null) => {
        setLoading(true);
        try {
            setDetail(await examRunsService.get(id, cid));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't load the exam"));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void load(campusId);
    }, [load, campusId]);

    const save = async (rows: RowChange[]) => {
        setSaving(true);
        try {
            setDetail(await examRunsService.saveRows(id, rows, campusId));
            if (check) setCheck(null);
            return true;
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't save"));
            await load(campusId);
            return false;
        } finally {
            setSaving(false);
        }
    };

    const runCheck = async () => {
        setBusy("check");
        try {
            setCheck(await examRunsService.check(id));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't check the exam"));
        } finally {
            setBusy(null);
        }
    };

    const publish = async () => {
        setBusy("publish");
        try {
            const c = await examRunsService.check(id);
            setCheck(c);
            if (c.blocked.length) return;
            if (c.warnings.length && !confirm(`${c.warnings.length} thing(s) to look at (listed on the page). Publish anyway?`)) return;
            const r = await examRunsService.publish(id);
            setDetail(campusId ? await examRunsService.get(id, campusId) : r);
            toast.success("Published");
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't publish"));
        } finally {
            setBusy(null);
        }
    };

    const unpublish = async () => {
        if (!confirm("Take this exam back to draft?")) return;
        setBusy("publish");
        try {
            await examRunsService.unpublish(id);
            await load(campusId);
            toast.success("Back to draft");
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't unpublish"));
        } finally {
            setBusy(null);
        }
    };

    const remove = async () => {
        if (!detail || !confirm(`Delete "${detail.run.name}" for ${detail.tree.class.description}? Its ticks, marks and dates go with it.`)) return;
        setBusy("delete");
        try {
            await examRunsService.remove(id);
            toast.success("Deleted");
            router.push(`/exams/classes/${detail.tree.id}`);
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't delete"));
            setBusy(null);
        }
    };

    const rename = async (name: string) => {
        setRenaming(false);
        if (!detail || !name.trim() || name.trim() === detail.run.name) return;
        try {
            await examRunsService.update(id, { name: name.trim() });
            await load(campusId);
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't rename"));
        }
    };

    const byId = useMemo(() => new Map((detail?.rows ?? []).map((r) => [r.node_id, r])), [detail]);
    const shownCampus = campusId ?? detail?.campus_id ?? null;
    const campusName = detail?.campuses.find((c) => c.id === shownCampus)?.name;

    if (loading && !detail) {
        return <div className="flex items-center gap-2 p-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
    }
    if (!detail) return <p role="alert">Exam unavailable. <Link href="/exams" className="text-brand">Back to exams</Link></p>;
    const published = detail.run.status === "PUBLISHED";

    return (
        <div className="space-y-5 p-6">

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <div className="flex flex-wrap items-center gap-3">
                        {renaming ? (
                            <input
                                autoFocus
                                defaultValue={detail.run.name}
                                maxLength={150}
                                onBlur={(e) => void rename(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                                    if (e.key === "Escape") setRenaming(false);
                                }}
                                className="h-10 w-96 rounded-xl border border-indigo-300 px-3 text-xl font-black dark:bg-zinc-900"
                            />
                        ) : (
                            <h1
                                className={`text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50 ${canManage ? "cursor-text hover:text-indigo-700" : ""}`}
                                onClick={() => canManage && setRenaming(true)}
                                title={canManage ? "Click to rename" : undefined}
                            >
                                {detail.run.name}
                            </h1>
                        )}
                        <StatusChip status={detail.run.status} />
                        {saving && <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
                    </div>
                    <p className="mt-1 text-sm text-zinc-500">
                        {detail.tree.class.description} · {detail.tree.academic_year}
                        {published && detail.run.published_at && <> · published {new Date(detail.run.published_at).toLocaleDateString("en-GB")}{detail.run.published_by ? ` by ${detail.run.published_by}` : ""}</>}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <ExamStaffButton id={id} label={detail.tree.class.description + " · " + detail.run.name} onSaved={() => void load(campusId)} />
                    {access.entryRole(id) && <Link href={`/exams/runs/${id}/marks`} className={btnGhost}>{access.entryRole(id) === "admin" ? "Review marks" : access.entryRole(id) === "maker" ? "Maker entry" : "Checker marks"}</Link>}
                    {access.isSuperAdmin && <JuniorTabulation id={id} level={detail.tree.class.description} name={detail.run.name} year={detail.tree.academic_year} disabled={saving} />}
                    {access.can("results.view") && <Link href={`/exams/runs/${id}/results`} className={btnGhost}>View results</Link>}
                    <Link href={`/exams/runs/${id}/timetable`} className={btnGhost}>
                        <CalendarDays className="h-4 w-4" /> Timetable
                    </Link>
                    {canManage && (
                        <button onClick={() => setCopyOpen(true)} className={btnGhost}>
                            <Copy className="h-4 w-4" /> Copy to classes
                        </button>
                    )}
                    <button onClick={() => void runCheck()} disabled={busy === "check"} className={btnGhost}>
                        {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Check
                    </button>
                    {canPublish &&
                        (published ? (
                            <button onClick={() => void unpublish()} disabled={busy === "publish"} className={btnGhost}>
                                <Undo2 className="h-4 w-4" /> Back to draft
                            </button>
                        ) : (
                            <button onClick={() => void publish()} disabled={busy === "publish"} className={btnPrimary}>
                                {busy === "publish" && <Loader2 className="h-4 w-4 animate-spin" />} Publish
                            </button>
                        ))}
                    {canManage && !published && (
                        <button onClick={() => void remove()} disabled={busy === "delete"} className={`${btn} text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30`} title="Delete this exam">
                            <Trash2 className="h-4 w-4" />
                        </button>
                    )}
                </div>
            </div>

            {published && canManage && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" /> This exam is published. Changes you make here take effect straight away.
                </div>
            )}

            {check && <CheckPanel check={check} onClose={() => setCheck(null)} />}

            {detail.campuses.length > 1 && (
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-zinc-100 p-1 text-sm font-semibold dark:bg-zinc-800" role="tablist" aria-label="Campus">
                    {(access.partialClass ? detail.campuses : [{ id: null as number | null, name: "All campuses" }, ...detail.campuses]).map((c) => (
                        <button
                            key={c.id ?? "all"}
                            role="tab"
                            aria-selected={shownCampus === c.id}
                            onClick={() => setCampusId(c.id)}
                            className={`rounded-lg px-3 py-1.5 ${shownCampus === c.id ? "bg-white text-indigo-700 shadow-sm dark:bg-zinc-900" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300"}`}
                        >
                            {c.name}
                        </button>
                    ))}
                </div>
            )}
            {shownCampus != null && (
                <p className="text-xs text-zinc-500">
                    Showing {campusName}. {canManage && "Only dates and times can change here."}
                </p>
            )}

            {detail.rows.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
                    {detail.tree.class.description} has no subjects{campusName ? ` at ${campusName}` : ""}. {access.canViewSubjects && <Link href={`/subjects/trees/${detail.tree.id}`} className="font-semibold text-indigo-600 hover:underline">Set them up in Subjects</Link>}
                </div>
            ) : (
                <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-800/50">
                            <tr>
                                <th className="w-10 px-3 py-2" />
                                <th className="px-3 py-2">Subject</th>
                                <th className="px-3 py-2">Date</th>
                                <th className="px-3 py-2">Time</th>
                                <th className="px-3 py-2 text-right">Max marks</th>
                                <th className="px-3 py-2 text-right" title="What a part adds to its subject's total. Blank: its own max marks.">Counts as</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {detail.rows.map((r) => (
                                <RunRowView
                                    key={`${r.node_id}:${campusId ?? "all"}`}
                                    row={r}
                                    paperName={r.effective?.source === "parent" ? byId.get(r.effective.paper_node_id)?.name : undefined}
                                    campusId={shownCampus}
                                    canManage={canManage}
                                    rows={detail.rows}
                                    onSave={save}
                                />
                            ))}
                        </tbody>
                        <tfoot className="bg-zinc-50 dark:bg-zinc-800/50">
                            <tr>
                                <td />
                                <td className="px-3 py-2 text-sm font-bold text-zinc-700 dark:text-zinc-200" colSpan={3}>
                                    {detail.ticked_count} row(s) ticked
                                </td>
                                <td className="px-3 py-2 text-right text-sm font-black text-zinc-900 dark:text-zinc-50" colSpan={2}>
                                    {detail.grand_total != null ? `Total ${fmtMarks(detail.grand_total)}` : ""}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}

            {copyOpen && <CopyDialog detail={detail} onClose={() => setCopyOpen(false)} />}
        </div>
    );
}

function hasValues(rows: RunRow[], nodeId: number): boolean {
    const r = rows.find((x) => x.node_id === nodeId);
    if (!r) return false;
    if (r.max_marks != null || r.counts_as != null || r.own_slot || r.campus_slot) return true;
    return rows.filter((x) => x.parent_id === nodeId && x.ticked).some((x) => hasValues(rows, x.node_id));
}

function RunRowView({
    row,
    paperName,
    campusId,
    canManage,
    rows,
    onSave,
}: {
    row: RunRow;
    paperName?: string;
    campusId: number | null;
    canManage: boolean;
    rows: RunRow[];
    onSave: (rows: RowChange[]) => Promise<boolean>;
}) {
    const mine = campusId == null ? row.own_slot : row.campus_slot;
    const [date, setDate] = useState(mine?.paper_date ?? "");
    const [start, setStart] = useState(mine?.start_time ?? "");
    const [end, setEnd] = useState(mine?.end_time ?? "");
    const [marks, setMarks] = useState(row.max_marks != null ? String(row.max_marks) : "");
    const [countsAs, setCountsAs] = useState(row.counts_as != null ? String(row.counts_as) : "");
    const [editingMaximum, setEditingMaximum] = useState(false);
    const markParts = rows.filter((r) => row.mark_part_ids?.includes(r.node_id));
    const owner = rows.find((r) => r.mark_part_ids?.includes(row.node_id));
    const needsBatch = owner && (owner.marks_editable || owner.partial_marks);
    const [opening, setOpening] = useState(false);
    // Follow the saved values without remounting, so focus stays where the user moved it.
    const savedDate = mine?.paper_date ?? "";
    const savedStart = mine?.start_time ?? "";
    const savedEnd = mine?.end_time ?? "";
    const savedMarks = row.max_marks != null ? String(row.max_marks) : "";
    const savedCountsAs = row.counts_as != null ? String(row.counts_as) : "";
    const [synced, setSynced] = useState(`${savedDate}|${savedStart}|${savedEnd}|${savedMarks}|${savedCountsAs}`);
    const nowSaved = `${savedDate}|${savedStart}|${savedEnd}|${savedMarks}|${savedCountsAs}`;
    if (synced !== nowSaved) {
        setSynced(nowSaved);
        setDate(savedDate);
        setStart(savedStart);
        setEnd(savedEnd);
        setMarks(savedMarks);
        setCountsAs(savedCountsAs);
        if (savedDate) setOpening(false);
    }
    const editDates = canManage && row.ticked;

    const toggle = async () => {
        if (row.ticked && hasValues(rows, row.node_id) && !confirm(`Untick ${row.name}? Its marks and dates${rows.some((x) => x.parent_id === row.node_id) ? ", and its parts'," : ""} are cleared.`)) return;
        await onSave([{ node_id: row.node_id, ticked: !row.ticked }]);
    };

    const saveSlot = async (d: string, s: string, e: string) => {
        if (!d) {
            if (mine) await onSave([{ node_id: row.node_id, slot: { campus_id: campusId, paper_date: null } }]);
            return;
        }
        if (s && e && e <= s) {
            toast.error("The paper must end after it starts.");
            return;
        }
        if (mine && mine.paper_date === d && (mine.start_time ?? "") === s && (mine.end_time ?? "") === e) return;
        await onSave([{ node_id: row.node_id, slot: { campus_id: campusId, paper_date: d, start_time: s || null, end_time: e || null } }]);
    };

    const saveMarks = async () => {
        const v = marks.trim();
        const next = v === "" ? null : Number(v);
        if (next != null && (!Number.isFinite(next) || next <= 0)) {
            toast.error("Marks must be a number above 0.");
            setMarks(row.max_marks != null ? String(row.max_marks) : "");
            return;
        }
        if (next === row.max_marks) return;
        await onSave([{ node_id: row.node_id, max_marks: next }]);
    };

    const saveCountsAs = async () => {
        const v = countsAs.trim();
        const next = v === "" ? null : Number(v);
        if (next != null && (!Number.isFinite(next) || next <= 0)) {
            toast.error("Counts as must be a number above 0, or blank.");
            setCountsAs(savedCountsAs);
            return;
        }
        if (next === row.counts_as) return;
        await onSave([{ node_id: row.node_id, counts_as: next }]);
    };

    // A subject whose parts are scaled: show what each part adds ("P1 50 + P2 50").
    const parts = rows.filter((x) => x.parent_id === row.node_id && x.ticked && x.max_marks != null);
    const scaled = parts.some((x) => x.counts_as != null);
    const breakdown = scaled ? parts.map((x) => `${x.name} ${fmtMarks(x.counts_as ?? x.max_marks!)}`).join(" + ") : "";
    const applyWeights = async () => {
        if (!row.weight_suggestion) return;
        await onSave(row.weight_suggestion.map((s) => ({ node_id: s.node_id, counts_as: s.counts_as })));
    };

    // Where the date comes from when this row has none of its own here.
    const inherited = row.effective?.source === "parent" ? `Same paper as ${paperName ?? "its subject"}` : campusId != null ? "All-campus date" : "";

    return (
        <tr className={row.ticked ? "" : "text-zinc-400"}>
            <td className="px-3 py-2">
                <input
                    type="checkbox"
                    checked={row.ticked}
                    disabled={!canManage || campusId != null}
                    onChange={() => void toggle()}
                    aria-label={`Examine ${row.name}`}
                    className="h-4 w-4 accent-indigo-600"
                />
            </td>
            <td className="px-3 py-2">
                <div style={{ paddingLeft: row.depth * 20 }} className={`flex items-center gap-2 ${row.depth === 0 ? "font-bold text-zinc-900 dark:text-zinc-50" : "text-zinc-700 dark:text-zinc-300"} ${row.ticked ? "" : "!text-zinc-400"}`}>
                    {row.depth > 0 && <span className="text-zinc-300">└</span>}
                    {row.name}
                    {row.grading_kind !== "MARKS" && <span className="rounded bg-zinc-100 px-1.5 text-[10px] font-semibold uppercase text-zinc-500 dark:bg-zinc-800">{row.grading_kind === "GRADES" ? "grade" : "remarks"}</span>}
                    {campusId != null && row.campus_slot && <span className="rounded bg-sky-100 px-1.5 text-[10px] font-bold uppercase text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">campus date</span>}
                </div>
            </td>
            <td className="px-3 py-2">
                {!row.ticked ? null : mine || opening || !row.effective ? (
                    <div className="flex items-center gap-1.5">
                        <input
                            type="date"
                            value={date}
                            disabled={!editDates}
                            autoFocus={opening}
                            onChange={(e) => {
                                setDate(e.target.value);
                                void saveSlot(e.target.value, start, end);
                            }}
                            className={input}
                            aria-label={`Date of ${row.name}`}
                        />
                        {(mine || opening) && editDates && (
                            <button
                                onClick={() => (mine ? void onSave([{ node_id: row.node_id, slot: { campus_id: campusId, paper_date: null } }]) : setOpening(false))}
                                title={campusId != null ? "Use the all-campus date" : row.depth > 0 ? "Sit in the subject's paper" : "Clear the date"}
                                className="text-zinc-400 hover:text-red-600"
                            >
                                {campusId != null ? <RotateCcw className="h-4 w-4" /> : <X className="h-4 w-4" />}
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="text-xs leading-tight text-zinc-400">
                        <div className="font-semibold text-zinc-500 dark:text-zinc-400">{fmtDate(row.effective.paper_date)}</div>
                        <div>
                            {inherited}
                            {editDates && (
                                <button
                                    onClick={() => {
                                        // Start from the times it sits at now; only the date usually differs.
                                        setStart(row.effective?.start_time ?? "");
                                        setEnd(row.effective?.end_time ?? "");
                                        setOpening(true);
                                    }}
                                    className="ml-1.5 font-semibold text-indigo-600 hover:underline"
                                >
                                    {campusId != null ? "Set campus date" : "Own date"}
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </td>
            <td className="px-3 py-2">
                {!row.ticked ? null : mine || opening || (!row.effective && editDates) ? (
                    <div className="flex items-center gap-1">
                        <input type="time" value={start} disabled={!editDates || !date} onChange={(e) => setStart(e.target.value)} onBlur={() => void saveSlot(date, start, end)} className={`${input} w-[6.5rem]`} aria-label={`${row.name} starts`} />
                        <span className="text-zinc-400">–</span>
                        <input type="time" value={end} disabled={!editDates || !date} onChange={(e) => setEnd(e.target.value)} onBlur={() => void saveSlot(date, start, end)} className={`${input} w-[6.5rem]`} aria-label={`${row.name} ends`} />
                    </div>
                ) : row.effective ? (
                    <span className="text-xs text-zinc-400">{[fmtTime(row.effective.start_time), fmtTime(row.effective.end_time)].filter(Boolean).join(" – ")}</span>
                ) : null}
            </td>
            <td className="px-3 py-2 text-right">
                {markParts.length ? (
                    <div className="flex flex-col items-end gap-1">
                        <span className="text-sm font-semibold" title={scaled ? breakdown : undefined}>
                            {row.partial_marks ? "Incomplete" : row.total != null ? fmtMarks(row.total) : "—"}
                        </span>
                        {canManage && campusId == null && (
                            <button type="button" onClick={() => setEditingMaximum(true)}
                                aria-label={`Set max marks for ${row.name}`}
                                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                                {row.total == null ? "Set marks" : row.max_marks != null ? "Edit total" : "Edit split"}
                            </button>
                        )}
                        {editingMaximum && <ExamMaximumDialog subject={row} parts={markParts} onSave={onSave} onClose={() => setEditingMaximum(false)} />}
                    </div>
                ) : needsBatch ? (
                    <span className="text-xs text-zinc-500">
                        {row.max_marks != null ? fmtMarks(row.max_marks) : owner.max_marks != null ? "Included" : "—"}
                    </span>
                ) : row.marks_editable ? (
                    <input
                        type="number"
                        min={1}
                        step="0.5"
                        value={marks}
                        disabled={!canManage || campusId != null}
                        onChange={(e) => setMarks(e.target.value)}
                        onBlur={() => void saveMarks()}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                        placeholder="—"
                        className={`${input} w-20 text-right ${row.max_marks == null ? "border-amber-300" : ""}`}
                        aria-label={`Marks for ${row.name}`}
                    />
                ) : row.ticked && row.total != null ? (
                    <span className="text-sm font-semibold text-zinc-400" title={scaled ? `Adds up what each part counts as: ${breakdown}` : "Adds up from the ticked parts"}>
                        {fmtMarks(row.total)}
                    </span>
                ) : null}
            </td>
            <td className="px-3 py-2 text-right">
                {row.counts_as_editable && !needsBatch ? (
                    <input
                        type="number"
                        min={0.5}
                        step="0.5"
                        value={countsAs}
                        disabled={!canManage || campusId != null}
                        onChange={(e) => setCountsAs(e.target.value)}
                        onBlur={() => void saveCountsAs()}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                        placeholder={row.max_marks != null ? fmtMarks(row.max_marks) : "—"}
                        className={`${input} w-20 text-right ${row.counts_as != null ? "border-indigo-300 font-semibold text-indigo-700 dark:text-indigo-300" : ""}`}
                        aria-label={`What ${row.name} counts as`}
                        title="What this part adds to its subject's total. Blank: its own max marks."
                    />
                ) : row.ticked && (scaled || row.weight_suggestion) ? (
                    <div className="flex flex-col items-end gap-1">
                        {scaled && <span className="text-[11px] text-zinc-400">{breakdown}</span>}
                        {row.weight_suggestion && canManage && campusId == null && (
                            <button
                                onClick={() => void applyWeights()}
                                className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300"
                                title="Set each part's Counts as from the weights in Subjects"
                            >
                                Subjects: {row.weight_suggestion.map((s) => fmtMarks(s.counts_as)).join(" / ")} · Apply
                            </button>
                        )}
                    </div>
                ) : null}
            </td>
        </tr>
    );
}

function CheckPanel({ check, onClose }: { check: CheckResult; onClose: () => void }) {
    const ok = !check.blocked.length && !check.warnings.length;
    return (
        <div className={`rounded-2xl border p-4 text-sm ${ok ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30" : check.blocked.length ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30" : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30"}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                    {ok && <p className="font-semibold text-emerald-800 dark:text-emerald-200">All clear: every ticked subject has a date and marks, and nothing clashes.</p>}
                    {check.blocked.map((b) => (
                        <p key={b} className="font-semibold text-red-700 dark:text-red-300">{b}</p>
                    ))}
                    {check.warnings.length > 0 && (
                        <>
                            <p className="font-semibold text-amber-800 dark:text-amber-200">{check.warnings.length} thing(s) to look at. These don&apos;t stop publishing.</p>
                            <ul className="list-disc space-y-0.5 pl-5 text-amber-900 dark:text-amber-100">
                                {check.warnings.map((w, i) => (
                                    <li key={i}>{w.message}</li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>
                <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
        </div>
    );
}

function CopyDialog({ detail, onClose }: { detail: RunDetail; onClose: () => void }) {
    const [picked, setPicked] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<CopyResult | null>(null);
    const segment = detail.tree.class.segment_id;
    const targets = [...detail.copy_targets].sort((a, b) => Number(b.class.segment_id === segment) - Number(a.class.segment_id === segment));
    const free = targets.filter((t) => !t.has_same_name);

    const go = async () => {
        setBusy(true);
        try {
            setResult(await examRunsService.copy(detail.run.id, picked));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't copy"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between">
                    <div>
                        <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-50">Copy to classes</h2>
                        <p className="mt-1 text-sm text-zinc-500">
                            Each class gets its own draft &quot;{detail.run.name}&quot; with the same ticks, marks and dates. Subjects are matched by name.
                        </p>
                    </div>
                    <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700" aria-label="Close"><X className="h-5 w-5" /></button>
                </div>

                {result ? (
                    <div className="mt-4 space-y-3 text-sm">
                        {result.results.map((r) => (
                            <div key={r.tree_id} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold">{r.class}</span>
                                    {r.status === "CREATED" ? (
                                        <Link href={`/exams/runs/${r.run_id}`} className="text-xs font-semibold text-indigo-600 hover:underline">Open</Link>
                                    ) : (
                                        <span className="text-xs font-semibold text-zinc-500">Skipped</span>
                                    )}
                                </div>
                                {r.status === "CREATED" ? (
                                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                                        {r.matched} row(s) copied.
                                        {r.unmatched.length > 0 && <span className="text-amber-700 dark:text-amber-300"> Not in this class: {r.unmatched.join(", ")}.</span>}
                                    </p>
                                ) : (
                                    <p className="mt-1 text-xs text-zinc-500">{r.reason}</p>
                                )}
                            </div>
                        ))}
                        <div className="flex justify-end">
                            <button onClick={onClose} className={btnPrimary}>Done</button>
                        </div>
                    </div>
                ) : (
                    <>
                        {targets.length === 0 ? (
                            <p className="mt-4 text-sm text-zinc-500">No other class has subjects set up for {detail.tree.academic_year}.</p>
                        ) : (
                            <div className="mt-4 space-y-1">
                                <div className="flex items-center justify-between pb-1 text-xs">
                                    <span className="font-semibold text-zinc-500">{picked.length} picked</span>
                                    <button onClick={() => setPicked(picked.length === free.length ? [] : free.map((t) => t.tree_id))} className="font-semibold text-indigo-600 hover:underline">
                                        {picked.length === free.length ? "Clear" : "Pick all"}
                                    </button>
                                </div>
                                {targets.map((t) => (
                                    <label key={t.tree_id} className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${t.has_same_name ? "opacity-50" : "hover:bg-zinc-50 dark:hover:bg-zinc-800"}`}>
                                        <input
                                            type="checkbox"
                                            disabled={t.has_same_name}
                                            checked={picked.includes(t.tree_id)}
                                            onChange={() => setPicked((p) => (p.includes(t.tree_id) ? p.filter((x) => x !== t.tree_id) : [...p, t.tree_id]))}
                                            className="h-4 w-4 accent-indigo-600"
                                        />
                                        <span className="text-sm font-semibold">{t.class.description}</span>
                                        {t.has_same_name && <span className="text-xs text-zinc-500">already has this exam</span>}
                                    </label>
                                ))}
                            </div>
                        )}
                        <div className="mt-5 flex justify-end gap-2">
                            <button onClick={onClose} className={btnGhost}>Cancel</button>
                            <button onClick={() => void go()} disabled={busy || picked.length === 0} className={btnPrimary}>
                                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Copy to {picked.length || ""} {picked.length === 1 ? "class" : "classes"}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
