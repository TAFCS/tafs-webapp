"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { examErrMsg, examRunsService, fmtDate, fmtMarks, fmtTime, type Timetable } from "@/lib/exam-runs.service";

/**
 * TAFSD-762: an exam's papers by date, one block per campus that runs the
 * class, with a plain print layout (one campus per page). A draft prints with
 * DRAFT on it.
 */
export default function ExamTimetablePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const [t, setT] = useState<Timetable | null>(null);

    useEffect(() => {
        examRunsService
            .timetable(Number(id))
            .then(setT)
            .catch((err) => toast.error(examErrMsg(err, "Couldn't load the timetable")));
    }, [id]);

    if (!t) return <div className="flex items-center gap-2 p-6 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
    const draft = t.run.status !== "PUBLISHED";

    return (
        <div className="space-y-5 p-6 print:space-y-0 print:p-0">
            <style>{`@media print { @page { size: A4; margin: 14mm; } .exam-tt-block { break-after: page; } .exam-tt-block:last-child { break-after: auto; } }`}</style>
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                <Link href={`/exams/runs/${t.run.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline">
                    <ArrowLeft className="h-4 w-4" /> Back to the exam
                </Link>
                <button onClick={() => window.print()} className="inline-flex h-9 items-center gap-2 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700">
                    <Printer className="h-4 w-4" /> Print
                </button>
            </div>
            {draft && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 print:hidden dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    This exam is a draft. The timetable prints with DRAFT on it until it is published.
                </p>
            )}

            {t.blocks.map((b) => (
                <section key={b.campus?.id ?? "all"} className="exam-tt-block relative rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 print:rounded-none print:border-0 print:p-0 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 print:dark:bg-white print:dark:text-black">
                    {draft && (
                        <div className="pointer-events-none absolute inset-0 hidden items-center justify-center print:flex">
                            <span className="-rotate-30 text-8xl font-black tracking-widest text-zinc-200">DRAFT</span>
                        </div>
                    )}
                    <header className="relative border-b-2 border-zinc-900 pb-3 dark:border-zinc-100 print:border-black">
                        <p className="text-xs font-bold uppercase tracking-widest text-zinc-500">{b.campus?.name ?? "All campuses"}</p>
                        <h1 className="mt-1 text-2xl font-black">{t.run.name}</h1>
                        <p className="text-sm font-semibold">
                            {t.tree.class.description} · {t.tree.academic_year}
                            {draft && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs font-bold text-amber-800 print:hidden">DRAFT</span>}
                        </p>
                    </header>
                    {b.papers.length === 0 ? (
                        <p className="relative py-6 text-sm text-zinc-500">No papers have dates yet.</p>
                    ) : (
                        <table className="relative mt-3 w-full border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-zinc-300 text-left text-xs uppercase tracking-wide text-zinc-500 print:border-black">
                                    <th className="py-2 pr-3">Date</th>
                                    <th className="py-2 pr-3">Time</th>
                                    <th className="py-2 pr-3">Paper</th>
                                    <th className="py-2 text-right">Marks</th>
                                </tr>
                            </thead>
                            <tbody>
                                {b.papers.map((p, i) => {
                                    const sameDay = i > 0 && b.papers[i - 1].paper_date === p.paper_date;
                                    return (
                                        <tr key={`${p.node_id}-${i}`} className={`align-top ${sameDay ? "" : "border-t border-zinc-200 print:border-zinc-400"}`}>
                                            <td className="whitespace-nowrap py-2 pr-3 font-semibold">{sameDay ? "" : fmtDate(p.paper_date)}</td>
                                            <td className="whitespace-nowrap py-2 pr-3">{[fmtTime(p.start_time), fmtTime(p.end_time)].filter(Boolean).join(" – ")}</td>
                                            <td className="py-2 pr-3">
                                                <div className="font-bold">{p.label}</div>
                                                {p.includes.length > 0 && <div className="text-xs text-zinc-500">{p.includes.join(", ")}</div>}
                                            </td>
                                            <td className="py-2 text-right">{fmtMarks(p.total)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </section>
            ))}
        </div>
    );
}
