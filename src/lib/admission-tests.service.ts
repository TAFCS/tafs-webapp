import api from "./api";

/**
 * TAFSD-733: admission tests. Step 1 (TAFSD-749): each class's test setup and
 * each campus's test-day rules. Every rule is the backend's; this only carries
 * requests.
 */

export type ResultMode = "MARKS" | "PASS_FAIL";

export interface SetupSubject {
    subject_id: number;
    name: string;
    code: string | null;
    is_active: boolean;
    max_marks: number;
    syllabus_text: string | null;
    sort: number;
}

export interface Setup {
    id: number;
    /** Null: the class's own test. */
    discipline: string | null;
    result_mode: ResultMode;
    /** Percent of the total marks. */
    pass_mark: number | null;
    disciplines: string[];
    subjects: SetupSubject[];
    total_marks: number;
    updated_by: string | null;
    updated_at: string;
}

export interface ClassSetupSummary {
    class_id: number;
    class_code: string;
    description: string;
    segment: { id: number; name: string } | null;
    is_set_up: boolean;
    setup: null | {
        result_mode: ResultMode;
        pass_mark: number | null;
        disciplines: string[];
        subject_names: string[];
        total_marks: number;
        missing_syllabus: number;
        own_discipline_setups: string[];
        updated_by: string | null;
        updated_at: string;
    };
}

export interface ClassSetup {
    class_id: number;
    class_code: string;
    description: string;
    segment: { id: number; name: string } | null;
    is_set_up: boolean;
    setup: Setup | null;
    discipline_setups: Setup[];
}

export interface SaveSetupBody {
    discipline?: string | null;
    result_mode: ResultMode;
    pass_mark?: number | null;
    disciplines?: string[];
    subjects: { subject_id: number; max_marks: number; syllabus_text?: string | null; sort?: number }[];
}

export interface CampusRule {
    campus_id: number;
    campus_code: string;
    campus_name: string;
    address: string | null;
    /** No rules saved yet: these are the defaults. */
    is_default: boolean;
    min_gap_days: number;
    test_time: string;
    /** Null: the campus address. */
    venue: string | null;
    venue_effective: string | null;
    max_per_saturday: number | null;
    instructions_text: string | null;
    updated_by: string | null;
    updated_at: string | null;
}

export interface SaveCampusRuleBody {
    min_gap_days: number;
    test_time: string;
    venue: string | null;
    max_per_saturday: number | null;
    instructions_text: string | null;
}

export interface SubjectHit {
    id: number;
    name: string;
    code: string | null;
    subject_type: "ACADEMIC" | "CO_CURRICULAR" | "ACTIVITY";
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const admissionTestsService = {
    listClasses: () => data<ClassSetupSummary[]>(api.get("/v1/admission-tests/settings/classes")),
    getClass: (classId: number) => data<ClassSetup>(api.get(`/v1/admission-tests/settings/classes/${classId}`)),
    saveSetup: (classId: number, body: SaveSetupBody) => data<ClassSetup>(api.put(`/v1/admission-tests/settings/classes/${classId}`, body)),
    /** With a discipline: that discipline goes back to the class's subjects. Without: the class's whole test. */
    removeSetup: (classId: number, discipline?: string) =>
        data<ClassSetup>(api.delete(`/v1/admission-tests/settings/classes/${classId}`, { params: discipline ? { discipline } : {} })),
    listCampusRules: () => data<CampusRule[]>(api.get("/v1/admission-tests/settings/campuses")),
    saveCampusRule: (campusId: number, body: SaveCampusRuleBody) => data<CampusRule>(api.put(`/v1/admission-tests/settings/campuses/${campusId}`, body)),
    /** Server-side search of the subject catalogue (CLAUDE.md Rule 2). Empty q: []. */
    searchSubjects: (q: string) =>
        q.trim() ? data<SubjectHit[]>(api.get("/v1/admission-tests/subjects/search-simple", { params: { q: q.trim() } })) : Promise.resolve([]),
};

export function admissionErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}
