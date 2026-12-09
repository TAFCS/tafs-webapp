import { STUDENT_FILTER_SCHEMA, monthRange, type Schema, type ValuesOf } from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";

export const BUCKETS = [
  { id: "CURRENT", label: "Current month", hint: "Fees for the voucher's own month, no arrears" },
  { id: "DEFAULTERS", label: "Defaulters (arrears)", hint: "Old dues carried onto the voucher, and arrear surcharges" },
  { id: "ADVANCE", label: "Advance", hint: "Fees for a month after the month the money came in" },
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
