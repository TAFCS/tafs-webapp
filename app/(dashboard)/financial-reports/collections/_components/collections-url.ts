import { STUDENT_FILTER_SCHEMA, monthRange, type Schema, type ValuesOf } from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";
import { DEFAULTER_CRITERIA_SCHEMA } from "../../_components/defaulter-criteria";

/**
 * TAFSD-710: the group each payment is listed under, one per payment: arrears
 * make it a defaulter even if it also paid ahead.
 */
export const BUCKETS = [
  { id: "CURRENT", label: "Current month", hint: "paid only the voucher's own month" },
  { id: "DEFAULTERS", label: "Defaulters (arrears)", hint: "paid old dues carried onto the voucher" },
  { id: "ADVANCE", label: "Advance", hint: "no arrears, paid months ahead" },
] as const;
export type Bucket = (typeof BUCKETS)[number]["id"];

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
  // TAFSD-813: the Defaulters filters: who is behind, and by how much.
  ...DEFAULTER_CRITERIA_SCHEMA,
  // TAFSD-853: a day to compare the totals with, and the order of the rows on the page.
  compare: { kind: "text" },
  sort: { kind: "text" },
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
    }),
  },
];
