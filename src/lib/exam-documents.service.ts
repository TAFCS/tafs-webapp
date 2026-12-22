import api from "./api";
import type { AppTexts } from "./exam-app-texts";

/**
 * TAFSD-510: Student → Exam Documents. Schedules, and admit cards (VI–X) /
 * statements of entry (every other class) issued to students whose dues are
 * cleared through the schedule's fee month. The dues check and every rule are
 * the backend's; this only carries requests.
 */

export type ExamDocType = "ADMIT_CARD" | "STATEMENT_OF_ENTRY";
export type ExamScheduleStatus = "DRAFT" | "PUBLISHED";
export type RosterState = "ISSUED" | "CLEARED" | "NOT_BILLED" | "BLOCKED";
export const ROSTER_STATES: RosterState[] = ["CLEARED", "NOT_BILLED", "BLOCKED", "ISSUED"];
export type MissingData = "photo" | "father" | "dob";
export type FeeDateKind = "SCHEDULE" | "OWN";

export const DOC_TYPE_LABELS: Record<ExamDocType, string> = {
    ADMIT_CARD: "Admit card",
    STATEMENT_OF_ENTRY: "Statement of entry",
};

export const ROSTER_STATE_LABELS: Record<RosterState, string> = {
    CLEARED: "Cleared",
    NOT_BILLED: "Not billed",
    BLOCKED: "Owes dues",
    ISSUED: "Issued",
};

/** TAFSD-525: which of the school's sheets a schedule's Excel export copies. */
export type ScheduleLayout = "SECONDARY" | "O_LEVEL" | "SENIOR" | "JUNIOR";
export const SCHEDULE_LAYOUTS: ScheduleLayout[] = ["SECONDARY", "O_LEVEL", "SENIOR", "JUNIOR"];
export const SCHEDULE_LAYOUT_LABELS: Record<ScheduleLayout, string> = {
    SECONDARY: "Secondary (VI–X)",
    O_LEVEL: "O Levels (a timing per level)",
    SENIOR: "Senior Cambridge",
    JUNIOR: "Junior Cambridge",
};
/** The layout a schedule takes when none was chosen. Mirrors the backend's inferScheduleLayout. */
export function inferScheduleLayout(classIds: number[]): ScheduleLayout {
    if (!classIds.length) return "SECONDARY";
    const all = (lo: number, hi: number) => classIds.every((id) => id >= lo && id <= hi);
    if (all(15, 19)) return "SECONDARY";
    if (all(12, 14)) return "O_LEVEL";
    if (all(4, 8)) return "JUNIOR";
    return "SENIOR";
}

/** TAFSD-525: a preset's paper row, without a date. Keys are class ids. */
export interface ExamPresetRow {
    time: string;
    cells: Record<string, string>;
    times?: Record<string, string>;
    /** TAFSD-658: a class's syllabus / component code ("9700 / 22"). */
    codes?: Record<string, string>;
}

export interface ExamPreset {
    id: number;
    name: string;
    layout: ScheduleLayout;
    title: string;
    /** TAFSD-591: the schedule sheet's heading; null builds it from the title. */
    schedule_heading: string | null;
    segment_line: string | null;
    classes: { id: number; description: string }[];
    rows: ExamPresetRow[];
    notes: string[];
    /** TAFSD-555: kept on old presets; a schedule made from a preset starts with no front note (TAFSD-631). */
    document_notes: string[];
    /** TAFSD-631: the back page a schedule made from it starts with; empty is the standard notice. */
    back_notice_items: string[];
    back_notice_subtitle: string | null;
    /** TAFSD-632: the reporting time a schedule made from it starts with. */
    reporting_time: string | null;
    created_by: string | null;
    updated_at: string;
}

export interface ExamPresetCreate {
    name: string;
    layout: ScheduleLayout;
    title: string;
    schedule_heading?: string;
    segment_line?: string;
    class_ids: number[];
    rows: ExamPresetRow[];
    notes: string[];
    back_notice_items?: string[];
    back_notice_subtitle?: string;
    reporting_time?: string;
}

/** TAFSD-555: an unsaved schedule as the front-note preview takes it; papers may still be half filled in. */
export interface FrontNotePreviewRequest {
    /** TAFSD-657: the draft's campuses; the preview lays out the one with the longest footer. */
    campus_ids: number[];
    academic_year?: string;
    title?: string;
    segment_line?: string;
    document_notes: string[];
    /** TAFSD-632: REPORT BY on the statement of entry. */
    reporting_time?: string;
    class_ids: number[];
    papers: { class_id: number; paper_date?: string; time_text?: string; subject?: string; code?: string }[];
    /** The class whose page to return; left out, the tightest. */
    class_id?: number;
}

