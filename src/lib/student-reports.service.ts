import api from "@/lib/api";
import type { StudentBenefitKey, StudentCategory } from "@/lib/student-benefits";

// TAFSD-451: Student Reports. Strength counts students on roll in rows of
// campus → class → section and columns of one split, or two crossed.

export const STRENGTH_SPLITS = [
    { id: "gender", label: "Gender" },
    { id: "house", label: "House" },
    { id: "status", label: "Status" },
    { id: "age", label: "Age" },
    { id: "new_returning", label: "New / returning" },
    { id: "discipline", label: "Discipline" },
    { id: "segment", label: "Segment" },
] as const;

// TAFSD-452: Special Categories adds these splits ahead of the Strength ones. Full words only, never FE or Comp.
export const CATEGORY_SPLITS = [
    { id: "siblings", label: "Siblings" },
    { id: "category", label: "Special category" },
] as const;
export const ALL_SPLITS = [...CATEGORY_SPLITS, ...STRENGTH_SPLITS] as const;
export type StrengthSplit = (typeof ALL_SPLITS)[number]["id"];

export const SIBLING_OPTIONS = [
    { id: "LINKED", label: "Has siblings" },
    { id: "SINGLE", label: "No siblings" },
] as const;

// TAFSD-455/475: every School Setup category (retired ones marked), then Neither.
export const categoryOptions = (categories: StudentCategory[]) => [
    ...categories.map((b) => ({ id: b.key, label: b.is_active ? b.label : `${b.label} (retired)` })),
    { id: "NONE", label: "Neither" },
];

/** TAFSD-455: keep only students whose benefit ends within this many days. */
export const ENDING_OPTIONS = [
    { id: "", label: "Any end date" },
    { id: "30", label: "Ending within 30 days" },
    { id: "60", label: "Ending within 60 days" },
    { id: "90", label: "Ending within 90 days" },
    { id: "180", label: "Ending within 6 months" },
    { id: "365", label: "Ending within a year" },
] as const;

export type StudentReport = "strength" | "categories";

export const STRENGTH_ROW_LEVELS = [
    { id: "campus", label: "Campus" },
    { id: "class", label: "Class" },
    { id: "section", label: "Section" },
] as const;
export type StrengthRowLevel = (typeof STRENGTH_ROW_LEVELS)[number]["id"];

export const STRENGTH_GENDERS = [
    { id: "MALE", label: "Male" },
    { id: "FEMALE", label: "Female" },
    { id: "UNKNOWN", label: "Not set" },
] as const;

export interface StrengthFilters {
    campus_id: number[];
    class_id: number[];
    section_id: number[];
    house_id: number[];
    status: string[];
    gender: string[];
    siblings: string[];
    category: string[];
    /** TAFSD-455: "" = any end date. */
    ending_within_days: string;
    rows: StrengthRowLevel;
    split: StrengthSplit | "";
    split2: StrengthSplit | "";
}

export interface StrengthColumn {
    key: string;
    label: string;
    group?: string;
    subtotal?: boolean;
}

export interface StrengthRow {
    key: string;
    /** TAFSD-730: "day" on Admissions at a Glance. */
    level: StrengthRowLevel | "day";
    campus_id: number | null;
    class_id: number | null;
    section_id: number | null;
    label: string;
    campus: string;
    counts: Record<string, number>;
    total: number;
}

export interface StrengthGrid {
    columns: StrengthColumn[];
    rows: StrengthRow[];
    totals: { counts: Record<string, number>; total: number };
    student_count: number;
    as_of: string;
    session_start: string;
}

export interface StrengthCellStudent {
    cc: number;
    full_name: string | null;
    gr_number: string | null;
    campus: string | null;
    class_name: string | null;
    section: string | null;
    house: string | null;
    gender: string;
    status: string;
    age: string;
    // TAFSD-452
    siblings: SiblingRef[];
    other_siblings: SiblingRef[];
    /** TAFSD-455: every benefit switched on; active = false once its end date has passed. */
    benefits: Array<{
        key: StudentBenefitKey;
        label: string;
        reason: string | null;
        until: string | null;
        remind_from: string | null;
        active: boolean;
    }>;
}

/**
 * Another student of the same family. TAFSD-573: a sibling outside the
 * caller's scope comes back with `in_scope: false` and only its status and
 * campus (cc, name, class and section are null).
 */
export interface SiblingRef {
    cc: number | null;
    in_scope: boolean;
    full_name: string | null;
    status: string;
    class_name: string | null;
    section: string | null;
    campus: string | null;
}

