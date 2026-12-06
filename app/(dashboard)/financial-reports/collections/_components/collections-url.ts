import { STUDENT_FILTER_SCHEMA, monthRange, type Schema, type ValuesOf } from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";

export const BUCKETS = [
  { id: "CURRENT", label: "Current month", hint: "Fees for the voucher's own month, no arrears" },
  { id: "DEFAULTERS", label: "Defaulters (arrears)", hint: "Old dues carried onto the voucher, and arrear surcharges" },
  { id: "ADVANCE", label: "Advance", hint: "Fees for a month after the month the money came in" },
] as const;
export type Bucket = (typeof BUCKETS)[number]["id"];

/** The Summary table's rows. */
export const SUMMARY_BY = [
  { id: "day", label: "Day" },
  { id: "campus", label: "Campus" },
  { id: "class", label: "Class" },
  { id: "payment_method", label: "Payment method" },
] as const;
export type SummaryBy = (typeof SUMMARY_BY)[number]["id"];

/**
 * The payments list's groups, as on the other reports: a heading per group,
 * its payments, a subtotal. "money" lists each payment under what it paid for,
 * one line per part.
 */
export const GROUP_BY = [
  { id: "money", label: "Money for" },
  { id: "class", label: "Class" },
  { id: "section", label: "Section" },
  { id: "family", label: "Family" },
  { id: "none", label: "None" },
] as const;
export type GroupBy = (typeof GROUP_BY)[number]["id"];

/**
 * TAFSD-674: everything the Collections tab can be set to. The keys are the
 * ones TAFSD-640 already put in the URL; `status` is still read for student
 * status so old links keep working.
 */
export const COLLECTIONS_SCHEMA = {
  ...STUDENT_FILTER_SCHEMA,
  student_status: { ...STUDENT_FILTER_SCHEMA.student_status, alias: "status" },
  // Money received between. Empty = today.
  from: { kind: "text" },
  to: { kind: "text" },
  money: { kind: "list", allowed: BUCKETS.map((b) => b.id) },
  method: { kind: "list" },
  bank: { kind: "list" },
  student: { kind: "ids" },
  summary: { kind: "text", default: "day", allowed: SUMMARY_BY.map((g) => g.id) },
  group: { kind: "text", default: "money", allowed: GROUP_BY.map((g) => g.id) },
  sheet: { kind: "text", default: "payments", allowed: ["payments", "summary"] },
} as const satisfies Schema;

export type CollectionsValues = ValuesOf<typeof COLLECTIONS_SCHEMA>;

export const COLLECTIONS_QUICK_REPORTS: QuickReport<CollectionsValues>[] = [
  {
    id: "today",
    name: "Today",
    note: "Everything received today, split by what it paid for.",
    values: () => ({}),
  },
  {
    id: "this-month",
    name: "This month",
    note: "From the 1st to today, a row per day.",
    values: (today) => ({ from: monthRange(today).from }),
  },
  {
    id: "bank-cheque",
    name: "Bank transfers and cheques only",
    note: "This month, by payment method — for matching the bank statement.",
    values: (today) => ({
      from: monthRange(today).from,
      method: ["bank_transfer", "cheque", "pay_order"],
      summary: "payment_method",
      group: "none",
    }),
  },
];