export interface FrontNotePreviewClass {
    class_id: number;
    class_name: string;
    doc_type: ExamDocType;
    papers: number;
    /** TAFSD-631: the front note is empty, so no note box prints. */
    no_note_box: boolean;
    /** False: the front page spills onto a second sheet even at the smallest sizes. */
    fits: boolean;
    note_size: number;
    full_note_size: number;
    /** The note (and the paper rows) print smaller than usual to fit. */
    shrunk: boolean;
    table_size: number;
}

export interface FrontNotePreview {
    lines: number;
    max_lines: number;
    classes: FrontNotePreviewClass[];
    shown_class_id: number;
    tightest_class_id: number;
    /** The front page of `shown_class_id`, rendered by the code that prints the documents. */
    pdf_base64: string;
}

export interface ExamScheduleClass {
    id: number;
    description: string;
    doc_type: ExamDocType;
}

export interface ExamPaper {
    id?: number;
    class_id: number;
    paper_date: string;
    time_text: string;
    subject: string;
    code?: string | null;
}

/** TAFSD-676: every parent-app text is part of the schedule. */
export interface ExamSchedule extends AppTexts {
    id: number;
    /** TAFSD-657: every campus the schedule serves. Each document prints its student's own campus. */
    campus_ids: number[];
    campuses: { id: number; campus_name: string }[];
    /** The campuses' names, comma-separated. */
    campus_name: string;
    /** TAFSD-657: campuses whose students hold documents from it; they can't be taken off. Only on a single schedule. */
    campus_ids_with_documents?: number[];
    academic_year: string;
    /** The assessment name: printed on the statement of entry and admit card. */
    title: string;
    /** TAFSD-591: the schedule sheet's heading; null builds it from the title (scheduleHeadingFor). */
    schedule_heading: string | null;
    segment_line: string | null;
    reference_no: string | null;
    /** Every fee head dated on or before this must be settled. */
    fee_date: string;
    fee_date_label: string;
    students_with_own_fee_date: number;
    issue_from: string | null;
    /** Printed on the schedule sheet and its Excel export. A results / PTM line also ends the back of a statement of entry. */
    notes: string[];
    /** TAFSD-555: the box under the papers on the front of every statement of entry and admit card. Empty: no box (TAFSD-631). */
    document_notes: string[];
    /** TAFSD-631: the schedule's own back page for its statements of entry, one rule each. Empty: the standard notice. */
    back_notice_items: string[];
    /** TAFSD-631: the line under NOTICE TO CANDIDATES; null keeps the standard one. */
    back_notice_subtitle: string | null;
    /** TAFSD-630: a counter or bank payment that clears a student issues and releases their document. */
    auto_release: boolean;
    /** TAFSD-632: when students report ("7:45 AM"), printed as REPORT BY on its statements of entry and admit cards. Null: a dash. */
    reporting_time: string | null;
    layout: ScheduleLayout;
    /** False when the layout was taken from the classes rather than chosen. */
    layout_chosen: boolean;
    status: ExamScheduleStatus;
    classes: ExamScheduleClass[];
    papers: ExamPaper[];
    documents_issued: number;
    /**
     * TAFSD-691: how far the schedule is inside your scope: its campuses and classes you can
     * reach (you only ever see their students and documents), and whether you reach all of it,
     * which changing it needs. Absent from an older backend: read as all of it.
     */
    your_campus_ids?: number[];
    your_class_ids?: number[];
    fully_in_your_scope?: boolean;
    created_by: string | null;
    updated_by: string | null;
    created_at: string;
    updated_at: string;
}

export type ExamScheduleSummary = Omit<ExamSchedule, "papers"> & { paper_count: number };

export interface ExamScheduleUpsert extends AppTexts {
    /** TAFSD-657: at least one. */
    campus_ids: number[];
    academic_year: string;
    title: string;
    schedule_heading?: string;
    segment_line?: string;
    reference_no?: string;
    layout?: ScheduleLayout;
    fee_date: string;
    issue_from?: string;
    notes: string[];
    document_notes?: string[];
    back_notice_items?: string[];
    back_notice_subtitle?: string;
    reporting_time?: string;
    class_ids: number[];
    papers: ExamPaper[];
}

