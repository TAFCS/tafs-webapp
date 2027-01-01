"use client";

import { JuniorTabulation } from "@/components/exams/JuniorTabulation";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonCls, inputCls, PageHeader, Panel } from "@/components/ui";
import { choices, ReportToolbar } from "@/components/reports/report-toolbar";
import { parseIds, parseList, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { examErrMsg, examRunsService, type AcademicRun } from "@/lib/exam-runs.service";
import { CheckerTabulation } from "./CheckerTabulation";
import { entryLinks } from "@/lib/subject-staff";
import { SubjectStaffButton } from "./SubjectStaffButton";
import { AssignmentList } from "./AssignmentList";
import { ExamStaffButton, SubjectTeams } from "./ExamStaffButton";

type Props = { mode: "marking" | "results" };
const assignments = [
    { id: "mine", label: "Assigned to me" },
    { id: "open", label: "No default checker" },
    { id: "other", label: "Other default checker" },
];

export function ExamWorklist(props: Props) {
    return (
        <Suspense>
            <RunList {...props} />
        </Suspense>
    );
}

function RunList(props: Props) {
    const access = useExamsAccess();
    const params = useSearchParams();
    if (props.mode === "marking" && access.canManageAssignments && !access.isSuperAdmin &&
        (!access.hasMarkingWork || params.get("staff") === "manage")) return <AssignmentList />;
    return <Worklist {...props} />;
}

function Worklist({ mode }: Props) {
    const access = useExamsAccess();
    const results = mode === "results";
    const admin = access.isSuperAdmin && !results;
    const params = useSearchParams();
    const [query, setQuery] = useState(() => params.get("q") ?? "");
    const [years, setYears] = useState(() => (params.get("year") ?? "").split(",").filter((s) => /^\d{4}-\d{4}$/.test(s)));
    const [classes, setClasses] = useState(() => parseIds(params.get("class")));
    const [assigned, setAssigned] = useState(() =>
        admin
            ? parseList(
                  params.get("staff"),
                  assignments.map((a) => a.id),
              )
            : [],
    );
    const [expanded, setExpanded] = useState<number>();
    const [runs, setRuns] = useState<AcademicRun[]>();
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    useUrlSync({ q: useDebounced(query.trim()), year: years, class: classes, staff: assigned });

    useEffect(() => {
        let live = true;
        examRunsService
            .worklist(mode)
            .then((data) => {
                if (live) setRuns(data);
            })
            .catch((err) => {
                if (live) setError(examErrMsg(err, "Could not load exams."));
            });
        return () => {
            live = false;
        };
    }, [mode, reload]);

    const refresh = () => {
        setError("");
        setRuns(undefined);
        setReload((n) => n + 1);
    };
    const options = new Map(runs?.map((r) => [r.classId, r.className]));
    const visible = runs?.filter(
        (r) =>
            (r.name + " " + r.className).toLowerCase().includes(query.trim().toLowerCase()) &&
            (!classes.length || classes.includes(r.classId)) &&
            (!years.length || years.includes(r.year)) &&
            (!admin || !assigned.length || assigned.includes(r.is_checker || r.is_maker ? "mine" : r.checker || r.checkerCount ? "other" : "open")),
    );
    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Academics"
                title={results ? "Results" : "Marks"}
                subtitle={
                    results
                        ? "Choose an exam to see finalized marks by student and paper."
                        : admin
                          ? "Choose an exam to review marks or manage teams by subject and campus."
                          : "Choose an exam to enter or check marks."
                }
                actions={<>
                    {admin && <SubjectStaffButton onSaved={refresh} />}
                    {!results && !admin && access.canManageAssignments &&
                        <Link href="/exams/marks?staff=manage" className={buttonCls()}>Manage staff</Link>}
                    <Link href="/exams" className={buttonCls()}>
                        All exams
                    </Link>
                </>}
            />
            {error ? (
                <p role="alert">
                    {error} <Button onClick={refresh}>Try again</Button>
                </p>
            ) : !runs ? (
                <p role="status">Loading exams…</p>
            ) : !runs.length ? (
                <p className="text-sm text-ink-2">
                    {results || admin ? "No exams in your scope." : "You have no assigned exams in your scope."}
                </p>
            ) : (
                <>
                    <ReportToolbar
                        page={"exam-" + mode}
                        search={
                            <input
                                type="search"
                                aria-label="Search exams"
                                placeholder="Exam name or class"
                                className={inputCls}
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                        }
                        filters={[
                            choices(
                                "Academic year",
                                years,
                                [...new Set(runs.map((r) => r.year))].map((id) => ({ id, label: id })),
                                setYears,
                                "All years",
                            ),
                            choices(
                                "Class",
                                classes,
                                Array.from(options, ([id, label]) => ({ id, label })),
                                setClasses,
                                "All classes",
                            ),
                            ...(admin ? [choices("Assignment", assigned, assignments, setAssigned, "All assignments")] : []),
                        ]}
                        onClear={() => {
                            setQuery("");
                            setYears([]);
                            setClasses([]);
                            setAssigned([]);
                        }}
                    />
                    {!visible?.length ? (
                        <p className="text-sm text-ink-2">No exams match your filters.</p>
                    ) : (
                        <Panel className="divide-y divide-line">
                            {visible.map((r) => (
                                <div key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-brand-tint/30">
                                    <div className="min-w-0 flex-1 basis-56 space-y-1">
                                        <p className="text-xs font-medium text-ink-3">
                                            {!results && (r.is_maker || r.is_checker) && <span className="mr-2 font-semibold text-ink">{r.is_maker && r.is_checker ? "Maker and checker" : r.is_maker ? "Maker" : "Checker"}</span>}
                                            {r.className} · {r.year} · {r.status === "PUBLISHED" ? "Published" : "Draft"}
                                        </p>
                                        <Link
                                            href={`/exams/runs/${r.id}`}
                                            className="block break-words text-sm font-semibold text-ink hover:underline"
                                        >
                                            {r.name}
                                        </Link>
                                        {admin && r.activity && <p className="mt-1 text-xs text-ink-2 tabular-nums">
                                            {r.activity.recorded ? <>{r.activity.recorded} recorded · {r.activity.final} final · {r.activity.recorded - r.activity.final} not final</> : "No entries yet"}
                                        </p>}
                                        {admin && <button type="button" className="text-xs font-semibold text-brand hover:underline"
                                            aria-expanded={expanded === r.id} onClick={() => setExpanded(expanded === r.id ? undefined : r.id)}>
                                            {expanded === r.id ? "Hide subjects" : "View subjects"}
                                            {!!r.subjectExceptions && ` · ${r.subjectExceptions} custom`}
                                        </button>}
                                    </div>
                                    {admin && (
                                        <dl className="grid min-w-0 flex-1 basis-64 grid-cols-2 gap-3 text-sm">
                                            {(["maker", "checker"] as const).map((role) => (
                                                <div key={role} className="min-w-0">
                                                    <dt className="text-xs font-medium text-ink-3">
                                                        {role === "maker" ? "Default maker" : "Default checker"}
                                                    </dt>
                                                    <dd
                                                        className={
                                                            "break-words " +
                                                            (r[role] || (role === "maker" ? r.makerCount : r.checkerCount) ? "text-ink" : role === "checker" ? "text-warn" : "text-ink-3")
                                                        }
                                                    >
                                                        {r[role]?.full_name || r[role]?.username ||
                                                            ((role === "maker" ? r.makerCount : r.checkerCount) ? "Team of " + (role === "maker" ? r.makerCount : r.checkerCount) : "Unassigned")}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                        {admin && <Link className={buttonCls("primary")} href={`/exams/runs/${r.id}/marks?admin=1`}>Review marks</Link>}
                                        {admin && <JuniorTabulation id={r.id} level={r.className} name={r.name} year={r.year} />}
                                        {!results && access.canManageAssignments && <ExamStaffButton id={r.id} label={r.className + " · " + r.name} onSaved={refresh} />}
                                        {!results && entryLinks(r).map(({ path, label, role }) => access.entryRole(r.id, role) && (
                                            <div key={role} className="flex flex-wrap gap-2">
                                                <Link className={buttonCls("primary")} href={path}>{r.className.startsWith("EARLY YEARS") ? (role==="maker"?"Enter evaluation":"Check evaluation") : label}</Link>
                                                {!r.className.startsWith("EARLY YEARS") && role === "checker" && <CheckerTabulation id={r.id} />}
                                                {!r.className.startsWith("EARLY YEARS") && (role === "maker" || r.has_checker_only) && <Link className={buttonCls()} href={path + "&backfill=1"}>
                                                    {r.is_maker && r.is_checker ? label + " · Backfill" : "Backfill"}
                                                </Link>}
                                            </div>
                                        ))}
                                        {results && (
                                            <Link className={buttonCls()} href={`/exams/runs/${r.id}/results`}>
                                                View results
                                            </Link>
                                        )}
                                    </div>
                                    {admin && expanded === r.id && <SubjectTeams id={r.id} label={r.className + " · " + r.name} onSaved={refresh} />}
                                </div>
                            ))}
                        </Panel>
                    )}
                </>
            )}
        </div>
    );
}
