import api from "./api";
import type { NoticeChange } from "@/components/notice-check";
import type { NoticePreview } from "@/lib/notice-previews";

/**
 * TAFSD-729: monthly voucher Runs. Every rule (who is held, when a late voucher
 * is issued, its dates) is the backend's; this only carries requests.
 */

export type RunStatus = "OPEN" | "CLOSING" | "CLOSED";
export type RunStudentStatus = "GOOD" | "HELD" | "ISSUING" | "LATE_ISSUED" | "EXCLUDED";

export interface RunCounts {
    good: number;
    held: number;
    late_issued: number;
    issuing: number;
    excluded: number;
}

export interface VoucherRunSummary {
    id: number;
    fee_date: string;
    month: string;
    status: RunStatus;
    opened_by_name: string | null;
    opened_at: string;
    closed_by_name: string | null;
    closed_at: string | null;
    counts: RunCounts;
}

export interface RunStudent {
    cc: number;
    student_name: string;
    gr_number: string | null;
    campus_id: number | null;
    campus_name: string | null;
    class_id: number | null;
    class_name: string | null;
    section_name: string | null;
    status: RunStudentStatus;
    job_id: number | null;
    voucher_id: number | null;
    held_arrears: number | null;
    held_at: string | null;
    late_job_id: number | null;
    cleared_at: string | null;
    cleared_by_deposit_id: number | null;
    cleared_source: string | null;
    issue_attempts: number;
    last_error: string | null;
    notified_at: string | null;
    note: string | null;
}

export interface RunBreakdownRow {
    campus_id: number | null;
    campus_name: string | null;
    class_id: number | null;
    class_name: string | null;
    good: number;
    held: number;
    late_issued: number;
    excluded: number;
}

export interface RunJob {
    job_type?: string;
    id: number;
    status: string;
    created_by: string;
    created_at: string;
    total_count: number;
    success_count: number;
    fail_count: number;
    skip_count: number;
    held_back_count: number;
    due_date: string;
    validity_date: string | null;
    hold_for_release: boolean;
}

export interface VoucherRunDetail extends Omit<VoucherRunSummary, "counts"> {
    counts: RunCounts;
    jobs: RunJob[];
    students: RunStudent[];
    students_total: number;
    breakdown: RunBreakdownRow[];
    uncovered: Array<Pick<RunStudent, "cc" | "student_name" | "gr_number" | "campus_name" | "class_name" | "section_name"> & { heads: number }>;
    uncovered_total: number;
    close_snapshot: { taken_at: string; totals: { good: number; held: number; excluded: number } } | null;
}

export interface RunStudentQuery {
    q?: string;
    campus_ids?: number[];
    class_ids?: number[];
    statuses?: RunStudentStatus[];
}

export interface DepositRunOutcome {
    student_id: number;
    months: string[];
    status: "ISSUED" | "ISSUING" | "NOT_ISSUED";
    late_job_id: number | null;
    voucher_id: number | null;
    pdf_url: string | null;
    last_error: string | null;
}

const data = <T,>(res: { data: { data: T } }) => res.data.data;

export const voucherRunsService = {
    list: async () => data<VoucherRunSummary[]>(await api.get("/v1/voucher-runs")),
    current: async () => data<{ id: number; fee_date: string; month: string } | null>(await api.get("/v1/voucher-runs/current")),
    get: async (id: number, q: RunStudentQuery = {}) =>
        data<VoucherRunDetail>(
            await api.get(`/v1/voucher-runs/${id}`, {
                params: {
                    q: q.q?.trim() || undefined,
                    campus_ids: q.campus_ids?.length ? q.campus_ids.join(",") : undefined,
                    class_ids: q.class_ids?.length ? q.class_ids.join(",") : undefined,
                    statuses: q.statuses?.length ? q.statuses.join(",") : undefined,
                },
            }),
        ),
    open: async (feeDate: string) => data<VoucherRunSummary & { already_issued_heads: number }>(await api.post("/v1/voucher-runs", { fee_date: feeDate })),
    close: async (id: number, notice?: NoticeChange) => data<{ id: number; status: RunStatus }>(await api.post(`/v1/voucher-runs/${id}/close`, { ...notice })),
    /** The "on hold" notice the nth held student's family would get on closing. */
    heldNotice: async (id: number, n: number) => data<{ total: number; notice: NoticePreview | null }>(await api.get(`/v1/voucher-runs/${id}/notice-preview`, { params: { n } })),
    exclude: async (id: number, cc: number, reason: string) => data(await api.post(`/v1/voucher-runs/${id}/students/${cc}/exclude`, { reason })),
    include: async (id: number, cc: number) => data(await api.post(`/v1/voucher-runs/${id}/students/${cc}/include`)),
    retry: async (id: number, cc: number) => data<{ started: boolean; reason?: string }>(await api.post(`/v1/voucher-runs/${id}/students/${cc}/retry`)),
    depositOutcome: async (depositId: number) => data<DepositRunOutcome | null>(await api.get(`/v1/voucher-runs/deposits/${depositId}`)),
};

export const RUN_STUDENT_STATUS_LABELS: Record<RunStudentStatus, string> = {
    GOOD: "Issued",
    HELD: "Held",
    ISSUING: "Issuing",
    LATE_ISSUED: "Paid, then issued",
    EXCLUDED: "Left out",
};

/** The API's message, or `fallback`. */
export function runErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}
