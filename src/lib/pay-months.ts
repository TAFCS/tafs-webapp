// A month's salary runs from the 26th of the month before to the 25th
// (tafs-backend payroll-adjustments.service.ts `cycleStartOf`). TAFSD-821.
// Dates are YYYY-MM-DD calendar days; no time zone is involved.

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export const fmtDate = (value: string) =>
    day(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** First day of the salary month `date` falls in. */
export function payMonthStart(date: string): string {
    const d = day(date);
    return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (d.getUTCDate() >= 26 ? 0 : 1), 26)));
}

/** "January 2027" for any date from 26 Dec 2026 to 25 Jan 2027. */
export function payMonthName(date: string): string {
    const d = day(payMonthStart(date));
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
    });
}

/** Start days of the next `count` salary months, all after `today`. */
export function upcomingPayMonths(today: string, count = 12): string[] {
    const first = day(payMonthStart(today));
    return Array.from({ length: count }, (_, i) =>
        iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i + 1, 26))),
    );
}

/** What a start date means, in one line. */
export function startNote(date: string, today: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose a start date.";
    if (date <= today) return "Starts now. The salary changes as soon as you confirm.";
    const month = payMonthName(date);
    if (date === payMonthStart(date)) return `The full ${month} salary is at the new amount. Nothing changes before then.`;
    return `Starts part way through ${month}, so that month is split by days. Nothing changes before then.`;
}
