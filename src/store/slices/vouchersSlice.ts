import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import api from '../../lib/api';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface VoucherStudent {
    cc: number;
    full_name: string;
    gr_number: string | null;
    /**
     * The student's CURRENT placement, distinct from the voucher-level
     * `classes` / `sections` / `campuses`, which are frozen at generation time
     * and never rewritten on promotion or transfer.
     */
    class_id?: number | null;
    section_id?: number | null;
    campus_id?: number | null;
    classes?: { id: number; description: string } | null;
    sections?: { id: number; description: string } | null;
}

export interface VoucherCampus {
    id: number;
    campus_name: string;
}

export interface VoucherClass {
    id: number;
    description: string;
}

export interface VoucherSection {
    id: number;
    description: string;
}

export interface VoucherBankAccount {
    id: number;
    bank_name: string;
    account_title: string;
    account_number: string;
    branch_code: string | null;
    bank_address: string | null;
    iban: string | null;
}

export interface VoucherHead {
    id: number;
    voucher_id: number;
    student_fee_id: number;
    discount_amount: string;
    net_amount: string;
    amount_deposited: string;
    balance: string;
    /** Split voucher line label prefix, e.g. "PARTIAL PAYMENT OF Monthly Tuition Fee — " */
    description_prefix?: string | null;
    /**
     * Permanent write-off. Set by waiveVoucher (whole voucher) or carried from
     * creation when an already-WAIVED head is billed onto a voucher. Such a head
     * is never payable: balance is 0, it is excluded from every total, and no
     * deposit may be distributed to it.
     */
    waived?: boolean;
    is_installment?: boolean;
    has_installment_merged?: boolean;
    student_fees?: {
        id: number;
        amount: string;
        amount_before_discount: string;
        amount_paid: string;
        month: number | null;
        target_month: number | null;
        academic_year: string | null;
        fee_date: string | null;
        /** Month the term this fee was billed under starts in (8 or 4). */
        term_start_month?: number | null;
        is_discount: boolean;
        /** 'WAIVED' means written off — the second half of the waived-head test. */
        status?: string | null;
        discount_presets?: { id: number; title: string } | null;
        fee_types: {
            description: string;
        } | null;
    };

}

export interface VoucherArrearSurcharge {
    id: number;
    voucher_id: number;
    arrear_month: number;
    arrear_year: string;
    arrear_fee_date: string;
    amount: string;
    amount_paid: string;
    waived: boolean;
    waived_by: string | null;
}

export interface VoucherItem {
    id: number;
    student_id: number;
    campus_id: number;
    class_id: number;
    section_id: number | null;
    bank_account_id: number;
    issue_date: string;
    due_date: string;
    validity_date: string | null;
    status: string | null;
    pdf_url?: string | null;
    paid_pdf_url?: string | null;
    paid_pdf_filename?: string | null;
    late_fee_charge: boolean;
    academic_year: string | null;
    month: number | null;
    fee_date: string | null;
    // Set when this voucher was produced by splitPartiallyPaid(); used by the
    // SPECIAL ADMIN WORKFLOW "main-column receipt" button (see vouchers.service.ts
    // generateMainColumnReceipt()) to decide whether that action is offered.
    split_parent_id?: number | null;
    // True when this is the most recent voucher for its student (across all
    // statuses) — vouchers can only be deleted most-recent-first, so only rows
    // with this set true are ever delete-eligible.
    is_latest_for_student?: boolean;
    total_payable_before_due?: string;
    total_payable_after_due?: string;
    late_fee_deposited?: string;
    /**
     * The billed months consolidated into ranges in academic order, the same
     * string the challan prints under "FOR MONTH(S) OF" (backend
     * buildVoucherMonthsLabel). Render this rather than deriving months here.
     */
    months_label?: string | null;
    sf_net_total?: string;
    sf_gross_total?: string;
    sf_discount_total?: string;
    surcharge_balance?: string;
    head_balance?: string;
    total_balance?: string;
    total_discount_unapplied?: string;
    total_deposited?: string;
    students: VoucherStudent;
    campuses: VoucherCampus;
    classes: VoucherClass;
    sections: VoucherSection | null;
    bank_accounts: VoucherBankAccount;
    voucher_heads?: VoucherHead[];
    voucher_arrear_surcharges?: VoucherArrearSurcharge[];
    deposit_allocations?: { id: number; amount: string | number }[];
    released_to_parent_at?: string | null;
    /** TAFSD-419 */
    is_revised?: boolean;
    bulk_voucher_job_id?: number | null;
    released_by?: string | null;
    // Set when the whole voucher was waived (status === 'WAIVED').
    waived_at?: string | null;
    waived_by?: string | null;
    waive_reason?: string | null;
}

export interface VouchersPagination {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    paid?: number;
    unpaid?: number;
    overdue?: number;
    void?: number;
    expired?: number;
    /** TAFSD-617: their own cards; they used to be counted in unpaid. */
    partially_paid?: number;
    waived?: number;
}

export interface VouchersState {
    items: VoucherItem[];
    isLoading: boolean;
    /** The latest fetchVouchers call: an older one that lands later is ignored. */
    latestFetchId: string | null;
    error: string | null;
    activeFilters: VoucherFilters;
    pagination: VouchersPagination;
}

