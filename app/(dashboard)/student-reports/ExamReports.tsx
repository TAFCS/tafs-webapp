"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, SearchPill } from "@/components/ui";
import { choices, fieldFilter, ReportToolbar } from "@/components/reports/report-toolbar";
import { parseIds, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { useExamDocumentsAccess } from "@/hooks/use-exam-documents-access";
import { useUserScope } from "@/hooks/use-tile-access";
import { examDocumentsService, type ExamScheduleSummary } from "@/lib/exam-documents.service";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import { IssueRunReportModal, IssueRunsModal } from "../exam-documents/_components/IssueRunReport";
import { PrintJobsModal, PrintReportModal } from "../exam-documents/_components/PrintJobs";

type HistoryView = { schedule: number; run?: number } | { jobs: true; job?: number };

export default function ExamReports() {
    const canPrint = useExamDocumentsAccess().can("issue");
    const { filterOptions } = useUserScope();
    const dispatch = useAppDispatch();
    const campuses = useAppSelector((s) => s.campuses.items);
    const params = useSearchParams();
    const [search, setSearch] = useState(params.get("q") ?? "");
    const [campusIds, setCampusIds] = useState(() => parseIds(params.get("campus_ids")));
    const [classIds, setClassIds] = useState(() => parseIds(params.get("class_ids")));
    const [view, setView] = useState<HistoryView | null>(null);
    const q = useDebounced(search.trim());
    const query = useMemo(() => ({ q, campus_ids: campusIds, class_ids: classIds }), [q, campusIds, classIds]);
    useUrlSync(query);
    const [result, setResult] = useState<{ query: typeof query; rows: ExamScheduleSummary[] | null }>();
    const rows = result?.query === query ? result.rows : undefined;
    const error = rows === null;

    useEffect(() => {
        if (!campuses.length) dispatch(fetchCampuses());
    }, [campuses.length, dispatch]);

    useEffect(() => {
        let live = true;
        examDocumentsService
            .listSchedules(query)
            .then((schedules) => {
                if (live) setResult({ query, rows: schedules });
            })
            .catch(() => {
                if (live) setResult({ query, rows: null });
            });
        return () => {
            live = false;
        };
    }, [query]);

    const allowed = filterOptions("campuses", campuses, (c) => c.id);
    const classes = new Map<number, string>();
    for (const c of allowed) {
        for (const cls of c.offered_classes ?? []) {
            if (cls.is_active !== false) classes.set(cls.id, cls.description);
        }
    }
    const availableClasses = filterOptions(
        "classes",
        Array.from(classes, ([id, label]) => ({ id, label })),
        (c) => c.id,
    );
    const close = () => setView(null);
    return (
        <>
            <ReportToolbar
                page="student-exams"
                search={
                    <SearchPill
                        label="Search schedules"
                        placeholder="Search exam schedules"
                        value={search}
                        onChange={setSearch}
                        busy={q !== search.trim() || (!error && !rows)}
                    />
                }
                filters={[
                    choices(
                        "Campus",
                        campusIds,
                        allowed.map((c) => ({ id: c.id, label: c.campus_name })),
                        setCampusIds,
                        "All campuses",
                    ),
                    choices("Class", classIds, availableClasses, setClassIds, "All classes"),
                    fieldFilter("Search", search, () => setSearch("")),
                ]}
                onClear={() => {
                    setSearch("");
                    setCampusIds([]);
                    setClassIds([]);
                }}
                show={canPrint && <Button onClick={() => setView({ jobs: true })}>Print history</Button>}
            />
            {error ? (
                <p role="alert">Could not load exam schedules.</p>
            ) : !rows ? (
                <p role="status">Loading exam schedules…</p>
            ) : rows.length ? (
                <ul className="divide-y divide-line">
                    {rows.map((row) => (
                        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0 break-words">
                                <h2 className="text-sm font-semibold text-ink">{row.title}</h2>
                                <p className="text-[13px] text-ink-2">
                                    {row.campus_name} · {row.academic_year}
                                </p>
                            </div>
                            <Button aria-label={"Issue reports for " + row.title} onClick={() => setView({ schedule: row.id })}>
                                Issue reports
                            </Button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-sm text-ink-2">No exam schedules found.</p>
            )}
            {view &&
                "schedule" in view &&
                (view.run == null ? (
                    <IssueRunsModal
                        scheduleId={view.schedule}
                        onClose={close}
                        onOpen={(run) => setView({ schedule: view.schedule, run })}
                    />
                ) : (
                    <IssueRunReportModal
                        scheduleId={view.schedule}
                        runId={view.run}
                        onClose={close}
                        onBack={() => setView({ schedule: view.schedule })}
                    />
                ))}
            {canPrint &&
                view &&
                "jobs" in view &&
                (view.job == null ? (
                    <PrintJobsModal onClose={close} onOpenReport={(job) => setView({ jobs: true, job })} />
                ) : (
                    <PrintReportModal jobId={view.job} onClose={close} />
                ))}
        </>
    );
}