/** TAFSD-631: an unsaved schedule's back page as the editor's preview takes it. */
export interface BackNoticePreviewRequest {
    campus_ids: number[];
    title?: string;
    /** The schedule notes: a results / PTM line among them ends the standard Junior and Senior pages. */
    notes: string[];
    class_ids: number[];
    papers: [];
    document_notes: [];
    back_notice_items: string[];
    back_notice_subtitle?: string;
}

export type NoticeKind = "junior" | "senior" | "cambridge";

export const NOTICE_KIND_LABELS: Record<NoticeKind, string> = {
    junior: "Junior",
    senior: "Senior",
    cambridge: "O / A Level",
};

export interface BackNoticePreviewKind {
    kind: NoticeKind;
    class_names: string[];
    fits: boolean;
    /** The standard notice for this sheet, one rule each, as the editor's text. */
    standard: { style: "bullets" | "cambridge"; subtitle: string; items: string[] };
    pdf_base64: string;
}

export interface BackNoticePreview {
    custom: boolean;
    /** One per notice sheet the draft's classes print; admit-card classes have no back page. */
    kinds: BackNoticePreviewKind[];
}

export interface ExamDocumentInfo {
    serial: string;
    doc_type: ExamDocType;
    issued_at: string;
    issued_by: string;
    print_count: number;
    last_printed_at: string;
    overridden: boolean;
    override_reason: string | null;
    dues_outstanding_at_issue: number;
    /** The fee date the student was checked against when it was issued. */
    fee_date: string | null;
    /** TAFSD-544: released to the parent app; null until released. */
    released_at?: string | null;
    released_by?: string | null;
    release_message?: string | null;
    /** When the parent first opened it in the app. */
    parent_opened_at?: string | null;
    /** TAFSD-630: issued by a payment, not by staff. */
    auto_issued?: boolean;
    /** TAFSD-630: the deposit behind it; null for the catch-up when release started. */
    auto_deposit_id?: number | null;
}

/** TAFSD-544: what one release did with each student asked for. */
export type ReleaseOutcome = "RELEASED" | "ALREADY_RELEASED" | "NOT_ISSUED" | "NO_FAMILY" | "NOT_FOUND";
export interface ReleaseResult {
    released: number;
    already_released: number;
    not_issued: number;
    no_family: number;
    not_found: number;
    students: { cc: number; name: string; outcome: ReleaseOutcome; reason: string }[];
}

export interface MonthOwed {
    fee_date: string;
    billed: number;
    not_billed: number;
}

export interface OwnFeeDate {
    fee_date: string;
    reason: string | null;
    set_by: string;
    set_at: string;
}

export interface RosterRow {
    cc: number;
    gr_number: string | null;
    full_name: string;
    class_id: number | null;
    class_name: string | null;
    section_id: number | null;
    section_name: string | null;
    student_status: string;
    discipline: string | null;
    has_photo: boolean;
    has_father: boolean;
    has_dob: boolean;
    /** TAFSD-673: an A Level student's subjects that year; null for every other class. */
    subjects?: { code: string; name: string }[] | null;
    /** TAFSD-673: why an A Level student would get no document from this schedule. */
    subject_issue?: { code: "NO_SUBJECTS" | "NO_SUBJECT_PAPERS"; reason: string } | null;
    /** The date this student is checked against: their own, else the schedule's. */
    fee_date: string;
    own_fee_date: OwnFeeDate | null;
    state: RosterState;
    owed: number;
    /** On a voucher, plus surcharges: what the family could pay today. */
    billed_owed: number;
    /** On heads never put on a voucher. */
    not_billed_owed: number;
    surcharge_outstanding: number;
    oldest_unpaid_fee_date: string | null;
    months: MonthOwed[];
    document: ExamDocumentInfo | null;
}

export interface Roster {
    schedule: ExamScheduleSummary;
    fee_date: string;
    issue_window_open: boolean;
    counts: Record<RosterState, number>;
    own_fee_dates: number;
    blocked_owed_total: number;
    not_billed_owed_total: number;
    rows: RosterRow[];
}

export interface RosterQuery {
    campus_ids?: number[];
    class_ids?: number[];
    section_ids?: number[];
    states?: RosterState[];
    q?: string;
    disciplines?: string[];
    has_photo?: "true" | "false" | "";
    missing?: MissingData[];
    fee_date_kinds?: FeeDateKind[];
}

export interface FeeDateOption {
    fee_date: string;
    label: string;
    heads: number;
    not_billed: number;
    students: number;
    unpaid_students: number;
}

