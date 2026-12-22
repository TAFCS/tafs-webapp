"use client";

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { CheckIns } from "./CheckIns";

export default function NonEnrolledCheckInsPage() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center py-24 text-zinc-400">
                    <Loader2 className="h-6 w-6 animate-spin" />
                </div>
            }
        >
            <CheckIns />
        </Suspense>
    );
}
