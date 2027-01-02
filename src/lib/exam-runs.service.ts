import type { EntryRole, Roster, TabulationOptions } from "./checker-marks";
import api from "./api";

/**
 * TAFSD-762: exam runs. One exam for one class, laid over that class's subject
 * tree: which rows are examined, their marks and paper dates (with campus
 * dates). Every rule (totals, inherited dates, checks) is the backend's.
 */

export type RunStatus = "DRAFT" | "PUBLISHED";
export type GradingKind = "MARKS" | "GRADES" | "REMARKS";

export interface ExamClass {
    id: number;
    description: string;
    class_code: string | null;
    segment_id: number | null;
}

export interface ExamOverviewClass extends ExamClass {
    tree: { id: number; node_count: number; run_count: number; published_count: number } | null;
}

export interface ExamOverview {
    academic_year: string;
    years: string[];
    segments: { id: number; name: string; code: string; classes: ExamOverviewClass[] }[];
    unsegmented_classes: ExamOverviewClass[];
}

export type AcademicRun = {
    id: number;
    name: string;
    status: RunStatus;
    year: string;
    classId: number;
    className: string;
    is_maker: boolean;
    is_checker: boolean;
    has_checker_only?: boolean;
    activity?: { recorded: number; final: number };
    subjectExceptions?: number;
    makerCount?: number;
    checkerCount?: number;
    maker?: { full_name: string; username: string } | null;
    checker?: { full_name: string; username: string } | null;
};
export type FinalMarks = {
    qualitative?: boolean;
    name: string;
    year: string;
    className: string;
    rows: { cc: number; name: string; campus: string; section: string; paperId: number; paper: string; max: number; mark: string }[];
};

export type StaffTarget = { subjectId?: number; campusId?: number };
export type StaffAssignment = { makerInherited?: boolean; checkerInherited?: boolean; makerIds?: string[]; checkerIds?: string[]; makerId: string | null; checkerId: string | null; revision: number };
type Team = { id: number; name: string; makers?: string[]; checkers?: string[]; custom?: boolean };
export type StaffChoices = {
    assignment: StaffAssignment;
    targets: (Team & { campuses: Team[] })[];
    options: { id: string; name: string; username: string; canMake: boolean; canGrantMaker: boolean; canCheck: boolean; canGrant?: boolean }[];
};

export interface RunSummary {
    is_checker: boolean;
    id: number;
    name: string;
    status: RunStatus;
    subject_count: number;
    first_date: string | null;
    last_date: string | null;
    published_at: string | null;
    updated_at: string;
}

export interface TreeRuns {
    tree: { id: number; academic_year: string; class: ExamClass };
    runs: RunSummary[];
    suggestions: { name: string; class_count: number }[];
}

export interface RunSlot {
    node_id: number;
    campus_id: number | null;
    paper_date: string;
    start_time: string | null;
    end_time: string | null;
}

export interface RunRow {
    node_id: number;
    parent_id: number | null;
    depth: number;
    name: string;
    grading_kind: GradingKind;
    ticked: boolean;
    max_marks: number | null;
    /** TAFSD-780: what this part adds to its subject's total. Null: its own max marks. */
    counts_as: number | null;
    counts_as_editable: boolean;
    /** On a subject whose parts all have marks and a Subjects weight: the Counts as those weights give. */
    weight_suggestion: { node_id: number; counts_as: number }[] | null;
    total: number | null;
    marks_editable: boolean;
    mark_part_ids: number[];
    partial_marks: boolean;
    own_slot: RunSlot | null;
    campus_slot: RunSlot | null;
    effective: { paper_date: string; start_time: string | null; end_time: string | null; source: "own" | "campus" | "parent"; paper_node_id: number } | null;
}

export interface RunCampus {
    id: number;
    name: string;
    code: string;
}

export interface RunDetail {
    run: { id: number; name: string; is_checker: boolean; status: RunStatus; notes: string | null; copied_from_run_id: number | null; published_at: string | null; published_by: string | null; updated_at: string; updated_by: string | null };
    tree: { id: number; academic_year: string; class: ExamClass };
    campuses: RunCampus[];
    campus_id: number | null;
    rows: RunRow[];
    grand_total: number | null;
    ticked_count: number;
    copy_targets: { tree_id: number; class: ExamClass; has_same_name: boolean }[];
}