export interface FeeDateOptions {
    schedule_fee_date: string | null;
    students: number;
    options: FeeDateOption[];
}

export interface FeeDatePreview {
    fee_date: string;
    fee_date_label: string;
    is_schedule_date: boolean;
    students: number;
    skipped_issued: number;
    counts: Record<"CLEARED" | "NOT_BILLED" | "BLOCKED", number>;
    owed_total: number;
}

export interface IssueResult {
    /** Null when nothing could be printed: the run report says why. */
    blob: Blob | null;
    filename: string;
    issued: number;
    reprinted: number;
    /** TAFSD-543: students the run left out, each with a reason in the report. */
    skipped: number;
    /** The saved run report; null if it could not be saved. */
    runId: number | null;
    /** Documents were issued but the PDF could not be made. */
    error: string | null;
}

/** TAFSD-543: the report of one Issue run. */
export type RunOutcome = "ISSUED" | "REPRINTED" | "SKIPPED";
export type SkipCode =
    | "NOT_FOUND"
    | "NOT_ENROLLED"
    | "OTHER_CAMPUS"
    | "CLASS_NOT_ON_SCHEDULE"
    | "DUES_NOT_CLEARED"
    | "NOT_BILLED"
    | "ALREADY_ISSUED"
    // TAFSD-673: an A Level student with no subjects recorded, or none with a paper on the schedule.
    | "NO_SUBJECTS"
    | "NO_SUBJECT_PAPERS";
export type GapCode = "NO_PHOTO" | "PHOTO_UNREADABLE" | "NO_FATHER" | "NO_DOB";

export const SKIP_LABELS: Record<SkipCode, string> = {
    DUES_NOT_CLEARED: "Dues not cleared",
    NOT_BILLED: "Fees not billed",
    ALREADY_ISSUED: "Already issued",
    NOT_ENROLLED: "Not enrolled",
    OTHER_CAMPUS: "Other campus",
    CLASS_NOT_ON_SCHEDULE: "Class not on schedule",
    NOT_FOUND: "Not found",
    NO_SUBJECTS: "No subjects",
    NO_SUBJECT_PAPERS: "No papers for subjects",
};
export const GAP_LABELS: Record<GapCode, string> = {
    NO_PHOTO: "No photo",
    PHOTO_UNREADABLE: "Photo unreadable",
    NO_FATHER: "No father's name",
    NO_DOB: "No date of birth",
};

export interface RunStudent {
    cc: number;
    gr: string | null;
    name: string;
    class: string | null;
    section: string | null;
    outcome: RunOutcome;
    reason_code: SkipCode | null;
    reason: string | null;
    owed: number | null;
    fee_date: string | null;
    serial: string | null;
    gaps: GapCode[];
}

export interface RunCounts {
    requested: number;
    issued: number;
    reprinted: number;
    skipped: number;
    with_gaps: number;
}

export interface IssueRunSummary extends RunCounts {
    id: number;
    label: string;
    error: string | null;
    created_by: string;
    created_at: string;
}

export interface IssueRun {
    id: number;
    schedule_id: number;
    label: string;
    created_by: string;
    created_at: string;
    error: string | null;
    counts: RunCounts;
    /** Students in the run outside your access, left out of this view. */
    hidden: number;
    students: RunStudent[];
}

const csv = (v?: Array<string | number>) => (v?.length ? v.join(",") : undefined);

/** A refused PDF request comes back as a Blob; turn it into the JSON error it carries. */
export async function readBlobError(err: unknown): Promise<{ message: string; code?: string }> {
    let data = (err as { response?: { data?: unknown } })?.response?.data;
    if (data instanceof Blob) {
        try {
            data = JSON.parse(await data.text());
        } catch {
            return { message: "Request refused" };
        }
    }
    const body = data as { message?: unknown; code?: string } | undefined;
    const m = body?.message;
    return { message: Array.isArray(m) ? m.join(", ") : typeof m === "string" ? m : "Request failed", code: body?.code };
}

function filenameFrom(disposition: string | undefined, fallback: string) {
    const m = /filename="?([^";]+)"?/.exec(disposition ?? "");
    return m?.[1] ?? fallback;
}

