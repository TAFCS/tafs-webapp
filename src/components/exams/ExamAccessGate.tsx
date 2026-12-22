"use client";

import { usePathname } from "next/navigation";
import { useExamsAccess } from "@/hooks/use-exams-access";

export function ExamAccessGate({ children }: { children: React.ReactNode }) {
    const path = usePathname();
    const access = useExamsAccess();
    if (!access.hasTile || (path === "/exams/import" && !access.can("runs.manage")) ||
        (path.includes("/results") && !access.can("results.view")) ||
        (path.endsWith("/marks") && !access.can("marks.check"))) {
        return <p role="alert" className="text-sm text-ink-2">You do not have access to this exam page.</p>;
    }
    return children;
}
