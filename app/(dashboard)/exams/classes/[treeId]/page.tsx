"use client";

import { JuniorTabulation } from "@/components/exams/JuniorTabulation";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { buttonCls } from "@/components/ui";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { ExamStaffButton } from "@/components/exams/ExamStaffButton";
import { StatusChip } from "@/components/exams/StatusChip";
import { examErrMsg, examRunsService, fmtDate, type TreeRuns } from "@/lib/exam-runs.service";

const btn = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold disabled:opacity-50";
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const btnGhost = `${btn} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;

/** TAFSD-762: one class's exams for the year. A new one asks only for a name. */
export default function ClassExamsPage({ params }: { params: Promise<{ treeId: string }> }) {
    const { treeId } = use(params);
    const id = Number(treeId);
    const router = useRouter();
    const access = useExamsAccess();

    const canManage = access.can("runs.manage");
    const [data, setData] = useState<TreeRuns | null>(null);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [name, setName] = useState("");
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await examRunsService.treeRuns(id));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't load this class's exams"));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void load();
    }, [load]);

    const create = async (n: string) => {
        if (!n.trim()) return;
        setSaving(true);
        try {
            const r = await examRunsService.create(id, n);
            router.push(`/exams/runs/${r.run.id}`);
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't create the exam"));
            setSaving(false);
        }
    };

    const showMarks = access.canManageAssignments || data?.runs.some(r => access.entryRole(r.id));
    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">{data?.tree.class.description ?? "…"} exams</h1>
                    <p className="mt-1 text-sm text-zinc-500">{data?.tree.academic_year}</p>
                </div>
                {canManage && !adding && (
                    <button onClick={() => setAdding(true)} className={btnPrimary}>
                        <Plus className="h-4 w-4" /> New exam
                    </button>
                )}
            </div>

            {adding && (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/20">
                    <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">Name of the exam</label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                            autoFocus
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && void create(name)}
                            placeholder="First Semester Exams"
                            maxLength={150}
                            className="h-9 w-80 rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                        />
                        <button onClick={() => void create(name)} disabled={saving || !name.trim()} className={btnPrimary}>
                            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create
                        </button>
                        <button onClick={() => { setAdding(false); setName(""); }} className={btnGhost}>Cancel</button>
                    </div>
                    {!!data?.suggestions.length && (
                        <div className="mt-3">
                            <p className="text-xs text-zinc-500">Already used in other classes this year. Pick one so every class spells it the same:</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {data.suggestions.map((s) => (
                                    <button
                                        key={s.name}
                                        onClick={() => setName(s.name)}
                                        className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 hover:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                                    >
                                        {s.name} <span className="font-normal text-zinc-400">· {s.class_count} {s.class_count === 1 ? "class" : "classes"}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {loading && !data ? (
                <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
            ) : data && data.runs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
                    No exams for {data.tree.class.description} yet.{canManage ? " Start one with New exam." : ""}
                </div>
            ) : data ? (
                <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-800/50">
                            <tr>
                                <th className="px-4 py-2">Exam</th>
                                <th className="px-4 py-2">Status</th>
                                <th className="px-4 py-2">Papers</th>
                                <th className="px-4 py-2">Subjects</th>
                                {showMarks && <th className="px-4 py-2">Marks</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {data.runs.map((r) => (
                                <tr key={r.id} className="cursor-pointer hover:bg-indigo-50/50 dark:hover:bg-indigo-950/20" onClick={() => router.push(`/exams/runs/${r.id}`)}>
                                    <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-50">
                                        <Link href={`/exams/runs/${r.id}`} className="hover:text-indigo-700">{r.name}</Link>
                                    </td>
                                    <td className="px-4 py-3">
                                        <StatusChip status={r.status} />
                                    </td>
                                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                                        {r.first_date ? (r.first_date === r.last_date ? fmtDate(r.first_date) : `${fmtDate(r.first_date, false)} – ${fmtDate(r.last_date)}`) : <span className="text-zinc-400">No dates yet</span>}
                                    </td>
                                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">{r.subject_count}</td>
                                    {showMarks && <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                                        <div className="flex flex-wrap gap-2">
                                            <ExamStaffButton id={r.id} label={data.tree.class.description + " · " + r.name} onSaved={() => void load()} />
                                            {access.isSuperAdmin && <JuniorTabulation id={r.id} level={data.tree.class.description} name={r.name} year={data.tree.academic_year} />}
                                            {access.entryRole(r.id) && <Link className={buttonCls("secondary", "sm")} href={`/exams/runs/${r.id}/marks`}>{access.entryRole(r.id) === "admin" ? "Review marks" : access.entryRole(r.id) === "maker" ? "Maker entry" : "Checker marks"}</Link>}
                                        </div>
                                    </td>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <p role="alert">This class is unavailable.</p>}
        </div>
    );
}
