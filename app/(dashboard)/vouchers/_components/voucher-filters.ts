// The Vouchers page's filters (CLAUDE.md Rule 1): every filter is an array,
// empty means all, and the whole set round-trips through the URL as
// comma-joined params so a filtered view can be shared and reloaded.
import { serializeIds } from "@/components/filters/filter-params";
import type { VoucherFilters } from "@/store/slices/vouchersSlice";

export type ClassScope = "current" | "as_issued";
export type FeeDateShape = "single" | "multiple";

export interface VoucherPageFilters {
    statuses: string[];
    campusIds: number[];
    classIds: number[];
    sectionIds: number[];
    /**
     * Campus/class/section exist twice: frozen on the voucher at generation
     * time, and live on the student. "current" answers "show me this year's SR3
     * vouchers" (and matches how bulk generation picks students); "as_issued"
     * answers "who was billed under SR3 at the time".
     */
    classScope: ClassScope;
    studentStatuses: string[];
    graduatedFromClassIds: number[];
    graduatedYears: string[];
    dateFrom: string;
    dateTo: string;
    /** "single": vouchers on one fee date; "multiple": several. Both or neither: all. */
    feeDateShapes: FeeDateShape[];
    /** The student picked in the search. */
    cc: number | null;
}

export const EMPTY_FILTERS: VoucherPageFilters = {
    statuses: [],
    campusIds: [],
    classIds: [],
    sectionIds: [],
    classScope: "current",
    studentStatuses: [],
    graduatedFromClassIds: [],
    graduatedYears: [],
    dateFrom: "",
    dateTo: "",
    feeDateShapes: [],
    cc: null,
};

export const VOUCHER_STATUSES: Array<{ id: string; label: string }> = [
    { id: "UNPAID", label: "Unpaid" },
    { id: "PARTIALLY_PAID", label: "Partially paid" },
    { id: "PAID", label: "Paid" },
    { id: "OVERDUE", label: "Overdue" },
    { id: "VOID", label: "Void" },
    { id: "EXPIRED", label: "Expired" },
    { id: "WAIVED", label: "Waived" },
];

// The student's own status, not the voucher's. A LEFT or EXPELLED student keeps
// the class_id they held on the way out, so a class filter alone still returns
// them — this is what separates them from the students actually sitting there.
export const STUDENT_STATUSES: Array<{ id: string; label: string }> = [
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft admission" },
    { id: "QUICK_ADMISSION", label: "Quick admission" },
    { id: "LEFT", label: "Left" },
    { id: "EXPELLED", label: "Expelled" },
    { id: "GRADUATED", label: "Graduated" },
];

export const FEE_DATE_SHAPES: Array<{ id: FeeDateShape; label: string }> = [
    { id: "single", label: "Single fee date" },
    { id: "multiple", label: "Multiple fee dates" },
];

/** Newest-first "YYYY-YYYY" labels; the actual Apr-Mar vs Aug-Jul window for a
 *  given year is resolved server-side per graduated_from_class's term system. */
export function generateGraduationYears(): string[] {
    const y = new Date().getFullYear();
    return Array.from({ length: 10 }, (_, i) => `${y - 8 + i}-${y - 7 + i}`).reverse();
}

// ─── URL ─────────────────────────────────────────────────────────────────────

/** Every query param this page owns. Anything else in the URL is left alone. */
export const URL_KEYS = [
    "status",
    "campus_id",
    "class_id",
    "section_id",
    "class_scope",
    "student_status",
    "graduated_from_class_id",
    "graduated_year_range",
    "date_from",
    "date_to",
    "fee_dates",
    "cc",
] as const;

type Params = { get(name: string): string | null };