export const examDocumentsService = {
    async listSchedules(params: { campus_ids?: number[]; class_ids?: number[]; academic_year?: string; q?: string } = {}): Promise<ExamScheduleSummary[]> {
        const { data } = await api.get("/v1/exam-documents/schedules", {
            params: { campus_ids: csv(params.campus_ids), class_ids: csv(params.class_ids), academic_year: params.academic_year || undefined, q: params.q?.trim() || undefined },
        });
        return data.data ?? [];
    },
    async getSchedule(id: number): Promise<ExamSchedule> {
        const { data } = await api.get(`/v1/exam-documents/schedules/${id}`);
        return data.data;
    },
    async createSchedule(body: ExamScheduleUpsert): Promise<ExamSchedule> {
        const { data } = await api.post("/v1/exam-documents/schedules", body);
        return data.data;
    },
    async updateSchedule(id: number, body: ExamScheduleUpsert): Promise<ExamSchedule> {
        const { data } = await api.put(`/v1/exam-documents/schedules/${id}`, body);
        return data.data;
    },
    async setStatus(id: number, status: ExamScheduleStatus): Promise<ExamSchedule> {
        const { data } = await api.patch(`/v1/exam-documents/schedules/${id}/status`, { status });
        return data.data;
    },
    /** TAFSD-630: switch automatic release on or off. Needs the release grant. It sends the schedule's own push and card message (TAFSD-676). */
    async setAutoRelease(id: number, enabled: boolean): Promise<ExamSchedule> {
        const { data } = await api.patch(`/v1/exam-documents/schedules/${id}/auto-release`, { enabled });
        return data.data;
    },
    async deleteSchedule(id: number): Promise<void> {
        await api.delete(`/v1/exam-documents/schedules/${id}`);
    },
    async roster(id: number, query: RosterQuery): Promise<Roster> {
        const { data } = await api.get(`/v1/exam-documents/schedules/${id}/students`, {
            params: {
                campus_ids: csv(query.campus_ids),
                class_ids: csv(query.class_ids),
                section_ids: csv(query.section_ids),
                states: csv(query.states),
                q: query.q?.trim() || undefined,
                disciplines: csv(query.disciplines),
                has_photo: query.has_photo || undefined,
                missing: csv(query.missing),
                fee_date_kinds: csv(query.fee_date_kinds),
            },
        });
        return data.data;
    },
    async setScheduleFeeDate(id: number, feeDate: string): Promise<ExamSchedule> {
        const { data } = await api.patch(`/v1/exam-documents/schedules/${id}/fee-date`, { fee_date: feeDate });
        return data.data;
    },
    async feeDateOptions(id: number): Promise<FeeDateOptions> {
        const { data } = await api.get(`/v1/exam-documents/schedules/${id}/fee-dates`);
        return data.data;
    },
    /** `feeDate` null puts the students back on the schedule's date. */
    async setStudentFeeDates(id: number, studentIds: number[], feeDate: string | null, reason?: string): Promise<{ updated: number; skipped_issued: number }> {
        const { data } = await api.put(`/v1/exam-documents/schedules/${id}/student-fee-dates`, {
            student_ids: studentIds,
            fee_date: feeDate,
            reason: reason?.trim() || undefined,
        });
        return data.data;
    },
    /** TAFSD-555: the editor's live preview: each class's front page from the unsaved draft, laid out as it prints. */
    async previewFrontNote(body: FrontNotePreviewRequest, signal?: AbortSignal): Promise<FrontNotePreview> {
        const { data } = await api.post("/v1/exam-documents/schedules/front-note-preview", body, { signal });
        return data.data;
    },
    /** TAFSD-631: the back of the draft's statements of entry, per notice sheet, as it prints. */
    async previewBackNotice(body: BackNoticePreviewRequest, signal?: AbortSignal): Promise<BackNoticePreview> {
        const { data } = await api.post("/v1/exam-documents/schedules/back-notice-preview", body, { signal });
        return data.data;
    },
    async previewFeeDate(id: number, studentIds: number[], feeDate: string): Promise<FeeDatePreview> {
        const { data } = await api.post(`/v1/exam-documents/schedules/${id}/student-fee-dates/preview`, { student_ids: studentIds, fee_date: feeDate });
        return data.data;
    },
    /** TAFSD-524: the schedule as an Excel sheet in the school's own layout. */
    async listPresets(): Promise<ExamPreset[]> {
        const { data } = await api.get("/v1/exam-documents/presets");
        return data.data ?? [];
    },
    async createPreset(body: ExamPresetCreate): Promise<ExamPreset> {
        const { data } = await api.post("/v1/exam-documents/presets", body);
        return data.data;
    },
    async deletePreset(id: number): Promise<void> {
        await api.delete(`/v1/exam-documents/presets/${id}`);
    },
    async exportSchedule(id: number): Promise<{ blob: Blob; filename: string }> {
        const res = await api.get(`/v1/exam-documents/schedules/${id}/export`, { responseType: "blob" });
        return { blob: res.data, filename: filenameFrom(res.headers["content-disposition"], `exam-schedule-${id}.xlsx`) };
    },
    /**
     * TAFSD-543: one Issue run. Cleared students are issued, holders reprinted (or,
     * with `skipHolders`, left alone) and the rest skipped with a reason in the run
     * report. With nothing to print the backend answers with JSON instead of a PDF.
     */
    async issue(id: number, studentIds: number[], opts: { skipHolders?: boolean } = {}): Promise<IssueResult> {
        const res = await api.post(
            `/v1/exam-documents/schedules/${id}/documents`,
            { student_ids: studentIds, skip_holders: opts.skipHolders || undefined },
            { responseType: "blob" },
        );
        const runId = Number(res.headers["x-run-id"]) || null;
        const counts = {
            issued: Number(res.headers["x-issued-count"] ?? 0),
            reprinted: Number(res.headers["x-reprinted-count"] ?? 0),
            skipped: Number(res.headers["x-skipped-count"] ?? 0),
        };
        const blob = res.data as Blob;
        if (!String(res.headers["content-type"] ?? "").includes("application/pdf")) {
            let error: string | null = null;
            try {
                error = JSON.parse(await blob.text())?.data?.error ?? null;
            } catch {
                /* the counts in the headers are enough */
            }
            return { blob: null, filename: "", ...counts, runId, error };
        }
        return { blob, filename: filenameFrom(res.headers["content-disposition"], "exam-documents.pdf"), ...counts, runId, error: null };
    },
    /**
     * TAFSD-677: print issued documents exactly as they were issued, with the original
     * ISSUED BY name and time (a reprint stamps now and whoever reprints).
     */
    async printAsIssued(id: number, studentIds: number[]): Promise<{ blob: Blob; filename: string; printed: number }> {
        const res = await api.post(`/v1/exam-documents/schedules/${id}/documents/print`, { student_ids: studentIds }, { responseType: "blob" });
        return {
            blob: res.data as Blob,
            filename: filenameFrom(res.headers["content-disposition"], "exam-documents.pdf"),
            printed: Number(res.headers["x-printed-count"] ?? 0),
        };
    },
    /** TAFSD-544: release issued documents to the parent app, with the school's optional message. */
    async release(id: number, studentIds: number[], message?: string): Promise<ReleaseResult> {
        const { data } = await api.post(`/v1/exam-documents/schedules/${id}/documents/release`, {
            student_ids: studentIds,
            message: message?.trim() || undefined,
        });
        return data.data;
    },
    /** TAFSD-544: undo a release; the card leaves the parent app, with no notification. */
    async unrelease(id: number, studentIds: number[]): Promise<{ unreleased: number; not_released: number; not_found: number }> {
        const { data } = await api.post(`/v1/exam-documents/schedules/${id}/documents/unrelease`, { student_ids: studentIds });
        return data.data;
    },
    /**
     * TAFSD-656: take issued documents back; those students show as not issued again.
     * Released ones leave the parent app without a notification. Needs the unissue grant.
     */
    async unissue(id: number, studentIds: number[]): Promise<{ unissued: number; removed_from_app: number; not_issued: number; not_found: number }> {
        const { data } = await api.post(`/v1/exam-documents/schedules/${id}/documents/unissue`, { student_ids: studentIds });
        return data.data;
    },
    async listRuns(id: number): Promise<IssueRunSummary[]> {
        const { data } = await api.get(`/v1/exam-documents/schedules/${id}/runs`);
        return data.data ?? [];
    },
    async getRun(id: number, runId: number): Promise<IssueRun> {
        const { data } = await api.get(`/v1/exam-documents/schedules/${id}/runs/${runId}`);
        return data.data;
    },
    async exportRun(id: number, runId: number): Promise<{ blob: Blob; filename: string }> {
        const res = await api.get(`/v1/exam-documents/schedules/${id}/runs/${runId}/export`, { responseType: "blob" });
        return { blob: res.data, filename: filenameFrom(res.headers["content-disposition"], `issue-report-${runId}.xlsx`) };
    },
    async override(id: number, studentId: number, reason: string): Promise<IssueResult> {
        const res = await api.post(
            `/v1/exam-documents/schedules/${id}/documents/override`,
            { student_id: studentId, reason },
            { responseType: "blob" },
        );
        return {
            blob: res.data,
            filename: filenameFrom(res.headers["content-disposition"], `exam-document-${studentId}.pdf`),
            issued: 1,
            reprinted: 0,
            skipped: 0,
            runId: null,
            error: null,
        };
    },
};

