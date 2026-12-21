import { STUDENT_FILTER_SCHEMA, STUDENT_STATUS_IDS, type Schema, type ValuesOf } from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";
import { DEFAULTER_EXPORT_COLUMNS } from "./export-columns-dialog";

export const VIEWS = [
  { id: "students", label: "Students" },
  { id: "by_class", label: "By class" },
  { id: "by_campus", label: "By campus" },
  { id: "aging", label: "Aging" },
] as const;
export type View = (typeof VIEWS)[number]["id"];

export const SORTS = [
  { id: "months_behind", label: "Months behind" },
  { id: "arrears_outstanding", label: "Arrears" },
  { id: "oldest_arrear", label: "Oldest arrear" },
  { id: "arrear_head_count", label: "Arrear heads" },
  { id: "student_name", label: "Name" },
  { id: "months_unpaid_total", label: "Months unpaid" },
  { id: "last_billed", label: "Last billed" },
] as const;

export const SEVERITY_IDS = ["EXPIRING", "WATCH", "DEFAULTER", "SEVERE", "CRITICAL"] as const;

/**
 * TAFSD-674: everything the Defaulters tab can be set to, as URL params.
 * Student status defaults to Enrolled; clearing it (`student_status=all`)
 * gives every status, which a server-side default could not express.
 */
export const DEFAULTERS_SCHEMA = {
  ...STUDENT_FILTER_SCHEMA,
  student_status: { kind: "list", allowed: STUDENT_STATUS_IDS, default: ["ENROLLED"] },
  // TAFSD-675: the day the list is shown for (empty = today, live) and an
  // optional second day to compare it with.
  day: { kind: "text" },
  // Which saved list of that day (an id); empty = the latest, or live for today.
  snap: { kind: "text" },
  compare: { kind: "text" },
  compare_snap: { kind: "text" },
  // Fees dated before this day count (the live list's cutoff). Empty = today.
  as_of: { kind: "text" },
  min: { kind: "text", default: "1" },
  max: { kind: "text" },
  severity: { kind: "list", allowed: SEVERITY_IDS },
  arrear_month: { kind: "text" },
  // TAFSD-764: "YYYY-MM" fee months of the latest voucher, several at once.
  last_billed: { kind: "list" },
  cc: { kind: "text" },
  view: { kind: "text", default: "students", allowed: VIEWS.map((v) => v.id) },
  sort: { kind: "text", default: "months_behind", allowed: SORTS.map((s) => s.id) },
  strip: { kind: "text", default: "12" },
  // Export options (Students view).
  breakdown: { kind: "flag" },
  group: { kind: "text", default: "none", allowed: ["none", "class", "section", "family", "last_billed"] },
  cols: { kind: "list", allowed: DEFAULTER_EXPORT_COLUMNS.map((c) => c.key) },
  months_back: { kind: "text" },
  paper: { kind: "text", default: "A4", allowed: ["A4", "A3"] },
} as const satisfies Schema;

export type DefaultersValues = ValuesOf<typeof DEFAULTERS_SCHEMA>;

const GEJ = 1;
const AS = 20;
const A2 = 21;
const SECONDARY = [15, 16, 17, 18, 19]; // VI–X
const VIII = 17;

const sheet = (id: string, name: string, note: string, values: Partial<DefaultersValues>): QuickReport<DefaultersValues> => ({
  id,
  name,
  note,
  group: "Defaulters sheets (Excel)",
  opens: "columns",
  values: () => values,
});

/**
 * One per Defaulters-Excel-Samples 01–10: the Students view, as of today, the
 * last 12 months as columns. The sheet's heading (school name, classes,
 * "3+ MONTHS", "LEFT & EXPELLED") comes from these filters on the server.
 */
export const DEFAULTERS_QUICK_REPORTS: QuickReport<DefaultersValues>[] = [
  sheet("d-gej", "Full sheet — Gulistan-e-Johar, all classes", "Every enrolled defaulter at one campus, every column.", { campus: [GEJ] }),
  sheet("d-secondary", "Secondary only (VI–X)", "Heading reads …FOR SECONDARY STUDIES.", { campus: [GEJ], class: SECONDARY }),
  sheet("d-alevel", "A Level only (AS, A2)", "Heading reads …FOR A LEVEL STUDIES.", { campus: [GEJ], class: [AS, A2] }),
  sheet("d-mixed", "Mixed classes (VIII + AS)", "The classes are listed under the school name.", { campus: [GEJ], class: [VIII, AS] }),
  sheet("d-heads", "Fee-head breakdown inside each month", "Each month cell lists every head owed with its amount.", { campus: [GEJ], class: [AS, A2], breakdown: true }),
  sheet("d-short", "Chosen columns — G.R. #, Name, Level, Amount", "A short list for calling parents.", { campus: [GEJ], cols: ["sno", "gr", "level", "name", "amount"] }),
  sheet("d-months", "Chosen columns — months only, totals per month", "Month columns with a total under each.", { campus: [GEJ], cols: ["sno", "gr", "name", "months"] }),
  sheet("d-3plus", "Three or more months behind", "Only students 3+ months behind.", { campus: [GEJ], min: "3" }),
  sheet("d-former", "Former students — Left and Expelled", "Recovery list of students who left or were expelled.", { campus: [GEJ], student_status: ["LEFT", "EXPELLED"] }),
  sheet("d-all", "All campuses, every student status", "A sheet per campus, every status.", { student_status: [] }),
];
