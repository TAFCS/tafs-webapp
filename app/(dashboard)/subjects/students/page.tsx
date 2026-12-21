"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, ClipboardPaste, Loader2, Search, Users } from "lucide-react";
import toast from "react-hot-toast";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import {
    STUDENT_SUBJECTS_BULK_MAX,
    splitGrNumbers,
    subjectErrMsg,
    subjectTreesService,
    type BulkSkipReason,
    type Overview,
    type ResolvedGr,
    type StudentSubjectsGrid,
} from "@/lib/subject-trees.service";

const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const select = "h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-900";
const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";

const idList = (v: string | null) => (v ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);

type Student = StudentSubjectsGrid["students"][number];
type Elective = StudentSubjectsGrid["electives"][number];
type Ask = { student: Student; nodeId: number; subject: string; groups: Student["groups"][number] };
/** A bulk change waiting for a yes: one or two ways to go ahead, and Cancel. */
type Confirm = { title: string; body: string; options: { label: string; danger?: boolean; run: () => void }[] };
type Paste = { nodeId: number; text: string; result: ResolvedGr | null; checking: boolean };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The option-group counts after a local change, as the backend counts them (every option is an elective). */
function recount(s: Student, electives: Elective[]): Student {
    return {
        ...s,
        option_groups: s.option_groups.map((g) => {
            const picked = electives.filter((e) => e.option_group_id === g.group_id && s.ticked.includes(e.id) && !s.not_offered.includes(e.id)).length;
            return { ...g, picked, ok: picked === g.pick_count };
        }),
    };
}

const SKIP_WORDS: Record<BulkSkipReason, (n: number) => string> = {
    already_ticked: (n) => `${n} already had it`,
    not_ticked: (n) => `${n} didn't have it`,
    not_offered: (n) => `${n} ineligible for this subject or paper`,
    in_teaching_group: (n) => `${n} left in their teaching group`,
};

/**
 * TAFSD-778: Student subjects. One class and year: its students down the side,
 * its electives (not compulsory, or in an option group) across the top. A tick
 * starts the subject today; an untick ends it today. Compulsory subjects need
 * nothing here. Teaching groups write to the same record, so a student enrolled
 * in a group shows ticked, and unticking asks before taking them out of it.
 *
 * TAFSD-782: a click saves in the background (reverted with a toast if it
 * fails). Column All / None, selected rows and a pasted G.R. list change one
 * elective for many students in one request, skipping students the subject is
 * not offered to or who are already in that state.
 */
export default function StudentSubjectsPage() {
    return (
        <Suspense fallback={<div className="p-6 text-sm text-zinc-500">Loading…</div>}>
            <StudentSubjects />
        </Suspense>
    );
}

