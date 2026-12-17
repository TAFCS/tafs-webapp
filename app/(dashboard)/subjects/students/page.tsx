"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Loader2, Search, Users } from "lucide-react";
import toast from "react-hot-toast";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import { subjectErrMsg, subjectTreesService, type Overview, type StudentSubjectsGrid } from "@/lib/subject-trees.service";

const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const select = "h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-900";
const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";

const idList = (v: string | null) => (v ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);

type Student = StudentSubjectsGrid["students"][number];
type Ask = { student: Student; nodeId: number; subject: string; groups: Student["groups"][number] };

/**
 * TAFSD-778: Student subjects. One class and year: its students down the side,
 * its electives (not compulsory, or in an option group) across the top. A tick
 * starts the subject today; an untick ends it today. Compulsory subjects need
 * nothing here. Teaching groups write to the same record, so a student enrolled
 * in a group shows ticked, and unticking asks before taking them out of it.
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
    const [busy, setBusy] = useState<string | null>(null);
    const [ask, setAsk] = useState<Ask | null>(null);
    const [q, setQ] = useState(qParam);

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

    const classGroups = useMemo(() => {
        if (!overview) return [];
        return [
            ...overview.segments.map((s) => ({ name: s.name, classes: s.classes })),
            ...(overview.unsegmented_classes.length ? [{ name: "Other classes", classes: overview.unsegmented_classes }] : []),
        ].filter((g) => g.classes.length);
    }, [overview]);

    const tick = async (s: Student, nodeId: number) => {
        const key = `${s.cc}-${nodeId}`;
        setBusy(key);
        try {
            await subjectTreesService.tickStudentSubject(s.cc, nodeId);
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
        } finally {
            setBusy(null);
        }
    };

    const untick = async (s: Student, nodeId: number, removeFromGroups: boolean) => {
        const key = `${s.cc}-${nodeId}`;
        setBusy(key);
        try {
            const r = await subjectTreesService.untickStudentSubject(s.cc, nodeId, removeFromGroups);
            if (r.removed_from_groups.length) toast.success(`Removed from ${r.removed_from_groups.length === 1 ? "the teaching group" : `${r.removed_from_groups.length} teaching groups`}`);
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
        } finally {
            setBusy(null);
        }
    };

    const onCell = (s: Student, nodeId: number, label: string) => {
        if (!canEdit) return;
        const ticked = s.ticked.includes(nodeId);
        if (!ticked) return void tick(s, nodeId);
        const groups = s.groups[nodeId] ?? [];
        if (groups.length) return setAsk({ student: s, nodeId, subject: label, groups });
        void untick(s, nodeId, false);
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
                        <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                            <table className="w-full text-sm">
                                <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-800/50">
                                    <tr>
                                        <th className="sticky left-0 z-10 bg-zinc-50 px-3 py-2 dark:bg-zinc-800">Student ({grid.students.length})</th>
                                        {electives.map((e) => (
                                            <th key={e.id} className="px-2 py-2 text-center font-semibold">
                                                {e.label}
                                                {e.option_group_id && <div className="font-normal text-zinc-400">{groupName(e.option_group_id)}</div>}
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
                                        grid.students.map((s) => (
                                            <tr key={s.cc} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30">
                                                <td className="sticky left-0 z-10 bg-white px-3 py-2 dark:bg-zinc-900">
                                                    <div className="font-semibold text-zinc-800 dark:text-zinc-100">{s.full_name}</div>
                                                    <div className="text-xs text-zinc-400">
                                                        CC {s.cc}{s.gr_number ? ` · ${s.gr_number}` : ""}{s.section ? ` · ${s.section}` : ""}
                                                    </div>
                                                </td>
                                                {electives.map((e) => {
                                                    const key = `${s.cc}-${e.id}`;
                                                    const groups = s.groups[e.id] ?? [];
                                                    const ticked = s.ticked.includes(e.id);
                                                    return (
                                                        <td key={e.id} className="px-2 py-2 text-center align-middle">
                                                            {s.not_offered.includes(e.id) ? (
                                                                <span className="text-xs text-zinc-300" title="Not offered at this student's campus">—</span>
                                                            ) : busy === key ? (
                                                                <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                                                            ) : (
                                                                <input
                                                                    type="checkbox"
                                                                    className="h-4 w-4 accent-indigo-600"
                                                                    disabled={!canEdit || !!busy}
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
                                    void untick(a.student, a.nodeId, true);
                                }}
                                className={`${btn} bg-red-600 text-white hover:bg-red-700`}
                            >
                                Yes, remove from the group
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
