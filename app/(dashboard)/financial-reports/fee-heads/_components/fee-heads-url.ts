import {
  STUDENT_FILTER_SCHEMA,
  schoolYearSoFar,
  monthRange,
  type Schema,
  type ValuesOf,
} from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";
import { DEFAULTER_CRITERIA_SCHEMA } from "../../_components/defaulter-criteria";

export const FEE_STATUSES = [
  { id: "NOT_ISSUED", label: "Not issued" },
  { id: "ISSUED", label: "Issued" },
  { id: "PARTIALLY_PAID", label: "Partially paid" },
  { id: "PAID", label: "Paid" },
  { id: "DISCOUNT", label: "Discount" },
  { id: "WAIVED", label: "Waived" },
] as const;

export const VIEW_OPTIONS = [
  { id: "heads", label: "Fee heads" },
  { id: "student", label: "By student" },
  { id: "fee_type", label: "By fee type" },
  { id: "period", label: "By period" },
  { id: "class", label: "By class" },
  { id: "fee_date", label: "By fee date" },
] as const;

export type ReportView = (typeof VIEW_OPTIONS)[number]["id"];

/** TAFSD-674: everything the Fee Heads tab can be set to, as URL params. */
export const FEE_HEADS_SCHEMA = {
  ...STUDENT_FILTER_SCHEMA,
  // Fee months (fee_date range). Empty = this month.
  from: { kind: "text" },
  to: { kind: "text" },
  fee_status: { kind: "list", allowed: FEE_STATUSES.map((s) => s.id) },
  // TAFSD-813: picked students (C.C. #s), as on Collections.
  student: { kind: "ids" },
  // TAFSD-813: the Defaulters filters: who is behind, and by how much.
  ...DEFAULTER_CRITERIA_SCHEMA,
  // TAFSD-853: a day to compare the totals with, and the order of the rows on the page.
  compare: { kind: "text" },
  sort: { kind: "text" },
  view: { kind: "text", default: "heads", allowed: VIEW_OPTIONS.map((v) => v.id) },
  // By student export options.
  breakdown: { kind: "flag" },
  split: { kind: "flag", default: true },
  group: { kind: "text", default: "none", allowed: ["none", "class", "section", "family"] },
  // Consolidated Fee Position dialog.
  fp_layout: { kind: "text", default: "detail", allowed: ["detail", "monthly", "summary"] },
  fp_group: { kind: "text", default: "class", allowed: ["none", "class", "section", "family"] },
  fp_unbilled: { kind: "flag" },
  fp_format: { kind: "text", default: "xlsx", allowed: ["xlsx", "pdf", "csv"] },
  paper: { kind: "text", default: "A4", allowed: ["A4", "A3"] },
} as const satisfies Schema;

export type FeeHeadsValues = ValuesOf<typeof FEE_HEADS_SCHEMA>;

const GEJ = 1;
const KNF = 2;
const NNZ = 3;
const IX = 18;
const X = 19;
const O_LEVELS = 4;

/** Fee dates 1 Aug to the end of this month — the span every sample covers. */
const termToMonthEnd = (today: string) => ({ from: schoolYearSoFar(today).from, to: monthRange(today).to });

const fp = (
  id: string,
  name: string,
  note: string,
  values: Partial<FeeHeadsValues>,
  dates: (today: string) => { from: string; to: string } = termToMonthEnd,
): QuickReport<FeeHeadsValues> => ({
  id,
  name,
  note,
  group: "Consolidated Fee Position",
  opens: "fee-position",
  values: (today) => ({ ...dates(today), ...values }),
});

const sheet = (id: string, name: string, note: string, values: Partial<FeeHeadsValues>): QuickReport<FeeHeadsValues> => ({
  id,
  name,
  note,
  group: "Fee heads sheets (Excel)",
  values: (today) => ({ ...termToMonthEnd(today), ...values }),
});

/**
 * One per approved sample: Consolidated-Fee-Position-Documents 01–18 (plus
 * Fee-Position-Samples A; B and C repeat 15 and 01) and fee-heads-*-SAMPLE.xlsx.
 * Dates are relative: fee months from 1 August to the end of this month.
 */
