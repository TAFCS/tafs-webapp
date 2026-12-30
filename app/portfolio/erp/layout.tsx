import type { Metadata } from "next";
import { Suspense } from "react";
import { ErpShell } from "../_erp/shell";

export const metadata: Metadata = { title: "Mini ERP" };

// The full-screen mini ERP: the real shell and six of its pages, on fixtures.
export default function ErpLayout({ children }: { children: React.ReactNode }) {
    return (
        <Suspense>
            <ErpShell mode="full">{children}</ErpShell>
        </Suspense>
    );
}
