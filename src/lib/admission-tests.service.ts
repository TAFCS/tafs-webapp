import api from "./api";

/**
 * TAFSD-733: admission tests. Step 1 (TAFSD-749): each class's test setup and
 * each campus's test-day rules. Step 2 (TAFSD-750): booking, the photo, the
 * suggested Saturday, the test slip and the applications list. Every rule is
 * the backend's; this only carries requests.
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

// ─── TAFSD-750: booking and applications ────────────────────────────────────

export type ApplicationStatus = "BOOKED" | "ABSENT" | "PASSED" | "FAILED" | "REGISTERED" | "CLOSED";

export const APPLICATION_STATUSES: { id: ApplicationStatus; label: string }[] = [
    { id: "BOOKED", label: "Booked" },
    { id: "ABSENT", label: "Absent" },
    { id: "PASSED", label: "Passed" },
    { id: "FAILED", label: "Failed" },
    { id: "REGISTERED", label: "Registered" },
    { id: "CLOSED", label: "Closed" },
];

export interface BookingCampus {
    id: number;
    code: string;
    name: string;
    min_gap_days: number;
    test_time: string;
    venue: string | null;
    max_per_saturday: number | null;
}

export interface BookingClass {
    id: number;
    code: string;
    name: string;
    segment: string | null;
    current_session: string;
    is_set_up: boolean;
    disciplines: string[];
    /** The campuses that offer this class. */
    campus_ids: number[];
}

export interface BookingOptions {
    today: string;
    sessions: string[];
    campuses: BookingCampus[];
    classes: BookingClass[];
}

export interface SkippedSaturday {
    date: string;
    reason: "HOLIDAY" | "FULL";
    note: string | null;
}

export interface DateSuggestion {
    today: string;
    suggested: string | null;
    skipped: SkippedSaturday[];
    booked_on_suggested: number | null;
    rule: { min_gap_days: number; test_time: string; venue: string | null; max_per_saturday: number | null };
    checked: null | { date: string; booked: number; warnings: string[] };
}

export interface ApplicationRow {
    id: number;
    app_no: string;
    session: string;
    full_name: string;
    dob: string | null;
    gender: string | null;
    parent_name: string | null;
    parent_phone: string | null;
    discipline: string | null;
    status: ApplicationStatus;
    test_date: string | null;
    test_time: string | null;
    photo_url: string | null;
    is_retake: boolean;
    /** TAFSD-752: the first print of the offer letter. */
    offer_issued_at: string | null;
    campus: { id: number; name: string; code: string };
    class: { id: number; code: string; name: string };
    created_at: string;
    created_by: string | null;
}

export interface DuplicateRow extends ApplicationRow {
    kind: "RETAKE" | "SAME_FAMILY";
}

export interface SetupSnapshot {
    class_code: string;
    class_name: string;
    discipline: string | null;
    result_mode: ResultMode;
    pass_mark: number | null;
    subjects: { subject_id: number; name: string; code: string | null; max_marks: number; syllabus_text: string | null }[];
    total_marks: number;
    test_time: string;
    venue: string | null;
    instructions_text: string | null;
    campus_name: string;
    booked_at: string;
}

export interface Score {
    obtained: number;
    max: number;
    /** Null until every mark is in. */
    percent: number | null;
    missing: string[];
    /** Only with a pass mark and every mark in. A person still decides. */
    suggestion: "PASSED" | "FAILED" | null;
}

export interface SubjectMark {
    subject_id: number;
    name: string;
    max_marks: number;
    marks: number | null;
}

export interface Application extends ApplicationRow {
    offered_class: { id: number; code: string; name: string } | null;
    marks: SubjectMark[];
    score: Score | null;
    is_overseas: boolean;
    venue: string | null;
    result_note: string | null;
    updated_at: string;
    updated_by: string | null;
    setup_snapshot: SetupSnapshot | null;
    previous: ApplicationRow | null;
    retakes: ApplicationRow[];
    /** Null when the parent's phone can't take WhatsApp (a landline). */
    whatsapp_url: string | null;
    /** TAFSD-752: the last day to register, once the offer letter is printed. */
    offer_deadline: string | null;
    /** TAFSD-753: the student registered from this test. */
    student_cc: number | null;
}

export interface CreateApplicationBody {
    session: string;
    campus_id: number;
    class_id: number;
    discipline?: string | null;
    full_name: string;
    dob: string;
    gender: "Male" | "Female";
    parent_name: string;
    parent_phone: string;
    is_overseas: boolean;
    test_date: string;
    previous_application_id?: number | null;
}

