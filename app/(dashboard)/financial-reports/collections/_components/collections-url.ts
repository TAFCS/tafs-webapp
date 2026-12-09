import { STUDENT_FILTER_SCHEMA, monthRange, type Schema, type ValuesOf } from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";

export const BUCKETS = [
  { id: "CURRENT", label: "Current month", hint: "Fees for the voucher's own month, no arrears" },
  { id: "DEFAULTERS", label: "Defaulters (arrears)", hint: "Old dues carried onto the voucher, and arrear surcharges" },
  { id: "ADVANCE", label: "Advance", hint: "Fees for a month after the month the money came in" },
] as const;
export type Bucket = (typeof BUCKETS)[number]["id"];

/**
 * How the payments list is grouped: under what each rupee paid for (a payment
 * that paid for more than one thing is under each, with that part), or under
 * its payment method (every payment once, with its full split).
 */
export const GROUP_BY = [
  { id: "money", label: "What it paid for" },
  { id: "payment_method", label: "Payment method" },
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
  group: { kind: "text", default: "money", allowed: GROUP_BY.map((g) => g.id) },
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
    note: "From the 1st of the month to today.",
    values: (today) => ({ from: monthRange(today).from }),
  },
  {
    id: "bank-cheque",
    name: "Bank transfers and cheques only",
    note: "This month, bank transfers, cheques and pay orders only — for matching the bank statement.",
    values: (today) => ({
      from: monthRange(today).from,
      method: ["bank_transfer", "cheque", "pay_order"],
      group: "payment_method",
    }),
  },
];
