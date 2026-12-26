import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import api from '../../lib/api';
import { getCurrentAcademicYear } from '../../lib/fee-utils';
import { todayPk } from "@/lib/report-url-params";
import type { NoticeChange } from '@/components/notice-check';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface BulkFilters {
    campusIds: number[];
    classIds: number[];
    sectionIds: number[];
    dateFrom: string;
    dateTo: string;
    issueDate: string;
    dueDate: string;
    validityDate: string;
    bankAccountId: string;
    applyLateFee: boolean;
    lateFeeAmount: number;
    skipAlreadyIssued: boolean;
    waiveSurcharge: boolean;
    /** Push the "voucher issued" alert to each family the moment their voucher is
     *  created. Off still leaves the scheduled due/overdue/expiry reminders running. */
    sendNotification: boolean;
    /** Hold every voucher this job produces until an admin releases the batch. */
    holdForRelease: boolean;
    // TAFSD-174: PAY IMMEDIATELY vouchers keep the due/validity dates above
    // instead of the default issue date + 4 days (Monday if that's a Sunday).
    payImmediateCustomDates: boolean;
    /** TAFSD-419: stamp every voucher in this job as REVISED. */
    markRevised: boolean;
    /** TAFSD-547: issue nothing to students with arrears; report them to issue later. */
    holdBackArrears: boolean;
    jobType?: 'BULK' | 'BATCH';
    student_ccs?: number[];
}

export interface BulkStudent {
    cc: number;
    student_full_name: string;
    gr_number: string;
    class_name: string;
    section_name: string;
    is_already_issued?: boolean;
    has_any_fees?: boolean;
    is_ready?: boolean;
    status?: string;
}

export interface BulkVoucherState {
    currentStep: number;
    filters: BulkFilters;
    previewStudents: BulkStudent[];
    selectedStudentCCs: number[];
    isFetchingPreview: boolean;
    isGenerating: boolean;
    jobId: number | null;
    jobStatus: 'idle' | 'processing' | 'done' | 'failed' | 'interrupted';
    phase?: 'ISSUING' | 'RENDERING' | 'MERGING' | 'DONE';
    pdfRenderedCount?: number;
    progress: number;
    totalCount: number;
    successCount: number;
    skipCount: number;
    failCount: number;
    /** TAFSD-547: students the job held back for arrears. */
    heldBackCount: number;
    mergedPdfUrl: string | null;
    history: any[];
    isFetchingHistory: boolean;
    error: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Async Thunks
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Step 1 → Step 2: Calls POST /bulk-voucher-jobs/preview
 * Returns rich BulkStudent[] with is_already_issued flag.
 */
export const fetchBulkPreview = createAsyncThunk(
    'bulkVoucher/fetchPreview',
    async (filters: BulkFilters, { rejectWithValue }) => {
        try {
            const response = await api.post(
                '/v1/bulk-voucher-jobs/preview',
                {
                    campus_ids: filters.campusIds.length ? filters.campusIds : undefined,
                    class_ids: filters.classIds.length ? filters.classIds : undefined,
                    section_ids: filters.sectionIds.length ? filters.sectionIds : undefined,
                    fee_date_from: filters.dateFrom,
                    fee_date_to: filters.dateTo,
                    skip_already_issued: filters.skipAlreadyIssued,
                    student_ccs: filters.student_ccs,
                }
            );

            return response.data.data as BulkStudent[];
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'Preview failed.',
            );
        }
    },
);

/**
 * Step 2 → Step 3: Calls POST /bulk-voucher-jobs
 * Sends the confirmed CC list. Returns { job_id } immediately.
 */