/** The list's filters. Each is a list; empty means all (CLAUDE.md Rule 1). */
export interface ApplicationFilters {
    campus_id?: number[];
    class_id?: number[];
    status?: ApplicationStatus[];
    test_date?: string[];
}

/** Comma-joined, and left out when empty. */
function filterParams(f: ApplicationFilters): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(f)) if (Array.isArray(v) && v.length) out[k] = v.join(",");
    return out;
}

// ─── TAFSD-751: test day ────────────────────────────────────────────────────

export interface RosterRow {
    id: number;
    app_no: string;
    full_name: string;
    gender: string | null;
    status: ApplicationStatus;
    is_retake: boolean;
    /** TAFSD-752: the first print of the offer letter. */
    offer_issued_at: string | null;
    photo_url: string | null;
    campus: { id: number; name: string };
    class: { id: number; code: string };
    discipline: string | null;
    offered_class: { id: number; code: string } | null;
    result_note: string | null;
    result_mode: ResultMode;
    pass_mark: number | null;
    subjects: SubjectMark[];
    score: Score | null;
}

export interface Roster {
    date: string;
    today: string;
    classes: { id: number; code: string }[];
    rows: RosterRow[];
}

// ─── TAFSD-752: offer letter ────────────────────────────────────────────────

export interface OfferLetterSettings {
    body_text: string;
    next_steps_text: string;
    closing_text: string;
    validity_days: number;
    signatory_name: string;
    signatory_title: string;
    show_marks: boolean;
}

export interface OfferLetterSettingsView {
    settings: OfferLetterSettings;
    defaults: OfferLetterSettings;
    /** Placeholder → what it prints. */
    placeholders: Record<string, string>;
    updated_at: string | null;
    updated_by: string | null;
}

// ─── TAFSD-753: Form #1 from a passed test ──────────────────────────────────

/** What Form #1 fills in from a passed application. */
export interface RegistrationPrefill {
    id: number;
    app_no: string;
    session: string;
    full_name: string;
    dob: string | null;
    gender: string | null;
    parent_name: string | null;
    parent_phone: string | null;
    campus_id: number;
    offered_class: { id: number; code: string; name: string };
    discipline: string | null;
    photo_url: string | null;
}

/** A passed child not yet registered, for linking on Form #1. */
export interface PassedChild {
    id: number;
    app_no: string;
    full_name: string;
    parent_name: string | null;
    test_date: string | null;
    campus: string;
    offered_class_id: number | null;
    offered_class: string | null;
}

/** Why a new child is registered without a passed test (student_admissions.test_skip_reason). */
export const TEST_SKIP_REASONS = [
    { code: "SIBLING", label: "Sibling" },
    { code: "READMISSION", label: "Readmission" },
    { code: "EARLY_YEARS", label: "Early Years" },
    { code: "ALEVEL_MOVE_UP", label: "A-Level move-up" },
    { code: "OTHER", label: "Other" },
] as const;
export type TestSkipCode = (typeof TEST_SKIP_REASONS)[number]["code"];

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

