"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAppSelector } from "@/store/hooks";
import { studentReportHref, studentReportTabs } from "@/lib/student-report-tabs";
import DirectoryReports from "../identity/students/reports/DirectoryReports";

export default function StudentReports() {
    const user = useAppSelector((s) => s.auth.user);
    const first = studentReportTabs(user)[0];
    const router = useRouter();
    useEffect(() => {
        if (first && first.tile !== "student.directory") router.replace(studentReportHref(first));
    }, [first, router]);
    return first?.tile === "student.directory" ? <DirectoryReports /> : null;
}
