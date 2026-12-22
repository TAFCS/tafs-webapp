"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Building2, FileArchive, FileStack, GraduationCap, History, Layers, ListChecks, Loader2, Printer, RotateCcw, ScrollText, Search, Smartphone, X, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import {
    DOC_TYPE_LABELS,
    PRINT_JOB_MAX,
    downloadBlob,
    examPrintJobsService,
    type DocSource,
    type ExamDocType,
    type IssuedDocument,
    type IssuedDocumentFilterOptions,
    type IssuedDocumentFilters,
    type IssuedDocumentsPage,
    type PrintJob,
    type PrintJobOutput,
    type PrintedFilter,
    type ReleaseFilter,
} from "@/lib/exam-documents.service";
import { useExamDocumentsAccess } from "@/hooks/use-exam-documents-access";
import { errMsg, when } from "../_components/format";
import { PrintJobPanel, PrintJobsModal, PrintReportModal } from "../_components/PrintJobs";

const PAGE_SIZE = 50;

const ids = (v: string | null) =>
    (v ?? "")
        .split(",")
        .map(Number)
        .filter((x) => Number.isInteger(x) && x > 0);
const words = <T extends string>(v: string | null, allowed: readonly T[]) => (v ?? "").split(",").filter((x): x is T => (allowed as readonly string[]).includes(x));

const DOC_TYPES = ["ADMIT_CARD", "STATEMENT_OF_ENTRY"] as const;
const SOURCES = ["AUTO", "STAFF"] as const;
const RELEASED = ["RELEASED", "NOT_RELEASED"] as const;
const PRINTED = ["PRINTED", "NOT_PRINTED"] as const;
const SOURCE_OPTIONS = [
    { id: "AUTO" as DocSource, label: "Auto (payment)" },
    { id: "STAFF" as DocSource, label: "Staff" },
];
const RELEASED_OPTIONS = [
    { id: "RELEASED" as ReleaseFilter, label: "Released to the app" },
    { id: "NOT_RELEASED" as ReleaseFilter, label: "Not released" },
];
const PRINTED_OPTIONS = [
    { id: "NOT_PRINTED" as PrintedFilter, label: "Never printed" },
    { id: "PRINTED" as PrintedFilter, label: "Printed before" },
];
const TYPE_OPTIONS = DOC_TYPES.map((t) => ({ id: t as ExamDocType, label: DOC_TYPE_LABELS[t] }));

function useDebounced<T>(value: T, ms = 300) {
    const [v, setV] = useState(value);
    useEffect(() => {
        const t = setTimeout(() => setV(value), ms);
        return () => clearTimeout(t);
    }, [value, ms]);
    return v;
}

/**
 * TAFSD-661: Exam Documents → Issued documents. Every admit card and statement of entry
 * issued, across schedules, auto-issued or by staff. Print one, the ticked ones, or all
 * that match, as one merged PDF made by a background job like Bulk Voucher Issuance;
 * documents printed before are skipped unless "Skip already printed" is unticked.
 * TAFSD-650: filter to one or more past issue runs to print that day's batch again, and
 * print as a zip of one PDF per student instead of one merged PDF.
 */