const list = (v: string | null) =>
    (v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
const ids = (v: string | null) => [...new Set(list(v).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
const oneOf = <T extends string>(v: string | null, allowed: readonly T[]) => [...new Set(list(v).filter((s): s is T => (allowed as readonly string[]).includes(s)))];
const isoDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export function filtersFromParams(p: Params): VoucherPageFilters {
    const cc = Number(p.get("cc"));
    return {
        statuses: oneOf(p.get("status"), VOUCHER_STATUSES.map((s) => s.id)),
        campusIds: ids(p.get("campus_id")),
        classIds: ids(p.get("class_id")),
        sectionIds: ids(p.get("section_id")),
        classScope: p.get("class_scope") === "as_issued" ? "as_issued" : "current",
        studentStatuses: oneOf(p.get("student_status"), STUDENT_STATUSES.map((s) => s.id)),
        graduatedFromClassIds: ids(p.get("graduated_from_class_id")),
        graduatedYears: [...new Set(list(p.get("graduated_year_range")).filter((y) => /^\d{4}-\d{4}$/.test(y)))],
        dateFrom: isoDate(p.get("date_from")),
        dateTo: isoDate(p.get("date_to")),
        feeDateShapes: oneOf(p.get("fee_dates"), FEE_DATE_SHAPES.map((s) => s.id)),
        cc: Number.isInteger(cc) && cc > 0 ? cc : null,
    };
}

/** The page's query string for `f`, keeping any params it does not own. Commas stay readable. */
export function queryFor(current: string, f: VoucherPageFilters): string {
    const params = new URLSearchParams(current);
    URL_KEYS.forEach((k) => params.delete(k));
    const put = (k: (typeof URL_KEYS)[number], v: string | undefined) => {
        if (v) params.set(k, v);
    };
    put("status", serializeIds(f.statuses));
    put("campus_id", serializeIds(f.campusIds));
    put("class_id", serializeIds(f.classIds));
    put("section_id", serializeIds(f.sectionIds));
    put("class_scope", f.classScope === "as_issued" ? "as_issued" : undefined);
    put("student_status", serializeIds(f.studentStatuses));
    put("graduated_from_class_id", serializeIds(f.graduatedFromClassIds));
    put("graduated_year_range", serializeIds(f.graduatedYears));
    put("date_from", f.dateFrom || undefined);
    put("date_to", f.dateTo || undefined);
    put("fee_dates", serializeIds(f.feeDateShapes));
    put("cc", f.cc ? String(f.cc) : undefined);
    return params.toString().replace(/%2C/gi, ",");
}

// ─── API ─────────────────────────────────────────────────────────────────────

/** What GET /v1/vouchers is sent for `f` (page and limit are added by the caller). */
export function toVoucherFilters(f: VoucherPageFilters): VoucherFilters {
    const out: VoucherFilters = {};
    if (f.campusIds.length > 0) out.campus_id = f.campusIds.join(",");
    if (f.classIds.length > 0) out.class_id = f.classIds.join(",");
    if (f.sectionIds.length > 0) out.section_id = f.sectionIds.join(",");
    if (f.classScope === "as_issued" && (f.campusIds.length || f.classIds.length || f.sectionIds.length)) {
        out.class_scope = "as_issued";
    }
    if (f.studentStatuses.length > 0) out.student_status = f.studentStatuses.join(",");
    if (f.graduatedFromClassIds.length > 0) out.graduated_from_class_id = f.graduatedFromClassIds.join(",");
    // The API takes several years comma-joined (buildGraduationFilterWhere).
    if (f.graduatedYears.length > 0) out.graduated_year_range = f.graduatedYears.join(",");
    if (f.statuses.length > 0) out.status = f.statuses.join(",");
    if (f.dateFrom) out.date_from = f.dateFrom;
    if (f.dateTo) out.date_to = f.dateTo;
    if (f.cc) out.cc = f.cc;
    // Single and multiple fee dates are opposites: both picked means all.
    if (f.feeDateShapes.length === 1) {
        if (f.feeDateShapes[0] === "single") out.single_fee_date = true;
        else out.multiple_fee_heads = true;
    }
    return out;
}

/** Filter groups that are set: the All filters badge and "Clear n". The student search and class scope do not count. */
export function setGroupCount(f: VoucherPageFilters): number {
    return [
        f.statuses.length,
        f.campusIds.length,
        f.classIds.length,
        f.sectionIds.length,
        f.studentStatuses.length,
        f.graduatedFromClassIds.length,
        f.graduatedYears.length,
        f.dateFrom || f.dateTo ? 1 : 0,
        f.feeDateShapes.length,
    ].filter(Boolean).length;
}
