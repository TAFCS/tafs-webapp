"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useExamsAccess } from "@/hooks/use-exams-access";
import {
    examErrMsg,
    examRunsService,
    fmtDate,
    fmtTime,
    type SoeImportClass,
    type SoeImportPreview,
    type SoeImportResult,
} from "@/lib/exam-runs.service";

const card = "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

const STATUS: Record<SoeImportClass["status"], { label: string; cls: string }> = {
    READY: { label: "Will import", cls: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300" },
    EXISTS: { label: "Already there", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" },
    NO_TREE: { label: "No subjects", cls: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800" },
    NO_PAPERS: { label: "No papers", cls: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800" },
    NOTHING_MATCHED: { label: "Nothing matched", cls: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" },
};

const time = (s: string | null, e: string | null) => (s ? `${fmtTime(s)}${e ? ` – ${fmtTime(e)}` : ""}` : "");

export default function SoeImportPage() {
    return (
        <Suspense fallback={<div className="p-6 text-sm text-zinc-500">Loading…</div>}>
            <SoeImport />
        </Suspense>
    );
}

/**
 * TAFSD-768: build Draft exams from the SOE schedules already made. The backend
 * matches each paper to the class's subject rows; this page shows what it found,
 * what it left out and why, then imports the schedules ticked.
 */
function SoeImport() {
    const year = useSearchParams().get("year") ?? undefined;
    const { can, canFillSubjects } = useExamsAccess();
    const canManage = can("runs.manage");
    const [preview, setPreview] = useState<SoeImportPreview | null>(null);
    const [picked, setPicked] = useState<Set<number>>(new Set());
    const [open, setOpen] = useState<Set<string>>(new Set());
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<SoeImportResult | null>(null);
    const [fillRequested, setFill] = useState(true);
    const fill = canFillSubjects && fillRequested;

    const load = useCallback(async () => {
        try {
            const p = await examRunsService.soeImportPreview(year, fill);
            setPreview(p);
            setPicked((old) => (old.size ? old : new Set(p.schedules.filter((s) => !s.looks_like_test).map((s) => s.id))));
        } catch (err) {
            toast.error(examErrMsg(err, "Couldn't read the SOE schedules"));
        }
    }, [year, fill]);

    useEffect(() => {
        void load();
    }, [load]);

    const shown = useMemo(() => (preview?.classes ?? []).filter((c) => c.schedule_ids.some((id) => picked.has(id))), [preview, picked]);
    const ready = shown.filter((c) => c.status === "READY");
    const fillCount = ready.reduce((n, c) => n + (c.fill?.length ?? 0), 0);

    const toggle = <T,>(set: Set<T>, v: T) => {
        const next = new Set(set);
        if (next.has(v)) next.delete(v);
        else next.add(v);
        return next;
    };

    const runImport = async () => {
        if (!preview || ready.length === 0) return;
        setBusy(true);
        try {
            const r = await examRunsService.soeImport(preview.academic_year, [...picked], fill);
            setResult(r);
            const made = r.results.filter((x) => x.status === "CREATED").length;
            const added = r.results.reduce((n, x) => n + (x.added_rows ?? 0), 0);
            toast.success(`${made} draft ${made === 1 ? "exam" : "exams"} created${added ? `, ${added} subject rows added` : ""}`);
            await load();
        } catch (err) {
            toast.error(examErrMsg(err, "The import failed"));
        } finally {
            setBusy(false);
        }
    };

    if (!preview) {
        return (
            <div className="flex items-center gap-2 p-6 text-sm text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Reading the SOE schedules…
            </div>
        );
    }

    return (
        <div className="space-y-5 p-6">
            <div>
                <Link href="/exams" className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-indigo-600">
                    <ArrowLeft className="h-4 w-4" /> Exams
                </Link>
                <h1 className="mt-2 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Import from SOE schedules · {preview.academic_year}</h1>
                <p className="mt-1 max-w-3xl text-sm text-zinc-500">
                    Each schedule becomes a <b>Draft</b> exam for each of its classes, with the papers ticked and dated on the class&apos;s subjects. No marks are set and nothing is
                    published. When the import isn&apos;t sure, it leaves that part out and lists it below so you can finish it by hand.
                </p>
            </div>

            {result && (
                <section className={`${card} border-emerald-200 dark:border-emerald-900`}>
                    <h2 className="text-sm font-bold text-emerald-700">Import finished</h2>
                    <ul className="mt-2 space-y-1 text-sm">
                        {result.results.map((r, i) => (
                            <li key={i} className="flex flex-wrap items-center gap-2">
                                {r.status === "CREATED" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <span className="h-4 w-4 text-center text-zinc-400">–</span>}
                                <span className="font-semibold">{r.class}</span>
                                <span className="text-zinc-500">{r.name}</span>
                                {r.run_id ? (
                                    <Link href={`/exams/runs/${r.run_id}`} className="text-indigo-600 hover:underline">
                                        Open
                                    </Link>
                                ) : null}
                                {r.status === "SKIPPED" && r.reason && <span className="text-xs text-zinc-500">{r.reason}</span>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section className={card}>
                <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500">Schedules</h2>
                {preview.schedules.length === 0 ? (
                    <p className="mt-2 text-sm text-zinc-500">There are no SOE schedules for {preview.academic_year}.</p>
                ) : (
                    <div className="mt-2 space-y-1.5">
                        {preview.schedules.map((s) => (
                            <label key={s.id} className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                                <input type="checkbox" checked={picked.has(s.id)} onChange={() => setPicked((p) => toggle(p, s.id))} className="h-4 w-4 accent-indigo-600" />
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{s.title}</span>
                                <span className="text-zinc-500">
                                    #{s.id} · {s.classes.join(", ")} · {s.campuses.join(", ")} · {s.paper_count} papers
                                </span>
                                {s.status !== "PUBLISHED" && <span className="rounded-full bg-zinc-100 px-2 text-xs text-zinc-500 dark:bg-zinc-800">{s.status.toLowerCase()}</span>}
                                {s.looks_like_test && <span className="rounded-full bg-amber-50 px-2 text-xs text-amber-700">looks like a test, left unticked</span>}
                            </label>
                        ))}
                    </div>
                )}
            </section>

            {canFillSubjects && <label className={`${card} flex cursor-pointer items-start gap-3 text-sm`}>
                <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
                <span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">Also fill in Subjects where the SOE shows something missing</span>
                    {fill && fillCount > 0 && <span className="text-indigo-700 dark:text-indigo-300"> · {fillCount} rows to add</span>}
                    <span className="mt-0.5 block text-zinc-500">
                        Adds a subject a class has no row for when the paper&apos;s name and code agree (9700 → BIOLOGY), and splits a subject sat in several papers at
                        different times into its papers (P1 / P2, 9700/12, theory / practical), coded like the existing parts. Subjects that already have parts are
                        left alone. Everything added is listed under each class and can be changed in Subjects afterwards.
                    </span>
                </span>
            </label>}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    <b>{ready.length}</b> {ready.length === 1 ? "exam" : "exams"} to import
                    {shown.length > ready.length && <span className="text-zinc-500"> · {shown.length - ready.length} skipped</span>}
                </p>
                {canManage && (
                    <button
                        type="button"
                        onClick={() => void runImport()}
                        disabled={busy || ready.length === 0}
                        className="inline-flex h-9 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />} Import {ready.length} as drafts
                    </button>
                )}
            </div>

            <div className="space-y-3">
                {shown.map((c) => {
                    const key = `${c.class_id}|${c.name}`;
                    const isOpen = open.has(key);
                    const unmatched = (c.papers ?? []).reduce((n, p) => n + p.unmatched.length, 0);
                    const undated = c.undated?.length ?? 0;
                    return (
                        <section key={key} className={card}>
                            <button type="button" onClick={() => setOpen((o) => toggle(o, key))} className="flex w-full flex-wrap items-center gap-2 text-left">
                                {isOpen ? <ChevronDown className="h-4 w-4 text-zinc-400" /> : <ChevronRight className="h-4 w-4 text-zinc-400" />}
                                <span className="text-base font-bold text-zinc-900 dark:text-zinc-50">{c.class}</span>
                                <span className="text-sm text-zinc-500">{c.name}</span>
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                                {c.status === "READY" && (
                                    <span className="text-xs text-zinc-500">
                                        {c.ticked_count} rows ticked · {c.dates?.length ?? 0} dates
                                        {undated > 0 && <span className="text-amber-600"> · {undated} without a date</span>}
                                        {unmatched > 0 && <span className="text-amber-600"> · {unmatched} not matched</span>}
                                        {(c.fill?.length ?? 0) > 0 && <span className="text-indigo-600"> · adds {c.fill!.length} subject rows</span>}
                                    </span>
                                )}
                                {c.reason && <span className="text-xs text-zinc-500">{c.reason}</span>}
                                {c.existing_run_id ? (
                                    <Link href={`/exams/runs/${c.existing_run_id}`} onClick={(e) => e.stopPropagation()} className="text-xs text-indigo-600 hover:underline">
                                        Open
                                    </Link>
                                ) : null}
                            </button>

                            {isOpen && c.papers && (
                                <div className="mt-3 space-y-3">
                                    {(c.ignored_campuses?.length ?? 0) > 0 && (
                                        <p className="text-xs text-zinc-500">Not imported for {c.ignored_campuses!.join(", ")}: that campus doesn&apos;t run {c.class}.</p>
                                    )}
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="text-left text-xs uppercase tracking-wide text-zinc-400">
                                                <th className="py-1 pr-3 font-semibold">Date</th>
                                                <th className="py-1 pr-3 font-semibold">On the SOE</th>
                                                <th className="py-1 font-semibold">Subject rows</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {c.papers.map((p, i) => (
                                                <tr key={i} className="border-t border-zinc-100 align-top dark:border-zinc-800">
                                                    <td className="whitespace-nowrap py-1.5 pr-3 text-zinc-600">
                                                        {fmtDate(p.paper_date, false)}
                                                        <div className="text-xs text-zinc-400">{p.time_text}</div>
                                                    </td>
                                                    <td className="py-1.5 pr-3 font-medium">{p.subject}</td>
                                                    <td className="py-1.5">
                                                        {p.rows.map((r, j) => (
                                                            <div key={j}>
                                                                {r.label}
                                                                {r.part && <span className="text-xs text-zinc-500"> ({r.part})</span>}
                                                            </div>
                                                        ))}
                                                        {p.unmatched.map((u, j) => (
                                                            <div key={`u${j}`} className="text-amber-700">
                                                                “{u}” matches no subject row — left out
                                                            </div>
                                                        ))}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {(c.fill?.length ?? 0) > 0 && (
                                        <div className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
                                            <div className="font-semibold">Adds to {c.class}&apos;s subjects</div>
                                            <ul className="mt-1 space-y-0.5 pl-1">
                                                {c.fill!.map((f, i) => (
                                                    <li key={i}>
                                                        <span className="font-medium">{f.label}</span>
                                                        {f.paper_code && <span className="text-xs text-indigo-700/70 dark:text-indigo-300/70"> · {f.paper_code}</span>}
                                                        <span className="text-xs text-indigo-700/70 dark:text-indigo-300/70"> — {f.why}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                    {undated > 0 && (
                                        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                                            <div className="flex items-center gap-1.5 font-semibold">
                                                <AlertTriangle className="h-4 w-4" /> Ticked without a date
                                            </div>
                                            <ul className="mt-1 list-disc pl-5">
                                                {c.undated!.map((u, i) => (
                                                    <li key={i}>{u.reason}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                    {(c.dates?.length ?? 0) > 0 && (
                                        <details className="text-sm">
                                            <summary className="cursor-pointer text-zinc-500">Dates it will set ({c.dates!.length})</summary>
                                            <ul className="mt-1 space-y-0.5 pl-4 text-zinc-600 dark:text-zinc-400">
                                                {c.dates!.map((d, i) => (
                                                    <li key={i}>
                                                        {d.label}: {fmtDate(d.paper_date, false)} {time(d.start_time, d.end_time)}
                                                        <span className="text-xs text-zinc-400"> · {d.campus ?? "every campus"}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </details>
                                    )}
                                </div>
                            )}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