export function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * TAFSD-591: the heading the schedule sheet prints. The schedule's own when set; otherwise
 * "SCHEDULE OF " + the assessment name, unless that already names the schedule. Same rule as
 * the backend's `scheduleHeading` (exam-schedule-export.ts).
 */
export function scheduleHeadingFor(title: string, heading?: string | null): string {
    if (heading?.trim()) return heading.trim().toUpperCase();
    const t = title.trim().toUpperCase();
    if (!t) return "";
    return /\bSCHEDULE\b/.test(t) ? t : `SCHEDULE OF ${t}`;
}


// ─── TAFSD-630: the counter's side of automatic release ─────────────────────

/** What a payment will do for one schedule, shown under the amount before Save. */
export interface AutoReleasePreview {
    schedule_id: number;
    schedule_title: string;
    doc_type: ExamDocType;
    fee_date: string;
    owed_now: number;
    owed_after: number;
    not_billed: number;
    clears: boolean;
}

/** What a saved deposit did for one schedule. */
export interface AutoReleaseResult {
    schedule_id: number;
    schedule_title: string;
    doc_type: ExamDocType;
    outcome: "RELEASED" | "HELD" | "NO_FAMILY" | "NOT_CLEARED" | "ALREADY_ISSUED" | "FAILED";
    serial: string | null;
    document_id: number | null;
    reason: string | null;
}

