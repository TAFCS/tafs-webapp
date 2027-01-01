"use client";

import { Suspense, use, useEffect, useState } from "react";
import { JuniorReport } from "@/components/exams/JuniorReport";
import { juniorSemester } from "@/lib/junior-report";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonCls, PageHeader, Panel, SearchPill, rowCls, td, th } from "@/components/ui";
import { choices, fieldFilter, ReportToolbar } from "@/components/reports/report-toolbar";
import { parseIds, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { examErrMsg, examRunsService, type FinalMarks } from "@/lib/exam-runs.service";

export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    return (
        <Suspense>
            <Results key={id} id={Number(id)} />
        </Suspense>
    );
}

const cell = td + " max-sm:block max-sm:h-auto max-sm:min-w-0 max-sm:border-0 max-sm:px-0";
const labels = (values: string[]) => [...new Set(values)].sort().map((id) => ({ id, label: id }));
const names = (value: string | null) => (value ?? "").split(",").filter(Boolean);

function Results({ id }: { id: number }) {
    const params = useSearchParams();
    const [search, setSearch] = useState(params.get("q") ?? "");
    const [campus, setCampus] = useState(() => names(params.get("campus")));
    const [section, setSection] = useState(() => names(params.get("section")));
    const [papers, setPapers] = useState(() => parseIds(params.get("papers")));
    const q = useDebounced(search.trim());
    const [loaded, setLoaded] = useState<{ q: string; data?: FinalMarks; error?: string }>();
    const [reload, setReload] = useState(0);
    useUrlSync({ q, campus, section, papers });
    useEffect(() => {
        let live = true;
        examRunsService
            .results(id, q)
            .then((data) => {
                if (live) setLoaded({ q, data });
            })
            .catch((err) => {
                if (live) setLoaded({ q, error: examErrMsg(err, "Could not load results.") });
            });
        return () => {
            live = false;
        };
    }, [id, q, reload]);

    const current = loaded?.q === q ? loaded : undefined;
    const data = current?.data;
    const rows = data?.rows ?? [];
    const shown = rows.filter(
        (r) =>
            (!campus.length || campus.includes(r.campus)) &&
            (!section.length || section.includes(r.section)) &&
            (!papers.length || papers.includes(r.paperId)),
    );
    const paperOptions = new Map(rows.map((r) => [r.paperId, r.paper]));
    return (
        <div className="space-y-5">
            <PageHeader
                eyebrow="Academics / Results"
                title={data?.name ?? "Final results"}
                subtitle={data ? data.className + " · " + data.year + (data.qualitative ? " · Approved responses only" : " · Finalized paper marks only") : "Finalized paper marks only"}
                actions={
                    <Link href="/exams/results" className={buttonCls()}>
                        All results
                    </Link>
                }
            />
            <ReportToolbar
                page="exam-results-detail"
                search={
                    <SearchPill
                        label="Search students"
                        placeholder="Student name or C.C. #"
                        value={search}
                        onChange={setSearch}
                        busy={!current || q !== search.trim()}
                    />
                }
                filters={[
                    choices("Campus", campus, labels(rows.map((r) => r.campus)), setCampus, "All campuses", !current),
                    choices(
                        "Section",
                        section,
                        labels(rows.map((r) => r.section).filter(Boolean)),
                        setSection,
                        "All sections",
                        !current,
                    ),
                    choices(
                        "Paper",
                        papers,
                        Array.from(paperOptions, ([id, label]) => ({ id, label })),
                        setPapers,
                        "All papers",
                        !current,
                    ),
                    fieldFilter("Search", search, () => setSearch("")),
                ]}
                onClear={() => {
                    setSearch("");
                    setCampus([]);
                    setSection([]);
                    setPapers([]);
                }}
            />
            {data && juniorSemester(data) && <JuniorReport id={id} rows={shown} />}
            {current?.error ? (
                <p role="alert">
                    {current.error}{" "}
                    <Button
                        onClick={() => {
                            setLoaded(undefined);
                            setReload((n) => n + 1);
                        }}
                    >
                        Try again
                    </Button>
                </p>
            ) : !data ? (
                <p role="status">Loading results…</p>
            ) : !shown.length ? (
                <p className="text-sm text-ink-2">{data.qualitative ? "No approved responses match this view." : "No finalized marks match this view."}</p>
            ) : (
                <Panel className="overflow-x-auto">
                    <table className="w-full text-left max-sm:block">
                        <thead className="max-sm:sr-only">
                            <tr>
                                {(data.qualitative ? ["Student", "Campus", "Section", "Skill", "Response"] : ["Student", "Campus", "Section", "Paper", "Mark", "Maximum", "Percentage"]).map((h) => (
                                    <th key={h} className={th}>
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="max-sm:block">
                            {shown.map((r) => (
                                <tr
                                    key={r.cc + "-" + r.paperId}
                                    className={
                                        rowCls +
                                        " max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:p-3"
                                    }
                                >
                                    <td className={cell + " max-sm:col-span-2 max-sm:font-semibold"}>
                                        {r.name}
                                        <span className="block text-xs font-normal text-ink-3">
                                            C.C. # {r.cc}
                                            <span className="sm:hidden">
                                                {" "}
                                                · {r.campus}
                                                {r.section && " · Section " + r.section}
                                            </span>
                                        </span>
                                    </td>
                                    <td className={td + " max-sm:hidden"}>{r.campus}</td>
                                    <td className={td + " max-sm:hidden"}>{r.section || "—"}</td>
                                    <td className={cell + " max-sm:row-span-2 max-sm:break-words"}>{r.paper}</td>
                                    <td className={cell + " max-sm:text-right max-sm:font-semibold"}>
                                        {data.qualitative ? <span dir="auto" className="whitespace-pre-wrap break-words">{r.mark}</span> : r.mark === "AB" ? "Absent" : r.mark}
                                        {!data.qualitative && <span className="sm:hidden"> / {r.max}</span>}
                                    </td>
                                    {!data.qualitative && <><td className={td + " max-sm:hidden"}>{r.max}</td>
                                    <td className={cell + " max-sm:text-right max-sm:text-ink-2"}>
                                        {r.mark === "AB"
                                            ? "0%"
                                            : ((Number(r.mark) * 100) / r.max).toLocaleString("en", { maximumFractionDigits: 2 }) +
                                              "%"}
                                    </td></>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Panel>
            )}
        </div>
    );
}