export const startBulkJob = createAsyncThunk(
    'bulkVoucher/startJob',
    async (
        { filters, studentCCs, notice }: { filters: BulkFilters; studentCCs: number[]; notice?: NoticeChange },
        { rejectWithValue },
    ) => {
        try {
            const response = await api.post(
                '/v1/bulk-voucher-jobs',
                {
                    campus_ids: filters.campusIds.length ? filters.campusIds : undefined,
                    class_ids: filters.classIds.length ? filters.classIds : undefined,
                    section_ids: filters.sectionIds.length ? filters.sectionIds : undefined,
                    fee_date_from: filters.dateFrom,
                    fee_date_to: filters.dateTo,
                    issue_date: filters.issueDate,
                    due_date: filters.dueDate,
                    validity_date: filters.validityDate || undefined,
                    bank_account_id: parseInt(filters.bankAccountId),
                    apply_late_fee: filters.applyLateFee,
                    late_fee_amount: filters.lateFeeAmount,
                    skip_already_issued: filters.skipAlreadyIssued,
                    waive_surcharge: filters.waiveSurcharge,
                    send_notification: filters.sendNotification,
                    hold_for_release: filters.holdForRelease,
                    pay_immediately_custom_dates: filters.payImmediateCustomDates,
                    is_revised: filters.markRevised,
                    // Sent only when ticked, so an ordinary job's request is unchanged.
                    ...(filters.holdBackArrears ? { hold_back_arrears: true } : {}),
                    job_type: filters.jobType || 'BULK',
                    student_ccs: studentCCs,
                    ...notice,
                }
            );

            return response.data.data as { job_id: number };
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'Failed to start job.',
            );
        }
    },
);

/**
 * Polling: Calls GET /bulk-voucher-jobs/:id/status
 * Returns current job counters + status + merged_pdf_url.
 */
export const pollJobStatus = createAsyncThunk(
    'bulkVoucher/pollStatus',
    async (jobId: number, { rejectWithValue }) => {
        try {
            const response = await api.get(`/v1/bulk-voucher-jobs/${jobId}/status`);

            return response.data.data as {
                status: string;
                phase?: string;
                pdf_rendered_count?: number;
                total_count: number;
                success_count: number;
                skip_count: number;
                fail_count: number;
                held_back_count?: number;
                held_back_item_count?: number;
                merged_pdf_url: string | null;
            };
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'Failed to poll job.',
            );
        }
    },
);

/**
 * Resumes an interrupted job with skip_already_issued: true.
 */
export const resumeBulkJob = createAsyncThunk(
    'bulkVoucher/resumeJob',
    async (jobId: number, { rejectWithValue }) => {
        try {
            const response = await api.post(`/v1/bulk-voucher-jobs/${jobId}/resume`);
            return response.data.data as { job_id: number };
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'Failed to resume job.',
            );
        }
    },
);

/**
 * Fetch bulk job history.
 */
export const fetchBulkHistory = createAsyncThunk(
    'bulkVoucher/fetchHistory',
    async (campusIdCsv: string | undefined, { rejectWithValue }) => {
        try {
            const response = await api.get('/v1/bulk-voucher-jobs', {
                params: { campus_id: campusIdCsv },
            });
            return response.data.data;
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'History fetch failed.',
            );
        }
    },
);

/**
 * Validates a list of CCs and returns previews.
 */
export const validateCCs = createAsyncThunk(
    'bulkVoucher/validateCCs',
    async (
        { ccs, filters }: { ccs: number[]; filters: BulkFilters },
        { rejectWithValue },
    ) => {
        try {
            const response = await api.post(
                '/v1/bulk-voucher-jobs/preview',
                {
                    campus_ids: filters.campusIds.length ? filters.campusIds : undefined,
                    class_ids: filters.classIds.length ? filters.classIds : undefined,
                    section_ids: filters.sectionIds.length ? filters.sectionIds : undefined,
                    student_ccs: ccs,
                    fee_date_from: filters.dateFrom,
                    fee_date_to: filters.dateTo,
                    skip_already_issued: filters.skipAlreadyIssued,
                }
            );

            return response.data.data as BulkStudent[];
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message ?? err.message ?? 'Validation failed.',
            );
        }
    },
);

