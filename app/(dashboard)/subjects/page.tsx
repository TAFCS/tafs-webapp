"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Copy, GraduationCap, Loader2, Plus, Search, Users } from "lucide-react";
import toast from "react-hot-toast";
import { useSubjectsAccess } from "@/hooks/use-subjects-access";
import {
    SUBJECT_TYPE_LABEL,
    subjectErrMsg,
    subjectTreesService,
    type CatalogueSubject,
    type Overview,
    type OverviewClass,
    type SubjectType,
} from "@/lib/subject-trees.service";

const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

function nextYear(y: string) {
    const m = /^(\d{4})-(\d{4})$/.exec(y);
    return m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : y;
}

/**
 * TAFSD-736: Subjects. One admin sets up each class's subjects once a year
 * (15 Dec decision: no templates on screen). Each segment is a card of class
 * buttons; a class that is not set up yet is set up in one click, starting
 * from its segment's hidden template, else from another class of the segment.
 */
export default function SubjectsPage() {
    const access = useSubjectsAccess();
    const router = useRouter();
    const [tab, setTab] = useState<"classes" | "names">("classes");
    const [year, setYear] = useState<string | undefined>();
    const [overview, setOverview] = useState<Overview | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async (y?: string) => {
        setLoading(true);
        try {
            const o = await subjectTreesService.overview(y);
            setOverview(o);
            setYear(o.academic_year);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the classes"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const canTrees = access.can("trees.manage");

    /** Template if the segment has one, else a copy of another class in the segment, else empty. */
    const setUp = async (c: OverviewClass, segment: Overview["segments"][number] | null) => {
        if (!overview) return;
        const sibling = segment?.classes.find((x) => x.id !== c.id && x.tree);
        const body: Parameters<typeof subjectTreesService.createTree>[0] = segment?.template
            ? { academic_year: overview.academic_year, kind: "CLASS", class_id: c.id, start_from: "TEMPLATE" }
            : sibling?.tree
              ? { academic_year: overview.academic_year, kind: "CLASS", class_id: c.id, start_from: "COPY", copy_from_tree_id: sibling.tree.id }
              : { academic_year: overview.academic_year, kind: "CLASS", class_id: c.id, start_from: "EMPTY" };
        setBusy(`cls-${c.id}`);
        try {
            const t = await subjectTreesService.createTree(body);
            const n = t.nodes.filter((x) => !x.is_removed).length;
            toast.success(n ? `${c.description} set up with ${n} subjects` : `${c.description} set up. Add its subjects.`);
            router.push(`/subjects/trees/${t.tree.id}`);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't set up the class"));
            setBusy(null);
        }
    };

    const copyYear = async () => {
        if (!overview) return;
        const to = nextYear(overview.academic_year);
        if (!confirm(`Copy every class's ${overview.academic_year} subjects into ${to}? Classes already set up in ${to} are left alone.`)) return;
        setBusy("copy");
        try {
            const r = await subjectTreesService.copyYear(overview.academic_year, to);
            toast.success(`${to} is ready (${r.created} copied)`);
            await load(to);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't copy the year"));
        } finally {
            setBusy(null);
        }
    };

    const yearOptions = useMemo(() => {
        const ys = new Set(overview?.years ?? []);
        if (overview) ys.add(nextYear(overview.academic_year));
        return [...ys].sort();
    }, [overview]);

    const nothingYet = !!overview && overview.segments.every((s) => s.classes.every((c) => !c.tree));

    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Subjects</h1>
                    <p className="mt-1 max-w-2xl text-sm text-zinc-500">Pick a class to see and change its subjects.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={year ?? ""}
                        onChange={(e) => void load(e.target.value)}
                        aria-label="Academic year"
                        className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                    >
                        {yearOptions.map((y) => (
                            <option key={y} value={y}>{y}</option>
                        ))}
                    </select>
                    {canTrees && overview && nothingYet && overview.years.some((y) => y < overview.academic_year) && (
                        <button onClick={() => void copyYear()} disabled={busy === "copy"} className={btnGhost}>
                            {busy === "copy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                            Copy last year&apos;s subjects
                        </button>
                    )}
                </div>
            </div>

            {tab === "names" ? (
                <div className="space-y-4">
                    <button onClick={() => setTab("classes")} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
                        <ArrowLeft className="h-4 w-4" /> Back to classes
                    </button>
                    <CatalogueTab canEdit={access.can("catalogue.manage")} />
                </div>
            ) : loading && !overview ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : overview ? (
                <>
                    <div className="space-y-4">
                        {[...overview.segments.map((seg) => ({ seg, classes: seg.classes })), ...(overview.unsegmented_classes.length ? [{ seg: null, classes: overview.unsegmented_classes }] : [])]
                            .filter((g) => g.classes.length > 0)
                            .map(({ seg, classes }) => (
                                <section key={seg?.id ?? "none"} className={card}>
                                    <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">{seg?.name ?? "Other classes"}</h2>
                                    <div className="mt-3 flex flex-wrap gap-3">
                                        {classes.map((c) =>
                                            c.tree ? (
                                                <Link
                                                    key={c.id}
                                                    href={`/subjects/trees/${c.tree.id}`}
                                                    className="group min-w-[8.5rem] rounded-xl border border-zinc-200 px-4 py-3 hover:border-indigo-400 hover:bg-indigo-50 dark:border-zinc-700 dark:hover:bg-indigo-950/30"
                                                >
                                                    <div className="text-base font-bold text-zinc-900 group-hover:text-indigo-700 dark:text-zinc-50">{c.description}</div>
                                                    <div className="text-xs text-zinc-500">{c.tree.node_count} subjects</div>
                                                </Link>
                                            ) : (
                                                <button
                                                    key={c.id}
                                                    disabled={!canTrees || busy === `cls-${c.id}`}
                                                    onClick={() => void setUp(c, seg)}
                                                    className="min-w-[8.5rem] rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-left hover:border-indigo-400 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-indigo-950/30"
                                                >
                                                    <div className="text-base font-bold text-zinc-500">{c.description}</div>
                                                    <div className="flex items-center gap-1 text-xs font-semibold text-indigo-600">
                                                        {busy === `cls-${c.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                                                        {canTrees ? "Set up" : "Not set up"}
                                                    </div>
                                                </button>
                                            ),
                                        )}
                                    </div>
                                </section>
                            ))}
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                        <Link
                            href={`/subjects/students${overview.academic_year ? `?year=${overview.academic_year}` : ""}`}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline"
                        >
                            <Users className="h-4 w-4" /> Student subjects: who takes which elective
                        </Link>
                        <Link
                            href={`/subjects/teachers${overview.academic_year ? `?year=${overview.academic_year}` : ""}`}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline"
                        >
                            <GraduationCap className="h-4 w-4" /> Teacher subjects: who teaches what in each section
                        </Link>
                        <button onClick={() => setTab("names")} className="text-sm font-semibold text-zinc-500 hover:text-indigo-600 hover:underline">
                            Rename or switch off a subject
                        </button>
                    </div>
                </>
            ) : null}
        </div>
    );
}

function CatalogueTab({ canEdit }: { canEdit: boolean }) {
    const [rows, setRows] = useState<CatalogueSubject[]>([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState("");
    const [name, setName] = useState("");
    const [type, setType] = useState<SubjectType>("ACADEMIC");
    const [saving, setSaving] = useState(false);

    const [debounced, setDebounced] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setDebounced(q), 250);
        return () => clearTimeout(t);
    }, [q]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setRows(await subjectTreesService.catalogue(debounced));
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't load the catalogue"));
        } finally {
            setLoading(false);
        }
    }, [debounced]);

    useEffect(() => {
        void load();
    }, [load]);

    const add = async () => {
        if (!name.trim()) return;
        setSaving(true);
        try {
            await subjectTreesService.createSubject({ name: name.trim(), subject_type: type });
            setName("");
            toast.success("Added");
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't add the subject"));
        } finally {
            setSaving(false);
        }
    };

    const update = async (s: CatalogueSubject, body: Partial<{ name: string; subject_type: SubjectType; is_active: boolean }>) => {
        try {
            await subjectTreesService.updateSubject(s.id, body);
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't save"));
        }
    };

    const remove = async (s: CatalogueSubject) => {
        const used = s.usage.timetable_slots + s.usage.teaching_groups + s.usage.tree_nodes;
        if (!confirm(used ? `${s.name} is in use, so it will be switched off, not deleted. Continue?` : `Delete ${s.name}?`)) return;
        try {
            await subjectTreesService.removeSubject(s.id);
            await load();
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't remove it"));
        }
    };

    const shown = rows;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subjects" className="h-9 w-64 rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
                </div>
                {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder="New subject name" className="h-9 w-56 rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
                        <select value={type} onChange={(e) => setType(e.target.value as SubjectType)} className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
                            {Object.entries(SUBJECT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <button onClick={() => void add()} disabled={saving || !name.trim()} className={btnPrimary}>
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
                        </button>
                    </div>
                )}
            </div>
            <p className="text-xs text-zinc-500">
                One entry per subject for the whole school. Codes, labels and papers belong to each class&apos;s tree, not here.
            </p>
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-sm">
                    <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-800/50">
                        <tr>
                            <th className="px-4 py-2">Subject</th>
                            <th className="px-4 py-2">Type</th>
                            <th className="px-4 py-2">Used in</th>
                            <th className="px-4 py-2">Status</th>
                            <th className="px-4 py-2" />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {loading && !rows.length ? (
                            <tr><td colSpan={5} className="px-4 py-6 text-center text-zinc-400">{q !== debounced ? "Typing…" : "Loading…"}</td></tr>
                        ) : !shown.length ? (
                            <tr><td colSpan={5} className="px-4 py-6 text-center text-zinc-400">{debounced ? `No subject matches "${debounced}"` : "No subjects yet"}</td></tr>
                        ) : shown.map((s) => (
                            <tr key={s.id} className={s.is_active ? "" : "opacity-50"}>
                                <td className="px-4 py-2 font-semibold text-zinc-800 dark:text-zinc-100">
                                    {canEdit ? (
                                        <input
                                            defaultValue={s.name}
                                            onBlur={(e) => e.target.value.trim() && e.target.value.trim().toUpperCase() !== s.name && void update(s, { name: e.target.value })}
                                            className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 hover:border-zinc-200 focus:border-indigo-400 dark:hover:border-zinc-700"
                                        />
                                    ) : s.name}
                                    {s.code && <span className="ml-1 text-xs font-normal text-zinc-400" title="Old A-Level syllabus code, still read by statements of entry">({s.code})</span>}
                                </td>
                                <td className="px-4 py-2">
                                    <select disabled={!canEdit} value={s.subject_type} onChange={(e) => void update(s, { subject_type: e.target.value as SubjectType })} className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900">
                                        {Object.entries(SUBJECT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                    </select>
                                </td>
                                <td className="px-4 py-2 text-xs text-zinc-500">
                                    {s.usage.tree_nodes} tree node(s) · {s.usage.timetable_slots} timetable slot(s) · {s.usage.teaching_groups} teaching group(s)
                                </td>
                                <td className="px-4 py-2 text-xs">{s.is_active ? "Active" : "Switched off"}</td>
                                <td className="px-4 py-2 text-right">
                                    {canEdit && (s.is_active ? (
                                        <button onClick={() => void remove(s)} className="text-xs font-semibold text-red-600 hover:underline">Remove</button>
                                    ) : (
                                        <button onClick={() => void update(s, { is_active: true })} className="text-xs font-semibold text-indigo-600 hover:underline">Switch on</button>
                                    ))}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
