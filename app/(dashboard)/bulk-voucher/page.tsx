"use client";

import { voucherDateError } from "@/lib/voucher-date-order";
import { Fragment, useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState, AppDispatch } from "@/store/store";
import { 
    setStep, 
    updateFilters, 
    setSelectedStudents, 
    fetchBulkPreview,
    startBulkJob,
    pollJobStatus,
    resetBulkProcess,
    fetchBulkHistory,
    validateCCs,
    resumeBulkJob,
    trackFollowUpJob,
} from "@/store/slices/bulkVoucherSlice";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import { fetchBanks } from "@/store/slices/banksSlice";
import { 
    ChevronRight, 
    ChevronLeft, 
    ChevronDown,
    Layers, 
    Building2, 
    Calendar, 
    CreditCard, 
    Users, 
    CheckCircle2, 
    Loader2, 
    AlertCircle,
    Info,
    Check,
    X,
    FileText,
    Download,
    History,
    RefreshCw,
    ExternalLink,
    Search,
    Filter,
    Archive,
    Bell,
    BellOff,
    GraduationCap,
    PauseCircle,
    Link2,
} from "lucide-react";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId, serializeIds } from "@/components/filters/filter-params";
import { useBulkVoucherAccess } from "@/hooks/use-bulk-voucher-access";
import HeldBackJobDialog from "@/features/bulk-voucher/HeldBackJobDialog";
import { voucherRunsService } from "@/lib/voucher-runs.service";
import {
    HELD_BACK_ARREARS,
    RESULT_FILTER_PARAM,
    RESULT_TYPE_OPTIONS,
    classSection,
    downloadJobReportCsv,
    formatRs,
    matchesResultFilter,
    matchesSearch,
    parseResultFilter,
    type JobReportRow,
    type JobResultType,
} from "@/features/bulk-voucher/job-report";
import { useNoticeCheck } from "@/components/notice-check";
import { previewVoucherNotice } from "@/lib/notice-previews";

const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