// ─────────────────────────────────────────────────────────────────────────────
// Initial State
// ─────────────────────────────────────────────────────────────────────────────

const initialState: BulkVoucherState = {
    currentStep: 1,
    filters: {
        campusIds: [],
        classIds: [],
        sectionIds: [],
        dateFrom: todayPk(),
        dateTo: todayPk(),
        issueDate: todayPk(),
        dueDate: todayPk(),
        validityDate: todayPk(),
        bankAccountId: '',
        applyLateFee: true,
        lateFeeAmount: 1000,
        skipAlreadyIssued: true,
        waiveSurcharge: false,
        sendNotification: true,
        holdForRelease: false,
        payImmediateCustomDates: false,
        markRevised: false,
        holdBackArrears: false,
        jobType: 'BULK',
    },
    previewStudents: [],
    selectedStudentCCs: [],
    isFetchingPreview: false,
    isGenerating: false,
    jobId: null,
    jobStatus: 'idle',
    phase: 'ISSUING',
    pdfRenderedCount: 0,
    progress: 0,
    totalCount: 0,
    successCount: 0,
    skipCount: 0,
    failCount: 0,
    heldBackCount: 0,
    mergedPdfUrl: null,
    history: [],
    isFetchingHistory: false,
    error: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// Slice
// ─────────────────────────────────────────────────────────────────────────────

const bulkVoucherSlice = createSlice({
    name: 'bulkVoucher',
    initialState,
    reducers: {
        setStep(state, action: PayloadAction<number>) {
            state.currentStep = action.payload;
        },
        updateFilters(state, action: PayloadAction<Partial<BulkFilters>>) {
            state.filters = { ...state.filters, ...action.payload };
        },
        setSelectedStudents(state, action: PayloadAction<number[]>) {
            state.selectedStudentCCs = action.payload;
        },
        /**
         * TAFSD-547: point the execution view at a follow-up job that
         * HeldBackJobDialog has already started (POST .../:id/held-back).
         */
        trackFollowUpJob(state, action: PayloadAction<number>) {
            state.isGenerating = false;
            state.jobStatus = 'processing';
            state.phase = 'ISSUING';
            state.pdfRenderedCount = 0;
            state.progress = 0;
            state.totalCount = 0;
            state.successCount = 0;
            state.skipCount = 0;
            state.failCount = 0;
            state.heldBackCount = 0;
            state.mergedPdfUrl = null;
            state.error = null;
            state.jobId = action.payload;
            state.currentStep = 3;
        },
        resetBulkProcess(state) {
            state.currentStep = 1;
            state.jobStatus = 'idle';
            state.phase = 'ISSUING';
            state.pdfRenderedCount = 0;
            state.jobId = null;
            state.progress = 0;
            state.totalCount = 0;
            state.successCount = 0;
            state.skipCount = 0;
            state.failCount = 0;
            state.heldBackCount = 0;
            state.mergedPdfUrl = null;
            state.previewStudents = [];
            state.selectedStudentCCs = [];
            state.error = null;
        },
    },
    extraReducers: (builder) => {
        // ── Preview ──────────────────────────────────────────────────────────
        builder
            .addCase(fetchBulkPreview.pending, (state) => {
                state.isFetchingPreview = true;
                state.error = null;
            })
            .addCase(fetchBulkPreview.fulfilled, (state, action) => {
                state.isFetchingPreview = false;
                state.previewStudents = action.payload;
                // Auto-select students that are not already issued (or all if toggle is off).
                // A student with is_ready=true is always selected even if is_already_issued,
                // because the backend found NOT_ISSUED heads the prior voucher didn't capture.
                state.selectedStudentCCs = action.payload
                    .filter((s) => s.is_ready || (!state.filters.skipAlreadyIssued || !s.is_already_issued))
                    .map((s) => s.cc);
            })
            .addCase(fetchBulkPreview.rejected, (state, action) => {
                state.isFetchingPreview = false;
                state.error = action.payload as string;
            })
            .addCase(validateCCs.pending, (state) => {
                state.isFetchingPreview = true;
                state.error = null;
            })
            .addCase(validateCCs.fulfilled, (state, action) => {
                state.isFetchingPreview = false;
                state.previewStudents = action.payload;
                // Auto-select students who are ready
                state.selectedStudentCCs = action.payload
                    .filter(s => s.is_ready)
                    .map((s) => s.cc);
            })
            .addCase(validateCCs.rejected, (state, action) => {
                state.isFetchingPreview = false;
                state.error = action.payload as string;
            });

        // ── Start Job ────────────────────────────────────────────────────────
        builder
            .addCase(startBulkJob.pending, (state) => {
                state.isGenerating = true;
                state.jobStatus = 'processing';
                state.error = null;
            })
            .addCase(startBulkJob.fulfilled, (state, action) => {
                state.isGenerating = false;
                state.jobId = action.payload.job_id;
            })
            .addCase(startBulkJob.rejected, (state, action) => {
                state.isGenerating = false;
                state.jobStatus = 'failed';
                state.error = action.payload as string;
            });

        // ── Poll Status ──────────────────────────────────────────────────────
        builder
            .addCase(pollJobStatus.fulfilled, (state, action) => {
                const { status, phase, pdf_rendered_count, total_count, success_count, skip_count, fail_count, merged_pdf_url } =
                    action.payload;
                const heldBackItems = action.payload.held_back_item_count ?? 0;
                state.heldBackCount = action.payload.held_back_count ?? 0;

                state.totalCount = total_count;
                state.successCount = success_count;
                state.skipCount = skip_count;
                state.failCount = fail_count;
                state.mergedPdfUrl = merged_pdf_url;
                state.phase = (phase as any) || (status === 'DONE' ? 'DONE' : 'ISSUING');
                state.pdfRenderedCount = pdf_rendered_count ?? 0;

                // A held-back student stands for every month the job would have issued them.
                const completed = success_count + skip_count + fail_count + heldBackItems;
                state.progress = total_count > 0 ? Math.round((completed / total_count) * 100) : 0;

                if (status === 'DONE') {
                    state.jobStatus = 'done';
                    state.progress = 100;
                } else if (status === 'FAILED') {
                    state.jobStatus = 'failed';
                } else if (status === 'INTERRUPTED') {
                    state.jobStatus = 'interrupted';
                } else if (status === 'PARTIAL_FAILURE') {
                    state.jobStatus = 'done'; // treat partial as done so download appears
                } else {
                    state.jobStatus = 'processing';
                }
            })
            // ── Resume Job ───────────────────────────────────────────────────────
            .addCase(resumeBulkJob.pending, (state) => {
                state.isGenerating = true;
                state.jobStatus = 'processing';
                state.phase = 'ISSUING';
                state.pdfRenderedCount = 0;
                state.error = null;
            })
            .addCase(resumeBulkJob.fulfilled, (state, action) => {
                state.isGenerating = false;
                state.jobId = action.payload.job_id;
                state.currentStep = 3;
            })
            .addCase(resumeBulkJob.rejected, (state, action) => {
                state.isGenerating = false;
                state.jobStatus = 'failed';
                state.error = action.payload as string;
            })
            // ── History ────────────────────────────────────────────────────────
            .addCase(fetchBulkHistory.pending, (state) => {
                state.isFetchingHistory = true;
            })
            .addCase(fetchBulkHistory.fulfilled, (state, action) => {
                state.isFetchingHistory = false;
                state.history = action.payload;
            })
            .addCase(fetchBulkHistory.rejected, (state, action) => {
                state.isFetchingHistory = false;
                state.error = action.payload as string;
            });
    },
});

export const { setStep, updateFilters, setSelectedStudents, resetBulkProcess, trackFollowUpJob } =
    bulkVoucherSlice.actions;
export default bulkVoucherSlice.reducer;
