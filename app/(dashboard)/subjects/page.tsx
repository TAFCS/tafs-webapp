"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Copy, Layers, ListTree, Loader2, Plus, RefreshCw, Search } from "lucide-react";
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
    type TreeSummary,
} from "@/lib/subject-trees.service";

const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

function nextYear(y: string) {
    const m = /^(\d{4})-(\d{4})$/.exec(y);
    return m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : y;
}

function TreeBadge({ t }: { t: TreeSummary }) {
    return (
        <span className="text-xs text-zinc-500">
            {t.node_count} subject{t.node_count === 1 ? "" : "s"}
            {t.overridden_count > 0 && ` · ${t.overridden_count} changed`}
            {t.own_count > 0 && ` · ${t.own_count} added`}
            {t.removed_count > 0 && ` · ${t.removed_count} removed`}
        </span>
    );
}

/**
 * TAFSD-736: Subjects. One catalogue of subjects; each segment arranges them
 * into a template for the year, and each class inherits it and changes what it
 * needs. Students take the compulsory subjects plus the electives chosen for them.
 */
export default function SubjectsPage() {
    const access = useSubjectsAccess();
    const [tab, setTab] = useState<"trees" | "catalogue">("trees");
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
            toast.error(subjectErrMsg(err, "Couldn't load subject trees"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const canTrees = access.can("trees.manage");

    const build = async (key: string, body: Parameters<typeof subjectTreesService.createTree>[0]) => {
        setBusy(key);
        try {
            const t = await subjectTreesService.createTree(body);
            toast.success(`Built: ${t.nodes.filter((n) => !n.is_removed).length} subjects`);
            await load(year);
        } catch (err) {
            toast.error(subjectErrMsg(err, "Couldn't build the tree"));
        } finally {
            setBusy(null);
        }
    };

    const copyYear = async () => {
        if (!overview) return;
        const to = nextYear(overview.academic_year);
        if (!confirm(`Copy every ${overview.academic_year} template and class tree into ${to}? Trees that already exist in ${to} are left alone.`)) return;
        setBusy("copy");
        try {
            const r = await subjectTreesService.copyYear(overview.academic_year, to);
            toast.success(`Copied ${r.created} tree(s) into ${to}`);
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

    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Subjects</h1>
                    <p className="mt-1 max-w-3xl text-sm text-zinc-500">
                        Subjects are declared once in the catalogue. Each segment arranges them into a template for the year, and each class
                        inherits it and changes what it needs: parts, papers, weights, Statement of Result labels, codes and electives.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <div className="flex rounded-xl border border-zinc-200 p-1 dark:border-zinc-700">
                        {(["trees", "catalogue"] as const).map((t) => (
                            <button
                                key={t}
                                onClick={() => setTab(t)}
                                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === t ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-300"}`}
                            >
                                {t === "trees" ? "Class trees" : "Catalogue"}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {tab === "catalogue" ? (
                <CatalogueTab canEdit={access.can("catalogue.manage")} />
            ) : (
                <>
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">Academic year</label>
                        <select
                            value={year ?? ""}
                            onChange={(e) => void load(e.target.value)}
                            className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                        >
                            {yearOptions.map((y) => (
                                <option key={y} value={y}>{y}</option>
                            ))}
                        </select>
                        <button onClick={() => void load(year)} className={btnGhost}>
                            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
                        </button>
                        {canTrees && overview && (
                            <button onClick={() => void copyYear()} disabled={busy === "copy"} className={btnGhost}>
                                {busy === "copy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                                Start {nextYear(overview.academic_year)} from {overview.academic_year}
                            </button>
                        )}
                    </div>

                    {loading && !overview ? (
                        <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
                    ) : overview ? (
                        <div className="grid gap-4 lg:grid-cols-2">
                            {overview.segments.map((seg) => (
                                <div key={seg.id} className={card}>
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <div className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-zinc-50">
                                                <Layers className="h-4 w-4 text-indigo-500" /> {seg.name}
                                            </div>
                                            <div className="mt-0.5 text-xs text-zinc-500">
                                                Template: {seg.template ? <TreeBadge t={seg.template} /> : "not built yet"}
                                            </div>
                                        </div>
                                        {seg.template ? (
                                            <Link href={`/subjects/trees/${seg.template.id}`} className={btnGhost}>
                                                Template <ChevronRight className="h-4 w-4" />
                                            </Link>
                                        ) : canTrees ? (
                                            <button
                                                disabled={busy === `tpl-${seg.id}`}
                                                onClick={() => void build(`tpl-${seg.id}`, { academic_year: overview.academic_year, kind: "TEMPLATE", segment_id: seg.id, start_from: "EMPTY" })}
                                                className={btnPrimary}
                                            >
                                                {busy === `tpl-${seg.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Build template
                                            </button>
                                        ) : null}
                                    </div>
                                    <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
                                        {seg.classes.map((c) => (
                                            <ClassRow key={c.id} c={c} year={overview.academic_year} hasTemplate={!!seg.template} canTrees={canTrees} busy={busy} build={build} />
                                        ))}
                                        {!seg.classes.length && <li className="py-2 text-sm text-zinc-400">No classes in this segment.</li>}
                                    </ul>
                                </div>
                            ))}
                            {overview.unsegmented_classes.length > 0 && (
                                <div className={card}>
                                    <div className="text-base font-bold text-zinc-900 dark:text-zinc-50">Classes without a segment</div>
                                    <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
                                        {overview.unsegmented_classes.map((c) => (
                                            <ClassRow key={c.id} c={c} year={overview.academic_year} hasTemplate={false} canTrees={canTrees} busy={busy} build={build} />
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    ) : null}
                </>
            )}
        </div>
    );
}

function ClassRow({
    c,
    year,
    hasTemplate,
    canTrees,
    busy,
    build,
}: {
    c: OverviewClass;
    year: string;
    hasTemplate: boolean;
    canTrees: boolean;
    busy: string | null;
    build: (key: string, body: Parameters<typeof subjectTreesService.createTree>[0]) => Promise<void>;
}) {
    const key = `cls-${c.id}`;
    return (
        <li className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{c.description}</div>
                {c.tree ? (
                    <div className="flex items-center gap-1">
                        <TreeBadge t={c.tree} />
                        {!c.tree.template_id && <span className="text-xs text-amber-600"> · not linked to a template</span>}
                    </div>
                ) : (
                    <div className="text-xs text-zinc-400">No tree for {year}</div>
                )}
            </div>
            {c.tree ? (
                <Link href={`/subjects/trees/${c.tree.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
                    <ListTree className="h-4 w-4" /> Open
                </Link>
            ) : canTrees ? (
                <div className="flex gap-2">
                    {hasTemplate && (
                        <button disabled={busy === key} onClick={() => void build(key, { academic_year: year, kind: "CLASS", class_id: c.id, start_from: "TEMPLATE" })} className={btnPrimary}>
                            {busy === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} From template
                        </button>
                    )}
                    <button disabled={busy === key} onClick={() => void build(key, { academic_year: year, kind: "CLASS", class_id: c.id, start_from: "EMPTY" })} className={btnGhost}>
                        Empty
                    </button>
                </div>
            ) : null}
        </li>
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
