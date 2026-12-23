import type { PayrollRunLine } from "./hr.service";

export interface PaidDate {
  key: string;
  /** "12 Mar 2026" */
  date: string;
  /** Every payment before the one that clears the salary. */
  partly: boolean;
  /** What was paid on that date and how, when it was one of several payments. */
  amount: number | null;
  method: string | null;
}

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** "12 Mar 2026" for a moment, on the reader's own calendar. */
export function dayOf(at: string | Date): string {
  return new Date(at).toLocaleDateString("en-GB", DAY);
}

/**
 * TAFSD-830: the dates a salary was paid on, oldest first. Paid in one go, that
 * is one date. Paid in transactions, it is one per transaction: each reads
 * "partly paid" except the last, once nothing is owed any more.
 */
export function salaryPaidDates(line: Pick<PayrollRunLine, "disbursed_at" | "salary_payments">): PaidDate[] {
  if (!line.disbursed_at) return [];
  const parts = line.salary_payments;
  if (!parts?.payments?.length) {
    return [{ key: "paid", date: dayOf(line.disbursed_at), partly: !!parts?.partly_paid, amount: null, method: null }];
  }
  const last = parts.payments.length - 1;
  return parts.payments.map((p, i) => ({
    key: `p${p.id}`,
    // A plain calendar date: read as UTC so it never shifts a day.
    date: new Date(`${p.paid_on.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { ...DAY, timeZone: "UTC" }),
    partly: i < last || parts.partly_paid,
    amount: p.amount,
    method: p.method_label,
  }));
}
