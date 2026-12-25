import {
  STUDENT_FILTER_SCHEMA,
  firstHalfOfMonth,
  monthRange,
  schoolYearSoFar,
  type Schema,
  type ValuesOf,
} from "@/lib/report-url-params";
import type { QuickReport } from "../../_components/quick-reports";
import { DEFAULTER_CRITERIA_SCHEMA } from "../../_components/defaulter-criteria";

/** TAFSD-674: everything the Deposits tab can be set to, as URL params. */
export const DEPOSITS_SCHEMA = {
  ...STUDENT_FILTER_SCHEMA,
  // Money received between (deposit_date). Empty = this month.
  from: { kind: "text" },
  to: { kind: "text" },
  method: { kind: "list" },
  bank: { kind: "list" },
  // TAFSD-813: picked students (C.C. #s), as on Collections.
  student: { kind: "ids" },
  // TAFSD-813: the Defaulters filters: who is behind, and by how much.
  ...DEFAULTER_CRITERIA_SCHEMA,
  // TAFSD-853: a day to compare the totals with, and the order of the rows on the page.
  compare: { kind: "text" },
  sort: { kind: "text" },
  // Consolidated Recoveries dialog.
  rc_month: { kind: "text", default: "fee", allowed: ["fee", "deposit"] },
  rc_breakdown: { kind: "flag" },
  rc_group: { kind: "text", default: "class", allowed: ["none", "class", "section", "family"] },
  rc_format: { kind: "text", default: "xlsx", allowed: ["xlsx", "pdf", "csv"] },
  paper: { kind: "text", default: "A4", allowed: ["A4", "A3"] },
} as const satisfies Schema;

export type DepositsValues = ValuesOf<typeof DEPOSITS_SCHEMA>;

const GEJ = 1;
const KNF = 2;
const O_I = 12;
const IX = 18;
const X = 19;

/** 1st of this month to today — the span the samples were run over. */
const monthToDate = (today: string) => ({ from: monthRange(today).from, to: today });

const rc = (
  id: string,
  name: string,
  note: string,
  values: Partial<DepositsValues>,
  dates: (today: string) => { from: string; to: string } = monthToDate,
): QuickReport<DepositsValues> => ({
  id,
  name,
  note,
  group: "Consolidated Recoveries",
  opens: "recoveries",
  // Every sample is an A3 PDF grouped by class, by fee month.
  values: (today) => ({ ...dates(today), rc_format: "pdf", paper: "A3", ...values }),
});

/** One per Consolidated-Recoveries-Samples 01–10. Dates are relative to today. */
export const DEPOSITS_QUICK_REPORTS: QuickReport<DepositsValues>[] = [
  rc("rc-gej-fee", "Gulistan-e-Johar — fee month paid for", "Money under the month each fee was billed for: which arrears were recovered.", { campus: [GEJ] }),
  rc("rc-gej-received", "Gulistan-e-Johar — month received", "The same money, under the month it came in.", { campus: [GEJ], rc_month: "deposit" }),
  rc("rc-oi-heads", "Fee-head breakdown — O-I", "A column per fee head under each month, by section.", { campus: [GEJ], class: [O_I], rc_group: "section", rc_breakdown: true, rc_month: "deposit" }),
  rc("rc-knf-family", "Grouped by family — Kaneez Fatima", "Siblings together; follows family credit.", { campus: [KNF], rc_group: "family" }),
  rc("rc-ix", "One class — IX", "What a class teacher prints, by section.", { campus: [GEJ], class: [IX], rc_group: "section" }),
  rc("rc-x-term", "Whole term so far — X", "Every payment since 1 August, side by side by fee month.", { campus: [GEJ], class: [X], rc_group: "section" }, schoolYearSoFar),
  rc("rc-bank", "Bank transfers and cheques only", "Match line by line against the bank statement.", { method: ["bank_transfer", "cheque", "pay_order"] }),
  rc("rc-all", "All campuses, every class", "This month's recoveries, each campus on its own pages.", {}),
  rc("rc-half-received", "1st–15th of this month — month received", "What came in during the first half of the month.", { rc_month: "deposit" }, firstHalfOfMonth),
  rc("rc-half-fee", "1st–15th of this month — fee month paid for", "The same two weeks, by the month the fee was billed for.", {}, firstHalfOfMonth),
];