/** A PDF request. An error's body comes back as a Blob too: read it as JSON so its message reaches the toast. */
async function pdf(p: Promise<{ data: unknown }>): Promise<Blob> {
    try {
        return (await p).data as Blob;
    } catch (err) {
        const res = (err as { response?: { data?: unknown } })?.response;
        if (res?.data instanceof Blob) {
            try {
                res.data = JSON.parse(await res.data.text());
            } catch {
                // Not JSON: the fallback message stands.
            }
        }
        throw err;
    }
}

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

    // TAFSD-750
    bookingOptions: () => data<BookingOptions>(api.get("/v1/admission-tests/booking/options")),
    /** The suggested Saturday; with `date`, the warnings for that date. */
    suggestDate: (campusId: number, date?: string) =>
        data<DateSuggestion>(api.get("/v1/admission-tests/booking/suggest-date", { params: { campus_id: campusId, ...(date ? { date } : {}) } })),
    duplicates: (q: { full_name?: string; dob?: string; parent_phone?: string }) =>
        data<DuplicateRow[]>(api.get("/v1/admission-tests/applications/duplicates", { params: q })),
    createApplication: (body: CreateApplicationBody) => data<Application>(api.post("/v1/admission-tests/applications", body)),
    uploadPhoto: (id: number, photo: Blob) => {
        const form = new FormData();
        form.append("file", photo, "photo.jpg");
        return data<Application>(api.post(`/v1/admission-tests/applications/${id}/photo`, form, { headers: { "Content-Type": "multipart/form-data" } }));
    },
    listApplications: (f: ApplicationFilters, page: { limit: number; offset: number }) =>
        data<{ rows: ApplicationRow[]; total: number; limit: number; offset: number }>(
            api.get("/v1/admission-tests/applications", { params: { ...filterParams(f), ...page } }),
        ),
    testDates: () => data<{ date: string; count: number }[]>(api.get("/v1/admission-tests/applications/test-dates")),
    /** Server-side search (CLAUDE.md Rule 2): AT number, name, parent phone, narrowed by the page's filters. Empty q: []. */
    searchApplications: (q: string, f: ApplicationFilters) =>
        q.trim()
            ? data<ApplicationRow[]>(api.get("/v1/admission-tests/applications/search-simple", { params: { q: q.trim(), ...filterParams(f) } }))
            : Promise.resolve([]),
    getApplication: (id: number) => data<Application>(api.get(`/v1/admission-tests/applications/${id}`)),
    // TAFSD-751
    roster: (date: string, campusIds: number[]) =>
        data<Roster>(api.get("/v1/admission-tests/test-day/roster", { params: { date, ...(campusIds.length ? { campus_id: campusIds.join(",") } : {}) } })),
    /** `reason` only to change a recorded result (needs “Change a recorded result”). */
    saveMarks: (id: number, marks: { subject_id: number; marks: number | null }[], reason?: string) =>
        data<Application>(api.put(`/v1/admission-tests/applications/${id}/marks`, { marks, ...(reason ? { reason } : {}) })),
    recordResult: (id: number, body: { result: "PASSED" | "FAILED"; offered_class_id?: number | null; note?: string | null; reason?: string }) =>
        data<Application>(api.post(`/v1/admission-tests/applications/${id}/result`, body)),
    markAbsent: (id: number, reason?: string) => data<Application>(api.post(`/v1/admission-tests/applications/${id}/absent`, reason ? { reason } : {})),
    /** No date: the next open Saturday by the campus's rule. */
    rebook: (id: number, testDate?: string) => data<Application>(api.post(`/v1/admission-tests/applications/${id}/rebook`, testDate ? { test_date: testDate } : {})),
    close: (id: number, note: string) => data<Application>(api.post(`/v1/admission-tests/applications/${id}/close`, { note })),
    reopen: (id: number) => data<Application>(api.post(`/v1/admission-tests/applications/${id}/reopen`, {})),

    // TAFSD-752
    offerSettings: () => data<OfferLetterSettingsView>(api.get("/v1/admission-tests/settings/offer-letter")),
    saveOfferSettings: (body: OfferLetterSettings) => data<OfferLetterSettingsView>(api.put("/v1/admission-tests/settings/offer-letter", body)),
    /** A letter for a made-up child, from the settings as typed, marked SAMPLE. */
    offerSample: (body: OfferLetterSettings) => pdf(api.post("/v1/admission-tests/settings/offer-letter/sample", body, { responseType: "blob" })),
    /** Prints the offer letter; the first print stamps the issue date. */
    offerLetter: (id: number) => pdf(api.post(`/v1/admission-tests/applications/${id}/offer-letter`, {}, { responseType: "blob" })),

    // TAFSD-753 (guarded by Registration's “Register an admission”)
    registrationPrefill: (id: number) => data<RegistrationPrefill>(api.get(`/v1/admission-tests/registration/${id}/prefill`)),
    /** Empty q: none. */
    searchPassedChildren: (q: string) => data<PassedChild[]>(api.get("/v1/admission-tests/registration/passed", { params: { q } })),

    /** The test slip PDF. */
    slip: (id: number) => pdf(api.get(`/v1/admission-tests/applications/${id}/slip`, { responseType: "blob" })),
};

/**
 * Opens a PDF in a new tab. The tab is opened before the PDF is fetched, so the
 * browser counts it as the click's own window and does not block it.
 */
export async function openPdf(load: () => Promise<Blob>, filename: string, opened?: Window | null) {
    // A tab opened later than the click (after an await) is blocked, so a caller that awaits first opens it up front.
    const win = opened !== undefined ? opened : window.open("", "_blank");
    try {
        const blob = await load();
        const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        if (win) win.location.href = url;
        else {
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            a.click();
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
        win?.close();
        throw err;
    }
}

/** "2026-12-26" → "Sat 26 Dec 2026" */
export function shortDate(iso: string | null | undefined): string {
    if (!iso) return "—";
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** "2015-03-04" → "4 Mar 2015" */
export function plainDate(iso: string | null | undefined): string {
    if (!iso) return "—";
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** "09:00" → "9:00 AM" */
export function clock12(hhmm: string | null | undefined): string {
    const m = /^(\d{2}):(\d{2})$/.exec(hhmm ?? "");
    if (!m) return hhmm ?? "";
    const h = Number(m[1]);
    return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

export function admissionErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}
