"use client";

import { Suspense } from "react";
import { StudentAttendanceCycleWidget } from "../_components/StudentAttendanceCycleWidget";

export default function StudentAttendanceCyclePage() {
    return (
        <div className="space-y-6">
            <div className="flex items-center gap-3">
                <div>
                    <h1 className="text-lg font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
                        Student Attendance by Cycle
                    </h1>
                    <p className="text-[13px] text-zinc-400 font-medium leading-snug">
                        Student lines and punch matrix over a selected date range.
                    </p>
                </div>
            </div>
            <Suspense>
                <StudentAttendanceCycleWidget />
            </Suspense>
        </div>
    );
}