function StudentSubjects() {
    const access = useSubjectsAccess();
    const canEdit = access.can("electives.manage");
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();

    // URL is the state, so a filtered view can be shared and reloaded.
    const year = params.get("year") ?? undefined;
    const classId = Number(params.get("class_id")) || null;
    const campusIds = useMemo(() => idList(params.get("campus_ids")), [params]);
    const sectionIds = useMemo(() => idList(params.get("section_ids")), [params]);
    const qParam = params.get("q") ?? "";

    const setParams = useCallback(
        (patch: Record<string, string | number[] | number | null | undefined>) => {
            const next = new URLSearchParams(params.toString());
            for (const [k, v] of Object.entries(patch)) {
                const value = Array.isArray(v) ? v.join(",") : v == null ? "" : String(v);
                if (value) next.set(k, value);
                else next.delete(k);
            }
            const qs = next.toString();
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        },
        [params, pathname, router],
    );

    const [overview, setOverview] = useState<Overview | null>(null);
    const [grid, setGrid] = useState<StudentSubjectsGrid | null>(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [ask, setAsk] = useState<Ask | null>(null);
    const [confirm, setConfirm] = useState<Confirm | null>(null);
    const [paste, setPaste] = useState<Paste | null>(null);
    const [q, setQ] = useState(qParam);
    const [selected, setSelected] = useState<Set<number>>(() => new Set());
    const lastRow = useRef<number | null>(null);
    // Single-cell saves in flight, chained per cell so quick clicks on one cell land in order.
    const saves = useRef(new Map<string, Promise<void>>());
    const [saving, setSaving] = useState(0);

    useEffect(() => {
        let gone = false;
        subjectTreesService
            .overview(year)
            .then((o) => !gone && setOverview(o))
            .catch((err) => toast.error(subjectErrMsg(err, "Couldn't load the classes")));
        return () => {
            gone = true;
        };
    }, [year]);

    // Debounced server-side search.
    useEffect(() => {
        if (q === qParam) return;
        const t = setTimeout(() => setParams({ q: q.trim() || null }), 300);
        return () => clearTimeout(t);
    }, [q, qParam, setParams]);

    const load = useCallback(async () => {
        if (!classId) {
            setGrid(null);
            return;
        }
        setLoading(true);
        try {
            lastRow.current = null;
            setGrid(
                await subjectTreesService.studentSubjectsGrid({
                    class_id: classId,
                    year: year ?? overview?.academic_year,
                    campus_ids: campusIds,
                    section_ids: sectionIds,
                    q: qParam,
                }),
            );
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the students"));
        } finally {
            setLoading(false);
        }
    }, [classId, year, overview?.academic_year, campusIds, sectionIds, qParam]);

    useEffect(() => {
        void load();
    }, [load]);

    // Another class or year: start the selection again.
    useEffect(() => {
        setSelected(new Set());
        lastRow.current = null;
    }, [classId, year]);

    const classGroups = useMemo(() => {
        if (!overview) return [];
        return [
            ...overview.segments.map((s) => ({ name: s.name, classes: s.classes })),
            ...(overview.unsegmented_classes.length ? [{ name: "Other classes", classes: overview.unsegmented_classes }] : []),
        ].filter((g) => g.classes.length);
    }, [overview]);

    const patchStudent = useCallback((cc: number, fn: (s: Student) => Student) => {
        setGrid((g) => (g ? { ...g, students: g.students.map((s) => (s.cc === cc ? recount(fn(s), g.electives) : s)) } : g));
    }, []);

    /** One cell: shown at once, saved in the background, put back with a toast if the save fails. */
    const hasPaperOptions = grid?.electives.some(e => e.parent_id != null);
    const saveCell = (s: Student, nodeId: number, tick: boolean, removeFromGroups = false) => {
        const key = `${s.cc}-${nodeId}`;
        const heldBy = s.groups[nodeId];
        const set = (x: Student, on: boolean, groups?: Student["groups"][number]) => {
            const g = { ...x.groups };
            if (groups) g[nodeId] = groups;
            else if (removeFromGroups) delete g[nodeId];
            return { ...x, ticked: on ? [...new Set([...x.ticked, nodeId])] : x.ticked.filter((id) => id !== nodeId), groups: g };
        };
        patchStudent(s.cc, (x) => set(x, tick));
        setSaving((n) => n + 1);
        const run = (saves.current.get(key) ?? Promise.resolve()).then(async () => {
            try {
                if (tick) await subjectTreesService.tickStudentSubject(s.cc, nodeId);
                else {
                    const r = await subjectTreesService.untickStudentSubject(s.cc, nodeId, removeFromGroups);
                    if (r.removed_from_groups.length)
                        toast.success(`${s.full_name}: removed from ${r.removed_from_groups.length === 1 ? "the teaching group" : `${r.removed_from_groups.length} teaching groups`}`);
                }
                // Choosing or dropping a subject changes eligibility for its papers.
                if (hasPaperOptions) await load();
            } catch (err) {
                patchStudent(s.cc, (x) => set(x, !tick, removeFromGroups ? heldBy : undefined));
                if ((err as { response?: { status?: number } })?.response?.status === 409) {
                    // Joined a teaching group since the grid loaded: show it, so the next click asks.
                    toast.error(`${s.full_name} is in a teaching group for this subject now. Untick again to choose.`);
                    void load();
                } else toast.error(`${s.full_name}: ${subjectErrMsg(err, "couldn't save")}`);
            }
        });
        saves.current.set(key, run);
        void run.finally(() => {
            setSaving((n) => n - 1);
            if (saves.current.get(key) === run) saves.current.delete(key);
        });
    };

    const onCell = (s: Student, nodeId: number, label: string) => {
        if (!canEdit || busy) return;
        const ticked = s.ticked.includes(nodeId);
        if (!ticked) return saveCell(s, nodeId, true);
        const groups = s.groups[nodeId] ?? [];
        if (groups.length) return setAsk({ student: s, nodeId, subject: label, groups });
        saveCell(s, nodeId, false);
    };

    /** Many students, one elective: in requests of at most STUDENT_SUBJECTS_BULK_MAX, then the grid again. */
    const runBulk = async (e: Elective, action: "tick" | "untick", ccs: number[], removeFromGroups: boolean) => {
        if (!grid || !ccs.length) return;
        setBusy(true);
        try {
            await Promise.allSettled([...saves.current.values()]);
            let changed = 0;
            let removed = 0;
            const skipped: Partial<Record<BulkSkipReason, number>> = {};
            for (let i = 0; i < ccs.length; i += STUDENT_SUBJECTS_BULK_MAX) {
                const r = await subjectTreesService.bulkStudentSubjects({
                    class_id: grid.class.id,
                    year: grid.academic_year,
                    node_id: e.id,
                    action,
                    student_ccs: ccs.slice(i, i + STUDENT_SUBJECTS_BULK_MAX),
                    remove_from_groups: removeFromGroups,
                });
                changed += r.changed;
                removed += r.removed_from_groups;
                for (const x of r.skipped) skipped[x.reason] = (skipped[x.reason] ?? 0) + 1;
            }
            const notes = [
                ...(removed ? [`${plural(removed, "teaching-group place")} removed`] : []),
                ...(Object.entries(skipped) as [BulkSkipReason, number][]).map(([k, n]) => SKIP_WORDS[k](n)),
            ];
            toast.success(`${action === "tick" ? "Ticked" : "Unticked"} ${e.label} for ${plural(changed, "student")}${notes.length ? ` (${notes.join(", ")})` : ""}.`);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
        } finally {
            setBusy(false);
            await load();
        }
    };

    /** Asks once, then ticks / unticks `e` for those of `students` it changes (skipping ones not offered it). */
    const askBulk = (e: Elective, action: "tick" | "untick", students: Student[]) => {
        const targets = students.filter((s) => !s.not_offered.includes(e.id) && s.ticked.includes(e.id) === (action === "untick"));
        if (!targets.length) {
            toast(action === "tick" ? `Every one of these students already takes ${e.label} (or isn't offered it).` : `None of these students takes ${e.label}.`);
            return;
        }
        const ccs = targets.map((s) => s.cc);
        if (action === "tick") {
            return setConfirm({
                title: `Tick ${e.label} for ${plural(targets.length, "student")}?`,
                body: `${e.label} starts today for each of them.`,
                options: [{ label: `Tick ${targets.length}`, run: () => void runBulk(e, "tick", ccs, false) }],
            });
        }
        const inGroup = targets.filter((s) => (s.groups[e.id] ?? []).length > 0);
        if (!inGroup.length) {
            return setConfirm({
                title: `Untick ${e.label} for ${plural(targets.length, "student")}?`,
                body: `${e.label} ends today for each of them.`,
                options: [{ label: `Untick ${targets.length}`, danger: true, run: () => void runBulk(e, "untick", ccs, false) }],
            });
        }
        const rest = targets.filter((s) => !(s.groups[e.id] ?? []).length).map((s) => s.cc);
        setConfirm({
            title: `Untick ${e.label} for ${plural(targets.length, "student")}?`,
            body: `${inGroup.length} of these students ${inGroup.length === 1 ? "is" : "are"} in a teaching group for ${e.label}. Also remove them from the group?`,
            options: [
                ...(rest.length ? [{ label: `No, untick the other ${rest.length}`, run: () => void runBulk(e, "untick", rest, false) }] : []),
                { label: "Yes, remove from the group", danger: true, run: () => void runBulk(e, "untick", ccs, true) },
            ],
        });
    };

    const shown = grid?.students ?? [];
    const selectedShown = shown.filter((s) => selected.has(s.cc));
    const allShownSelected = shown.length > 0 && selectedShown.length === shown.length;

    /** Shift-click selects every row between the last click and this one. */
    const toggleRow = (index: number, shift: boolean) => {
        const on = !selected.has(shown[index].cc);
        const from = shift && lastRow.current != null ? Math.min(lastRow.current, index) : index;
        const to = shift && lastRow.current != null ? Math.max(lastRow.current, index) : index;
        setSelected((prev) => {
            const next = new Set(prev);
            for (let i = from; i <= to; i++) {
                if (on) next.add(shown[i].cc);
                else next.delete(shown[i].cc);
            }
            return next;
        });
        lastRow.current = index;
    };

    const toggleAllShown = () => {
        setSelected((prev) => {
            const next = new Set(prev);
            for (const s of shown) {
                if (allShownSelected) next.delete(s.cc);
                else next.add(s.cc);
            }
            return next;
        });
        lastRow.current = null;
    };

    const checkPaste = async () => {
        if (!grid || !paste) return;
        const grs = splitGrNumbers(paste.text);
        if (!grs.length) return;
        setPaste({ ...paste, checking: true });
        try {
            const result = await subjectTreesService.resolveStudentGr({ class_id: grid.class.id, year: grid.academic_year, gr_numbers: grs });
            setPaste((p) => (p ? { ...p, result, checking: false } : p));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't look up those G.R. numbers"));
            setPaste((p) => (p ? { ...p, checking: false } : p));
        }
    };

    const groupName = (id: number | null) => grid?.option_groups.find((g) => g.id === id)?.name;
    const anyFilter = campusIds.length > 0 || sectionIds.length > 0 || !!qParam;
    const electives = grid?.electives ?? [];

    return (
        <div className="space-y-5 p-6">
            <div>
                <Link href="/subjects" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
                    <ArrowLeft className="h-4 w-4" /> Subjects
                </Link>
                <h1 className="mt-2 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Student subjects</h1>
                <p className="mt-1 max-w-3xl text-sm text-zinc-500">
                    Who takes which elective. Every student takes the class&apos;s compulsory subjects; tick the electives each one takes.
                    {hasPaperOptions && " Select the subject first to unlock its optional papers. Check the required number of choices under Option groups."}
                    A tick starts it today and an untick ends it today. Enrolling a student in a teaching group ticks its subject here too.
                </p>
            </div>

            <div className={`${card} space-y-4`}>
                <div className="flex flex-wrap items-end gap-3">
                    <label className="space-y-1">
                        <span className="block text-xs font-bold uppercase text-zinc-400">Year</span>
                        <select
                            value={year ?? overview?.academic_year ?? ""}
                            onChange={(e) => setParams({ year: e.target.value, class_id: classId, campus_ids: null, section_ids: null })}
                            className={select}
                            aria-label="Academic year"
                        >
                            {(overview?.years ?? []).map((y) => (
                                <option key={y} value={y}>{y}</option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="block text-xs font-bold uppercase text-zinc-400">Class</span>
                        <select
                            value={classId ?? ""}
                            onChange={(e) => setParams({ class_id: Number(e.target.value) || null, campus_ids: null, section_ids: null })}
                            className={`${select} min-w-[12rem]`}
                            aria-label="Class"
                        >
                            <option value="">Pick a class…</option>
                            {classGroups.map((g) => (
                                <optgroup key={g.name} label={g.name}>
                                    {g.classes.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.description}{c.tree ? "" : " (no subjects set up)"}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                    </label>
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                        <input
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder="Name, G.R. or CC"
                            aria-label="Search students"
                            className="h-9 w-64 rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                            disabled={!classId}
                        />
                    </div>
                    {anyFilter && (
                        <button
                            onClick={() => {
                                setQ("");
                                setParams({ campus_ids: null, section_ids: null, q: null });
                            }}
                            className={`${btn} border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300`}
                        >
                            Clear filters
                        </button>
                    )}
                    {canEdit && grid?.tree && electives.length > 0 && (
                        <button
                            onClick={() => setPaste({ nodeId: electives[0].id, text: "", result: null, checking: false })}
                            disabled={busy}
                            className={`${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200`}
                        >
                            <ClipboardPaste className="h-4 w-4" /> Paste GR numbers
                        </button>
                    )}
                </div>
                {grid && (
                    <div className="grid gap-4 md:grid-cols-2">
                        <ChipMultiSelect
                            label="Campuses"
                            emptyLabel="All campuses"
                            options={grid.campuses.map((c) => ({ id: c.id, label: c.name }))}
                            selected={campusIds}
                            onChange={(ids) => setParams({ campus_ids: ids })}
                        />
                        <ChipMultiSelect
                            label="Sections"
                            emptyLabel="All sections"
                            options={grid.sections.map((s) => ({ id: s.id, label: s.name }))}
                            selected={sectionIds}
                            onChange={(ids) => setParams({ section_ids: ids })}
                        />
                    </div>
                )}
            </div>

            {!classId ? (
                <div className={`${card} text-sm text-zinc-500`}>Pick a class to see its students and electives.</div>
            ) : loading && !grid ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : grid ? (
                <>
                    {grid.warnings.map((w) => (
                        <div key={w.code} className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div>
                                {w.message}
                                {w.code === "NO_ELECTIVES_WITH_GROUPS" && grid.tree && (
                                    <>
                                        {" "}
                                        <Link href={`/subjects/trees/${grid.tree.id}`} className="font-semibold underline">Open {grid.class.description}&apos;s subjects</Link>
                                    </>
                                )}
                            </div>
                        </div>
                    ))}

                    {grid.tree && (
                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-500">
                            <span>
                                <span className="font-semibold text-zinc-700 dark:text-zinc-300">Everyone takes:</span>{" "}
                                {grid.compulsory.length ? grid.compulsory.map((c) => c.label).join(", ") : "nothing compulsory"}
                            </span>
                            {grid.teaching_groups.length > 0 && (
                                <span className="inline-flex items-center gap-1">
                                    <Users className="h-3.5 w-3.5" />
                                    {grid.teaching_groups.length} teaching group{grid.teaching_groups.length === 1 ? "" : "s"} in {grid.academic_year}
                                </span>
                            )}
                            <span>As on {grid.on}</span>
                        </div>
                    )}

                    {grid.tree && !electives.length ? (
                        !grid.warnings.length && (
                            <div className={`${card} text-sm text-zinc-500`}>
                                {grid.class.description} has no electives: every student takes every subject.{" "}
                                <Link href={`/subjects/trees/${grid.tree.id}`} className="font-semibold text-indigo-600 hover:underline">Mark a subject as elective</Link>
                            </div>
                        )
                    ) : grid.tree ? (
                        <>
                        {/* Always there for an editor, so the table never jumps under a quick run of clicks. */}
                        {canEdit && (
                            <div className="flex min-h-[3.5rem] flex-wrap items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm dark:border-indigo-900 dark:bg-indigo-950/40">
                                {!selectedShown.length ? (
                                    <span className="text-xs text-zinc-500">
                                        Tick a box to save it at once. Select students (shift-click for a range) to add or remove a subject for all of them.
                                    </span>
                                ) : (
                                    <>
                                        <span className="font-semibold text-indigo-900 dark:text-indigo-200">{selectedShown.length} selected</span>
                                        <select
                                            value=""
                                            disabled={busy}
                                            onChange={(ev) => {
                                                const e = electives.find((x) => x.id === Number(ev.target.value));
                                                if (e) askBulk(e, "tick", selectedShown);
                                            }}
                                            className={`${select} h-8`}
                                            aria-label="Add a subject to the selected students"
                                        >
                                            <option value="">Add subject…</option>
                                            {electives.map((e) => (
                                                <option key={e.id} value={e.id}>{e.label}</option>
                                            ))}
                                        </select>
                                        <select
                                            value=""
                                            disabled={busy}
                                            onChange={(ev) => {
                                                const e = electives.find((x) => x.id === Number(ev.target.value));
                                                if (e) askBulk(e, "untick", selectedShown);
                                            }}
                                            className={`${select} h-8`}
                                            aria-label="Remove a subject from the selected students"
                                        >
                                            <option value="">Remove subject…</option>
                                            {electives.map((e) => (
                                                <option key={e.id} value={e.id}>{e.label}</option>
                                            ))}
                                        </select>
                                        <button
                                            onClick={() => {
                                                setSelected(new Set());
                                                lastRow.current = null;
                                            }}
                                            className={`${btn} h-8 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/40`}
                                        >
                                            Clear
                                        </button>
                                    </>
                                )}
                                {(saving > 0 || busy) && (
                                    <span className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-500">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
                                    </span>
                                )}
                            </div>
                        )}
                        <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                            <table className="w-full text-sm">
                                <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-800/50">
                                    <tr>
                                        <th className="sticky left-0 z-10 bg-zinc-50 px-3 py-2 dark:bg-zinc-800">
                                            <span className="inline-flex items-center gap-2">
                                                {canEdit && (
                                                    <input
                                                        type="checkbox"
                                                        className="h-4 w-4 accent-indigo-600"
                                                        checked={allShownSelected}
                                                        ref={(el) => {
                                                            if (el) el.indeterminate = selectedShown.length > 0 && !allShownSelected;
                                                        }}
                                                        onChange={toggleAllShown}
                                                        disabled={!shown.length}
                                                        aria-label="Select every student shown"
                                                    />
                                                )}
                                                Student ({grid.students.length})
                                            </span>
                                        </th>
                                        {electives.map((e) => (
                                            <th key={e.id} className="px-2 py-2 text-center font-semibold">
                                                {e.label}
                                                {e.option_group_id && <div className="font-normal text-zinc-400">{groupName(e.option_group_id)}</div>}
                                                {canEdit && shown.length > 0 && (
                                                    <div className="mt-1 flex justify-center gap-2 text-[11px] font-semibold">
                                                        <button
                                                            onClick={() => askBulk(e, "tick", shown)}
                                                            disabled={busy}
                                                            className="text-indigo-600 hover:underline disabled:opacity-50"
                                                            title={`Tick ${e.label} for every student shown`}
                                                        >
                                                            All
                                                        </button>
                                                        <button
                                                            onClick={() => askBulk(e, "untick", shown)}
                                                            disabled={busy}
                                                            className="text-zinc-500 hover:underline disabled:opacity-50"
                                                            title={`Untick ${e.label} for every student shown`}
                                                        >
                                                            None
                                                        </button>
                                                    </div>
                                                )}
                                            </th>
                                        ))}
                                        {grid.option_groups.length > 0 && <th className="px-3 py-2">Option groups</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {!grid.students.length ? (
                                        <tr>
                                            <td colSpan={electives.length + 2} className="px-3 py-6 text-center text-zinc-400">
                                                {q.trim() !== qParam ? "Typing…" : qParam ? `No student matches "${qParam}"` : "No enrolled students match these filters."}
                                            </td>
                                        </tr>
                                    ) : (
                                        grid.students.map((s, index) => (
                                            <tr key={s.cc} className={selected.has(s.cc) ? "bg-indigo-50/60 dark:bg-indigo-950/30" : "hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30"}>
                                                <td className="sticky left-0 z-10 bg-white px-3 py-2 dark:bg-zinc-900">
                                                    <div className="flex items-start gap-2">
                                                        {canEdit && (
                                                            <input
                                                                type="checkbox"
                                                                className="mt-0.5 h-4 w-4 accent-indigo-600"
                                                                checked={selected.has(s.cc)}
                                                                onChange={(ev) => toggleRow(index, (ev.nativeEvent as MouseEvent).shiftKey === true)}
                                                                aria-label={`Select ${s.full_name}`}
                                                            />
                                                        )}
                                                        <div>
                                                            <div className="font-semibold text-zinc-800 dark:text-zinc-100">{s.full_name}</div>
                                                            <div className="text-xs text-zinc-400">
                                                                CC {s.cc}{s.gr_number ? ` · ${s.gr_number}` : ""}{s.section ? ` · ${s.section}` : ""}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                {electives.map((e) => {
                                                    const groups = s.groups[e.id] ?? [];
                                                    const ticked = s.ticked.includes(e.id);
                                                    return (
                                                        <td key={e.id} className="px-2 py-2 text-center align-middle">
                                                            {s.not_offered.includes(e.id) ? (
                                                                <span className="text-xs text-zinc-300" title={e.parent_id != null ? "Requires the subject and an eligible campus" : "Not offered at this student's campus"}>—</span>
                                                            ) : (
                                                                <input
                                                                    type="checkbox"
                                                                    className="h-4 w-4 accent-indigo-600"
                                                                    disabled={!canEdit || busy || (hasPaperOptions && saving > 0)}
                                                                    checked={ticked}
                                                                    onChange={() => onCell(s, e.id, e.label)}
                                                                    aria-label={`${s.full_name} takes ${e.label}`}
                                                                />
                                                            )}
                                                            {groups.length > 0 && (
                                                                <div
                                                                    className={`mx-auto mt-0.5 max-w-[7rem] truncate text-[10px] ${ticked ? "text-zinc-400" : "font-semibold text-amber-600"}`}
                                                                    title={`${ticked ? "" : "In a teaching group but not ticked. "}${groups.map((g) => `${g.teacher ?? "?"}${g.label ? ` (${g.label})` : ""}`).join(", ")}`}
                                                                >
                                                                    {groups.map((g) => g.teacher ?? "?").join(", ")}
                                                                </div>
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                                {grid.option_groups.length > 0 && (
                                                    <td className="px-3 py-2 text-xs">
                                                        {s.option_groups.map((g) => (
                                                            <div key={g.group_id} className={g.ok ? "text-zinc-400" : "font-semibold text-amber-700"}>
                                                                {g.name}: {g.picked} of {g.pick_count}
                                                            </div>
                                                        ))}
                                                    </td>
                                                )}
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                        </>
                    ) : null}
                </>
            ) : null}

            {ask && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
                    <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
                        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Also remove from the teaching group?</h2>
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">
                            {ask.student.full_name} is in{" "}
                            <span className="font-semibold">{ask.groups.map((g) => `${g.teacher ?? "a teacher"}'s`).join(" and ")}</span> {ask.subject} group.
                            Unticking {ask.subject} also removes them from {ask.groups.length === 1 ? "that group" : "those groups"}.
                        </p>
                        <div className="flex flex-wrap justify-end gap-2">
                            <button onClick={() => setAsk(null)} className={`${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200`}>
                                No, leave both
                            </button>
                            <button
                                onClick={() => {
                                    const a = ask;
                                    setAsk(null);
                                    saveCell(a.student, a.nodeId, false, true);
                                }}
                                className={`${btn} bg-red-600 text-white hover:bg-red-700`}
                            >
                                Yes, remove from the group
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {confirm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
                    <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
                        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{confirm.title}</h2>
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">{confirm.body}</p>
                        <div className="flex flex-wrap justify-end gap-2">
                            <button onClick={() => setConfirm(null)} className={`${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200`}>
                                Cancel
                            </button>
                            {confirm.options.map((o) => (
                                <button
                                    key={o.label}
                                    onClick={() => {
                                        setConfirm(null);
                                        o.run();
                                    }}
                                    className={`${btn} ${o.danger ? "bg-red-600 text-white hover:bg-red-700" : confirm.options.length > 1 ? "border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200" : "bg-indigo-600 text-white hover:bg-indigo-700"}`}
                                >
                                    {o.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {paste && grid && (() => {
                const e = electives.find((x) => x.id === paste.nodeId);
                const found = paste.result?.students ?? [];
                const offered = found.filter((s) => !e || s.campus_id == null || !e.excluded_campus_ids.includes(s.campus_id));
                const notOffered = found.filter((s) => !offered.includes(s));
                const count = splitGrNumbers(paste.text).length;
                return (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
                        <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
                            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Paste GR numbers</h2>
                            <p className="text-sm text-zinc-500">
                                Add one elective to the {grid.class.description} students whose G.R. numbers you paste, from any campus or section of the class.
                                One per line, or separated by commas or spaces, as copied from Excel.
                            </p>
                            <label className="block space-y-1">
                                <span className="block text-xs font-bold uppercase text-zinc-400">Subject</span>
                                <select
                                    value={paste.nodeId}
                                    onChange={(ev) => setPaste({ ...paste, nodeId: Number(ev.target.value) })}
                                    className={`${select} w-full`}
                                    aria-label="Subject to add"
                                >
                                    {electives.map((x) => (
                                        <option key={x.id} value={x.id}>{x.label}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="block space-y-1">
                                <span className="block text-xs font-bold uppercase text-zinc-400">G.R. numbers{count ? ` (${count})` : ""}</span>
                                <textarea
                                    value={paste.text}
                                    onChange={(ev) => setPaste({ ...paste, text: ev.target.value, result: null })}
                                    rows={6}
                                    autoFocus
                                    aria-label="G.R. numbers"
                                    placeholder={"K-1-1021\nK-1-1034\n…"}
                                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
                                />
                            </label>
                            {paste.result && (
                                <div className="space-y-2 rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                                    <div className="font-semibold text-zinc-800 dark:text-zinc-100">
                                        {plural(found.length, "student")} found in {grid.class.description}
                                        {e && notOffered.length === 0 && found.length > 0 ? `: ${e.label} will be added to each (any who already take it are left as they are).` : "."}
                                    </div>
                                    {e && notOffered.length > 0 && (
                                        <div className="text-amber-700 dark:text-amber-300">
                                            {e.label} is not offered at the campus of {plural(notOffered.length, "student")}, skipped:{" "}
                                            <span className="font-mono">{notOffered.map((s) => s.gr_number ?? `CC ${s.cc}`).join(", ")}</span>
                                        </div>
                                    )}
                                    {paste.result.not_found.length > 0 && (
                                        <div className="text-red-700 dark:text-red-300">
                                            Not found in this class ({paste.result.not_found.length}):{" "}
                                            <span className="font-mono">{paste.result.not_found.join(", ")}</span>
                                        </div>
                                    )}
                                </div>
                            )}
                            <div className="flex flex-wrap justify-end gap-2">
                                <button onClick={() => setPaste(null)} className={`${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200`}>
                                    Cancel
                                </button>
                                {!paste.result ? (
                                    <button
                                        onClick={() => void checkPaste()}
                                        disabled={!count || paste.checking}
                                        className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
                                    >
                                        {paste.checking && <Loader2 className="h-4 w-4 animate-spin" />} Check
                                    </button>
                                ) : (
                                    <button
                                        onClick={() => {
                                            const ccs = offered.map((s) => s.cc);
                                            setPaste(null);
                                            if (e) void runBulk(e, "tick", ccs, false);
                                        }}
                                        disabled={!e || !offered.length || busy}
                                        className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
                                    >
                                        Add {e?.label ?? "subject"} to {plural(offered.length, "student")}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
}
