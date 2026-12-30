"use client";

import { useState } from "react";
import { Loader2, Printer } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { schoolHeadingForClass } from "@/components/student-profile/school-heading";
import { loadSchoolFont } from "@/lib/school-font";
import { openPdfInTab, pdfFilename, reservePdfTab } from "@/lib/open-pdf";
import { feeSummaryLabels, getStudentFeeSummary } from "@/lib/fee-summary.service";
import type { StudentFeesLine, StudentFeesPrintData } from "./StudentFeesPDF";

/**
 * TAFSD-755: Print button for Studentwise Fees. The fee lines are the rows the
 * page is showing (same student, same academic year), passed in by the caller;
 * the header details come from the student record, like the Student Profile print.
 *
 * TAFSD-871: the fees / paid / due now figures are read from the server at the
 * moment of printing, for this student and year, so a print never carries
 * another student's or an earlier load's figures. If they can't be read, nothing
 * is printed: a statement without them could pass for nothing owed.
 */

type Maybe = string | null | undefined;

interface StudentRecord {
    cc: number;
    full_name?: Maybe;
    gr_number?: Maybe;
    status?: Maybe;
    academic_system?: Maybe;
    campus_name?: Maybe;
    class_id?: number | null;
    class_name?: Maybe;
    class_code?: Maybe;
    section_name?: Maybe;
    photograph_url?: Maybe;
    latest_photo_url?: Maybe;
    school_heading?: Maybe;
}

async function asDataUrl(url: string): Promise<string | null> {
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const blob = await res.blob();
        return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

export function StudentFeesPrintButton({
    cc,
    academicYear,
    lines,
    disabled,
    disabledReason,
    className,
}: {
    cc: number;
    academicYear: string;
    lines: () => StudentFeesLine[];
    disabled?: boolean;
    disabledReason?: string;
    className?: string;
}) {
    const { user } = useAuthState();
    const [busy, setBusy] = useState(false);

    const print = async () => {
        // Opened before the awaits so the browser doesn't block the new tab
        const win = reservePdfTab();
        setBusy(true);
        try {
            const [{ data: sRes }, summary, { pdf }, { StudentFeesPDF }] = await Promise.all([
                api.get(`/v1/staff-editing/students/${cc}`),
                getStudentFeeSummary(cc, academicYear),
                import("@react-pdf/renderer"),
                import("./StudentFeesPDF"),
            ]);
            const student = sRes?.data as StudentRecord | undefined;
            if (!student) throw new Error("Student not found");

            const photoUrl = student.latest_photo_url || student.photograph_url;
            const [logoUrl, photoDataUrl] = await Promise.all([
                asDataUrl("/logo.png"),
                photoUrl ? asDataUrl(`/api/photo-proxy?url=${encodeURIComponent(photoUrl)}`) : Promise.resolve(null),
            ]);

            const labels = feeSummaryLabels(summary);
            const data: StudentFeesPrintData = {
                schoolName: student.school_heading || schoolHeadingForClass({
                    class_id: student.class_id,
                    class_name: student.class_name,
                    class_code: student.class_code,
                    academic_system: student.academic_system,
                }),
                campusName: (student.campus_name ?? "").toUpperCase(),
                logoUrl,
                photoDataUrl,
                name: (student.full_name ?? "").toUpperCase(),
                cc: student.cc,
                gr: (student.gr_number ?? "").toUpperCase(),
                klass: [student.class_name, student.section_name].filter(Boolean).join(" / ").toUpperCase(),
                status: (student.status ?? "").replace(/_/g, " ").toUpperCase(),
                academicYear: academicYear.toUpperCase(),
                summary: {
                    chargedLabel: labels.charged,
                    paidLabel: labels.paid,
                    charged: summary.totalCharged,
                    paid: summary.totalPaid,
                    due: summary.outstandingBalance,
                    dueAsOf: labels.dueAsOf,
                    notes: [
                        ...(labels.unbilledNote ? [labels.unbilledNote] : []),
                        "Total fees for the year is after discounts, scholarship and waivers. The schedule below lists each fee before scholarship.",
                    ],
                },
                lines: lines(),
                printedAt: new Date().toLocaleString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Karachi",
                }).toUpperCase(),
                printedBy: user ? `${user.fullName || user.username} (${user.username})`.toUpperCase() : "STAFF",
            };

            await loadSchoolFont();
            const blob = await pdf(<StudentFeesPDF data={data} />).toBlob();
            // TAFSD-791: a real filename, so Save from the viewer isn't "unknown.pdf"
            openPdfInTab(blob, pdfFilename("Studentwise-Fees", student.gr_number || `CC-${student.cc}`, academicYear), win);
        } catch (err) {
            console.error("Studentwise fees print failed:", err);
            win?.close();
            toast.error("Could not build the fee print. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <button
            type="button"
            onClick={print}
            disabled={busy || disabled}
            title={disabled && disabledReason ? disabledReason : "Print this student's fee schedule on A4"}
            className={className ?? "inline-flex items-center gap-2 px-6 h-10 bg-canvas border border-line rounded-xl text-xs font-semibold text-ink-2 hover:bg-sunken transition-all disabled:opacity-50 disabled:cursor-not-allowed"}
        >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5 text-brand" />}
            {busy ? "Preparing…" : "Print A4"}
        </button>
    );
}