export default function BulkVoucherPage() {
    const access = useBulkVoucherAccess();
    // TAFSD-729: the open voucher Run, if any. A job billing its month joins it.
    const [openRun, setOpenRun] = useState<{ id: number; fee_date: string; month: string } | null>(null);
    useEffect(() => {
        voucherRunsService.current().then(setOpenRun).catch(() => setOpenRun(null));
    }, []);
    const dispatch = useDispatch<AppDispatch>();
    const { 
        currentStep, 
        filters, 
        previewStudents, 
        selectedStudentCCs, 
        isFetchingPreview,
        isGenerating,
        jobId,
        jobStatus,
        phase,
        pdfRenderedCount,
        progress,
        totalCount,
        successCount,
        skipCount,
        failCount,
        heldBackCount,
        mergedPdfUrl,
        history,
        isFetchingHistory
    } = useSelector((state: RootState) => state.bulkVoucher);
    const jobJoinsRun = !!openRun && !!filters.dateFrom && !!filters.dateTo &&
        filters.dateFrom.slice(0, 7) === openRun.fee_date.slice(0, 7) && filters.dateTo.slice(0, 7) === openRun.fee_date.slice(0, 7);

    const { items: campuses, isLoading: isCampusesLoading } = useSelector((state: RootState) => state.campuses);
    const { items: banks, isLoading: isBanksLoading } = useSelector((state: RootState) => state.banks);
    const user = useSelector((state: RootState) => state.auth.user);

    const [isHistoryView, setIsHistoryView] = useState(false);
    const [expandedJobId, setExpandedJobId] = useState<number | null>(null);
    const [reportSearch, setReportSearch] = useState("");
    // Result-type filter for job reports (history rows and the report modal).
    // Multi-select, empty = all, round-trips through ?result=A,B (Rule 1).
    const [resultFilter, setResultFilter] = useState<JobResultType[]>([]);
    useEffect(() => {
        setResultFilter(parseResultFilter(window.location.search));
        const linkedJob = Number(new URLSearchParams(window.location.search).get("job"));
        if (Number.isSafeInteger(linkedJob) && linkedJob > 0) {
            setIsHistoryView(true);
            setExpandedJobId(linkedJob);
        }
    }, []);
    const updateResultFilter = (next: JobResultType[]) => {
        setResultFilter(next);
        const params = new URLSearchParams(window.location.search);
        if (next.length > 0) params.set(RESULT_FILTER_PARAM, next.join(","));
        else params.delete(RESULT_FILTER_PARAM);
        const qs = params.toString();
        window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    };
    // TAFSD-547: the job whose held-back students are being issued.
    const [heldBackDialogJobId, setHeldBackDialogJobId] = useState<number | null>(null);
    const [ccListInput, setCcListInput] = useState("");
    const [historyCampusIds, setHistoryCampusIds] = useState<number[]>([]);

    // ── Student ID Resolution ──────────────────────────────────────────────────
    const [resolvedIds, setResolvedIds] = useState<Map<number, { cc: number; full_name: string; gr_number?: string | null } | "not_found" | "loading">>(new Map());
    const [isResolvingIds, setIsResolvingIds] = useState(false);
    const resolveAbortRef = useRef<AbortController | null>(null);
    const resolveDebouncerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const parsedStudentCcs = useMemo(() => {
        return ccListInput
            .split(/[\s,]+/)
            .map((x) => x.trim())
            .filter(Boolean)
            .map((x) => Number(x))
            .filter((n) => Number.isInteger(n) && n > 0);
    }, [ccListInput]);

    useEffect(() => {
        if (resolveDebouncerRef.current) clearTimeout(resolveDebouncerRef.current);
        if (parsedStudentCcs.length === 0) {
            setResolvedIds(new Map());
            setIsResolvingIds(false);
            return;
        }

        setIsResolvingIds(true);
        // Only set 'loading' for IDs that aren't already resolved or were not found
        const newResolvedMap = new Map(resolvedIds);
        parsedStudentCcs.forEach(id => {
            if (!newResolvedMap.has(id)) {
                newResolvedMap.set(id, "loading");
            }
        });
        setResolvedIds(newResolvedMap);

        resolveDebouncerRef.current = setTimeout(async () => {
            if (resolveAbortRef.current) resolveAbortRef.current.abort();
            const ctrl = new AbortController();
            resolveAbortRef.current = ctrl;

            // Only fetch for IDs that are in 'loading' state
            const idsToFetch = parsedStudentCcs.filter(id => resolvedIds.get(id) === "loading" || !resolvedIds.has(id));
            
            if (idsToFetch.length === 0) {
                setIsResolvingIds(false);
                return;
            }

            const results = await Promise.allSettled(
                idsToFetch.map((id) =>
                    api.get<{ data: { cc: number; full_name: string; gr_number?: string | null }[] }>(
                        `/v1/students/search-simple`,
                        { params: { q: String(id) }, signal: ctrl.signal }
                    ).then((res) => {
                        const match = res.data?.data?.find?.((s: { cc: number }) => s.cc === id);
                        return { id, student: match ?? null };
                    }).catch(() => ({ id, student: null }))
                )
            );

            if (ctrl.signal.aborted) return;

            setResolvedIds(prev => {
                const updated = new Map(prev);
                results.forEach(res => {
                    if (res.status === "fulfilled") {
                        const { id, student } = res.value;
                        updated.set(id, student ? { cc: student.cc, full_name: student.full_name, gr_number: student.gr_number } : "not_found");
                    }
                });
                return updated;
            });
            setIsResolvingIds(false);
        }, 600);

        return () => {
            if (resolveDebouncerRef.current) clearTimeout(resolveDebouncerRef.current);
        };
    }, [ccListInput, parsedStudentCcs]);

    useEffect(() => {
        if (isHistoryView) {
            dispatch(fetchBulkHistory(serializeIds(historyCampusIds)));
        }
    }, [dispatch, isHistoryView, historyCampusIds]);

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchBanks());
    }, [dispatch]);

    useEffect(() => {
        if (banks.length > 0 && !filters.bankAccountId) {
            const defaultBank = banks.find(b => b.is_default) || banks[0];
            handleFilterChange({ bankAccountId: defaultBank.id.toString() });
        }
    }, [banks, filters.bankAccountId]);

    // ── Polling ────────────────────────────────────────────────────────────
    const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const stopPolling = useCallback(() => {
        if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
        }
    }, []);

    const startPolling = useCallback((id: number) => {
        stopPolling();
        pollIntervalRef.current = setInterval(async () => {
            const result = await dispatch(pollJobStatus(id));
            if (pollJobStatus.fulfilled.match(result)) {
                const { status } = result.payload;
                if (status === 'DONE' || status === 'FAILED' || status === 'PARTIAL_FAILURE' || status === 'INTERRUPTED') {
                    stopPolling();
                }
            }
        }, 2000); // poll every 2s
    }, [dispatch, stopPolling]);

    // Clean up interval on unmount
    useEffect(() => () => stopPolling(), [stopPolling]);

    // Auto-start polling when jobId is set for the first time
    useEffect(() => {
        if (jobId && jobStatus === 'processing') {
            startPolling(jobId);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobId]);

    // Auto-open report when job finishes or interrupts
    useEffect(() => {
        if ((jobStatus !== 'done' && jobStatus !== 'failed' && jobStatus !== 'interrupted') || !jobId) return;
        if (autoOpenedJobRef.current === jobId) return;
        autoOpenedJobRef.current = jobId;
        (async () => {
            setIsFetchingReport(true);
            try {
                const { data } = await api.get(`/v1/bulk-voucher-jobs/${jobId}/status`);
                const job = data?.data ?? data;
                const rep = Array.isArray(job?.report) ? job.report : [];
                fetchedReportCache.current = { jobId, report: rep };
                setModalReport(rep);
                setShowReportModal(true);
            } catch {
                // Silent — user can open manually via button
            } finally {
                setIsFetchingReport(false);
            }
        })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobStatus, jobId]);

    const handleResumeJob = async (id: number) => {
        try {
            const result = await dispatch(resumeBulkJob(id)).unwrap();
            toast.success(`Resumed job #${id} as new job #${result.job_id}`);
            startPolling(result.job_id);
            if (isHistoryView) {
                setIsHistoryView(false);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            toast.error(msg || "Failed to resume job");
        }
    };

    const handleFollowUpStarted = (newJobId: number) => {
        setHeldBackDialogJobId(null);
        setShowReportModal(false);
        setModalReport(null);
        fetchedReportCache.current = null;
        autoOpenedJobRef.current = null;
        dispatch(trackFollowUpJob(newJobId));
        startPolling(newJobId);
        if (isHistoryView) setIsHistoryView(false);
    };

    // Derived logic for filtered classes/sections (union across selected campuses)
    const filteredClasses = useMemo(() => {
        const selected = campuses.filter(c => filters.campusIds.includes(c.id));
        const byId = new Map<number, { id: number; description: string; sections?: { id: number; description: string }[] }>();
        for (const campus of selected) {
            for (const cls of campus.offered_classes || []) {
                if (!byId.has(cls.id)) byId.set(cls.id, cls);
            }
        }
        return Array.from(byId.values());
    }, [campuses, filters.campusIds]);

    const filteredSections = useMemo(() => {
        if (filters.classIds.length === 0) return [];
        const byId = new Map<number, { id: number; description: string }>();
        for (const cls of filteredClasses) {
            if (!filters.classIds.includes(cls.id)) continue;
            for (const sec of cls.sections || []) {
                if (!byId.has(sec.id)) byId.set(sec.id, sec);
            }
        }
        return Array.from(byId.values());
    }, [filteredClasses, filters.classIds]);

    const campusOptions = campuses.map(c => ({ id: c.id, label: c.campus_name }));
    const classOptions = filteredClasses.map(c => ({ id: c.id, label: c.description }));
    const sectionOptions = filteredSections.map(s => ({ id: s.id, label: s.description }));

    const handleFilterChange = (updates: Partial<typeof filters>) => {
        dispatch(updateFilters(updates));
    };


    const { checkNotice, noticeDialog } = useNoticeCheck();
    const dateError = voucherDateError(filters);
    const handleNext = async () => {
        if ((currentStep === 1 || currentStep === 2) && dateError) return toast.error(dateError);
        if (currentStep === 1) {
            if (filters.jobType === 'BATCH') {
                if (!ccListInput.trim()) return toast.error("Please enter at least one C.C. #");
                if (!filters.dateFrom || !filters.dateTo) return toast.error("Date range is required");
                if (!filters.bankAccountId) return toast.error("Bank is required");
                if (!filters.validityDate) return toast.error("Validity Date is required");

                const ccs = ccListInput.split(/[\s,]+/).map(s => parseInt(s.trim())).filter(n => !isNaN(n));
                if (ccs.length === 0) return toast.error("No valid CCs found");

                await dispatch(validateCCs({ ccs, filters })).unwrap();
                dispatch(setStep(2));
            } else {
                if (!filters.campusIds.length) return toast.error("Campus is required");
                if (!filters.dateFrom || !filters.dateTo) return toast.error("Date range is required");
                if (!filters.bankAccountId) return toast.error("Bank is required");
                if (!filters.validityDate) return toast.error("Validity Date is required");
                
                await dispatch(fetchBulkPreview(filters)).unwrap();
                dispatch(setStep(2));
            }
        } else if (currentStep === 2) {
            if (selectedStudentCCs.length === 0) return toast.error("Select at least one student");
            if (!access.can("start")) return toast.error("You do not have permission to start a bulk voucher job.");
            // Look through students who will get a voucher; the rest are skipped.
            const ready = selectedStudentCCs.filter((cc) => previewStudents.find((s) => s.cc === cc)?.is_ready !== false);
            const notice = filters.sendNotification && !filters.holdForRelease && ready.length > 0
                ? await checkNotice({
                      total: ready.length,
                      subtitle: "Each student who gets a voucher has this sent to their family in the parent app.",
                      confirmLabel: "Generate and send",
                      load: (i) =>
                          previewVoucherNotice({
                              student_id: ready[i],
                              fee_date_from: filters.dateFrom,
                              fee_date_to: filters.dateTo,
                              issue_date: filters.issueDate,
                              due_date: filters.dueDate,
                              pay_immediately_custom_dates: filters.payImmediateCustomDates,
                              hold_back_arrears: filters.holdBackArrears,
                          }),
                  })
                : {};
            if (!notice) return;
            try {
                const result = await dispatch(
                    startBulkJob({ filters, studentCCs: selectedStudentCCs, notice })
                ).unwrap();
                dispatch(setStep(3));
                toast.success("Generation job started!");
                startPolling(result.job_id);
            } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : String(err);
                toast.error(msg || "Failed to start job");
            }
        }
    };

    const handleBack = () => {
        if (currentStep > 1) dispatch(setStep(currentStep - 1));
    };

    const toggleStudent = (cc: number) => {
        if (selectedStudentCCs.includes(cc)) {
            dispatch(setSelectedStudents(selectedStudentCCs.filter(id => id !== cc)));
        } else {
            dispatch(setSelectedStudents([...selectedStudentCCs, cc]));
        }
    };

    const toggleAll = () => {
        if (selectedStudentCCs.length === previewStudents.length) {
            dispatch(setSelectedStudents([]));
        } else {
            dispatch(setSelectedStudents(previewStudents.map(s => s.cc)));
        }
    };

    const [isExportingZip, setIsExportingZip] = useState<number | null>(null);
    const [showReportModal, setShowReportModal] = useState(false);
    const [modalReport, setModalReport] = useState<any[] | null>(null);
    const [isFetchingReport, setIsFetchingReport] = useState(false);
    const [modalSearch, setModalSearch] = useState('');
    const fetchedReportCache = useRef<{ jobId: number; report: any[] } | null>(null);
    const autoOpenedJobRef = useRef<number | null>(null);

    const handleDownloadZip = async (job: any) => {
        const report = job.report || [];
        const voucherIds = report
            .filter((item: any) => item.status === 'SUCCESS')
            .map((item: any) => {
                if (item.voucher_id) return item.voucher_id;
                // Fallback: Extract from pdf_url (e.g., .../voucher-12345-...)
                const match = item.pdf_url?.match(/voucher-(\d+)-/);
                return match ? parseInt(match[1]) : null;
            })
            .filter((id: any) => id !== null);

        if (voucherIds.length === 0) {
            toast.error("No successfully generated vouchers found in this job.");
            return;
        }

        setIsExportingZip(job.id);
        try {
            const response = await api.post('/v1/vouchers/batch-export', { ids: voucherIds }, {
                responseType: 'blob',
                timeout: 300_000,
            });
            
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `vouchers_job_${job.id}.zip`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            toast.success("Batch ZIP downloaded successfully!");
        } catch (err) {
            toast.error("Failed to export batch ZIP.");
        } finally {
            setIsExportingZip(null);
        }
    };

    const handleDownloadUrls = (job: any) => {
        if (!job.report || job.report.length === 0) {
            toast.error("No URLs found for this job.");
            return;
        }

        const headers = ["Student Name", "C.C. #", "PDF URL", "Status", "Notes/Reason"];
        const rows = (job.report as any[]).map(item => [
            item.student_name,
            item.cc,
            item.pdf_url || "",
            item.status,
            item.reason || item.error || ""
        ]);

        const csvContent = [
            headers.join(","),
            ...rows.map(row => row.map(cell => `"${cell}"`).join(","))
        ].join("\n");

        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `bulk_voucher_urls_job_${job.id}.csv`);
        link.style.visibility = "hidden";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    // ── Report Modal helpers ────────────────────────────────────────────────────

    const getFriendlyStatus = (item: any): { label: string; cls: string } => {
        if (item.status === HELD_BACK_ARREARS) {
            return { label: 'Held Back (Arrears)', cls: 'bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300' };
        }
        if (item.status === 'SUCCESS') {
            if (item.split_from_partially_paid) return { label: 'Split (Partially Paid Period)', cls: 'bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400' };
            return { label: 'Voucher Generated', cls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400' };
        }
        if (item.status === 'SKIPPED') {
            if (item.partially_paid) return { label: 'Partially Paid — Skipped', cls: 'bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400' };
            return { label: 'Skipped', cls: 'bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400' };
        }
        return { label: 'Generation Failed', cls: 'bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400' };
    };

    const getFriendlyNote = (item: any): string => {
        if (item.status === HELD_BACK_ARREARS) {
            return item.reason || 'Held back because the student has arrears. No voucher was issued.';
        }
        if (item.status === 'SUCCESS') {
            if (item.split_from_partially_paid) return 'The original voucher for this period is partially paid and was left untouched. This new voucher only covers the remaining unpaid fee heads.';
            return 'Fee voucher was created and is ready for payment.';
        }
        if (item.status === 'SKIPPED') {
            const r = (item.reason || '').toLowerCase();
            if (item.partially_paid || r.includes('partially paid')) return item.reason || 'The existing voucher for this period is partially paid — regeneration was skipped to avoid disturbing the payment already recorded.';
            if (r.includes('already fully paid') || r.includes('no voucher needed')) return 'All fees for this period are already settled — no voucher was needed.';
            if (r.includes('already issued') || r.includes('already generated')) return 'A voucher was already issued for this student for this period.';
            return item.reason || 'Student was skipped during generation.';
        }
        const err = (item.error || '').toLowerCase();
        if (err.includes('already fully paid') || err.includes('no voucher needed')) return 'All fees for this period are already settled — no voucher was needed.';
        if (err.includes('not found')) return 'Student or fee record not found in the system.';
        return 'There was a problem creating this voucher. Please generate it individually from the fee portal.';
    };

    // Exports the rows the filter and search currently show (all rows when untouched).
    const doDownloadReportCsv = (report: JobReportRow[]) => {
        downloadJobReportCsv(
            jobId ?? '',
            report,
            (r) => getFriendlyStatus(r).label,
            (r) => getFriendlyNote(r),
        );
    };

    const resultFilterControl = (
        <div className="w-56" onClick={(e) => e.stopPropagation()}>
            <FilterDropdown<JobResultType>
                label="Result"
                icon={Filter}
                value={resultFilter}
                options={RESULT_TYPE_OPTIONS}
                placeholder="All results"
                onToggle={(id) => updateResultFilter(toggleId(resultFilter, id))}
                onClear={() => updateResultFilter([])}
            />
        </div>
    );

    const openJobReport = async () => {
        if (!jobId) return;
        if (fetchedReportCache.current?.jobId === jobId) {
            setModalReport(fetchedReportCache.current.report);
            setShowReportModal(true);
            return;
        }
        setIsFetchingReport(true);
        try {
            const { data } = await api.get(`/v1/bulk-voucher-jobs/${jobId}/status`);
            const job = data?.data ?? data;
            const rep = Array.isArray(job?.report) ? job.report : [];
            fetchedReportCache.current = { jobId, report: rep };
            setModalReport(rep);
            setShowReportModal(true);
        } catch {
            toast.error('Could not load the report. Please try again.');
        } finally {
            setIsFetchingReport(false);
        }
    };

    const renderHistory = () => (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-5 duration-500">
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] overflow-hidden shadow-sm">
                <div className="p-8 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary">
                            <History className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Job History</h3>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Previous generation jobs</p>
                        </div>
                    </div>
                    <button 
                        onClick={() => dispatch(fetchBulkHistory(serializeIds(historyCampusIds)))}
                        className="h-10 px-4 bg-zinc-100 dark:bg-zinc-900 rounded-xl flex items-center gap-2 text-[12px] font-black hover:bg-zinc-200 transition-all"
                    >
                        <RefreshCw className={`h-4 w-4 ${isFetchingHistory ? "animate-spin" : ""}`} />
                        REFRESH
                    </button>
                </div>

                <div className="px-8 pb-6">
                    <div className="w-full max-w-xs">
                        <FilterDropdown
                            label="Campus"
                            icon={Building2}
                            value={historyCampusIds}
                            options={campusOptions}
                            loading={isCampusesLoading}
                            placeholder="All Campuses"
                            onToggle={(id) => setHistoryCampusIds((prev) => toggleId(prev, id))}
                            onClear={() => setHistoryCampusIds([])}
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900/50">
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">ID & Date</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Type & Scope</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Progress</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                            {history.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="px-8 py-12 text-center text-zinc-500 font-medium italic">No recent jobs found.</td>
                                </tr>
                            ) : (
                                history.map(job => {
                                    const isCorrection = job.job_type === "RUN_CORRECTION";
                                    const isExpanded = expandedJobId === job.id;
                                    const report = (job.report as any[]) || [];
                                    const filteredReport = report.filter(item =>
                                        matchesSearch(item, reportSearch) && matchesResultFilter(item, resultFilter),
                                    );
                                    // TAFSD-547: held-back students and the job links.
                                    const jobHeldBack: number = job.held_back_count ?? 0;
                                    const isFinished = ['DONE', 'PARTIAL_FAILURE', 'FAILED', 'INTERRUPTED'].includes(job.status);
                                    const followUps = (history as any[]).filter(h => h.source_job_id === job.id).map(h => h.id);

                                    return (
                                        <Fragment key={job.id}>
                                            <tr key={job.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/10 transition-colors group cursor-pointer" onClick={() => setExpandedJobId(isExpanded ? null : job.id)}>
                                                <td className="px-8 py-6">
                                                    <div className="flex items-center gap-3">
                                                        <ChevronDown className={`h-4 w-4 text-zinc-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                                                        <div>
                                                            <p className="text-[14px] font-black text-zinc-900 dark:text-zinc-100">Job #{job.id}</p>
                                                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">{new Date(job.created_at).toLocaleString()}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-8 py-6">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${isCorrection ? 'bg-zinc-100 text-zinc-800' : job.job_type === 'BATCH' ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'}`}>
                                                            {isCorrection ? 'Correction' : job.job_type || 'BULK'}
                                                        </span>
                                                        <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">{job.campuses?.campus_name || "Multiple/C.C. # List"}</p>
                                                    </div>
                                                    <p className="text-[11px] font-medium text-zinc-500">{new Date(job.fee_date_from).toLocaleDateString()} - {new Date(job.fee_date_to).toLocaleDateString()}</p>
                                                    {(job.hold_back_arrears || job.source_job_id || followUps.length > 0) && (
                                                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                                                            {job.hold_back_arrears && (
                                                                <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300">Holds back arrears</span>
                                                            )}
                                                            {job.source_job_id && (
                                                                <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1">
                                                                    <Link2 className="h-3 w-3" /> {isCorrection ? "Correction of" : "Held-back students of"} #{job.source_job_id}
                                                                </span>
                                                            )}
                                                            {followUps.length > 0 && (
                                                                <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1">
                                                                    <Link2 className="h-3 w-3" /> Follow-up jobs {followUps.map(id => `#${id}`).join(', ')}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-8 py-6">
                                                    <div className="flex items-center gap-4">
                                                        <div className="flex-1 min-w-[100px] h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                                                            <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.round(((job.success_count + job.skip_count + job.fail_count + report.filter(r => r.status === HELD_BACK_ARREARS).reduce((n, r) => n + (Number(r.items_held) || 0), 0)) / job.total_count) * 100))}%` }} />
                                                        </div>
                                                        <span className="text-[11px] font-black text-zinc-600 dark:text-zinc-400">{job.success_count}/{job.total_count}</span>
                                                    </div>
                                                    {jobHeldBack > 0 && (
                                                        <p className="text-[10px] font-black text-violet-700 dark:text-violet-300 uppercase tracking-widest mt-1.5">{jobHeldBack} held back (arrears)</p>
                                                    )}
                                                    <div className="flex gap-2 mt-2">
                                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                                                            job.status === 'DONE' ? 'bg-emerald-50 text-emerald-600' :
                                                            job.status === 'FAILED' ? 'bg-rose-50 text-rose-600' :
                                                            job.status === 'INTERRUPTED' ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:border-amber-900/40' :
                                                            'bg-primary/10 text-primary'
                                                        }`}>
                                                            {job.status} {job.phase && job.phase !== 'DONE' && job.phase !== 'ISSUING' ? `(${job.phase})` : ''}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-8 py-6">
                                                    <div className="flex items-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                                                        {!isCorrection && isFinished && jobHeldBack > 0 && access.can("start") && (
                                                            <button
                                                                onClick={() => setHeldBackDialogJobId(job.id)}
                                                                className="h-9 px-4 bg-violet-600 text-white rounded-xl flex items-center gap-2 text-[11px] font-black hover:bg-violet-700 transition-all shadow-lg shadow-violet-600/10"
                                                            >
                                                                <PauseCircle className="h-3.5 w-3.5" />
                                                                GENERATE FOR HELD-BACK ({jobHeldBack})
                                                            </button>
                                                        )}
                                                        {isCorrection && job.status === 'INTERRUPTED' && <span>Preview remaining corrections from the closed Run.</span>}
                                                        {!isCorrection && job.status === 'INTERRUPTED' && (
                                                            <button 
                                                                onClick={() => handleResumeJob(job.id)}
                                                                className="h-9 px-4 bg-amber-500 text-white rounded-xl flex items-center gap-2 text-[11px] font-black hover:bg-amber-600 transition-all shadow-lg shadow-amber-500/10"
                                                            >
                                                                <RefreshCw className="h-3.5 w-3.5" />
                                                                RESUME
                                                            </button>
                                                        )}
                                                        {job.merged_pdf_url && (
                                                            <a 
                                                                href={job.merged_pdf_url}
                                                                target="_blank"
                                                                className="h-9 px-4 bg-emerald-500 text-white rounded-xl flex items-center gap-2 text-[11px] font-black hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/10"
                                                            >
                                                                <Download className="h-3.5 w-3.5" />
                                                                MERGED PDF
                                                            </a>
                                                        )}
                                                        <button 
                                                            onClick={() => handleDownloadZip(job)}
                                                            disabled={isExportingZip === job.id}
                                                            className={`h-9 px-4 bg-zinc-900 text-white rounded-xl flex items-center gap-2 text-[11px] font-black hover:bg-zinc-800 transition-all shadow-lg ${isExportingZip === job.id ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                        >
                                                            {isExportingZip === job.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
                                                            ZIP BUNDLE
                                                        </button>
                                                        <button 
                                                            onClick={() => handleDownloadUrls(job)}
                                                            className="h-9 px-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center gap-2 text-[11px] font-black hover:bg-zinc-50 transition-all"
                                                        >
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                            URLS CSV
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {isExpanded && (
                                                <tr className="bg-zinc-50/50 dark:bg-zinc-900/20 animate-in fade-in slide-in-from-top-2">
                                                    <td colSpan={4} className="px-8 py-8">
                                                        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
                                                            <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-4">
                                                                <div className="relative flex-1 max-w-sm">
                                                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                                                                    <input 
                                                                        type="text"
                                                                        placeholder="Search by student or C.C. #..."
                                                                        className="w-full h-9 pl-9 pr-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-[12px] font-medium focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                                                                        value={reportSearch}
                                                                        onChange={(e) => setReportSearch(e.target.value)}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                    />
                                                                </div>
                                                                <div className="flex items-end gap-2">
                                                                    {resultFilterControl}
                                                                    <button
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            downloadJobReportCsv(job.id, filteredReport, (r) => getFriendlyStatus(r).label, (r) => getFriendlyNote(r));
                                                                        }}
                                                                        className="h-11 px-4 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl flex items-center gap-2 text-[11px] font-black hover:opacity-80 transition-all"
                                                                    >
                                                                        <Download className="h-3.5 w-3.5" />
                                                                        REPORT CSV
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <div className="max-h-[400px] overflow-y-auto">
                                                                <table className="w-full text-left">
                                                                    <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-800 z-10">
                                                                        <tr>
                                                                            <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">C.C. #</th>
                                                                            <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">Student</th>
                                                                            <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">Status</th>
                                                                            <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">Notes</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                                                        {filteredReport.length === 0 ? (
                                                                            <tr>
                                                                                <td colSpan={4} className="px-6 py-8 text-center text-zinc-500 text-[12px] italic">No matching entries.</td>
                                                                            </tr>
                                                                        ) : (
                                                                            filteredReport.map((item, idx) => (
                                                                                <tr key={idx} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/50">
                                                                                    <td className="px-6 py-3 text-[12px] font-bold text-zinc-500">#{item.cc}</td>
                                                                                    <td className="px-6 py-3 text-[12px] font-black text-zinc-900 dark:text-zinc-100">{item.student_name}</td>
                                                                                    <td className="px-6 py-3">
                                                                                        <span className={`px-2 py-0.5 rounded-[4px] text-[9px] font-black uppercase ${item.status === HELD_BACK_ARREARS ? 'bg-violet-50 text-violet-700' : item.status?.toLowerCase() === 'success' ? 'bg-emerald-50 text-emerald-600' : item.status?.toLowerCase() === 'skipped' || item.status?.toLowerCase() === 'already_issued' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
                                                                                            {item.status === HELD_BACK_ARREARS ? 'HELD BACK' : item.partially_paid ? 'PARTIALLY PAID' : item.split_from_partially_paid ? 'SPLIT (PARTIAL)' : item.status}
                                                                                        </span>
                                                                                    </td>
                                                                                    <td className="px-6 py-3 text-[11px] font-medium text-zinc-500">
                                                                                        {item.reason || item.error || item.pdf_url || "—"}
                                                                                        {item.status === HELD_BACK_ARREARS && (classSection(item) || item.campus_name) && (
                                                                                            <span className="block text-zinc-400">{[classSection(item), item.campus_name].filter(Boolean).join(' · ')}</span>
                                                                                        )}
                                                                                    </td>
                                                                                </tr>
                                                                            ))
                                                                        )}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );

    // --- Steps UI ---

    const renderStep1 = () => (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-5 duration-500">
            {/* Main Configuration Card */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Scope Configuration */}
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 space-y-8 shadow-sm">
                    <div className="flex items-center gap-4 border-b border-zinc-100 dark:border-zinc-900 pb-6">
                        <div className="h-12 w-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary">
                            <Building2 className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Generation Scope</h3>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Select targets for generation</p>
                        </div>
                    </div>

                    <div className="flex p-1 bg-zinc-100 dark:bg-zinc-900 rounded-2xl">
                        <button 
                            onClick={() => handleFilterChange({ jobType: 'BULK' })}
                            className={`flex-1 h-10 rounded-xl text-[11px] font-black transition-all ${filters.jobType === 'BULK' ? "bg-white dark:bg-zinc-800 text-primary shadow-sm" : "text-zinc-400 hover:text-zinc-600"}`}
                        >
                            BULK GENERATION
                        </button>
                        <button 
                            onClick={() => handleFilterChange({ jobType: 'BATCH' })}
                            className={`flex-1 h-10 rounded-xl text-[11px] font-black transition-all ${filters.jobType === 'BATCH' ? "bg-white dark:bg-zinc-800 text-primary shadow-sm" : "text-zinc-400 hover:text-zinc-600"}`}
                        >
                            BATCH GENERATION
                        </button>
                    </div>

                    <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-6 animate-in fade-in slide-in-from-top-4">
                            <FilterDropdown
                                label={filters.jobType === 'BULK' ? 'Campus (Required)' : 'Campus (Optional with C.C. # list)'}
                                icon={Building2}
                                value={filters.campusIds}
                                options={campusOptions}
                                loading={isCampusesLoading}
                                placeholder="Select Campus"
                                onToggle={(id) => handleFilterChange({
                                    campusIds: toggleId(filters.campusIds, id),
                                    classIds: [],
                                    sectionIds: [],
                                })}
                                onClear={() => handleFilterChange({ campusIds: [], classIds: [], sectionIds: [] })}
                            />

                            <div className="grid grid-cols-2 gap-4">
                                <FilterDropdown
                                    label="Class (Optional)"
                                    icon={GraduationCap}
                                    value={filters.classIds}
                                    options={classOptions}
                                    loading={isCampusesLoading}
                                    placeholder="All Classes"
                                    onToggle={(id) => handleFilterChange({
                                        classIds: toggleId(filters.classIds, id),
                                        sectionIds: [],
                                    })}
                                    onClear={() => handleFilterChange({ classIds: [], sectionIds: [] })}
                                />
                                <FilterDropdown
                                    label="Section (Optional)"
                                    icon={Users}
                                    value={filters.sectionIds}
                                    options={sectionOptions}
                                    loading={isCampusesLoading}
                                    placeholder="All Sections"
                                    onToggle={(id) => handleFilterChange({
                                        sectionIds: toggleId(filters.sectionIds, id),
                                    })}
                                    onClear={() => handleFilterChange({ sectionIds: [] })}
                                />
                            </div>
                        </div>

                        {filters.jobType === 'BATCH' && (
                            <div className="animate-in fade-in slide-in-from-top-4 pt-4 border-t border-zinc-100 dark:border-zinc-900">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Student C.C. # list</label>
                                <textarea 
                                    className="w-full h-32 px-5 py-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none resize-none"
                                    placeholder="Enter C.C. #s separated by commas, spaces, or newlines..."
                                    value={ccListInput}
                                    onChange={(e) => setCcListInput(e.target.value)}
                                />
                                
                                {/* CC Chips Resolution UX */}
                                {parsedStudentCcs.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mt-4 animate-in fade-in slide-in-from-top-1">
                                        {parsedStudentCcs.map(cc => {
                                            const res = resolvedIds.get(cc);
                                            return (
                                                <div key={cc} className={`px-3 py-1.5 rounded-full border text-[10px] font-black flex items-center gap-2 transition-all ${res === 'loading' ? 'bg-zinc-50 border-zinc-200 text-zinc-400 animate-pulse' : res === 'not_found' ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-emerald-50 border-emerald-200 text-emerald-600'}`}>
                                                    <span>C.C. # {cc}</span>
                                                    {typeof res === 'object' && <span className="opacity-70 truncate max-w-[120px]">{res.full_name}</span>}
                                                    {res === 'not_found' && <span className="opacity-70">Not Found</span>}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                <p className="text-[10px] font-medium text-zinc-400 mt-2 ml-1 italic">
                                    Example: 1234, 5678, 9999
                                </p>
                            </div>
                        )}

                        <div className="p-4 bg-primary/5 border border-primary/10 rounded-2xl flex items-start gap-4">
                            <Info className="h-5 w-5 text-primary mt-1" />
                            <p className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400 leading-relaxed">
                                {filters.jobType === 'BATCH' ? "Enter student CCs separated by commas, spaces or newlines. This mode allows generating vouchers for a specific list of students regardless of their class/campus." : "Select one or more campuses (required). Optionally narrow to specific classes or sections across the selected campuses."}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Date & Payment Configuration */}
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 space-y-8 shadow-sm">
                    <div className="flex items-center gap-4 border-b border-zinc-100 dark:border-zinc-900 pb-6">
                        <div className="h-12 w-12 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-emerald-500">
                            <Calendar className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Validity & Bank</h3>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Billing and deadlines</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6">
                        <div>
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Voucher Date Range</label>
                            <div className="grid grid-cols-2 gap-2">
                                <input 
                                    type="date"
                                    className="w-full h-12 px-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[12px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                    value={filters.dateFrom}
                                    onChange={(e) => handleFilterChange({ dateFrom: e.target.value })}
                                />
                                <input 
                                    type="date"
                                    className="w-full h-12 px-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[12px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                    value={filters.dateTo}
                                    onChange={(e) => handleFilterChange({ dateTo: e.target.value })}
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Bank Account</label>
                            <div className="relative">
                                <select 
                                    className="w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none appearance-none"
                                    value={filters.bankAccountId}
                                    onChange={(e) => handleFilterChange({ bankAccountId: e.target.value })}
                                    disabled={isBanksLoading}
                                >
                                    <option value="">Select Bank</option>
                                    {banks.map(b => <option key={b.id} value={b.id}>{b.bank_name} - {b.account_number}</option>)}
                                </select>
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400">
                                    {isBanksLoading ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <ChevronDown className="h-4 w-4" />}
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Issue Date</label>
                            <input 
                                type="date"
                                className="w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                value={filters.issueDate}
                                onChange={(e) => handleFilterChange({ issueDate: e.target.value })}
                            />
                        </div>

                        <div>
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Due Date</label>
                            <input 
                                type="date"
                                className="w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                value={filters.dueDate}
                                onChange={(e) => handleFilterChange({ dueDate: e.target.value })}
                            />
                        </div>

                        <div>
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Validity Date</label>
                            <input 
                                type="date"
                                className="w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                value={filters.validityDate}
                                onChange={(e) => handleFilterChange({ validityDate: e.target.value })}
                            />
                            {dateError && <p role="alert" className="mt-2 text-[12px] font-medium text-bad">{dateError}</p>}
                        </div>
                    </div>

                    <label className="mt-5 flex items-start gap-3 p-4 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 rounded-2xl cursor-pointer select-none">
                        <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-rose-600 shrink-0"
                            checked={!!filters.payImmediateCustomDates}
                            onChange={(e) => handleFilterChange({ payImmediateCustomDates: e.target.checked })}
                        />
                        <span className="text-[12px] leading-snug text-rose-800 dark:text-rose-300">
                            <span className="font-black">Use these dates for PAY IMMEDIATELY vouchers too.</span>{" "}
                            Students who haven&apos;t paid their last two vouchers get a PAY IMMEDIATELY voucher. By
                            default it is due and expires 4 days after the issue date (Monday if that&apos;s a
                            Sunday). Tick this to give them the due and validity dates above instead.
                        </span>
                    </label>

                    <label className="mt-3 flex items-start gap-3 p-4 bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-2xl cursor-pointer">
                        <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                            checked={!!filters.markRevised}
                            onChange={(e) => handleFilterChange({ markRevised: e.target.checked })}
                        />
                        <span className="text-[12px] leading-snug text-indigo-800 dark:text-indigo-300">
                            <span className="font-black">Mark every voucher in this job as REVISED.</span>{" "}
                            Prints a diagonal REVISED stamp on each voucher and every reprint, to show it replaces an earlier one.
                        </span>
                    </label>

                    {/* TAFSD-729: a job billing the open Run's month joins the Run, which always holds back. */}
                    {openRun && (
                        <div className="mt-3 p-4 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl text-[12px] leading-snug text-emerald-800 dark:text-emerald-300">
                            <span className="font-black">The {openRun.month} voucher Run is open.</span>{" "}
                            A job billing {openRun.month} joins it: set the date range inside {openRun.month} only. Students
                            who still owe are held automatically, are told in the app when the Run is closed, and get their
                            voucher as soon as they pay. <a href={`/voucher-runs/${openRun.id}`} className="font-bold underline">Open the Run</a>
                        </div>
                    )}

                    {/* TAFSD-547 */}
                    <label className="mt-3 flex items-start gap-3 p-4 bg-violet-50/60 dark:bg-violet-950/20 border border-violet-100 dark:border-violet-900/40 rounded-2xl cursor-pointer select-none">
                        <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-violet-600 shrink-0"
                            checked={!!filters.holdBackArrears || jobJoinsRun}
                            disabled={jobJoinsRun}
                            onChange={(e) => handleFilterChange({ holdBackArrears: e.target.checked })}
                        />
                        <span className="text-[12px] leading-snug text-violet-800 dark:text-violet-300">
                            <span className="font-black">Hold back students with arrears (issue them later).</span>{" "}
                            A student who still owes on an earlier fee date gets no voucher from this job. The report
                            lists them with the amount and months behind, and a button issues them later with the
                            same or different settings.
                        </span>
                    </label>
                </div>
            </div>

            {/* Optional Settings Card */}
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-sm">
                <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-amber-500/10 rounded-2xl flex items-center justify-center text-amber-500">
                            <Info className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Generation Rules</h3>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Policies and safety checks</p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">

                    <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <div>
                            <p className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">Apply Late Fee</p>
                            <p className="text-[11px] font-medium text-zinc-500">Automatic late fee charge</p>
                        </div>
                        <button 
                            onClick={() => handleFilterChange({ applyLateFee: !filters.applyLateFee })}
                            className={`h-6 w-11 rounded-full transition-all relative ${filters.applyLateFee ? "bg-primary" : "bg-zinc-300 dark:bg-zinc-700"}`}
                        >
                            <div className={`h-4 w-4 bg-white rounded-full absolute top-1 transition-all ${filters.applyLateFee ? "left-6" : "left-1"}`} />
                        </button>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <div>
                            <p className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">Waive Surcharge</p>
                            <p className="text-[11px] font-medium text-zinc-500">Skip PKR 1,000 arrears fee</p>
                        </div>
                        <button 
                            onClick={() => handleFilterChange({ waiveSurcharge: !filters.waiveSurcharge })}
                            className={`h-6 w-11 rounded-full transition-all relative ${filters.waiveSurcharge ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
                        >
                            <div className={`h-4 w-4 bg-white rounded-full absolute top-1 transition-all ${filters.waiveSurcharge ? "left-6" : "left-1"}`} />
                        </button>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <div>
                            <p className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">Skip Issued</p>
                            <p className="text-[11px] font-medium text-zinc-500">Deduplicate already issued</p>
                        </div>
                        <button
                            onClick={() => handleFilterChange({ skipAlreadyIssued: !filters.skipAlreadyIssued })}
                            className={`h-6 w-11 rounded-full transition-all relative ${filters.skipAlreadyIssued ? "bg-primary" : "bg-zinc-300 dark:bg-zinc-700"}`}
                        >
                            <div className={`h-4 w-4 bg-white rounded-full absolute top-1 transition-all ${filters.skipAlreadyIssued ? "left-6" : "left-1"}`} />
                        </button>
                    </div>

                    <div className={`flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800 ${filters.holdForRelease ? "opacity-40 pointer-events-none" : ""}`}>
                        <div>
                            <p className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">Notify Parents</p>
                            <p className="text-[11px] font-medium text-zinc-500">
                                {filters.holdForRelease
                                    ? "Moot until the batch is released"
                                    : filters.sendNotification
                                        ? "App alert sent as each voucher is generated"
                                        : "No alert now; due reminders still scheduled"}
                            </p>
                        </div>
                        <button
                            onClick={() => handleFilterChange({ sendNotification: !filters.sendNotification })}
                            className={`h-6 w-11 rounded-full transition-all relative shrink-0 ${filters.sendNotification ? "bg-primary" : "bg-zinc-300 dark:bg-zinc-700"}`}
                        >
                            <div className={`h-4 w-4 bg-white rounded-full absolute top-1 transition-all ${filters.sendNotification ? "left-6" : "left-1"}`} />
                        </button>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <div>
                            <p className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">Hold for Release</p>
                            <p className="text-[11px] font-medium text-zinc-500">
                                {filters.holdForRelease
                                    ? "Invisible to parents until an admin releases this job"
                                    : "Visible to parents as each voucher is generated"}
                            </p>
                        </div>
                        <button
                            onClick={() => handleFilterChange({ holdForRelease: !filters.holdForRelease })}
                            className={`h-6 w-11 rounded-full transition-all relative shrink-0 ${filters.holdForRelease ? "bg-amber-500" : "bg-zinc-300 dark:bg-zinc-700"}`}
                        >
                            <div className={`h-4 w-4 bg-white rounded-full absolute top-1 transition-all ${filters.holdForRelease ? "left-6" : "left-1"}`} />
                        </button>
                    </div>

                    {filters.applyLateFee && (
                        <div className="flex items-center gap-4 animate-in zoom-in duration-300">
                            <div className="flex-1">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Late Fee Amount</label>
                                <input 
                                    type="number"
                                    className="w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:ring-4 focus:ring-primary/5 transition-all outline-none"
                                    value={isNaN(filters.lateFeeAmount) ? "" : filters.lateFeeAmount}
                                    onChange={(e) => handleFilterChange({ lateFeeAmount: e.target.value === "" ? 0 : parseInt(e.target.value) })}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );

    const renderStep2 = () => (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-5 duration-500">
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] overflow-hidden shadow-sm">
                <div className="p-8 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary">
                            <Users className="h-6 w-6" />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">Student Preview</h3>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Verify the auto-selected list</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="text-[12px] font-black text-zinc-400">{selectedStudentCCs.length} / {previewStudents.length} SELECTED</span>
                        <button 
                            onClick={toggleAll}
                            className="text-[12px] font-black text-primary hover:underline"
                        >
                            {selectedStudentCCs.length === previewStudents.length ? "Deselect All" : "Select All"}
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-zinc-50 dark:bg-zinc-900/50">
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Selection</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Student Info</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Class & Section</th>
                                <th className="px-8 py-4 text-[10px] font-black text-zinc-400 uppercase tracking-widest">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                            {previewStudents.map(student => (
                                <tr 
                                    key={student.cc} 
                                    className={`transition-colors ${student.is_already_issued && !student.is_ready ? "bg-zinc-50/50 dark:bg-zinc-900/10 opacity-60" : "hover:bg-zinc-50 dark:hover:bg-zinc-900/30"}`}
                                >
                                    <td className="px-8 py-4">
                                        <button 
                                            onClick={() => toggleStudent(student.cc)}
                                            className={`h-6 w-6 rounded-lg border-2 flex items-center justify-center transition-all ${selectedStudentCCs.includes(student.cc) ? "bg-primary border-primary text-white" : "border-zinc-200 dark:border-zinc-800"}`}
                                        >
                                            {selectedStudentCCs.includes(student.cc) && <Check className="h-4 w-4" />}
                                        </button>
                                    </td>
                                    <td className="px-8 py-4">
                                        <div>
                                            <p className="text-[14px] font-black text-zinc-900 dark:text-zinc-100">{student.student_full_name}</p>
                                            <div className="flex items-center gap-2 mt-0.5">
                                                <p className="text-[11px] font-bold text-primary">C.C. # {student.cc} • G.R. # {student.gr_number}</p>
                                                <span className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${student.status === 'ENROLLED' ? 'bg-emerald-50 text-emerald-600' : 'bg-zinc-100 text-zinc-500'}`}>
                                                    {student.status}
                                                </span>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-8 py-4">
                                        <span className="px-3 py-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-[11px] font-black text-zinc-600 dark:text-zinc-400 uppercase">
                                            {student.class_name} - {student.section_name}
                                        </span>
                                    </td>
                                    <td className="px-8 py-4 text-right">
                                        {student.is_ready ? (
                                            <div className="flex items-center justify-end gap-2 text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-xl border border-emerald-100 dark:border-emerald-900 w-fit ml-auto">
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                <span className="text-[10px] font-black uppercase tracking-wider">READY</span>
                                            </div>
                                        ) : student.is_already_issued ? (
                                            <div className="flex items-center justify-end gap-2 text-rose-500 bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 rounded-xl border border-rose-100 dark:border-rose-900 w-fit ml-auto">
                                                <AlertCircle className="h-3.5 w-3.5" />
                                                <span className="text-[10px] font-black uppercase tracking-wider">ISSUED</span>
                                            </div>
                                        ) : (
                                            <div className="flex items-center justify-end gap-2 text-zinc-500 bg-zinc-50 dark:bg-zinc-950/30 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 w-fit ml-auto">
                                                <AlertCircle className="h-3.5 w-3.5" />
                                                <span className="text-[10px] font-black uppercase tracking-wider">NO FEES</span>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="p-8 bg-zinc-50 dark:bg-zinc-900 flex justify-between items-center">
                    <p className="text-[12px] font-medium text-zinc-500 max-w-md">
                        Staff should verify the list above. Students already issued a voucher for this range are flagged and can be excluded to prevent double-billing.
                    </p>
                    <div className="flex items-center gap-6">
                        <div className="text-right">
                            <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Total Population</p>
                            <p className="text-xl font-black text-zinc-900 dark:text-zinc-100">{previewStudents.length}</p>
                        </div>
                        <div className="text-right">
                            <p className="text-[10px] font-black text-rose-500 uppercase tracking-widest">Already Issued</p>
                            <p className="text-xl font-black text-rose-600 dark:text-rose-400">{previewStudents.filter(s => s.is_already_issued && !s.is_ready).length}</p>
                        </div>
                        <div className="text-right pl-6 border-l border-zinc-200 dark:border-zinc-800">
                            <p className="text-[10px] font-black text-primary uppercase tracking-widest">Selected to Generate</p>
                            <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{selectedStudentCCs.length}</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );

    const renderStep3 = () => (
        <div className="max-w-2xl mx-auto space-y-8 animate-in fade-in zoom-in duration-700">
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[40px] p-12 text-center space-y-8 shadow-2xl">
                <div className="relative inline-block">
                    <div className={`h-24 w-24 rounded-[32px] flex items-center justify-center text-white shadow-xl ${
                        jobStatus === 'done' && failCount === 0 ? "bg-emerald-500 shadow-emerald-500/20" :
                        jobStatus === 'done' ? "bg-amber-500 shadow-amber-500/20" :
                        jobStatus === 'interrupted' ? "bg-amber-500 shadow-amber-500/20" :
                        jobStatus === 'failed' ? "bg-rose-500 shadow-rose-500/20" :
                        "bg-primary shadow-primary/20 animate-pulse"
                    }`}>
                        {jobStatus === 'done' ? <CheckCircle2 className="h-12 w-12" /> :
                         jobStatus === 'interrupted' ? <AlertCircle className="h-12 w-12" /> :
                         jobStatus === 'failed' ? <X className="h-12 w-12" /> :
                         <Layers className="h-12 w-12" />}
                    </div>
                    {jobStatus !== 'done' && jobStatus !== 'failed' && jobStatus !== 'interrupted' && (
                        <div className="absolute inset-0 border-4 border-primary border-t-transparent rounded-[32px] animate-spin" />
                    )}
                </div>

                <div className="space-y-3">
                    <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100">
                        {jobStatus === 'done' && failCount === 0 ? "Bulk Generation Complete!" :
                         jobStatus === 'done' ? "Partially Complete" :
                         jobStatus === 'interrupted' ? "Job Interrupted" :
                         jobStatus === 'failed' ? "Job Failed" :
                         phase === 'RENDERING' ? "Rendering PDFs..." :
                         phase === 'MERGING' ? "Merging Documents..." :
                         "Generating Vouchers..."}
                    </h2>
                    <p className="text-zinc-500 dark:text-zinc-400 font-medium max-w-sm mx-auto">
                        {jobStatus === 'done' && failCount === 0 ? `All ${successCount} vouchers were generated successfully.` :
                         jobStatus === 'done' ? `${successCount} vouchers generated; ${failCount} could not be processed.` :
                         jobStatus === 'interrupted' ? `Job was interrupted before completion (${successCount + skipCount} processed). You can resume to issue only remaining students.` :
                         jobStatus === 'failed' ? "Something went wrong during the generation process." :
                         phase === 'RENDERING' ? `Rendering PDFs ${pdfRenderedCount || 0}/${successCount}. Assembling individual challan pages.` :
                         phase === 'MERGING' ? "Consolidating all rendered PDFs into a single merged document..." :
                         `Processing ${totalCount || selectedStudentCCs.length} students. This may take a few minutes.`}
                    </p>
                </div>

                <div className="space-y-4">
                    <div className="h-3 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                        <div 
                            className={`h-full transition-all duration-500 ${
                                jobStatus === 'failed' ? "bg-rose-500" :
                                jobStatus === 'interrupted' ? "bg-amber-500" :
                                "bg-primary"
                            }`}
                            style={{
                                width: phase === 'RENDERING' && successCount > 0
                                    ? `${Math.max(progress, Math.round(((pdfRenderedCount || 0) / successCount) * 100))}%`
                                    : `${progress}%`
                            }}
                        />
                    </div>
                    <div className="flex justify-between text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>
                            {phase === 'RENDERING' ? `Rendering PDFs ${pdfRenderedCount || 0}/${successCount}` :
                             phase === 'MERGING' ? "Merging..." :
                             jobStatus === 'interrupted' ? "Interrupted" :
                             `${progress}% COMPLETED`}
                        </span>
                        <span>{successCount} / {totalCount} GENERATED</span>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-100 dark:border-emerald-900">
                        <p className="text-[10px] font-black text-emerald-500 uppercase tracking-widest mb-1">Generated</p>
                        <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{successCount}</p>
                    </div>
                    {heldBackCount > 0 && (
                        <div className="p-4 bg-violet-50 dark:bg-violet-950/30 rounded-2xl border border-violet-100 dark:border-violet-900">
                            <p className="text-[10px] font-black text-violet-500 uppercase tracking-widest mb-1">Held Back (Arrears)</p>
                            <p className="text-2xl font-black text-violet-700 dark:text-violet-300">{heldBackCount}</p>
                        </div>
                    )}
                    <div className="p-4 bg-amber-50 dark:bg-amber-950/30 rounded-2xl border border-amber-100 dark:border-amber-900">
                        <p className="text-[10px] font-black text-amber-500 uppercase tracking-widest mb-1">Skipped</p>
                        <p className="text-2xl font-black text-amber-600 dark:text-amber-400">{skipCount}</p>
                    </div>
                    <div className="p-4 bg-rose-50 dark:bg-rose-950/30 rounded-2xl border border-rose-100 dark:border-rose-900">
                        <p className="text-[10px] font-black text-rose-500 uppercase tracking-widest mb-1">Failed</p>
                        <p className="text-2xl font-black text-rose-600 dark:text-rose-400">{failCount}</p>
                    </div>
                    <div className="p-4 bg-zinc-50 dark:bg-zinc-900 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-1">Total</p>
                        <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{totalCount}</p>
                    </div>
                </div>

                {(jobStatus === 'done' || jobStatus === 'failed' || jobStatus === 'interrupted') && jobId && heldBackCount > 0 && access.can("start") && (
                    <div className="pt-2">
                        <button
                            onClick={() => setHeldBackDialogJobId(jobId)}
                            className="w-full h-14 bg-violet-600 text-white rounded-3xl flex items-center justify-center gap-3 font-black text-[14px] hover:bg-violet-700 transition-all shadow-xl shadow-violet-600/20 active:scale-95"
                        >
                            <PauseCircle className="h-5 w-5" />
                            GENERATE FOR HELD-BACK STUDENTS ({heldBackCount})
                        </button>
                        <p className="text-[11px] font-bold text-zinc-400 mt-3 uppercase tracking-widest">
                            Opens the issuance settings, prefilled from this job
                        </p>
                    </div>
                )}

                {jobStatus === 'interrupted' && jobId && (
                    <div className="pt-2">
                        <button
                            onClick={() => handleResumeJob(jobId)}
                            className="w-full h-14 bg-amber-500 text-white rounded-3xl flex items-center justify-center gap-3 font-black text-[14px] hover:bg-amber-600 transition-all shadow-xl shadow-amber-500/20 active:scale-95"
                        >
                            <RefreshCw className="h-5 w-5" />
                            RESUME JOB (PROCESS REMAINING STUDENTS)
                        </button>
                        <p className="text-[11px] font-bold text-zinc-400 mt-3 uppercase tracking-widest">
                            Safely skips already issued students to prevent duplicate notifications
                        </p>
                    </div>
                )}

                {jobStatus === 'done' && mergedPdfUrl && (
                    <div className="pt-4">
                        <a
                            href={mergedPdfUrl}
                            target="_blank"
                            className="w-full h-16 bg-emerald-500 text-white rounded-3xl flex items-center justify-center gap-4 font-black hover:bg-emerald-600 transition-all shadow-xl shadow-emerald-500/20 active:scale-95"
                        >
                            <Download className="h-6 w-6" />
                            DOWNLOAD MERGED PDF
                        </a>
                        <p className="text-[11px] font-bold text-zinc-400 mt-4 uppercase tracking-widest">Single file containing all generated vouchers</p>
                    </div>
                )}

                {(jobStatus === 'done' || jobStatus === 'failed' || jobStatus === 'interrupted') && (
                    <button
                        onClick={openJobReport}
                        disabled={isFetchingReport}
                        className="w-full h-14 bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-3xl flex items-center justify-center gap-3 font-black text-[14px] hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all disabled:opacity-50"
                    >
                        {isFetchingReport ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5" />}
                        {isFetchingReport ? 'LOADING REPORT...' : 'VIEW DETAILED REPORT'}
                    </button>
                )}
            </div>

            {(jobStatus === 'done' || jobStatus === 'interrupted') && (
                <div className="flex justify-center">
                    <button
                        onClick={() => { dispatch(resetBulkProcess()); setShowReportModal(false); setModalReport(null); fetchedReportCache.current = null; autoOpenedJobRef.current = null; }}
                        className="text-[12px] font-black text-zinc-400 hover:text-primary transition-colors flex items-center gap-2"
                    >
                        <Layers className="h-4 w-4" />
                        START ANOTHER BATCH
                    </button>
                </div>
            )}
        </div>
    );

    return (
        <div className="max-w-7xl mx-auto space-y-12 pb-32 mt-6 px-4">
            {/* Header with Stepper */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
                <div className="space-y-4">
                    <h1 className="text-4xl font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-4">
                        <div className="h-14 w-14 bg-primary/10 rounded-3xl flex items-center justify-center text-primary rotate-3 transition-transform hover:rotate-0">
                            <Layers className="h-8 w-8" />
                        </div>
                        Bulk Voucher Engine
                    </h1>
                    <p className="text-zinc-500 dark:text-zinc-400 font-medium">Issue fee vouchers for entire classes or campuses at once.</p>
                </div>

                <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-900 p-1.5 rounded-[22px]">
                    <button 
                        onClick={() => setIsHistoryView(false)}
                        className={`h-11 px-6 rounded-2xl flex items-center gap-2 text-[12px] font-black transition-all ${!isHistoryView ? "bg-white dark:bg-zinc-800 text-primary shadow-sm" : "text-zinc-500 hover:text-zinc-900"}`}
                    >
                        <Layers className="h-4 w-4" />
                        NEW JOB
                    </button>
                    <button 
                        onClick={() => setIsHistoryView(true)}
                        className={`h-11 px-6 rounded-2xl flex items-center gap-2 text-[12px] font-black transition-all ${isHistoryView ? "bg-white dark:bg-zinc-800 text-primary shadow-sm" : "text-zinc-500 hover:text-zinc-900"}`}
                    >
                        <History className="h-4 w-4" />
                        HISTORY
                    </button>
                </div>

                {/* Progress Stepper */}
                <div className="flex items-center gap-12 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-2 pl-6 rounded-3xl shadow-sm">
                    {[
                        { step: 1, label: "Configure Filters", icon: Building2 },
                        { step: 2, label: "Preview List", icon: Users },
                        { step: 3, label: "Execution", icon: CreditCard }
                    ].map((s, idx) => (
                        <div key={s.step} className="flex items-center gap-4 relative">
                            <div className={`h-10 w-10 rounded-2xl flex items-center justify-center transition-all ${currentStep >= s.step ? "bg-primary text-white shadow-lg shadow-primary/20" : "bg-zinc-100 dark:bg-zinc-900 text-zinc-400"}`}>
                                <s.icon className="h-5 w-5" />
                                {currentStep > s.step && <div className="absolute -top-1 -right-1 h-5 w-5 bg-emerald-500 rounded-full border-2 border-white dark:border-zinc-950 flex items-center justify-center text-white scale-75"><Check className="h-3 w-3" /></div>}
                            </div>
                            <div className="hidden sm:block">
                                <p className={`text-[10px] font-black uppercase tracking-widest ${currentStep >= s.step ? "text-primary" : "text-zinc-400"}`}>Step 0{s.step}</p>
                                <p className={`text-[12px] font-black ${currentStep >= s.step ? "text-zinc-900 dark:text-zinc-100" : "text-zinc-400"}`}>{s.label}</p>
                            </div>
                            {idx < 2 && <ChevronRight className="h-5 w-5 text-zinc-200 dark:text-zinc-800 ml-4 hidden md:block" />}
                        </div>
                    ))}
                </div>
            </div>

            {/* Step Content */}
            <div className="min-h-[500px]">
                {isHistoryView ? renderHistory() : (
                    <>
                        {currentStep === 1 && renderStep1()}
                        {currentStep === 2 && renderStep2()}
                        {currentStep === 3 && renderStep3()}
                    </>
                )}
            </div>

            {/* Global Actions */}
            {currentStep < 3 && !isHistoryView && (
                <div className="fixed bottom-0 left-0 right-0 p-8 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-xl border-t border-zinc-200 dark:border-zinc-800 z-50">
                    <div className="max-w-7xl mx-auto flex items-center justify-between">
                        <button 
                            onClick={handleBack}
                            disabled={currentStep === 1}
                            className={`h-14 px-8 flex items-center gap-3 font-black text-[14px] rounded-[22px] transition-all ${currentStep === 1 ? "opacity-0 pointer-events-none" : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 active:scale-95"}`}
                        >
                            <ChevronLeft className="h-5 w-5" />
                            BACK
                        </button>

                        <div className="flex items-center gap-6">
                            {/* Last chance to flip the Step 1 "Notify Parents" rule — this run
                                pushes one alert per generated voucher, so make it visible here. */}
                            {currentStep === 2 && (
                                filters.holdForRelease ? (
                                <div
                                    title="This batch stays invisible to parents until an admin releases it"
                                    className="h-14 px-6 flex items-center gap-3 rounded-[22px] border font-black text-[12px] uppercase tracking-widest bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200/60"
                                >
                                    <BellOff className="h-5 w-5" />
                                    Held — Pending Release
                                </div>
                                ) : (
                                <button
                                    onClick={() => handleFilterChange({ sendNotification: !filters.sendNotification })}
                                    title={filters.sendNotification
                                        ? "Each family is notified in the app as their voucher is generated"
                                        : "No alert at generation. Due, overdue and expiry reminders are still sent on schedule."}
                                    className={`h-14 px-6 flex items-center gap-3 rounded-[22px] border font-black text-[12px] uppercase tracking-widest transition-all active:scale-95 ${filters.sendNotification ? "bg-primary/10 text-primary border-primary/20" : "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-800"}`}
                                >
                                    {filters.sendNotification ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
                                    {filters.sendNotification ? "Notify Parents: On" : "Notify Parents: Off"}
                                </button>
                                )
                            )}

                            <div className="hidden md:block text-right">
                                <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Logged in As</p>
                                <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">{user?.fullName || "Administrator"}</p>
                            </div>

                            <button 
                                onClick={handleNext}
                                disabled={isFetchingPreview || isGenerating}
                                className="h-16 px-12 bg-primary text-white rounded-[28px] flex items-center gap-4 font-black text-[16px] shadow-2xl shadow-primary/30 hover:scale-105 active:scale-95 transition-all disabled:opacity-50"
                            >
                                {isFetchingPreview ? (
                                    <>
                                        <Loader2 className="h-6 w-6 animate-spin" />
                                        FETCHING...
                                    </>
                                ) : (
                                    <>
                                        {currentStep === 1 ? "CONTINUE TO PREVIEW" : "GENERATE VOUCHERS"}
                                        <ChevronRight className="h-6 w-6" />
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Generation Report Modal ──────────────────────────────────── */}
            {showReportModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setShowReportModal(false)}>
                    <div className="bg-white dark:bg-zinc-950 rounded-[28px] shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-zinc-800" onClick={e => e.stopPropagation()}>

                        {/* Header */}
                        <div className="p-6 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between shrink-0">
                            <div>
                                <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">Generation Report</h2>
                                <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest mt-0.5">
                                    Job #{jobId} &middot; {modalReport?.length ?? 0} students processed
                                </p>
                            </div>
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={() => modalReport && doDownloadReportCsv(modalReport.filter(item => matchesResultFilter(item, resultFilter) && matchesSearch(item, modalSearch)))}
                                    disabled={!modalReport}
                                    className="h-9 px-4 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-xl flex items-center gap-2 text-[11px] font-black hover:opacity-80 transition-all disabled:opacity-40"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    DOWNLOAD CSV
                                </button>
                                <button
                                    onClick={() => setShowReportModal(false)}
                                    className="h-9 w-9 bg-zinc-100 dark:bg-zinc-900 rounded-xl flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>

                        {/* Summary stats */}
                        <div className={`grid ${heldBackCount > 0 ? 'grid-cols-4' : 'grid-cols-3'} gap-3 p-5 border-b border-zinc-100 dark:border-zinc-900 shrink-0`}>
                            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900 rounded-2xl p-3 text-center">
                                <p className="text-[9px] font-black text-emerald-500 uppercase tracking-widest">Generated</p>
                                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{successCount}</p>
                            </div>
                            {heldBackCount > 0 && (
                                <div className="bg-violet-50 dark:bg-violet-950/30 border border-violet-100 dark:border-violet-900 rounded-2xl p-3 text-center">
                                    <p className="text-[9px] font-black text-violet-500 uppercase tracking-widest">Held Back</p>
                                    <p className="text-2xl font-black text-violet-700 dark:text-violet-300 mt-0.5">{heldBackCount}</p>
                                </div>
                            )}
                            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 rounded-2xl p-3 text-center">
                                <p className="text-[9px] font-black text-amber-500 uppercase tracking-widest">Skipped</p>
                                <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{skipCount}</p>
                            </div>
                            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 rounded-2xl p-3 text-center">
                                <p className="text-[9px] font-black text-rose-500 uppercase tracking-widest">Failed</p>
                                <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-0.5">{failCount}</p>
                            </div>
                        </div>

                        {/* Filter + Search */}
                        <div className="px-5 py-3 border-b border-zinc-100 dark:border-zinc-900 flex items-end gap-3 shrink-0 flex-wrap">
                            {resultFilterControl}
                            <div className="relative flex-1 min-w-[160px]">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                                <input
                                    type="text"
                                    placeholder="Search by name or C.C. #..."
                                    className="w-full h-8 pl-9 pr-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[12px] font-medium outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                                    value={modalSearch}
                                    onChange={e => setModalSearch(e.target.value)}
                                />
                            </div>
                        </div>

                        {/* Table */}
                        <div className="flex-1 overflow-y-auto min-h-0">
                            {!modalReport ? (
                                <div className="flex items-center justify-center h-32">
                                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                </div>
                            ) : (() => {
                                const filtered = modalReport.filter(item =>
                                    matchesResultFilter(item, resultFilter) && matchesSearch(item, modalSearch),
                                );
                                const showHeldBackCols = modalReport.some(item => item.status === HELD_BACK_ARREARS);
                                return (
                                    <table className="w-full text-left">
                                        <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900 z-10 border-b border-zinc-100 dark:border-zinc-800">
                                            <tr>
                                                <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">Student</th>
                                                <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest w-20">C.C. #</th>
                                                <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest w-40">Result</th>
                                                <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">What happened</th>
                                                {showHeldBackCols && (
                                                    <>
                                                        <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest">Class / Campus</th>
                                                        <th className="px-6 py-3 text-[9px] font-black text-zinc-400 uppercase tracking-widest text-right">Arrears</th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                                            {filtered.length === 0 ? (
                                                <tr>
                                                    <td colSpan={showHeldBackCols ? 6 : 4} className="px-6 py-12 text-center text-zinc-400 text-[12px] italic">No entries match your filter.</td>
                                                </tr>
                                            ) : filtered.map((item, idx) => {
                                                const { label, cls } = getFriendlyStatus(item);
                                                const note = getFriendlyNote(item);
                                                return (
                                                    <tr key={idx} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/30 transition-colors">
                                                        <td className="px-6 py-3.5 text-[13px] font-black text-zinc-900 dark:text-zinc-100">{item.student_name || '—'}</td>
                                                        <td className="px-6 py-3.5 text-[12px] font-bold text-zinc-400">#{item.cc}</td>
                                                        <td className="px-6 py-3.5">
                                                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${cls}`}>{label}</span>
                                                        </td>
                                                        <td className="px-6 py-3.5 text-[12px] font-medium text-zinc-500">{note}</td>
                                                        {showHeldBackCols && (
                                                            <>
                                                                <td className="px-6 py-3.5 text-[12px] font-medium text-zinc-500">
                                                                    {item.status === HELD_BACK_ARREARS
                                                                        ? [classSection(item), item.campus_name].filter(Boolean).join(' · ') || '—'
                                                                        : ''}
                                                                </td>
                                                                <td className="px-6 py-3.5 text-[12px] font-bold text-rose-600 text-right whitespace-nowrap">
                                                                    {item.status === HELD_BACK_ARREARS && (
                                                                        <>
                                                                            {formatRs(item.arrears_amount)}
                                                                            {item.arrears_months ? <span className="block text-[10px] text-zinc-400 font-bold">{item.arrears_months} month(s), since {item.oldest_unpaid_fee_date}</span> : null}
                                                                        </>
                                                                    )}
                                                                </td>
                                                            </>
                                                        )}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            )}

            {heldBackDialogJobId !== null && (
                <HeldBackJobDialog
                    sourceJobId={heldBackDialogJobId}
                    banks={banks}
                    onClose={() => setHeldBackDialogJobId(null)}
                    onStarted={handleFollowUpStarted}
                />
            )}
            {noticeDialog}
        </div>
    );
}
