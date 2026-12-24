"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAppSelector } from "@/store/hooks";
import { useStudentDocumentsAccess } from "@/hooks/use-student-documents-access";
import { studentReportTabs } from "@/lib/student-report-tabs";
import { PageHeader } from "@/components/ui";
import { StudentNav } from "../student-nav";

const descriptions = {
    exams: "Choose a schedule to see who received an exam document and why other students were skipped.",
    attendance: "Review daily clock-ins, clock-outs and the class register.",
    cycle: "Compare attendance across a date range by student or in the punch matrix.",
    "check-ins": "Review check-ins from students who left, graduated or were expelled. Attendance and parent alerts still apply.",
    missing: "See which students still need to submit required documents.",
    activity: "Review documents filed, replaced, restored or archived across your campuses.",
};

const Exams = dynamic(() => import("../ExamReports"));
const Daily = dynamic(() =>
    import("../../hr/student-attendance-dashboard/_components/StudentAttendanceBoard").then((m) => m.StudentAttendanceBoard),
);
const Cycle = dynamic(() =>
    import("../../hr/student-attendance-dashboard/_components/StudentAttendanceCycleWidget").then(
        (m) => m.StudentAttendanceCycleWidget,
    ),
);
const CheckIns = dynamic(() => import("../../attendance/non-enrolled-check-ins/CheckIns").then((m) => m.CheckIns));
const Missing = dynamic(() => import("../../identity/documents/MissingTab").then((m) => m.MissingTab));
const Activity = dynamic(() => import("../../identity/documents/ActivityTab").then((m) => m.ActivityTab));

function Section() {
    const { section } = useParams<{ section: string }>();
    const user = useAppSelector((s) => s.auth.user);
    const allowed = studentReportTabs(user).find((t) => t.tile !== "student.directory" && t.id === section);
    const access = useStudentDocumentsAccess();
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const setParams = (patch: Record<string, string | null>) => {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
        }
        router.replace(next.size ? pathname + "?" + next : pathname, { scroll: false });
    };
    const openStudent = (cc: number) => router.push(`/identity/documents?tab=students&cc=${cc}&from=${section}`);
    return (
        <div className="min-w-0 space-y-5">
            <PageHeader
                eyebrow="Student & Profiling"
                title="Student reports"
                subtitle={allowed && allowed.id in descriptions ? descriptions[allowed.id as keyof typeof descriptions] : undefined}
            />
            <StudentNav active={section} />
            {!allowed && <p className="text-sm text-ink-2">This report is unavailable. Choose another report above.</p>}
            {allowed?.id === "exams" && <Exams />}
            {allowed?.id === "attendance" && <Daily showHeader={false} readOnly params={params} />}
            {allowed?.id === "cycle" && <Cycle />}
            {allowed?.id === "check-ins" && <CheckIns embedded />}
            {allowed?.id === "missing" && access.canView && (
                <Missing params={params} setParams={setParams} onOpenStudent={openStudent} canExport={access.can("export")} />
            )}
            {allowed?.id === "activity" && access.canView && <Activity params={params} setParams={setParams} onOpenStudent={openStudent} canExport={access.can("export")} />}
        </div>
    );
}

export default function OtherStudentReport() {
    return (
        <Suspense>
            <Section />
        </Suspense>
    );
}