export interface CheckWarning {
    code: "PARTIAL_MARKS" | "MISSING_MARKS" | "COUNTS_AS_NO_MARKS" | "NO_DATE" | "OVERLAP" | "SUNDAY" | "CLOSED_DAY";
    message: string;
    node_id?: number;
    campus_id?: number | null;
}

export interface CheckResult {
    blocked: string[];
    warnings: CheckWarning[];
}

export interface RowChange {
    node_id: number;
    ticked?: boolean;
    max_marks?: number | null;
    counts_as?: number | null;
    slot?: { campus_id?: number | null; paper_date: string | null; start_time?: string | null; end_time?: string | null };
}

export interface CopyResult {
    source_run_id: number;
    results: { tree_id: number; class: string; status: "CREATED" | "SKIPPED"; reason?: string; run_id?: number; matched: number; unmatched: string[] }[];
}

export interface Paper {
    node_id: number;
    label: string;
    paper_date: string;
    start_time: string | null;
    end_time: string | null;
    includes: string[];
    total: number | null;
    campus_date: boolean;
}

export interface Timetable {
    run: { id: number; name: string; status: RunStatus; published_at: string | null };
    tree: { id: number; academic_year: string; class: ExamClass };
    grand_total: number | null;
    blocks: { campus: RunCampus | null; papers: Paper[] }[];
}

/** TAFSD-768: one class's line in the SOE import preview. */
export interface SoeImportClass {
    class_id: number;
    class: string;
    name: string;
    schedule_ids: number[];
    tree_id: number | null;
    status: "READY" | "EXISTS" | "NO_TREE" | "NO_PAPERS" | "NOTHING_MATCHED";
    reason?: string;
    existing_run_id?: number | null;
    campuses?: string[];
    ignored_campuses?: string[];
    ticked_count?: number;
    papers?: { subject: string; paper_date: string; time_text: string; rows: { node_id: number; label: string; part: string | null }[]; unmatched: string[] }[];
    dates?: { label: string; campus: string | null; paper_date: string; start_time: string | null; end_time: string | null }[];
    undated?: { label: string; reason: string }[];
    /** Rows the import adds to the class's subjects when fill is on. */
    fill?: { kind: "SUBJECT" | "PART"; label: string; paper_code: string | null; why: string }[];
}

export interface SoeImportPreview {
    academic_year: string;
    schedules: { id: number; title: string; status: string; campuses: string[]; classes: string[]; paper_count: number; looks_like_test: boolean }[];
    classes: SoeImportClass[];
}

export interface SoeImportResult {
    academic_year: string;
    results: { class: string; name: string; status: "CREATED" | "SKIPPED"; reason?: string; run_id?: number | null; added_rows?: number }[];
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);
const campusParam = (campusId?: number | null) => (campusId ? { campus_id: campusId } : {});

export type PrintRole = "admin" | "checker";

async function downloadTabulation(path: string, params: object) {
    const { data: pdf } = await api.get<Blob>(path, { params, responseType: "blob", timeout: 120000 });
    if (pdf.type !== "application/pdf" || !pdf.size) throw new Error("Invalid PDF response");
    return pdf;
}

const sheetPath = (id: number, role: EntryRole) => `/v1/exam-runs/${id}/${role === "maker" ? "maker-drafts" : role === "admin" ? "admin-marks" : "marks"}`;