export const autoReleaseService = {
    async preview(
        body: { student_id: number; voucher_id: number; distributions: Record<string, number>; surcharge_amount?: number },
        signal?: AbortSignal,
    ): Promise<AutoReleasePreview[]> {
        const { data } = await api.post(`/v1/vouchers/exam-documents/auto-release-preview`, body, { signal });
        return data.data ?? [];
    },
    /** A document held at the counter with "Don't release yet", as a PDF to print. */
    async heldPdf(documentId: number): Promise<{ blob: Blob; filename: string }> {
        const res = await api.get(`/v1/vouchers/exam-documents/held/${documentId}/pdf`, { responseType: "blob" });
        return { blob: res.data as Blob, filename: filenameFrom(res.headers["content-disposition"], `exam-document-${documentId}.pdf`) };
    },
};

// ─── Issued documents page and print jobs (TAFSD-661) ──────────────────────

export type DocSource = "AUTO" | "STAFF";
export type ReleaseFilter = "RELEASED" | "NOT_RELEASED";
export type PrintedFilter = "PRINTED" | "NOT_PRINTED";

/** Every filter is multi-select and empty means all. Date-times are Karachi time, "2026-12-04T09:30". */
export interface IssuedDocumentFilters {
    campus_ids?: number[];
    schedule_ids?: number[];
    class_ids?: number[];
    section_ids?: number[];
    doc_types?: ExamDocType[];
    sources?: DocSource[];
    released?: ReleaseFilter[];
    printed?: PrintedFilter[];
    issued_from?: string;
    issued_to?: string;
    /** TAFSD-650: only the documents these past issue runs issued or reprinted. */
    run_ids?: number[];
    q?: string;
}

/** TAFSD-650: PDF, everything merged into one; ZIP, one PDF per student, named by G.R. */
export type PrintJobOutput = "PDF" | "ZIP";

export interface IssuedDocument {
    id: number;
    doc_type: ExamDocType;
    serial: string;
    schedule_id: number;
    schedule_title: string;
    academic_year: string;
    campus_id: number;
    campus_name: string;
    class_id: number;
    class_name: string;
    section_id: number | null;
    section_name: string | null;
    cc: number;
    student_name: string;
    gr_number: string | null;
    issued_at: string;
    issued_by: string;
    auto_issued: boolean;
    released_at: string | null;
    print_count: number;
    last_printed_at: string | null;
}

export interface IssuedDocumentsPage {
    rows: IssuedDocument[];
    total: number;
    /** Of `total`, how many were printed before: left out of a print with "Skip already printed". */
    already_printed: number;
    page: number;
    page_size: number;
}