export const FEE_HEADS_QUICK_REPORTS: QuickReport<FeeHeadsValues>[] = [
  fp("fp-summary-pdf", "Summary by class — all campuses", "Campus rows, then a page per campus by class, with % recovered. PDF.", { fp_layout: "summary", fp_format: "pdf" }),
  fp("fp-summary-xlsx", "Summary by class — all campuses (Excel)", "The same summary, a sheet per campus.", { fp_layout: "summary", fp_format: "xlsx" }),
  fp("fp-summary-month", "Summary by class — this month only", "One fee month instead of the term.", { fp_layout: "summary", fp_format: "pdf" }, (t) => monthRange(t)),
  fp("fp-summary-leavers", "Summary — counting fees never billed to leavers", "The summary with unbilled fees of left, graduated and expelled students counted.", { fp_layout: "summary", fp_format: "pdf", fp_unbilled: true }),
  fp("fp-summary-csv", "Summary by class — CSV", "The summary as plain rows, for importing elsewhere.", { fp_layout: "summary", fp_format: "csv" }),
  fp("fp-detail-pdf", "Student detail — all campuses, by class", "Who owes what, with a subtotal per class. PDF.", { fp_layout: "detail", fp_group: "class", fp_format: "pdf" }),
  fp("fp-detail-xlsx", "Student detail — all campuses, by class (Excel)", "The same detail, a sheet per campus.", { fp_layout: "detail", fp_group: "class", fp_format: "xlsx" }),
  fp("fp-detail-csv", "Student detail — no grouping (CSV)", "One plain row per student.", { fp_layout: "detail", fp_group: "none", fp_format: "csv" }),
  fp("fp-detail-gej-class", "Student detail — Gulistan-e-Johar, by class", "One campus, subtotal per class. Excel.", { campus: [GEJ], fp_layout: "detail", fp_group: "class", fp_format: "xlsx" }),
  fp("fp-detail-gej-section", "Student detail — Gulistan-e-Johar, by section", "One campus, subtotal per section.", { campus: [GEJ], fp_layout: "detail", fp_group: "section", fp_format: "pdf" }),
  fp("fp-detail-knf-family", "Student detail — Kaneez Fatima, by family", "Siblings together, subtotal per family.", { campus: [KNF], fp_layout: "detail", fp_group: "family", fp_format: "pdf" }),
  fp("fp-detail-gej-ix", "Student detail — IX at Gulistan-e-Johar, by section", "One class, subtotal per section.", { campus: [GEJ], class: [IX], fp_layout: "detail", fp_group: "section", fp_format: "pdf" }),
  fp("fp-detail-olevels", "Student detail — O-Levels segment, by class", "O-I to O-III together.", { segment: [O_LEVELS], fp_layout: "detail", fp_group: "class", fp_format: "pdf" }),
  fp("fp-detail-leavers", "Student detail — students who left, graduated or were expelled", "What to write off or pursue; never-billed fees counted.", { student_status: ["LEFT", "GRADUATED", "EXPELLED"], fp_layout: "detail", fp_group: "class", fp_unbilled: true, fp_format: "pdf" }),
  fp("fp-detail-endowment", "Student detail — fee endowment students", "Only fee endowment students. Use All filters to select complementary students.", { endowment: ["yes"], fp_layout: "detail", fp_group: "class", fp_format: "pdf" }),
  fp("fp-monthly-gej-ix-x", "Month by month — Gulistan-e-Johar IX and X, by section", "Which month each student is behind on. A3.", { campus: [GEJ], class: [IX, X], fp_layout: "monthly", fp_group: "section", fp_format: "pdf", paper: "A3" }),
  fp("fp-monthly-nnz", "Month by month — North Nazimabad, by class", "The whole campus, month by month. A3.", { campus: [NNZ], fp_layout: "monthly", fp_group: "class", fp_format: "pdf", paper: "A3" }),
  fp("fp-monthly-xlsx", "Month by month — all campuses (Excel)", "A sheet per campus.", { fp_layout: "monthly", fp_group: "class", fp_format: "xlsx" }),
  fp("fp-monthly-csv", "Month by month — all campuses (CSV)", "One row per student.", { fp_layout: "monthly", fp_group: "none", fp_format: "csv" }),
  sheet("fh-heads", "Every fee head, by class", "Each fee head on its own row.", { view: "heads" }),
  sheet("fh-class", "Totals by class", "One row per class.", { view: "class" }),
  sheet("fh-fee-date", "Totals by fee date", "Each fee date's discount next to what was billed on it.", { view: "fee_date" }),
  sheet("fh-fee-type", "Totals by fee type", "One row per fee type.", { view: "fee_type" }),
  sheet("fh-student-class", "By student, grouped by class", "A row per student, a column per month.", { view: "student", group: "class", split: false }),
  sheet("fh-student-family", "By student with fee heads, grouped by family", "Each month broken down by fee head, siblings together.", { view: "student", group: "family", breakdown: true, split: false }),
];