export const examRunsService = {
    juniorDraft: async (id: number, body: { cc: number; unitId?: number }) =>
        (await api.post<Blob>(`/v1/exam-runs/${id}/results/junior-draft`, body, { responseType: "blob" })).data,
    worklist: (mode: "marking" | "results") => data<AcademicRun[]>(api.get("/v1/exam-runs/" + mode)),
    results: (id: number, q: string) => data<FinalMarks>(api.get(`/v1/exam-runs/${id}/results`, { params: { q: q || undefined } })),
    staff: (id: number, params: StaffTarget = {}) => data<StaffChoices>(api.get(`/v1/exam-runs/${id}/staff`, { params })),
    setStaff: (id: number, assignment: StaffTarget & Pick<StaffAssignment, "revision" | "makerIds" | "checkerIds"> & { grantCheckerAccess?: boolean; grantMakerAccess?: boolean }) => data<StaffChoices>(api.put(`/v1/exam-runs/${id}/staff`, assignment)),
    adminOverview: (id: number) => data<{ sheets: Roster[]; partial: number[];
        archive: { cc: number; node: number; paper: string; mark: string; actor: string;
            role: string; revision: number; at: string; reason?: string | null }[] }>(
        api.get(sheetPath(id, "admin") + "/overview", { timeout: 65000 })),
    marks: (id: number, role: EntryRole, node?: number, campusId?: number) => data<Roster>(api.get(sheetPath(id, role), { params: { node, campusId } })),
    tabulations: (id: number, role: PrintRole) =>
        data<TabulationOptions>(api.get(sheetPath(id, role) + "/tabulations", { timeout: 90000 })),
    classTabulation: (id: number, role: PrintRole, params: { version: string; sectionKey?: string }) =>
        downloadTabulation(sheetPath(id, role) + "/class-tabulation.pdf", params),
    tabulation: (id: number, role: PrintRole, params: { node: number; campusId?: number; sectionKey?: string; version: string; sort: "cc" | "gr" }) =>
        downloadTabulation(sheetPath(id, role) + (role === "admin" ? "/subject-tabulation.pdf" : "/tabulation.pdf"), params),
    evaluate: (id:number,role:EntryRole,body:ReturnType<typeof import("./early-years").editBody>) =>
        data<{saved:number}>(api.put(sheetPath(id,role)+"/evaluation",body)),
    saveMarks: (id: number, role: EntryRole, body: {
        nodeId: number; max: number; tabulationVersion?: string; assignmentRevision: number; finalize: boolean; backfill?: boolean;
        campusId?: number; override?: boolean; sectionKey?: string; submitMaker?: boolean; approve?: boolean; resolve?: boolean; reason?: string;
        rows: { cc: number; revision: number; makerRevision?: number; sourceRevision?: number; mark?: string }[];
    }) =>
        data<{ saved: number; finalized: number; differences: number }>(api.put(sheetPath(id, role), body)),
    overview: (year?: string) => data<ExamOverview>(api.get("/v1/exam-runs/overview", { params: year ? { year } : {} })),
    treeRuns: (treeId: number) => data<TreeRuns>(api.get(`/v1/exam-runs/trees/${treeId}`)),
    create: (tree_id: number, name: string) => data<RunDetail>(api.post("/v1/exam-runs", { tree_id, name })),
    get: (id: number, campusId?: number | null) => data<RunDetail>(api.get(`/v1/exam-runs/${id}`, { params: campusParam(campusId) })),
    update: (id: number, body: { name?: string; notes?: string | null }) => data<RunDetail>(api.patch(`/v1/exam-runs/${id}`, body)),
    remove: (id: number) => data<{ id: number }>(api.delete(`/v1/exam-runs/${id}`)),
    saveRows: (id: number, rows: RowChange[], campusId?: number | null) =>
        data<RunDetail>(api.put(`/v1/exam-runs/${id}/rows`, { rows }, { params: campusParam(campusId) })),
    check: (id: number) => data<CheckResult>(api.post(`/v1/exam-runs/${id}/check`)),
    publish: (id: number) => data<RunDetail & { warnings: CheckWarning[] }>(api.post(`/v1/exam-runs/${id}/publish`)),
    unpublish: (id: number) => data<RunDetail>(api.post(`/v1/exam-runs/${id}/unpublish`)),
    copy: (id: number, tree_ids: number[]) => data<CopyResult>(api.post(`/v1/exam-runs/${id}/copy`, { tree_ids })),
    timetable: (id: number) => data<Timetable>(api.get(`/v1/exam-runs/${id}/timetable`)),
    soeImportPreview: (year: string | undefined, fill: boolean) =>
        data<SoeImportPreview>(api.get("/v1/exam-runs/soe-import", { params: { ...(year ? { year } : {}), ...(fill ? { fill: 1 } : {}) } })),
    soeImport: (academic_year: string, schedule_ids: number[], fill_subjects: boolean) =>
        data<SoeImportResult>(api.post("/v1/exam-runs/soe-import", { academic_year, schedule_ids, fill_subjects })),
};

export function examErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}

/** "2027-01-11" → "Mon 11 Jan 2027". */
export function fmtDate(d: string | null, withYear = true): string {
    if (!d) return "";
    const dt = new Date(`${d}T00:00:00Z`);
    return dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** "13:30" → "1:30 PM". */
export function fmtTime(t: string | null): string {
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    const ap = h >= 12 ? "PM" : "AM";
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ap}`;
}

export const fmtMarks = (n: number | null) => (n == null ? "" : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
