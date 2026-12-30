import type { StaffUser } from "@/store/slices/authSlice";

// A navigation tile composed of existing reports. Each tab keeps the owning
// tile's grants and its own API's scope and export checks.
export const STUDENT_REPORT_TABS = [
    { id: "strength", label: "Strength", tile: "student.directory" },
    { id: "categories", label: "Special categories", tile: "student.directory" },
    // TAFSD-891: At a glance is a view of Admissions & withdrawals (its button sits beside the exports), not a report of its own.
    { id: "movement", label: "Admissions & withdrawals", tile: "student.directory" },
    { id: "funnel", label: "Admissions funnel", tile: "student.directory" },
    { id: "attendance", label: "Daily attendance", tile: "attendance.student_attendance" },
    { id: "cycle", label: "Attendance by cycle", tile: "attendance.student_attendance_cycle" },
    { id: "check-ins", label: "Not enrolled check-ins", tile: "attendance.non_enrolled_check_ins" },
    { id: "missing", label: "Missing documents", tile: "student.documents" },
    { id: "activity", label: "Document activity", tile: "student.documents" },
    { id: "exams", label: "Exam documents", tile: "student.exam_documents" },
] as const;

export type StudentTab = (typeof STUDENT_REPORT_TABS)[number];
type Viewer = Pick<StaffUser, "role" | "permissions" | "effectiveTileIds" | "effectiveActions">;

export function studentReportTabs(user: Viewer | null | undefined) {
    if (!user) return [];
    return STUDENT_REPORT_TABS.filter(({ tile }) => {
        if (user.role === "SUPER_ADMIN") return true;
        if (!user.effectiveTileIds) {
            if (tile === "student.directory") return user.permissions.includes("students.directory.view");
            if (tile === "student.documents") return false;
            if (tile === "student.exam_documents") return user.permissions.includes("students.exam_documents.view");
            if (tile === "attendance.non_enrolled_check_ins")
                return user.permissions.includes("attendance.non_enrolled_check_ins.view");
            return user.permissions.some((p) => p === "attendance.student.rollcall.view" || p === "attendance.student.rollcall.mark");
        }
        if (!user.effectiveTileIds.includes(tile)) return false;
        // TAFSD-811: the directory's reports need the Student reports grant. Like useStudentAccess,
        // a session that predates sub-permissions (no directory view action) fails open; the API decides.
        if (tile === "student.directory") {
            const has = (action: string) =>
                !!user.effectiveActions?.some((a) => a === tile + "#" + action || a === tile + "#*");
            return !has("view") || has("reports.view");
        }
        // The document vault always requires an explicit view action, even on old sessions.
        return tile !== "student.documents" || !!user.effectiveActions?.some((a) => a === tile + "#view" || a === tile + "#*");
    });
}

export function studentReportHref(tab: StudentTab) {
    if (tab.tile !== "student.directory") return "/student-reports/" + tab.id;
    return tab.id === "strength" ? "/student-reports" : "/student-reports?report=" + tab.id;
}