const initialState: VouchersState = {
    items: [],
    isLoading: false,
    latestFetchId: null,
    error: null,
    activeFilters: {},
    pagination: {
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0
    }
};

export interface VoucherFilters {
    campus_id?: string;
    class_id?: string;
    section_id?: string;
    cc?: number;
    gr?: string;
    id?: number;
    status?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    limit?: number;
    single_fee_date?: boolean;
    multiple_fee_heads?: boolean;
    /**
     * How campus/class/section are matched. 'current' (the default the API
     * applies when omitted) matches the student's placement today; 'as_issued'
     * matches the campus/class/section frozen on the voucher at generation.
     */
    class_scope?: 'current' | 'as_issued';
    /** Comma-separated student_status values, e.g. "ENROLLED,LEFT". */
    student_status?: string;
    /** Comma-separated class IDs the student graduated from. Applies under either class_scope. */
    graduated_from_class_id?: string;
    /** Graduation academic-year range, "YYYY-YYYY". */
    graduated_year_range?: string;
}

// ─── Async Thunk ─────────────────────────────────────────────────────────────

export const fetchVouchers = createAsyncThunk(
    'vouchers/fetchAll',
    async (filters: VoucherFilters = {}, { rejectWithValue }) => {
        try {
            const params: Record<string, string | number> = {};
            if (filters.campus_id) params.campus_id = filters.campus_id;
            if (filters.class_id) params.class_id = filters.class_id;
            if (filters.section_id) params.section_id = filters.section_id;
            if (filters.cc) params.cc = filters.cc;
            if (filters.gr) params.gr = filters.gr;
            if (filters.status) params.status = filters.status;
            if (filters.id) params.id = filters.id;
            if (filters.date_from) params.date_from = filters.date_from;
            if (filters.date_to) params.date_to = filters.date_to;
            if (filters.page) params.page = filters.page;
            if (filters.limit) params.limit = filters.limit;
            if (filters.single_fee_date) params.single_fee_date = 'true';
            if (filters.multiple_fee_heads) params.multiple_fee_heads = 'true';
            if (filters.class_scope) params.class_scope = filters.class_scope;
            if (filters.student_status) params.student_status = filters.student_status;
            if (filters.graduated_from_class_id) params.graduated_from_class_id = filters.graduated_from_class_id;
            if (filters.graduated_year_range) params.graduated_year_range = filters.graduated_year_range;

            const response = await api.get('/v1/vouchers', { params });
            const data = response.data?.data;
            
            // Handle the new paginated structure { items, meta }
            if (data && data.items && Array.isArray(data.items)) {
                return {
                    items: data.items,
                    pagination: data.meta || { total: data.items.length, page: 1, limit: data.items.length, totalPages: 1 }
                };
            }
            
            // Fallback for non-paginated or unexpected shapes
            return {
                items: Array.isArray(data) ? data : [],
                pagination: { total: Array.isArray(data) ? data.length : 0, page: 1, limit: 20, totalPages: 1, paid: 0, unpaid: 0, partially_paid: 0, overdue: 0, expired: 0, waived: 0, void: 0 }
            };
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message || 'Failed to fetch vouchers.'
            );
        }
    }
);

export const fetchVouchersByStudent = createAsyncThunk(
    'vouchers/fetchByStudent',
    async (cc: number, { rejectWithValue }) => {
        try {
            const response = await api.get(`/v1/vouchers/by-student/${cc}`);
            const data = response.data?.data;
            return Array.isArray(data) ? data : [];
        } catch (err: any) {
            return rejectWithValue(
                err.response?.data?.message || 'Failed to fetch student vouchers.'
            );
        }
    }
);

// ─── Slice ────────────────────────────────────────────────────────────────────

export const vouchersSlice = createSlice({
    name: 'vouchers',
    initialState,
    reducers: {
        clearVouchers(state) {
            state.items = [];
            state.error = null;
            state.isLoading = false;
        },
        setActiveFilters(state, action: PayloadAction<VoucherFilters>) {
            state.activeFilters = action.payload;
        },
    },
    extraReducers: (builder) => {
        builder
            // Filters apply as they change, so requests can overlap: only the
            // latest one may set the rows, counts and loading state.
            .addCase(fetchVouchers.pending, (state, action) => {
                state.latestFetchId = action.meta.requestId;
                state.isLoading = true;
                state.error = null;
            })
            .addCase(fetchVouchers.fulfilled, (state, action) => {
                if (action.meta.requestId !== state.latestFetchId) return;
                state.isLoading = false;
                state.items = action.payload.items;
                state.pagination = action.payload.pagination;
            })
            .addCase(fetchVouchers.rejected, (state, action) => {
                if (action.meta.requestId !== state.latestFetchId) return;
                state.isLoading = false;
                state.error = action.payload as string;
            })
            .addCase(fetchVouchersByStudent.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(fetchVouchersByStudent.fulfilled, (state, action: PayloadAction<VoucherItem[]>) => {
                state.isLoading = false;
                state.items = action.payload;
            })
            .addCase(fetchVouchersByStudent.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload as string;
            });
    },
});

export const { clearVouchers, setActiveFilters } = vouchersSlice.actions;
export default vouchersSlice.reducer;
