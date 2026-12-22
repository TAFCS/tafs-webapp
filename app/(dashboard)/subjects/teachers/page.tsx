"use client";

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Copy, Loader2, Plus, Search, Users, X } from "lucide-react";
import toast from "react-hot-toast";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import { subjectErrMsg, subjectTreesService, type Overview } from "@/lib/subject-trees.service";
import {
    matrixCellKey,
    teacherSubjectsService,
    type TeacherHit,
    type TeacherMatrix,
} from "@/lib/teacher-subjects.service";

const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const select = "h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-900";
const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;

const idList = (v: string | null) => (v ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
const ALL_HINT = "All subjects — change in the employee form";

type Row = TeacherMatrix["sections"][number];
type Subject = TeacherMatrix["subjects"][number];
type Picking = { row: Row; subject: Subject };

/**
 * TAFSD-782: Teacher subjects. One class and year: its sections down the side
 * (by campus), its subjects across the top, and who teaches each. Add a teacher
 * with "+", take one out with ×. A teacher set to "All subjects" in a section
 * shows greyed in every cell there and is changed in the employee form.
 */
export default function TeacherSubjectsPage() {
    return (
        <Suspense fallback={<div className="p-6 text-sm text-zinc-500">Loading…</div>}>
            <TeacherSubjects />
        </Suspense>
    );
}

function TeacherSubjects() {
    const access = useSubjectsAccess();
    const canEdit = access.can("teachers.manage");
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();

    // URL is the state, so a filtered view can be shared and reloaded.
    const year = params.get("year") ?? undefined;
    const classId = Number(params.get("class_id")) || null;
    const campusIds = useMemo(() => idList(params.get("campus_ids")), [params]);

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
    const [matrix, setMatrix] = useState<TeacherMatrix | null>(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [picking, setPicking] = useState<Picking | null>(null);
    const [copying, setCopying] = useState<Subject | null>(null);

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

    const academicYear = year ?? overview?.academic_year;

    const load = useCallback(async () => {
        if (!classId) {
            setMatrix(null);
            return;
        }
        setLoading(true);
        try {
            setMatrix(await teacherSubjectsService.matrix({ class_id: classId, year: academicYear, campus_ids: campusIds }));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the teachers"));
        } finally {
            setLoading(false);
        }
    }, [classId, academicYear, campusIds]);

    useEffect(() => {
        void load();
    }, [load]);

    const classGroups = useMemo(() => {
        if (!overview) return [];
        return [
            ...overview.segments.map((s) => ({ name: s.name, classes: s.classes })),
            ...(overview.unsegmented_classes.length ? [{ name: "Other classes", classes: overview.unsegmented_classes }] : []),
        ].filter((g) => g.classes.length);
    }, [overview]);

    const cellOf = (row: Row, subject: Subject) => ({
        campus_id: row.campus_id,
        class_id: matrix!.class.id,
        section_id: row.section_id,
        subject_id: subject.subject_id,
        year: matrix!.academic_year,
    });

    const addTeacher = async (p: Picking, t: TeacherHit) => {
        setPicking(null);
        const key = matrixCellKey(p.row.campus_id, p.row.section_id, p.subject.subject_id);
        setBusy(key);
        try {
            const r = await teacherSubjectsService.add(t.id, cellOf(p.row, p.subject));
            if (r.skipped.some((s) => s.reason === "ALL_SUBJECTS")) toast(`${t.full_name ?? "They"} already teach All subjects here.`);
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't add the teacher"));
        } finally {
            setBusy(null);
        }
    };

    const removeTeacher = async (row: Row, subject: Subject, employeeId: number) => {
        const key = matrixCellKey(row.campus_id, row.section_id, subject.subject_id);
        setBusy(key);
        try {
            await teacherSubjectsService.remove(employeeId, cellOf(row, subject));
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't remove the teacher"));
        } finally {
            setBusy(null);
        }
    };

    const sections = matrix?.sections ?? [];
    const subjects = matrix?.subjects ?? [];
    const manyCampuses = new Set(sections.map((s) => s.campus_id)).size > 1;
    const offeredRows = sections.filter((s) => s.offered);

    return (
        <div className="space-y-5 p-6">
            <div>
                <Link href="/subjects" className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
                    <ArrowLeft className="h-4 w-4" /> Subjects
                </Link>
                <h1 className="mt-2 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Teacher subjects</h1>
                <p className="mt-1 max-w-3xl text-sm text-zinc-500">
                    Who teaches which subject in each section. Add a teacher with <span className="font-semibold">+</span>, take one out with ×.
                    Teachers set to <span className="font-semibold">All subjects</span> are listed under each section; change them in the employee form. A teacher picked in a cell takes that subject over from them.{" "}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">Green</span> names are teaching-group teachers, with how many of the group&apos;s students are in that section; change them on Teaching Groups.
                </p>
            </div>

            <div className={`${card} space-y-4`}>
                <div className="flex flex-wrap items-end gap-3">
                    <label className="space-y-1">
                        <span className="block text-xs font-bold uppercase text-zinc-400">Year</span>
                        <select
                            value={academicYear ?? ""}
                            onChange={(e) => setParams({ year: e.target.value, class_id: classId })}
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
                            onChange={(e) => setParams({ class_id: Number(e.target.value) || null, campus_ids: null })}
                            className={`${select} min-w-[12rem]`}
                            aria-label="Class"
                        >
                            <option value="">Pick a class…</option>
                            {classGroups.map((g) => (
                                <optgroup key={g.name} label={g.name}>
                                    {g.classes.map((c) => (
                                        <option key={c.id} value={c.id}>{c.description}</option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                    </label>
                    {campusIds.length > 0 && (
                        <button onClick={() => setParams({ campus_ids: null })} className={btnGhost}>
                            Clear filters
                        </button>
                    )}
                </div>
                {matrix && matrix.campuses.length > 1 && (
                    <ChipMultiSelect
                        label="Campuses"
                        emptyLabel="All campuses"
                        options={matrix.campuses.map((c) => ({ id: c.id, label: c.name }))}
                        selected={campusIds}
                        onChange={(ids) => setParams({ campus_ids: ids })}
                    />
                )}
            </div>

            {!classId ? (
                <div className={`${card} text-sm text-zinc-500`}>Pick a class to see its sections and subjects.</div>
            ) : loading && !matrix ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : matrix ? (
                <>
                    {matrix.source === "CATALOGUE" && (
                        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                            {matrix.class.description} has no subjects set up for {matrix.academic_year}, so every subject in the catalogue is listed.
                        </div>
                    )}
                    {!sections.length ? (
                        <div className={`${card} text-sm text-zinc-500`}>{matrix.class.description} has no sections at these campuses.</div>
                    ) : (
                        <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                            <table className="w-full text-sm">
                                <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-800/50">
                                    <tr>
                                        <th className="sticky left-0 z-10 bg-zinc-50 min-w-[15rem] px-3 py-2 dark:bg-zinc-800">Section</th>
                                        {subjects.map((s) => (
                                            <th key={s.subject_id} className="min-w-[11rem] px-2 py-2 align-bottom font-semibold">
                                                <div>{s.label}</div>
                                                {canEdit && offeredRows.length > 1 && (
                                                    <button
                                                        onClick={() => setCopying(s)}
                                                        disabled={!!busy}
                                                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline disabled:opacity-50"
                                                        title={`Give every section shown the same ${s.label} teacher(s)`}
                                                    >
                                                        <Copy className="h-3 w-3" /> Same for all sections
                                                    </button>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {sections.map((row, i) => (
                                        <Fragment key={`${row.campus_id}:${row.section_id}`}>
                                            {manyCampuses && (i === 0 || sections[i - 1].campus_id !== row.campus_id) && (
                                                <tr className="bg-zinc-50/70 dark:bg-zinc-800/40">
                                                    <td colSpan={subjects.length + 1} className="px-3 py-1.5 text-xs font-bold uppercase text-zinc-500">
                                                        {row.campus}
                                                    </td>
                                                </tr>
                                            )}
                                            <tr className="align-top hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30">
                                                <td className="sticky left-0 z-10 bg-white min-w-[15rem] px-3 py-2 dark:bg-zinc-900">
                                                    <div className="font-semibold text-zinc-800 dark:text-zinc-100">
                                                        {matrix.class.description}-{row.section}
                                                    </div>
                                                    {(() => {
                                                        const allHere = subjects.length
                                                            ? (matrix.cells[matrixCellKey(row.campus_id, row.section_id, subjects[0].subject_id)] ?? []).filter((t) => t.kind === "all")
                                                            : [];
                                                        return allHere.length ? (
                                                            <div className="mt-1 max-w-[15rem] text-[11px] leading-snug text-zinc-400" title={ALL_HINT}>
                                                                All subjects:{" "}
                                                                {allHere.map((t, j) => (
                                                                    <Fragment key={t.employee_id}>
                                                                        {j > 0 && ", "}
                                                                        <Link href={`/hr/employees?id=${t.employee_id}`} className="hover:text-zinc-600 hover:underline">
                                                                            {t.name}
                                                                        </Link>
                                                                    </Fragment>
                                                                ))}
                                                            </div>
                                                        ) : null;
                                                    })()}
                                                    {!row.offered && (
                                                        <div className="text-[11px] font-semibold text-amber-600" title="Teachers are linked to this section, but the class doesn't run it at this campus">
                                                            Not a section here
                                                        </div>
                                                    )}
                                                </td>
                                                {subjects.map((s) => {
                                                    const key = matrixCellKey(row.campus_id, row.section_id, s.subject_id);
                                                    const teachers = (matrix.cells[key] ?? []).filter((t) => t.kind === "specific");
                                                    const groups = matrix.groups?.[key] ?? [];
                                                    return (
                                                        <td key={s.subject_id} className="px-2 py-2">
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                {teachers.map((t) => (
                                                                    <span
                                                                            key={`s${t.employee_id}`}
                                                                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 py-0.5 pl-2 pr-1 text-xs font-medium text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200"
                                                                        >
                                                                            {t.name}
                                                                            {canEdit && (
                                                                                <button
                                                                                    onClick={() => void removeTeacher(row, s, t.employee_id)}
                                                                                    disabled={!!busy}
                                                                                    className="rounded-full p-0.5 hover:bg-indigo-100 disabled:opacity-50 dark:hover:bg-indigo-900"
                                                                                    aria-label={`Take ${t.name} off ${s.label} in ${row.section}`}
                                                                                >
                                                                                    <X className="h-3 w-3" />
                                                                                </button>
                                                                            )}
                                                                        </span>
                                                                ))}
                                                                {groups.map((g) => (
                                                                    <Link
                                                                        key={`g${g.group_id}`}
                                                                        href="/hr/teaching-groups"
                                                                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 hover:border-emerald-400 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                                                                        title={`Teaching group${g.label ? ` "${g.label}"` : ""}: ${g.students} student${g.students === 1 ? "" : "s"} in ${row.section}. Change it on Teaching Groups.`}
                                                                    >
                                                                        <Users className="h-3 w-3" />
                                                                        {g.name}
                                                                        {g.label && <span className="font-normal opacity-75">· {g.label}</span>}
                                                                        <span className="font-normal opacity-75">· {g.students}</span>
                                                                    </Link>
                                                                ))}
                                                                {busy === key ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                                                                ) : (
                                                                    canEdit &&
                                                                    row.offered && (
                                                                        <button
                                                                            onClick={() => setPicking({ row, subject: s })}
                                                                            disabled={!!busy}
                                                                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-dashed border-zinc-300 text-zinc-400 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50 dark:border-zinc-700"
                                                                            aria-label={`Add a ${s.label} teacher in ${row.section}`}
                                                                            title="Add a teacher"
                                                                        >
                                                                            <Plus className="h-3 w-3" />
                                                                        </button>
                                                                    )
                                                                )}
                                                            </div>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </>
            ) : null}

            {picking && matrix && (
                <TeacherPicker
                    title={`${picking.subject.label} in ${matrix.class.description}-${picking.row.section}${manyCampuses ? ` (${picking.row.campus})` : ""}`}
                    campusId={picking.row.campus_id}
                    exclude={(matrix.cells[matrixCellKey(picking.row.campus_id, picking.row.section_id, picking.subject.subject_id)] ?? []).map((t) => t.employee_id)}
                    onPick={(t) => void addTeacher(picking, t)}
                    onClose={() => setPicking(null)}
                />
            )}

            {copying && matrix && (
                <SameForAll
                    matrix={matrix}
                    subject={copying}
                    rows={offeredRows}
                    showCampus={manyCampuses}
                    onClose={() => setCopying(null)}
                    onDone={async () => {
                        setCopying(null);
                        await load();
                    }}
                />
            )}
        </div>
    );
}

/** The "+" picker: server-side search of active staff, the section's campus first. */
function TeacherPicker({
    title,
    campusId,
    exclude,
    onPick,
    onClose,
}: {
    title: string;
    campusId: number;
    exclude: number[];
    onPick: (t: TeacherHit) => void;
    onClose: () => void;
}) {
    const [q, setQ] = useState("");
    const [debounced, setDebounced] = useState("");
    // The hits and the search they answer, so a stale answer is never shown as the current one.
    const [result, setResult] = useState<{ q: string; hits: TeacherHit[] }>({ q: "", hits: [] });

    useEffect(() => {
        const t = setTimeout(() => setDebounced(q.trim()), 250);
        return () => clearTimeout(t);
    }, [q]);

    useEffect(() => {
        if (!debounced) return;
        let gone = false;
        teacherSubjectsService
            .searchTeachers(debounced, campusId)
            .then((hits) => !gone && setResult({ q: debounced, hits }))
            .catch((err) => {
                if (gone) return;
                toast.error(subjectErrMsg(err, "Couldn't search"));
                setResult({ q: debounced, hits: [] });
            });
        return () => {
            gone = true;
        };
    }, [debounced, campusId]);

    const hits = result.q === debounced ? result.hits : [];
    const shown = hits.filter((h) => !exclude.includes(h.id));
    const typing = q.trim() !== debounced || result.q !== debounced;

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24" role="dialog" aria-modal="true" onClick={onClose}>
            <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Add a teacher</h2>
                    <button onClick={onClose} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Close">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <p className="text-sm text-zinc-500">{title}</p>
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                    <input
                        autoFocus
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Name or employee code"
                        aria-label="Search teachers"
                        className="h-9 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                </div>
                <div className="max-h-72 overflow-y-auto">
                    {!q.trim() ? (
                        <p className="py-3 text-center text-sm text-zinc-400">Type a name or code. This campus&apos;s staff come first.</p>
                    ) : typing ? (
                        <p className="flex items-center justify-center gap-2 py-3 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Searching…</p>
                    ) : !shown.length ? (
                        <p className="py-3 text-center text-sm text-zinc-400">
                            {hits.length ? "Everyone found already teaches it here." : `No active staff match "${debounced}".`}
                        </p>
                    ) : (
                        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {shown.map((h) => (
                                <li key={h.id}>
                                    <button onClick={() => onPick(h)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/30">
                                        <span className="font-semibold text-zinc-800 dark:text-zinc-100">{h.full_name ?? `#${h.id}`}</span>
                                        <span className="text-xs text-zinc-400">
                                            {h.employee_code ?? ""}
                                            {h.campus_id !== campusId && h.campus ? ` · ${h.campus}` : ""}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}

/** "Same for all sections": pick the section to copy from; the others shown get its teachers for the subject. */
function SameForAll({
    matrix,
    subject,
    rows,
    showCampus,
    onClose,
    onDone,
}: {
    matrix: TeacherMatrix;
    subject: Subject;
    rows: Row[];
    showCampus: boolean;
    onClose: () => void;
    onDone: () => Promise<void>;
}) {
    const rowKey = (r: Row) => `${r.campus_id}:${r.section_id}`;
    const specificAt = (r: Row) => (matrix.cells[matrixCellKey(r.campus_id, r.section_id, subject.subject_id)] ?? []).filter((t) => t.kind === "specific");
    const [from, setFrom] = useState(() => rowKey(rows.find((r) => specificAt(r).length) ?? rows[0]));
    const [saving, setSaving] = useState(false);
    const source = rows.find((r) => rowKey(r) === from) ?? rows[0];
    const targets = rows.filter((r) => rowKey(r) !== rowKey(source));
    const teachers = specificAt(source);
    const label = (r: Row) => `${matrix.class.description}-${r.section}${showCampus ? ` (${r.campus})` : ""}`;

    const run = async () => {
        setSaving(true);
        try {
            const r = await teacherSubjectsService.copy({
                class_id: matrix.class.id,
                subject_id: subject.subject_id,
                year: matrix.academic_year,
                from: { campus_id: source.campus_id, section_id: source.section_id },
                to: targets.map((t) => ({ campus_id: t.campus_id, section_id: t.section_id })),
            });
            toast.success(r.changes.length ? `${r.changes.length} change${r.changes.length === 1 ? "" : "s"} saved` : "Already the same everywhere");
            await onDone();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't copy"));
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{subject.label}: same for all sections</h2>
                <label className="block space-y-1">
                    <span className="block text-xs font-bold uppercase text-zinc-400">Copy from</span>
                    <select value={from} onChange={(e) => setFrom(e.target.value)} className={`${select} w-full`} aria-label="Copy from section">
                        {rows.map((r) => (
                            <option key={rowKey(r)} value={rowKey(r)}>{label(r)}</option>
                        ))}
                    </select>
                </label>
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                    {teachers.length ? (
                        <>
                            <span className="font-semibold">{teachers.map((t) => t.name).join(", ")}</span> will teach {subject.label} in{" "}
                        </>
                    ) : (
                        <>Nobody is set for {subject.label} in {label(source)}, so {subject.label} teachers are taken off </>
                    )}
                    the other {targets.length} section{targets.length === 1 ? "" : "s"} shown
                    {teachers.length ? ", and any other teacher set for it there is taken off" : ""}. Teachers on All subjects are not changed.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                    <button onClick={onClose} disabled={saving} className={btnGhost}>Cancel</button>
                    <button onClick={() => void run()} disabled={saving || !targets.length} className={btnPrimary}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                        Set in {targets.length} section{targets.length === 1 ? "" : "s"}
                    </button>
                </div>
            </div>
        </div>
    );
}
