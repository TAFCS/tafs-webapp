import type { Metadata } from "next";
import { Suspense } from "react";
import { ModulePage } from "../../_erp/pages/home";

export const metadata: Metadata = { title: "Modules" };

export default function Page() {
    return (
        <Suspense>
            <ModulePage />
        </Suspense>
    );
}