export default function IssuedDocumentsPage() {
    return (
        <Suspense fallback={<div className="flex justify-center py-24 text-zinc-400"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
            <IssuedDocuments />
        </Suspense>
    );
}

function IssuedDocuments() {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const access = useExamDocumentsAccess();
    const canPrint = access.can("issue");

    const [campusIds, setCampusIds] = useState<number[]>(() => ids(params.get("campus_ids")));
    const [scheduleIds, setScheduleIds] = useState<number[]>(() => ids(params.get("schedule_ids")));
    const [classIds, setClassIds] = useState<number[]>(() => ids(params.get("class_ids")));
    const [sectionIds, setSectionIds] = useState<number[]>(() => ids(params.get("section_ids")));
    const [docTypes, setDocTypes] = useState<ExamDocType[]>(() => words(params.get("doc_types"), DOC_TYPES));
    const [sources, setSources] = useState<DocSource[]>(() => words(params.get("sources"), SOURCES));
    const [released, setReleased] = useState<ReleaseFilter[]>(() => words(params.get("released"), RELEASED));
    const [printed, setPrinted] = useState<PrintedFilter[]>(() => words(params.get("printed"), PRINTED));
    const [issuedFrom, setIssuedFrom] = useState(params.get("issued_from") ?? "");
    const [issuedTo, setIssuedTo] = useState(params.get("issued_to") ?? "");
    const [runIds, setRunIds] = useState<number[]>(() => ids(params.get("run_ids")));
    const [search, setSearch] = useState(params.get("q") ?? "");
    const q = useDebounced(search);
    const [page, setPage] = useState(() => Math.max(1, Number(params.get("page")) || 1));

    const [options, setOptions] = useState<IssuedDocumentFilterOptions | null>(null);
    const [data, setData] = useState<IssuedDocumentsPage | null>(null);
    const [loading, setLoading] = useState(false);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    // "Print this run" on a run's report opens here with skip_printed=0: those documents were printed when issued.
    const [skipPrinted, setSkipPrinted] = useState(() => params.get("skip_printed") !== "0");
    const [output, setOutput] = useState<PrintJobOutput>(() => (params.get("output") === "ZIP" ? "ZIP" : "PDF"));
    const [starting, setStarting] = useState(false);
    const [printingOne, setPrintingOne] = useState<number | null>(null);
    const [job, setJob] = useState<PrintJob | null>(null);
    const [reportJobId, setReportJobId] = useState<number | null>(null);
    const [showJobs, setShowJobs] = useState(false);

    const filters: IssuedDocumentFilters = useMemo(
        () => ({
            campus_ids: campusIds,
            schedule_ids: scheduleIds,
            class_ids: classIds,
            section_ids: sectionIds,
            doc_types: docTypes,
            sources,
            released,
            printed,
            issued_from: issuedFrom,
            issued_to: issuedTo,
            run_ids: runIds,
            q,
        }),
        [campusIds, scheduleIds, classIds, sectionIds, docTypes, sources, released, printed, issuedFrom, issuedTo, runIds, q],
    );

    useEffect(() => {
        examPrintJobsService
            .filterOptions()
            .then(setOptions)
            .catch(() => setOptions({ campuses: [], schedules: [], classes: [], sections: [], runs: [] }));
    }, []);

    // Filters round-trip through the URL, so a filtered view can be shared and reloaded.
    useEffect(() => {
        const sp = new URLSearchParams();
        const set = (k: string, v: string) => {
            if (v) sp.set(k, v);
        };
        set("campus_ids", campusIds.join(","));
        set("schedule_ids", scheduleIds.join(","));
        set("class_ids", classIds.join(","));
        set("section_ids", sectionIds.join(","));
        set("doc_types", docTypes.join(","));
        set("sources", sources.join(","));
        set("released", released.join(","));
        set("printed", printed.join(","));
        set("issued_from", issuedFrom);
        set("issued_to", issuedTo);
        set("run_ids", runIds.join(","));
        set("q", q.trim());
        if (!skipPrinted) sp.set("skip_printed", "0");
        if (output === "ZIP") sp.set("output", "ZIP");
        if (page > 1) sp.set("page", String(page));
        router.replace(`${pathname}${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
    }, [campusIds, scheduleIds, classIds, sectionIds, docTypes, sources, released, printed, issuedFrom, issuedTo, runIds, q, skipPrinted, output, page, pathname, router]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await examPrintJobsService.listDocuments(filters, page, PAGE_SIZE));
        } catch (err) {
            toast.error(errMsg(err, "Could not load issued documents"));
        } finally {
            setLoading(false);
        }
    }, [filters, page]);

    useEffect(() => {
        void load();
    }, [load]);

    // Any filter change goes back to the first page.
    const filterKey = JSON.stringify(filters);
    const [lastKey, setLastKey] = useState(filterKey);
    if (filterKey !== lastKey) {
        setLastKey(filterKey);
        setPage(1);
    }

    // Poll the running job every 2 seconds, as the bulk voucher page does.
    const runningId = job?.status === "RUNNING" ? job.id : null;
    useEffect(() => {
        if (runningId == null) return;
        const t = setInterval(async () => {
            try {
                const j = await examPrintJobsService.getJob(runningId);
                setJob(j);
                if (j.status !== "RUNNING") {
                    if (j.status === "DONE") toast.success(`Print job #${j.id} is ready: ${j.printed} printed${j.skipped ? `, ${j.skipped} skipped` : ""}`);
                    else if (j.status === "PARTIAL") toast(`Print job #${j.id}: ${j.printed} printed, ${j.failed} failed. See the report.`, { icon: "⚠️" });
                    else toast.error(`Print job #${j.id} ${j.status === "INTERRUPTED" ? "was interrupted" : "failed"}. Nothing was counted as printed.`);
                    void load();
                }
            } catch {
                // A missed poll is retried on the next tick.
            }
        }, 2000);
        return () => clearInterval(t);
    }, [runningId, load]);

    const rows = useMemo(() => data?.rows ?? [], [data]);
    const total = data?.total ?? 0;
    const alreadyPrinted = data?.already_printed ?? 0;
    const allMatchingToPrint = skipPrinted ? total - alreadyPrinted : total;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const pageAllSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
    const busy = starting || job?.status === "RUNNING";

    const sectionOptions = useMemo(
        () => (options?.sections ?? []).filter((s) => !classIds.length || classIds.includes(s.class_id)).map((s) => ({ id: s.id, label: s.label })),
        [options, classIds],
    );
    // Runs on the schedules picked, or every run when no schedule is picked.
    const runOptions = useMemo(
        () => (options?.runs ?? []).filter((r) => !scheduleIds.length || scheduleIds.includes(r.schedule_id)).map((r) => ({ id: r.id, label: r.label })),
        [options, scheduleIds],
    );

    const filtersActive =
        campusIds.length + scheduleIds.length + classIds.length + sectionIds.length + docTypes.length + sources.length + released.length + printed.length + runIds.length > 0 ||
        Boolean(issuedFrom || issuedTo || q.trim());
    const typing = search.trim() !== q.trim();
    const clearFilters = () => {
        setCampusIds([]);
        setScheduleIds([]);
        setClassIds([]);
        setSectionIds([]);
        setDocTypes([]);
        setSources([]);
        setReleased([]);
        setPrinted([]);
        setIssuedFrom("");
        setIssuedTo("");
        setRunIds([]);
        setSearch("");
    };

    const startJob = async (mode: "SELECTED" | "FILTERS") => {
        setStarting(true);
        try {
            const j =
                mode === "SELECTED"
                    ? await examPrintJobsService.startSelected([...selected], skipPrinted, output)
                    : await examPrintJobsService.startFiltered(filters, skipPrinted, output);
            setJob(j);
            if (mode === "SELECTED") setSelected(new Set());
            if (j.status !== "RUNNING") toast(`Nothing to print: all ${j.skipped} were skipped. See the report.`, { icon: "ℹ️" });
        } catch (err) {
            toast.error(errMsg(err, "Could not start printing"));
        } finally {
            setStarting(false);
        }
    };

    const printOne = async (d: IssuedDocument) => {
        setPrintingOne(d.id);
        try {
            const { blob, filename } = await examPrintJobsService.printOne(d.id);
            downloadBlob(blob, filename);
            void load();
        } catch (err) {
            toast.error(errMsg(err, "Could not print the document"));
        } finally {
            setPrintingOne(null);
        }
    };

    const togglePage = () =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (pageAllSelected) for (const r of rows) next.delete(r.id);
            else for (const r of rows) next.add(r.id);
            return next;
        });
    const toggleRow = (id: number) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const dateInput = "w-full h-11 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm outline-none focus:ring-2 focus:ring-primary/20";
    const fieldLabel = "text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em] ml-1";

    return (
        <div className="space-y-6 pb-12">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <Link href="/exam-documents" className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                        <ArrowLeft className="h-4 w-4" /> Exam Documents
                    </Link>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2 mt-2">
                        <FileStack className="h-6 w-6 text-blue-500" /> Issued documents
                    </h1>
                    <p className="text-sm text-zinc-500 mt-1 max-w-2xl">
                        Every admit card and statement of entry issued, by staff or automatically by a payment. Print one, the ones you tick, or all that
                        match the filters as one PDF, or as a zip of one PDF per student. Ones printed before are skipped unless you untick &ldquo;Skip
                        already printed&rdquo;. To print one day&rsquo;s batch again, pick its run under &ldquo;Issue run&rdquo;.
                    </p>
                </div>
                {canPrint && (
                    <button
                        type="button"
                        onClick={() => setShowJobs(true)}
                        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                        <History className="h-4 w-4" /> Print jobs
                    </button>
                )}
            </div>

            <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="issued-search" className={fieldLabel}>
                        Search
                    </label>
                    <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                        <input
                            id="issued-search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Student name, C.C., G.R. or phone"
                            className="w-full h-11 pl-11 pr-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                        />
                    </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <FilterDropdown
                        label="Campus"
                        icon={Building2}
                        value={campusIds}
                        options={options?.campuses ?? []}
                        loading={!options}
                        placeholder="All campuses"
                        onToggle={(id) => setCampusIds((p) => toggleId(p, id))}
                        onClear={() => setCampusIds([])}
                        onSetValue={setCampusIds}
                    />
                    <FilterDropdown
                        label="Schedule"
                        icon={ScrollText}
                        value={scheduleIds}
                        options={options?.schedules ?? []}
                        loading={!options}
                        placeholder="All schedules"
                        onToggle={(id) => setScheduleIds((p) => toggleId(p, id))}
                        onClear={() => setScheduleIds([])}
                        onSetValue={setScheduleIds}
                    />
                    <FilterDropdown
                        label="Class"
                        icon={GraduationCap}
                        value={classIds}
                        options={options?.classes ?? []}
                        loading={!options}
                        placeholder="All classes"
                        onToggle={(id) => setClassIds((p) => toggleId(p, id))}
                        onClear={() => setClassIds([])}
                        onSetValue={setClassIds}
                    />
                    <FilterDropdown
                        label="Section"
                        icon={Layers}
                        value={sectionIds}
                        options={sectionOptions}
                        loading={!options}
                        placeholder="All sections"
                        onToggle={(id) => setSectionIds((p) => toggleId(p, id))}
                        onClear={() => setSectionIds([])}
                        onSetValue={setSectionIds}
                    />
                    <FilterDropdown<ExamDocType>
                        label="Type"
                        icon={FileStack}
                        value={docTypes}
                        options={TYPE_OPTIONS}
                        placeholder="Both types"
                        onToggle={(id) => setDocTypes((p) => toggleId(p, id))}
                        onClear={() => setDocTypes([])}
                        onSetValue={setDocTypes}
                    />
                    <FilterDropdown<DocSource>
                        label="Issued by"
                        icon={Zap}
                        value={sources}
                        options={SOURCE_OPTIONS}
                        placeholder="Auto and staff"
                        onToggle={(id) => setSources((p) => toggleId(p, id))}
                        onClear={() => setSources([])}
                        onSetValue={setSources}
                    />
                    <FilterDropdown<ReleaseFilter>
                        label="Parent app"
                        icon={Smartphone}
                        value={released}
                        options={RELEASED_OPTIONS}
                        placeholder="Released or not"
                        onToggle={(id) => setReleased((p) => toggleId(p, id))}
                        onClear={() => setReleased([])}
                        onSetValue={setReleased}
                    />
                    <FilterDropdown<PrintedFilter>
                        label="Printed"
                        icon={Printer}
                        value={printed}
                        options={PRINTED_OPTIONS}
                        placeholder="Printed or not"
                        onToggle={(id) => setPrinted((p) => toggleId(p, id))}
                        onClear={() => setPrinted([])}
                        onSetValue={setPrinted}
                    />
                    <FilterDropdown
                        label="Issue run"
                        icon={ListChecks}
                        value={runIds}
                        options={runOptions}
                        loading={!options}
                        placeholder="All runs"
                        onToggle={(id) => setRunIds((p) => toggleId(p, id))}
                        onClear={() => setRunIds([])}
                        onSetValue={setRunIds}
                    />
                </div>
                <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                    <div className="flex flex-col gap-1.5 sm:w-64">
                        <label htmlFor="issued-from" className={fieldLabel}>
                            Issued from (Karachi time)
                        </label>
                        <input id="issued-from" type="datetime-local" value={issuedFrom} onChange={(e) => setIssuedFrom(e.target.value)} className={dateInput} />
                    </div>
                    <div className="flex flex-col gap-1.5 sm:w-64">
                        <label htmlFor="issued-to" className={fieldLabel}>
                            Issued to (Karachi time)
                        </label>
                        <input id="issued-to" type="datetime-local" value={issuedTo} onChange={(e) => setIssuedTo(e.target.value)} className={dateInput} />
                    </div>
                    {filtersActive && (
                        <button type="button" onClick={clearFilters} className="h-11 px-3 text-sm font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1">
                            <RotateCcw className="h-4 w-4" /> Clear filters
                        </button>
                    )}
                </div>
            </div>

            {canPrint && job && <PrintJobPanel job={job} onClose={() => setJob(null)} onReport={() => setReportJobId(job.id)} />}

            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-4 py-3">
                <p className="text-sm text-zinc-700 dark:text-zinc-300 tabular-nums">
                    <strong>{total.toLocaleString()}</strong> document{total === 1 ? "" : "s"}
                    {total > 0 && (
                        <span className="text-zinc-500">
                            {" "}
                            · {alreadyPrinted.toLocaleString()} printed before · {(total - alreadyPrinted).toLocaleString()} never printed
                        </span>
                    )}
                </p>
                {canPrint && (
                    <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
                        <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
                            <input type="checkbox" checked={skipPrinted} onChange={(e) => setSkipPrinted(e.target.checked)} />
                            Skip already printed
                        </label>
                        <label
                            className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer"
                            title="Instead of one merged PDF, a zip with one PDF per student, named by G.R. and name"
                        >
                            <input type="checkbox" checked={output === "ZIP"} onChange={(e) => setOutput(e.target.checked ? "ZIP" : "PDF")} />
                            <FileArchive className="h-4 w-4 text-zinc-400" /> As a zip, one PDF each
                        </label>
                        <button
                            type="button"
                            disabled={busy || allMatchingToPrint <= 0 || allMatchingToPrint > PRINT_JOB_MAX || typing}
                            onClick={() => startJob("FILTERS")}
                            title={
                                allMatchingToPrint > PRINT_JOB_MAX
                                    ? `One print job prints at most ${PRINT_JOB_MAX}. Narrow the filters (for example by class or section) and print in parts.`
                                    : allMatchingToPrint <= 0
                                      ? "Nothing to print: everything matching was printed before"
                                      : undefined
                            }
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold bg-primary text-white disabled:opacity-50"
                        >
                            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print all matching ({allMatchingToPrint.toLocaleString()})
                        </button>
                    </div>
                )}
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-zinc-500 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                                {canPrint && (
                                    <th className="py-3 px-3 w-8">
                                        <input type="checkbox" aria-label="Select every document on this page" checked={pageAllSelected} onChange={togglePage} />
                                    </th>
                                )}
                                <th className="py-3 px-3 font-medium">Student</th>
                                <th className="py-3 px-3 font-medium">Document</th>
                                <th className="py-3 px-3 font-medium">Class</th>
                                <th className="py-3 px-3 font-medium">Issued</th>
                                <th className="py-3 px-3 font-medium">Parent app</th>
                                <th className="py-3 px-3 font-medium">Printed</th>
                                {canPrint && <th className="py-3 px-3 font-medium text-right"><span className="sr-only">Actions</span></th>}
                            </tr>
                        </thead>
                        <tbody>
                            {loading && !data ? (
                                <tr>
                                    <td colSpan={8} className="py-16 text-center text-zinc-400">
                                        <Loader2 className="h-5 w-5 animate-spin inline" />
                                    </td>
                                </tr>
                            ) : rows.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="py-16 text-center text-zinc-400 text-sm">
                                        {typing || loading ? "Searching…" : filtersActive ? "No issued document matches these filters." : "No documents have been issued yet."}
                                    </td>
                                </tr>
                            ) : (
                                rows.map((d) => (
                                    <tr
                                        key={d.id}
                                        className={`border-b border-zinc-100 dark:border-zinc-800/60 last:border-0 align-top ${selected.has(d.id) ? "bg-primary/[0.04]" : ""} ${loading ? "opacity-60" : ""}`}
                                    >
                                        {canPrint && (
                                            <td className="py-2.5 px-3">
                                                <input type="checkbox" aria-label={`Select ${d.student_name}'s document`} checked={selected.has(d.id)} onChange={() => toggleRow(d.id)} />
                                            </td>
                                        )}
                                        <td className="py-2.5 px-3">
                                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{d.student_name}</div>
                                            <div className="text-xs text-zinc-500">
                                                C.C. # {d.cc}
                                                {d.gr_number ? ` · G.R. # ${d.gr_number}` : ""}
                                            </div>
                                        </td>
                                        <td className="py-2.5 px-3 text-xs">
                                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">#{d.serial}</span>{" "}
                                            <span className="text-zinc-500">{DOC_TYPE_LABELS[d.doc_type]}</span>
                                            <div className="text-zinc-500">
                                                <Link href={`/exam-documents/${d.schedule_id}`} className="hover:underline">
                                                    {d.schedule_title}
                                                </Link>{" "}
                                                · {d.campus_name}
                                            </div>
                                        </td>
                                        <td className="py-2.5 px-3 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                            {d.class_name}
                                            {d.section_name ? ` – ${d.section_name}` : ""}
                                        </td>
                                        <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                                            <div>{when(d.issued_at)}</div>
                                            {d.auto_issued ? (
                                                <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 mt-0.5 text-[11px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400">
                                                    <Zap className="h-3 w-3" /> Auto (payment)
                                                </span>
                                            ) : (
                                                <div className="text-zinc-500">by {d.issued_by}</div>
                                            )}
                                        </td>
                                        <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                                            {d.released_at ? (
                                                <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                                                    <Smartphone className="h-3 w-3" /> Released · {when(d.released_at)}
                                                </span>
                                            ) : (
                                                <span className="inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-bold bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">Not released</span>
                                            )}
                                        </td>
                                        <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                                            {d.print_count > 0 ? (
                                                <>
                                                    <div className="font-semibold text-zinc-700 dark:text-zinc-300">{d.print_count}×</div>
                                                    {d.last_printed_at && <div className="text-zinc-500">last {when(d.last_printed_at)}</div>}
                                                </>
                                            ) : (
                                                <span className="font-semibold text-amber-700 dark:text-amber-400">Never</span>
                                            )}
                                        </td>
                                        {canPrint && (
                                            <td className="py-2.5 px-3 text-right">
                                                <button
                                                    type="button"
                                                    disabled={printingOne !== null}
                                                    onClick={() => printOne(d)}
                                                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50"
                                                >
                                                    {printingOne === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} Print
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                {total > PAGE_SIZE && (
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 text-sm">
                        <span className="text-zinc-500 tabular-nums">
                            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()}
                        </span>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                disabled={page <= 1 || loading}
                                onClick={() => setPage((p) => p - 1)}
                                className="h-8 px-3 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-800 disabled:opacity-40"
                            >
                                Previous
                            </button>
                            <span className="h-8 inline-flex items-center text-xs text-zinc-500 tabular-nums">
                                Page {page} of {pages}
                            </span>
                            <button
                                type="button"
                                disabled={page >= pages || loading}
                                onClick={() => setPage((p) => p + 1)}
                                className="h-8 px-3 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-800 disabled:opacity-40"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {canPrint && selected.size > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl px-4 py-3">
                    <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums">{selected.size} selected</span>
                    <button
                        type="button"
                        disabled={busy || selected.size > PRINT_JOB_MAX}
                        onClick={() => startJob("SELECTED")}
                        title={
                            selected.size > PRINT_JOB_MAX
                                ? `One print job prints at most ${PRINT_JOB_MAX}`
                                : skipPrinted
                                  ? "Ones printed before are skipped; untick “Skip already printed” to include them"
                                  : undefined
                        }
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold bg-primary text-white disabled:opacity-50"
                    >
                        {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Print selected ({selected.size})
                    </button>
                    <button type="button" onClick={() => setSelected(new Set())} className="h-9 w-9 inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700" aria-label="Clear selection">
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}

            {/* TAFSD-691: print jobs ride on the issue grant, so their dialogs do too. */}
            {canPrint && reportJobId != null && <PrintReportModal jobId={reportJobId} onClose={() => setReportJobId(null)} />}
            {canPrint && showJobs && (
                <PrintJobsModal
                    onClose={() => setShowJobs(false)}
                    onOpenReport={(id) => {
                        setShowJobs(false);
                        setReportJobId(id);
                    }}
                />
            )}
        </div>
    );
}
