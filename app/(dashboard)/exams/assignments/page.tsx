"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { examErrMsg } from "@/lib/exam-runs.service";
import { SubjectStaffButton } from "@/components/exams/SubjectStaffButton";
import { ExamStaffButton } from "@/components/exams/ExamStaffButton";
import { Button, PageHeader, Panel, buttonCls, inputCls } from "@/components/ui";
import { useExamsAccess } from "@/hooks/use-exams-access";

type AssignmentRun = { id: number; year: string; className: string; name: string };

export default function AssignmentsPage() {
    const access = useExamsAccess();
    const [runs, setRuns] = useState<AssignmentRun[]>();
    const [query, setQuery] = useState("");
    const [error, setError] = useState("");
    const [revision, setRevision] = useState(0);
    const refresh = () => {
        setRuns(undefined);
        setError("");
        setRevision(n => n + 1);
    };

    useEffect(() => {
        if (!access.canManageAssignments) return;
        let live = true;
        api.get<{ data: AssignmentRun[] }>("/v1/exam-runs/staff/assignments")
            .then(response => {
                if (live) setRuns(response.data.data);
            })
            .catch(err => {
                if (live) setError(examErrMsg(err, "Could not load exams in your scope."));
            });
        return () => { live = false; };
    }, [access.canManageAssignments, revision]);

    if (!access.canManageAssignments) return null;
    const visible = runs?.filter(run =>
        [run.year, run.className, run.name].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    );
    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Academics"
                title="Assign staff"
                subtitle="Choose makers and checkers for exams in your scope. Each assignment covers the whole class across campuses and sections."
                actions={
                    <>
                        <SubjectStaffButton onSaved={refresh} />
                        {access.canOpen("/exams/marks") && <Link href="/exams/marks" className={buttonCls()}>{access.isSuperAdmin ? "Review marks" : "My marks"}</Link>}
                    </>
                }
            />
            <p className="max-w-3xl text-sm text-ink-2">
                {access.isSuperAdmin ? "Open Marks to review entries." : "Marks lists your own assignments."} Makers enter drafts.
                Checkers need separate permission to check and finalize marks.
                Managing assignments gives no access to entries or results.
            </p>
            {error ? (
                <p role="alert">{error} <Button onClick={refresh}>Try again</Button></p>
            ) : !visible ? (
                <p role="status">Loading exams…</p>
            ) : (
                <Panel>
                    <div className="p-4">
                        <input type="search" className={inputCls + " max-w-md"} aria-label="Find an exam"
                            placeholder="Search by class, exam or year" value={query} onChange={e => setQuery(e.target.value)} />
                    </div>
                    {!visible.length && (
                        <p role="status" className="p-4 text-sm text-ink-2">
                            {runs?.length ? "No exams match your search." : "There are no exams in your scope."}
                        </p>
                    )}
                    <ul className="divide-y divide-line">
                        {visible.map(run => (
                            <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                                <div>
                                    <p className="font-medium text-ink">{run.className} · {run.name}</p>
                                    <p className="text-sm text-ink-2">{run.year}</p>
                                </div>
                                <ExamStaffButton id={run.id} label={[run.className, run.name, run.year].join(" · ")} onSaved={refresh} />
                            </li>
                        ))}
                    </ul>
                </Panel>
            )}
        </div>
    );
}
