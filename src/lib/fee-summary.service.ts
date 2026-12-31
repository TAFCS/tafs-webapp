import api from "./api";

/**
 * TAFSD-871: a student's three fee figures, the same ones the parent app's
 * Fees tab shows (TAFSD-756, TAFSD-872), for Studentwise Fees and its A4 print.
 *
 * - Total fees for the year: the year's fees after discounts, scholarship and
 *   waivers, before payments (`totalCharged`).
 * - Paid this year: cash paid against that year's fees (`totalPaid`).
 * - Due now: what is owed today on the vouchers sent to the family
 *   (`outstandingBalance`), across every year. Never `totalLeft`, which also
 *   counts months not billed yet.
 */
export interface StudentFeeSummary {
    /** The year the first two figures are for. */
    academicYear: string | null;
    /** The student's current academic year. */
    studentAcademicYear: string | null;
    totalCharged: number;
    totalPaid: number;
    /** Fees for the year still to pay, billed or not. Not "due now". */
    totalLeft: number;
    /** Due now: unpaid vouchers released to the family, all years. */
    outstandingBalance: number;
    overdueCount: number;
    /** Unpaid vouchers still held for release: owed, but not sent to the family yet. */
    heldBalance: number;
    heldCount: number;
    /** When the server worked the figures out (ISO). */
    asOf: string;
}

export async function getStudentFeeSummary(
    cc: number,
    academicYear: string,
    signal?: AbortSignal,
): Promise<StudentFeeSummary> {
    const { data } = await api.get(`/v1/fees/student/${cc}/summary`, {
        params: { academic_year: academicYear },
        signal,
    });
    return data.data;
}

/** Whole rupees with thousands separators, as the grid and the A4 print show money. */
export function formatPkr(amount: number): string {
    return `PKR ${Math.round(amount).toLocaleString("en-US")}`;
}

/** "29 Dec 2026", in Karachi time: the date Due now is true on. */
export function statementDate(iso: string): string {
    return new Date(iso).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Karachi",
    });
}

/**
 * The picked year is not the student's current one (a past or next year), so
 * the year figures and Due now cover different periods and must say so.
 */
export function isOtherYear(summary: StudentFeeSummary): boolean {
    return !!summary.academicYear && !!summary.studentAcademicYear && summary.academicYear !== summary.studentAcademicYear;
}

/** The labels Studentwise Fees and its A4 print share, so both read the same. */
export function feeSummaryLabels(summary: StudentFeeSummary) {
    const year = summary.academicYear ?? "";
    const other = isOtherYear(summary);
    const date = statementDate(summary.asOf);
    return {
        charged: other ? `Total fees for ${year}` : "Total fees for the year",
        paid: other ? `Paid in ${year}` : "Paid this year",
        due: "Due now",
        year,
        dueAsOf: other ? `Whole account, as of ${date}` : `As of ${date}`,
        /** One plain line on what Due now leaves out, or null when it leaves nothing out. */
        unbilledNote: summary.totalLeft > summary.outstandingBalance
            ? `Fees for later months may not be billed yet, so they are not in Due now. ${formatPkr(summary.totalLeft)} of ${year} fees is still to pay in all.`
            : null,
    };
}
