"use client";

import { useAppSelector } from "@/store/hooks";
import { ReportNav } from "@/components/reports/report-nav";
import { studentReportHref, studentReportTabs } from "@/lib/student-report-tabs";

export function StudentNav({
    active,
    onSwitch,
    activeLinksBack,
}: {
    active: string;
    onSwitch?: (tab: "strength" | "categories") => void;
    /** TAFSD-891: At a glance is open, so the Admissions & withdrawals pill goes back to its summary. */
    activeLinksBack?: boolean;
}) {
    const user = useAppSelector((s) => s.auth.user);
    const tabs = studentReportTabs(user);
    return (
        <ReportNav
            label="Student reports"
            active={active}
            activeLinksBack={activeLinksBack}
            tabs={tabs.map((tab) => ({ ...tab, href: studentReportHref(tab) }))}
            onPick={
                onSwitch &&
                ((id) => {
                    if (id !== "strength" && id !== "categories") return false;
                    onSwitch(id);
                    return true;
                })
            }
        />
    );
}
