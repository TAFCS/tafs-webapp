"use client";

import { usePathname } from "next/navigation";
import { useExamsAccess } from "@/hooks/use-exams-access";

export function ExamAccessGate({ children }: { children: React.ReactNode }) {
    const path = usePathname();
    const access = useExamsAccess();
    if (!access.canOpen(path)) {
        return (
            <p role="alert" className="text-sm text-ink-2">
                You do not have access to this exam page.
            </p>
        );
    }
    return children;
}