export interface IssuedDocumentFilterOptions {
    campuses: { id: number; label: string }[];
    schedules: { id: number; label: string }[];
    classes: { id: number; label: string }[];
    sections: { id: number; class_id: number; label: string }[];
    /** TAFSD-650: past issue runs that produced documents, newest first. */
    runs?: { id: number; schedule_id: number; label: string }[];
}

export type PrintJobStatus = "RUNNING" | "DONE" | "PARTIAL" | "FAILED" | "INTERRUPTED";

export interface PrintReportRow {
    document_id: number;
    cc: number | null;
    name: string;
    schedule: string;
    class: string;
    section: string;
    doc_type: string;
    serial: string;
    outcome: "PRINTED" | "SKIPPED" | "FAILED";
    reason: string | null;
}

export interface PrintJob {
    id: number;
    status: PrintJobStatus;
    label: string;
    mode: "SELECTED" | "FILTERS";
    output?: PrintJobOutput;
    skip_printed: boolean;
    requested: number;
    printed: number;
    skipped: number;
    failed: number;
    processed: number;
    /** How many the job is drawing: everything not skipped up front. */
    to_print: number;
    has_pdf: boolean;
    error: string | null;
    created_by: string;
    created_at: string;
    finished_at: string | null;
    report?: PrintReportRow[];
}

/** One job prints at most this many (each page carries a photo). Same as the backend. */
export const PRINT_JOB_MAX = 1000;

const filterParams = (f: IssuedDocumentFilters) => ({
    campus_ids: csv(f.campus_ids),
    schedule_ids: csv(f.schedule_ids),
    class_ids: csv(f.class_ids),
    section_ids: csv(f.section_ids),
    doc_types: csv(f.doc_types),
    sources: csv(f.sources),
    released: csv(f.released),
    printed: csv(f.printed),
    issued_from: f.issued_from || undefined,
    issued_to: f.issued_to || undefined,
    run_ids: csv(f.run_ids),
    q: f.q?.trim() || undefined,
});

/** Drop empty filters, so a job's saved filters are only what was set. */
const compactFilters = (f: IssuedDocumentFilters): IssuedDocumentFilters =>
    Object.fromEntries(Object.entries(f).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : v != null)));

export const examPrintJobsService = {
    async listDocuments(filters: IssuedDocumentFilters, page: number, pageSize = 50): Promise<IssuedDocumentsPage> {
        const { data } = await api.get("/v1/exam-documents/documents", { params: { ...filterParams(filters), page, page_size: pageSize } });
        return data.data;
    },
    async filterOptions(): Promise<IssuedDocumentFilterOptions> {
        const { data } = await api.get("/v1/exam-documents/documents/filter-options");
        return data.data;
    },
    /** Print one document now; it counts as a print. */
    async printOne(documentId: number): Promise<{ blob: Blob; filename: string }> {
        const res = await api.post(`/v1/exam-documents/documents/${documentId}/print`, undefined, { responseType: "blob" });
        return { blob: res.data as Blob, filename: filenameFrom(res.headers["content-disposition"], `exam-document-${documentId}.pdf`) };
    },
    async startSelected(documentIds: number[], skipPrinted: boolean, output: PrintJobOutput = "PDF"): Promise<PrintJob> {
        const { data } = await api.post("/v1/exam-documents/print-jobs", { mode: "SELECTED", document_ids: documentIds, skip_printed: skipPrinted, output });
        return data.data;
    },
    async startFiltered(filters: IssuedDocumentFilters, skipPrinted: boolean, output: PrintJobOutput = "PDF"): Promise<PrintJob> {
        const { data } = await api.post("/v1/exam-documents/print-jobs", { mode: "FILTERS", filters: compactFilters(filters), skip_printed: skipPrinted, output });
        return data.data;
    },
    async listJobs(): Promise<PrintJob[]> {
        const { data } = await api.get("/v1/exam-documents/print-jobs");
        return data.data ?? [];
    },
    async getJob(id: number): Promise<PrintJob> {
        const { data } = await api.get(`/v1/exam-documents/print-jobs/${id}`);
        return data.data;
    },
    /** The job's merged PDF, or its zip (TAFSD-650); the filename says which. */
    async jobPdf(id: number): Promise<{ blob: Blob; filename: string }> {
        const res = await api.get(`/v1/exam-documents/print-jobs/${id}/pdf`, { responseType: "blob" });
        return { blob: res.data as Blob, filename: filenameFrom(res.headers["content-disposition"], `exam-documents-print-job-${id}.pdf`) };
    },
};
