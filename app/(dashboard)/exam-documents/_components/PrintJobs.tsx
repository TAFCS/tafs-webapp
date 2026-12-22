"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, History, Loader2, X, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import { downloadBlob, examPrintJobsService, type PrintJob, type PrintJobStatus, type PrintReportRow } from "@/lib/exam-documents.service";
import { errMsg, when } from "./format";

/**
 * TAFSD-661: print jobs on the Issued documents page, shown the way Bulk Voucher
 * Issuance shows its jobs: progress while it runs, then the merged PDF and a report
 * of who was printed, skipped or failed, and why.
 */

const STATUS: Record<PrintJobStatus, { label: string; cls: string }> = {
    RUNNING: { label: "Printing…", cls: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
    DONE: { label: "Done", cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" },
    PARTIAL: { label: "Done, some failed", cls: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" },
    FAILED: { label: "Failed", cls: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400" },
    INTERRUPTED: { label: "Interrupted", cls: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

export function JobStatusBadge({ status }: { status: PrintJobStatus }) {
    const s = STATUS[status] ?? STATUS.FAILED;
    return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${s.cls}`}>{s.label}</span>;
}

export async function downloadJobPdf(job: PrintJob) {
    try {
        const { blob, filename } = await examPrintJobsService.jobPdf(job.id);
        downloadBlob(blob, filename);
    } catch (err) {
        toast.error(errMsg(err, "Could not download the file"));
    }
}

/** The job just started on this page: progress, polled every 2 seconds, then its PDF and report. */
export function PrintJobPanel({ job, onClose, onReport }: { job: PrintJob; onClose: () => void; onReport: () => void }) {
    const running = job.status === "RUNNING";
    const pct = job.to_print > 0 ? Math.min(100, Math.round((job.processed / job.to_print) * 100)) : 100;
    return (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 flex-wrap">
                        Print job #{job.id} <JobStatusBadge status={job.status} />
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5 truncate">{job.label}</p>
                </div>
                {!running && (
                    <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-700" aria-label="Close">
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>

            {running && (
                <div>
                    <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-xs text-zinc-500 mt-1.5 tabular-nums">
                        {job.processed} of {job.to_print} drawn ({pct}%). You can leave this page; the job keeps running and stays in Print jobs.
                    </p>
                </div>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
                <span>
                    <strong className="text-emerald-700 dark:text-emerald-400">{running ? job.processed - job.failed : job.printed}</strong> printed
                </span>
                <span>
                    <strong>{job.skipped}</strong> skipped
                </span>
                {job.failed > 0 && (
                    <span>
                        <strong className="text-red-600">{job.failed}</strong> failed
                    </span>
                )}
            </div>
            {job.error && <p className="text-xs text-red-600">{job.error}</p>}

            {!running && (
                <div className="flex flex-wrap gap-2">
                    {job.has_pdf && (
                        <button
                            type="button"
                            onClick={() => downloadJobPdf(job)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold bg-primary text-white"
                        >
                            <Download className="h-4 w-4" /> Download {job.output === "ZIP" ? "zip" : "PDF"} ({job.printed})
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onReport}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                        <FileText className="h-4 w-4" /> Report
                    </button>
                </div>
            )}
        </div>
    );
}

const OUTCOMES: { id: PrintReportRow["outcome"]; label: string }[] = [
    { id: "PRINTED", label: "Printed" },
    { id: "SKIPPED", label: "Skipped" },
    { id: "FAILED", label: "Failed" },
];

/** Who a job printed, skipped or failed, and why. Loads the job with its report. */
export function PrintReportModal({ jobId, onClose }: { jobId: number; onClose: () => void }) {
    const [job, setJob] = useState<PrintJob | null>(null);
    const [shown, setShown] = useState<PrintReportRow["outcome"][]>([]);

    useEffect(() => {
        let live = true;
        examPrintJobsService
            .getJob(jobId)
            .then((j) => {
                if (live) setJob(j);
            })
            .catch((err) => {
                if (live) toast.error(errMsg(err, "Could not load the report"));
            });
        return () => {
            live = false;
        };
    }, [jobId]);

    const rows = useMemo(() => (job?.report ?? []).filter((r) => !shown.length || shown.includes(r.outcome)), [job, shown]);
    const count = (o: PrintReportRow["outcome"]) => (job?.report ?? []).filter((r) => r.outcome === o).length;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="print-report-title"
                className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-5 gap-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p id="print-report-title" className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 flex-wrap">
                            Print job #{jobId} report {job && <JobStatusBadge status={job.status} />}
                        </p>
                        {job && (
                            <p className="text-xs text-zinc-500 mt-0.5">
                                {job.label} · {when(job.created_at)} by {job.created_by}
                                {job.skip_printed ? " · skipped ones printed before" : ""}
                            </p>
                        )}
                    </div>
                    <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-700" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {!job ? (
                    <div className="flex justify-center py-10 text-zinc-400">
                        <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                ) : (
                    <>
                        <div className="flex flex-wrap items-center gap-2">
                            {OUTCOMES.map((o) => {
                                const on = shown.includes(o.id);
                                return (
                                    <button
                                        key={o.id}
                                        type="button"
                                        onClick={() => setShown((prev) => (on ? prev.filter((x) => x !== o.id) : [...prev, o.id]))}
                                        className={`h-8 px-3 rounded-lg text-xs font-semibold border ${
                                            on ? "border-primary bg-primary/10 text-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"
                                        }`}
                                    >
                                        {o.label} ({count(o.id)})
                                    </button>
                                );
                            })}
                            {shown.length > 0 && (
                                <button type="button" onClick={() => setShown([])} className="text-xs font-semibold text-zinc-500 hover:text-zinc-900">
                                    Show all
                                </button>
                            )}
                            {job.has_pdf && (
                                <button
                                    type="button"
                                    onClick={() => downloadJobPdf(job)}
                                    className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-primary text-white"
                                >
                                    <Download className="h-3.5 w-3.5" /> Download {job.output === "ZIP" ? "zip" : "PDF"} ({job.printed})
                                </button>
                            )}
                        </div>
                        {job.error && <p className="text-xs text-red-600">{job.error}</p>}
                        <div className="overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900">
                                    <tr className="text-left text-xs text-zinc-500">
                                        <th className="py-2 px-3 font-medium">Student</th>
                                        <th className="py-2 px-3 font-medium">Document</th>
                                        <th className="py-2 px-3 font-medium">Class</th>
                                        <th className="py-2 px-3 font-medium">Outcome</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-8 text-center text-zinc-400 text-sm">
                                                {job.status === "RUNNING" ? "Still printing. Open the report again when it's done." : "Nothing here."}
                                            </td>
                                        </tr>
                                    ) : (
                                        rows.map((r, i) => (
                                            <tr key={`${r.document_id}-${i}`} className="border-t border-zinc-100 dark:border-zinc-800/60 align-top">
                                                <td className="py-2 px-3">
                                                    <div className="font-medium text-zinc-900 dark:text-zinc-100">{r.name}</div>
                                                    {r.cc != null && <div className="text-xs text-zinc-500">C.C. # {r.cc}</div>}
                                                </td>
                                                <td className="py-2 px-3 text-xs">
                                                    {r.serial ? `#${r.serial} ` : ""}
                                                    <span className="text-zinc-500">{r.doc_type}</span>
                                                    <div className="text-zinc-500">{r.schedule}</div>
                                                </td>
                                                <td className="py-2 px-3 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                                    {r.class}
                                                    {r.section ? ` – ${r.section}` : ""}
                                                </td>
                                                <td className="py-2 px-3 text-xs">
                                                    <span
                                                        className={`inline-flex items-center gap-1 font-semibold ${
                                                            r.outcome === "PRINTED" ? "text-emerald-700 dark:text-emerald-400" : r.outcome === "FAILED" ? "text-red-600" : "text-zinc-600"
                                                        }`}
                                                    >
                                                        {r.outcome === "PRINTED" ? <CheckCircle2 className="h-3.5 w-3.5" /> : r.outcome === "FAILED" ? <XCircle className="h-3.5 w-3.5" /> : null}
                                                        {OUTCOMES.find((o) => o.id === r.outcome)?.label}
                                                    </span>
                                                    {r.reason && <div className="text-zinc-500">{r.reason}</div>}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

/** Recent print jobs: your own, or everyone's with unrestricted access. */
export function PrintJobsModal({ onClose, onOpenReport }: { onClose: () => void; onOpenReport: (jobId: number) => void }) {
    const [jobs, setJobs] = useState<PrintJob[] | null>(null);

    useEffect(() => {
        let live = true;
        examPrintJobsService
            .listJobs()
            .then((j) => {
                if (live) setJobs(j);
            })
            .catch((err) => {
                if (live) {
                    toast.error(errMsg(err, "Could not load print jobs"));
                    setJobs([]);
                }
            });
        return () => {
            live = false;
        };
    }, []);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="print-jobs-title"
                className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-5 gap-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3">
                    <p id="print-jobs-title" className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        <History className="h-5 w-5 text-primary" /> Print jobs
                    </p>
                    <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-700" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                {!jobs ? (
                    <div className="flex justify-center py-10 text-zinc-400">
                        <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                ) : jobs.length === 0 ? (
                    <p className="py-10 text-center text-sm text-zinc-400">No print jobs yet.</p>
                ) : (
                    <div className="overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
                        {jobs.map((j) => (
                            <div key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                <div className="flex-1 min-w-[14rem]">
                                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 flex-wrap">
                                        #{j.id} <JobStatusBadge status={j.status} />
                                    </p>
                                    <p className="text-xs text-zinc-500 truncate">{j.label}</p>
                                    <p className="text-xs text-zinc-400">
                                        {when(j.created_at)} by {j.created_by}
                                    </p>
                                </div>
                                <div className="text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                    {j.printed} printed · {j.skipped} skipped{j.failed ? ` · ${j.failed} failed` : ""}
                                </div>
                                <div className="flex gap-2">
                                    {j.has_pdf && (
                                        <button
                                            type="button"
                                            onClick={() => downloadJobPdf(j)}
                                            className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold bg-primary text-white"
                                        >
                                            <Download className="h-3.5 w-3.5" /> {j.output === "ZIP" ? "Zip" : "PDF"}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => onOpenReport(j.id)}
                                        className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700"
                                    >
                                        <FileText className="h-3.5 w-3.5" /> Report
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