/** Query params as the API reads them: arrays comma-joined, empty values dropped. */
export function strengthParams(f: StrengthFilters): Record<string, string> {
    const out: Record<string, string> = { rows: f.rows };
    const list = (key: keyof StrengthFilters, v: Array<string | number>) => {
        if (v.length) out[key] = v.join(",");
    };
    list("campus_id", f.campus_id);
    list("class_id", f.class_id);
    list("section_id", f.section_id);
    list("house_id", f.house_id);
    list("status", f.status);
    list("gender", f.gender);
    list("siblings", f.siblings);
    list("category", f.category);
    if (f.ending_within_days) out.ending_within_days = f.ending_within_days;
    if (f.split) out.split = f.split;
    if (f.split && f.split2 && f.split2 !== f.split) out.split2 = f.split2;
    return out;
}

export const REPORT_EXPORTS: Record<StudentReport, { path: string; basename: string }> = {
    strength: { path: "/v1/student-reports/strength/export", basename: "student-strength" },
    categories: { path: "/v1/student-reports/categories/export", basename: "special-categories" },
};

/** TAFSD-456: Report B downloads one part per file. `catalog` is its key in the server's report catalog. */
export const CATEGORY_EXPORT_PARTS = [
    { value: "summary", catalog: "strength", label: "Summary (counts)", file: "summary" },
    { value: "list", catalog: "categories", label: "Student list", file: "students" },
    { value: "linked", catalog: "categories-linked", label: "Students with siblings", file: "linked-siblings" },
    { value: "single", catalog: "categories-single", label: "Single children", file: "single-children" },
] as const;
export type CategoryExportPart = (typeof CATEGORY_EXPORT_PARTS)[number]["value"];

/** TAFSD-453: Admissions and Withdrawals (report C). */
export type MovementMeasure = "both" | "admissions" | "withdrawals";
export type MovementDeparture = "LEFT" | "EXPELLED" | "GRADUATED";
export interface MovementFilters {
    campus_id: number[];
    class_id: number[];
    measure: MovementMeasure;
    rows: "campus" | "class";
    period: "month" | "session";
    /** YYYY-MM-DD */
    from: string;
    to: string;
    departures: MovementDeparture[];
}
export type MovementGrid = StrengthGrid & { total_label: string; notes: string[] };
export interface MovementCellStudent {
    /** TAFSD-734: At a Glance lists every action, not only admissions and departures. */
    type: "ADMITTED" | MovementDeparture | GlanceAction;
    type_label: string;
    date: string;
    cc: number;
    full_name: string | null;
    gr_number: string | null;
    campus: string | null;
    class_name: string | null;
    section: string | null;
    status: string;
    note: string | null;
}

export function movementParams(f: MovementFilters): Record<string, string> {
    const p: Record<string, string> = { measure: f.measure, rows: f.rows, period: f.period, from: f.from, to: f.to };
    if (f.campus_id.length) p.campus_id = f.campus_id.join(",");
    if (f.class_id.length) p.class_id = f.class_id.join(",");
    if (f.measure !== "admissions" && f.departures.length) p.departures = f.departures.join(",");
    return p;
}

export const movementService = {
    async grid(f: MovementFilters): Promise<MovementGrid> {
        const { data } = await api.get("/v1/student-reports/movement", { params: movementParams(f) });
        return data.data;
    },
    async cellStudents(
        f: MovementFilters,
        cell: { row?: string; column?: string },
    ): Promise<{ total: number; truncated: boolean; items: MovementCellStudent[] }> {
        const { data } = await api.get("/v1/student-reports/movement/students", {
            params: { ...movementParams(f), ...(cell.row ? { row: cell.row } : {}), ...(cell.column ? { column: cell.column } : {}) },
        });
        return data.data;
    },
};

/** TAFSD-734: the student actions At a Glance counts, in the order the picker shows them. */
export const GLANCE_ACTIONS = [
    { id: "ADMITTED", label: "Admitted", hint: "By date of admission, in the class joined" },
    { id: "SOFT_ADMISSION", label: "Soft admission", hint: "Form #1 registered" },
    { id: "ENROLLED", label: "Enrolled", hint: "Soft admission confirmed with a G.R. #" },
    { id: "READMITTED", label: "Readmitted", hint: "Came back after leaving, as a new admission" },
    { id: "REINSTATED", label: "Reinstated", hint: "A departure undone" },
    { id: "TRANSFERRED", label: "Transferred", hint: "Moved to another campus" },
    { id: "PROMOTED", label: "Promoted", hint: "Moved up a class" },
    { id: "LEFT", label: "Left", hint: "Marked as left" },
    { id: "EXPELLED", label: "Expelled", hint: "Marked as expelled" },
    { id: "GRADUATED", label: "Graduated", hint: "Marked as graduated" },
] as const;
export type GlanceAction = (typeof GLANCE_ACTIONS)[number]["id"];
export type GlanceColumns = "class" | "section" | "campus";

