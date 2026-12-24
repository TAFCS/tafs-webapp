"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileInput, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { examErrMsg, examRunsService, type ExamOverview } from "@/lib/exam-runs.service";
import { useExamsAccess } from "@/hooks/use-exams-access";

const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

/**
 * TAFSD-762: Exams. Same start as Subjects: pick a year, then a class. Each
 * class's exams ("runs") are built on its subject tree, so a class without one
 * is sent to Subjects first.
 */
export default function ExamsPage() {
    const [overview, setOverview] = useState<ExamOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const { can, canViewSubjects, canManageAssignments } = useExamsAccess();
    const canManage = can("runs.manage");

    const load = useCallback(async (y?: string) => {
        setLoading(true);
        try {
            setOverview(await examRunsService.overview(y));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't load the classes"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const groups = overview
        ? [...overview.segments.map((seg) => ({ seg, classes: seg.classes })), ...(overview.unsegmented_classes.length ? [{ seg: null, classes: overview.unsegmented_classes }] : [])].filter(
              (g) => g.classes.length > 0,
          )
        : [];

    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Exams</h1>
                    <p className="mt-1 max-w-2xl text-sm text-zinc-500">Pick a class to see its exams, or start a new one.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {canManageAssignments && (
                        <Link href="/exams/assignments" className="rounded-xl bg-brand px-3 py-2 text-sm font-semibold text-white">
                            Assign staff
                        </Link>
                    )}
                    {canManage && (
                        <Link
                            href={`/exams/import${overview ? `?year=${overview.academic_year}` : ""}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold text-zinc-700 hover:border-indigo-400 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                            <FileInput className="h-4 w-4" /> Import from SOE schedules
                        </Link>
                    )}
                    <select
                        value={overview?.academic_year ?? ""}
                        onChange={(e) => void load(e.target.value)}
                        aria-label="Academic year"
                        className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-900"
                    >
                        {(overview?.years ?? []).map((y) => (
                            <option key={y} value={y}>{y}</option>
                        ))}
                    </select>
                </div>
            </div>

            {loading && !overview ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : (
                <div className="space-y-4">
                    {groups.map(({ seg, classes }) => (
                        <section key={seg?.id ?? "none"} className={card}>
                            <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">{seg?.name ?? "Other classes"}</h2>
                            <div className="mt-3 flex flex-wrap gap-3">
                                {classes.map((c) =>
                                    c.tree && c.tree.node_count > 0 ? (
                                        <Link
                                            key={c.id}
                                            href={`/exams/classes/${c.tree.id}`}
                                            className="group min-w-[8.5rem] rounded-xl border border-zinc-200 px-4 py-3 hover:border-indigo-400 hover:bg-indigo-50 dark:border-zinc-700 dark:hover:bg-indigo-950/30"
                                        >
                                            <div className="text-base font-bold text-zinc-900 group-hover:text-indigo-700 dark:text-zinc-50">{c.description}</div>
                                            <div className="text-xs text-zinc-500">
                                                {c.tree.run_count === 0 ? "No exams yet" : `${c.tree.run_count} ${c.tree.run_count === 1 ? "exam" : "exams"}`}
                                                {c.tree.published_count > 0 && <span className="text-emerald-600"> · {c.tree.published_count} published</span>}
                                            </div>
                                        </Link>
                                    ) : canViewSubjects ? (
                                        <Link
                                            key={c.id}
                                            href={c.tree ? `/subjects/trees/${c.tree.id}` : "/subjects"}
                                            title="Exams are built on the class's subjects"
                                            className="min-w-[8.5rem] rounded-xl border border-dashed border-zinc-300 px-4 py-3 hover:border-indigo-400 dark:border-zinc-700"
                                        >
                                            <div className="text-base font-bold text-zinc-400">{c.description}</div>
                                            <div className="text-xs font-semibold text-amber-600">Set up subjects first</div>
                                        </Link>
                                    ) : (
                                        <div key={c.id} className="rounded-xl border border-line p-3 text-sm text-ink-2">
                                            {c.description} · No subjects available
                                        </div>
                                    ),
                                )}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}