/** TAFSD-730 / TAFSD-734: At a Glance. Rows are days, columns are classes (or class and section, or campuses). */
export interface GlanceFilters {
    campus_id: number[];
    class_id: number[];
    section_id: number[];
    /** Empty: every action. */
    action: GlanceAction[];
    columns: GlanceColumns;
    /** YYYY-MM-DD */
    from: string;
    to: string;
}
export interface GlanceGrid {
    columns: StrengthColumn[];
    rows: StrengthRow[];
    totals: { counts: Record<string, number>; total: number };
    /** How many actions are counted (a student can be behind more than one). */
    student_count: number;
    actions: GlanceAction[];
    from: string;
    to: string;
    notes: string[];
}

export function glanceParams(f: GlanceFilters): Record<string, string> {
    const p: Record<string, string> = { from: f.from, to: f.to };
    if (f.action.length) p.action = f.action.join(",");
    if (f.columns !== "class") p.columns = f.columns;
    if (f.campus_id.length) p.campus_id = f.campus_id.join(",");
    if (f.class_id.length) p.class_id = f.class_id.join(",");
    if (f.section_id.length) p.section_id = f.section_id.join(",");
    return p;
}

export const glanceService = {
    async grid(f: GlanceFilters): Promise<GlanceGrid> {
        const { data } = await api.get("/v1/student-reports/glance", { params: glanceParams(f) });
        const g = data.data as Omit<GlanceGrid, "rows"> & { rows: Array<{ key: string; label: string; counts: Record<string, number>; total: number }> };
        // In the Strength row shape, so the same table draws it.
        return {
            ...g,
            rows: g.rows.map((r) => ({ ...r, level: "day" as const, campus_id: null, class_id: null, section_id: null, campus: "" })),
        };
    },
    async cellStudents(
        f: GlanceFilters,
        cell: { row?: string; column?: string },
    ): Promise<{ total: number; truncated: boolean; items: MovementCellStudent[] }> {
        const { data } = await api.get("/v1/student-reports/glance/students", {
            params: { ...glanceParams(f), ...(cell.row ? { row: cell.row } : {}), ...(cell.column ? { column: cell.column } : {}) },
        });
        return data.data;
    },
};

export const studentReportsService = {
    async strength(f: StrengthFilters): Promise<StrengthGrid> {
        const { data } = await api.get("/v1/student-reports/strength", { params: strengthParams(f) });
        return data.data;
    },

    async cellStudents(
        f: StrengthFilters,
        cell: { row?: string; column?: string },
    ): Promise<{ total: number; truncated: boolean; items: StrengthCellStudent[] }> {
        const { data } = await api.get("/v1/student-reports/strength/students", {
            params: { ...strengthParams(f), ...(cell.row ? { row: cell.row } : {}), ...(cell.column ? { column: cell.column } : {}) },
        });
        return data.data;
    },
};

// ─── TAFSD-754: Admissions Funnel ────────────────────────────────────────────

/** Campus × class × month of booking. Empty campus / class means all. */
export interface FunnelFilters {
    campus_id: number[];
    class_id: number[];
    /** Booked from / to, YYYY-MM-DD. */
    from: string;
    to: string;
}

export interface FunnelColumn {
    key: string;
    label: string;
    group?: string;
    subtotal?: boolean;
}

export interface FunnelRow {
    key: string;
    level: "campus" | "month";
    campus_id: number;
    campus: string;
    class_id: number | null;
    class_name: string | null;
    month: string | null;
    label: string;
    counts: Record<string, number>;
}

export interface FunnelGrid {
    columns: FunnelColumn[];
    rows: FunnelRow[];
    totals: Record<string, number>;
    application_count: number;
    skip_count: number;
    from: string;
    to: string;
}

export function funnelParams(f: FunnelFilters): Record<string, string> {
    const p: Record<string, string> = { from: f.from, to: f.to };
    if (f.campus_id.length) p.campus_id = f.campus_id.join(",");
    if (f.class_id.length) p.class_id = f.class_id.join(",");
    return p;
}

export const funnelService = {
    async grid(f: FunnelFilters): Promise<FunnelGrid> {
        const { data } = await api.get("/v1/student-reports/funnel", { params: funnelParams(f) });
        return data.data;
    },
};
