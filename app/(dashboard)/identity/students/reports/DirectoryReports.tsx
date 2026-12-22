"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { StudentNav } from "@/app/(dashboard)/student-reports/student-nav";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { fetchSections } from "@/src/store/slices/sectionsSlice";
import { ReportToolbar, choices, fieldFilter } from "@/components/reports/report-toolbar";
import { Segmented } from "@/app/(dashboard)/financial-reports/_components/report-filter-bar";
import { StudentExports } from "./_components/StudentExports";
import { FunnelReport } from "./_components/FunnelReport";
import { PageHeader, Select, FieldLabel, buttonCls } from "@/components/ui";
import { useStudentCategories } from "@/lib/student-benefits";
import { useStudentAccess } from "@/hooks/use-student-access";
import { downloadReportFile, reportExportErrorMessage } from "@/app/(dashboard)/financial-reports/_components/download-report";
import {
    ALL_SPLITS,
    categoryOptions,
    ENDING_OPTIONS,
    REPORT_EXPORTS,
    CATEGORY_EXPORT_PARTS,
    type CategoryExportPart,
    SIBLING_OPTIONS,
    STRENGTH_GENDERS,
    STRENGTH_ROW_LEVELS,
    STRENGTH_SPLITS,
    strengthParams,
    studentReportsService,
    type StrengthColumn,
    type StrengthFilters,
    type StrengthGrid,
    type StrengthRow,
    type StrengthRowLevel,
    type StrengthSplit,
    type StudentReport,
} from "@/lib/student-reports.service";
import { MovementReport } from "./_components/MovementReport";
import { AtAGlance } from "./_components/AtAGlance";
import { StrengthTable } from "./_components/StrengthTable";
import { savePaper, type PdfPaper } from "@/app/(dashboard)/financial-reports/_components/pdf-paper";
import { CellStudentsPanel } from "./_components/CellStudentsPanel";

const STATUS_OPTIONS = [
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft Admission" },
    { id: "QUICK_ADMISSION", label: "Quick Admission" },
    { id: "LEFT", label: "Left" },
    { id: "EXPELLED", label: "Expelled" },
    { id: "GRADUATED", label: "Graduated" },
];

const BLANK: StrengthFilters = {
    campus_id: [],
    class_id: [],
    section_id: [],
    house_id: [],
    status: [],
    gender: [],
    siblings: [],
    category: [],
    ending_within_days: "",
    rows: "class",
    split: "status",
    split2: "",
};

// Special Categories is a record of current students, so it starts on Enrolled.
const DEFAULTS: Record<StudentReport, StrengthFilters> = {
    strength: BLANK,
    categories: { ...BLANK, status: ["ENROLLED"], split: "siblings", split2: "category" },
};

function StudentHeader({ subtitle }: { subtitle: ReactNode }) {
    return (
        <PageHeader eyebrow="Student & Profiling" title="Student reports" subtitle={subtitle}
            actions={<Link href="/identity/students" className={buttonCls()}><ArrowLeft size={16} />Student directory</Link>} />
    );
}

const ids = (v: string | null) => (v ? v.split(",").map(Number).filter((n) => Number.isInteger(n)) : []);
const strs = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);
const isSplit = (v: string | null): v is StrengthSplit => ALL_SPLITS.some((s) => s.id === v);
const reportFrom = (sp: URLSearchParams): StudentReport => (sp.get("report") === "categories" ? "categories" : "strength");

/** Filters and layout from the URL; anything missing takes the report's default. */
function fromUrl(sp: URLSearchParams, report: StudentReport): StrengthFilters {
    const d = DEFAULTS[report];
    const rows = sp.get("rows");
    const split = sp.get("split");
    const split2 = sp.get("split2");
    const status = sp.get("status");
    return {
        campus_id: ids(sp.get("campus_id")),
        class_id: ids(sp.get("class_id")),
        section_id: ids(sp.get("section_id")),
        house_id: ids(sp.get("house_id")),
        // "all" keeps an explicit "every status" in the URL, where the default isn't empty.
        status: status === "all" ? [] : status ? strs(status) : d.status,
        gender: strs(sp.get("gender")),
        siblings: strs(sp.get("siblings")),
        category: strs(sp.get("category")),
        ending_within_days: ENDING_OPTIONS.some((o) => o.id === sp.get("ending_within_days")) ? (sp.get("ending_within_days") ?? "") : "",
        rows: STRENGTH_ROW_LEVELS.some((r) => r.id === rows) ? (rows as StrengthRowLevel) : d.rows,
        // "none" keeps an explicit "no split" in the URL, so the default doesn't come back on reload.
        split: split === "none" ? "" : isSplit(split) ? split : d.split,
        split2: split2 === "none" ? "" : isSplit(split2) ? split2 : split ? "" : d.split2,
    };
}

function toUrl(f: StrengthFilters, report: StudentReport): string {
    const p = new URLSearchParams(strengthParams(f));
    if (report !== "strength") p.set("report", report);
    if (!f.status.length && DEFAULTS[report].status.length) p.set("status", "all");
    if (!f.split) p.set("split", "none");
    else if (!f.split2 && DEFAULTS[report].split2) p.set("split2", "none");
    return p.toString();
}

function StrengthReport() {
    const { categories: studentCategories } = useStudentCategories();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const dispatch = useAppDispatch();
    const { items: campuses } = useAppSelector((s) => s.campuses);
    const { items: classes } = useAppSelector((s) => s.classes);
    const { items: sections } = useAppSelector((s) => s.sections);
    const [houses, setHouses] = useState<{ id: number; house_name: string }[]>([]);

    const [report, setReport] = useState<StudentReport>(() => reportFrom(new URLSearchParams(searchParams.toString())));
    const [filters, setFilters] = useState<StrengthFilters>(() => fromUrl(new URLSearchParams(searchParams.toString()), report));
    const [grid, setGrid] = useState<StrengthGrid | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
    const [cell, setCell] = useState<{ row?: string; column?: string; title: string } | null>(null);

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchClasses());
        dispatch(fetchSections());
        api.get("/v1/houses")
            .then((res) => {
                const list = res.data?.data || res.data || [];
                if (Array.isArray(list)) setHouses(list);
            })
            .catch(() => {});
    }, [dispatch]);

    // Keep the URL in step, so a view can be shared and reloaded.
    useEffect(() => {
        const next = toUrl(filters, report);
        if (next !== searchParams.toString()) router.replace(`${pathname}?${next}`, { scroll: false });
    }, [filters, report, pathname, router, searchParams]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        studentReportsService
            .strength(filters)
            .then((g) => !cancelled && setGrid(g))
            .catch((e) => !cancelled && setError(e?.response?.data?.message || "Could not load the report."))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [filters]);

    const set = useCallback(<K extends keyof StrengthFilters>(key: K, value: StrengthFilters[K]) => {
        setFilters((f) => ({ ...f, [key]: value }));
    }, []);

    const campusOptions = campuses.map((c: { id: number; campus_name: string }) => ({ id: c.id, label: c.campus_name }));
    const classOptions = classes.map((c: { id: number; description: string }) => ({ id: c.id, label: c.description }));
    const sectionOptions = sections.map((s: { id: number; description: string }) => ({ id: s.id, label: s.description }));
    const houseOptions = houses.map((h) => ({ id: h.id, label: h.house_name }));
    const splits = report === "categories" ? ALL_SPLITS : STRENGTH_SPLITS;

    // Switching report keeps where you're looking (campus, class, …) and takes the new report's layout and defaults.
    const switchReport = (next: StudentReport) => {
        if (next === report) return;
        setCell(null);
        setReport(next);
        setFilters((f) => ({ ...DEFAULTS[next], campus_id: f.campus_id, class_id: f.class_id, section_id: f.section_id, house_id: f.house_id, gender: f.gender }));
    };

    const splitLabel = (id: string) => ALL_SPLITS.find((s) => s.id === id)?.label ?? id;
    const openCell = ({ row, column }: { row?: StrengthRow; column?: StrengthColumn }) => {
        const where = row ? (row.level === "campus" ? row.label : `${row.campus} · ${row.label}`) : "All students";
        const what = column ? [column.group, column.subtotal ? null : column.label].filter(Boolean).join(" · ") : null;
        setCell({ row: row?.key, column: column?.key, title: what ? `${where} — ${what}` : where });
    };
    const cellQuery = useMemo(() => (cell ? { row: cell.row, column: cell.column } : null), [cell]);

    // TAFSD-455: Excel, or the same school-format sheet printed to PDF like the defaulters report.
    const [part, setPart] = useState<CategoryExportPart>("summary");
    const exportReport = async (format: "xlsx" | "pdf", paper: PdfPaper) => {
        setExporting(format);
        try {
            const file = REPORT_EXPORTS[report];
            const partOf = report === "categories" ? CATEGORY_EXPORT_PARTS.find((p) => p.value === part) : undefined;
            const params = {
                ...strengthParams(filters),
                format,
                ...(format === "pdf" ? { paper } : {}),
                ...(partOf ? { part: partOf.value } : {}),
            };
            await downloadReportFile(file.path, params, `${file.basename}${partOf ? `-${partOf.file}` : ""}.${format}`);
            if (format === "pdf") savePaper(paper);
            return true;
        } catch (err) {
            toast.error(await reportExportErrorMessage(err, "Could not download the report."));
            return false;
        } finally {
            setExporting(null);
        }
    };

    return (
        <div className="min-w-0 space-y-5">
            <StudentHeader subtitle={grid ? <><strong className="text-ink">{grid.student_count.toLocaleString()}</strong> students as of today</> : "Students on roll, counted by the groups you choose."} />
            <StudentNav active={report} onSwitch={switchReport} />
            <ReportToolbar
                page={"student-" + report}
                filters={[
                    choices("Campus", filters.campus_id, campusOptions, (v) => set("campus_id", v), "All campuses"),
                    choices("Class", filters.class_id, classOptions, (v) => set("class_id", v), "All classes"),
                    choices("Section", filters.section_id, sectionOptions, (v) => set("section_id", v), "All sections"),
                    choices("House", filters.house_id, houseOptions, (v) => set("house_id", v), "All houses"),
                    choices("Gender", filters.gender, [...STRENGTH_GENDERS], (v) => set("gender", v), "All genders"),
                    choices("Status", filters.status, STATUS_OPTIONS, (v) => set("status", v), "Everyone on roll"),
                    ...(report === "categories" ? [
                        choices("Siblings", filters.siblings, [...SIBLING_OPTIONS], (v) => set("siblings", v), "All"),
                        choices("Category", filters.category, categoryOptions(studentCategories), (v) => set("category", v), "All categories"),
                        fieldFilter("Ending", filters.ending_within_days ? ENDING_OPTIONS.find((o) => o.id === filters.ending_within_days)?.label ?? "" : "",
                            () => set("ending_within_days", ""),
                            <div className="space-y-1">
                                <FieldLabel>Ending</FieldLabel>
                                <Select aria-label="Ending" value={filters.ending_within_days} onChange={(v) => set("ending_within_days", v)}>
                                    {ENDING_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                                </Select>
                            </div>),
                    ] : []),
                ]}
                onClear={() => setFilters((f) => ({ ...BLANK, rows: f.rows, split: f.split, split2: f.split2 }))}
                show={<>
                    <Segmented label="Rows" value={filters.rows} options={STRENGTH_ROW_LEVELS.map((r) => ({
                        id: r.id, label: r.id === "campus" ? "Campus" : r.id === "class" ? "+ Class" : "+ Section",
                    }))} onChange={(v) => set("rows", v)} />
                    <div className="space-y-1">
                        <FieldLabel>Columns</FieldLabel>
                        <Select aria-label="Columns" value={filters.split} onChange={(v) => setFilters((f) => ({ ...f, split: v as StrengthSplit | "", split2: v && v !== f.split2 ? f.split2 : "" }))}>
                            <option value="">Total only</option>
                            {splits.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </Select>
                    </div>
                    {filters.split && (
                        <div className="space-y-1">
                            <FieldLabel>Then by</FieldLabel>
                            <Select aria-label="Then by" value={filters.split2} onChange={(v) => set("split2", v as StrengthSplit | "")}>
                                <option value="">Nothing</option>
                                {splits.filter((s) => s.id !== filters.split).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                            </Select>
                        </div>
                    )}
                    {filters.split && filters.split2 && <p className="pb-2 text-xs text-ink-3">{splitLabel(filters.split)} × {splitLabel(filters.split2)}</p>}
                </>}
                exportSlot={
                    <StudentExports key={report} busy={exporting} ready={!!grid && !loading && !error} onExport={exportReport}>
                        {report === "categories" && (
                            <Select aria-label="What to download" value={part} onChange={(v) => setPart(v as CategoryExportPart)}>
                                {CATEGORY_EXPORT_PARTS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                            </Select>
                        )}
                    </StudentExports>
                }
            />
            {error && <p className="rounded-xl bg-bad-tint px-4 py-3 text-sm text-bad">{error}</p>}
            {!grid && loading && (
                <div className="py-20 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
                </div>
            )}
            {grid && grid.student_count === 0 && !loading && (
                <p className="py-16 text-center text-sm text-ink-3">No students match these filters.</p>
            )}
            {grid && grid.student_count > 0 && (
                <div className={loading ? "opacity-60 transition-opacity" : ""}>
                    <StrengthTable grid={grid} onCell={openCell} />
                    {report === "categories" && (
                        <p className="mt-2 text-xs text-ink-3">
                            Has siblings = at least one other student of the same family is Enrolled. Siblings who have left or graduated are named in the list, but don&apos;t count.
                        </p>
                    )}
                    <p className="mt-2 text-xs text-ink-3">
                        Age is in completed years today. New = admitted on or after{" "}
                        {new Date(`${grid.session_start}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}{" "}
                        (this session). Click any number to see the students.
                    </p>
                </div>
            )}

            {cell && cellQuery && <CellStudentsPanel key={`${cell.row ?? ""}|${cell.column ?? ""}`} filters={filters} cell={cellQuery} title={cell.title} report={report} onClose={() => setCell(null)} />}
        </div>
    );
}

/** TAFSD-453 / TAFSD-730 / TAFSD-734: reports with their own filters, each its own component under the same tabs. */
function OwnFiltersPage({ active, subtitle, children }: { active: "movement" | "glance" | "funnel"; subtitle: string; children: ReactNode }) {
    return (
        <div className="min-w-0 space-y-5">
            <StudentHeader subtitle={subtitle} />
            <StudentNav active={active} />
            {children}
        </div>
    );
}

function ReportsRouter() {
    const searchParams = useSearchParams();
    const report = searchParams.get("report");
    const access = useStudentAccess();
    // TAFSD-811: Student Reports has its own grant (super admins until given).
    if (!access.can("reports.view")) {
        return (
            <div className="space-y-6">
                <StudentHeader subtitle="Strength, special categories, admissions and withdrawals" />
                <p className="max-w-xl text-[14px] text-ink-2">
                    You need the Student Directory&apos;s Student reports permission. Ask a super admin to grant it in People &amp; Access.
                </p>
            </div>
        );
    }
    if (report === "movement")
        return (
            <OwnFiltersPage active="movement" subtitle="Who joined and who left, by campus or class, month by month or session by session">
                <MovementReport />
            </OwnFiltersPage>
        );
    if (report === "glance")
        return (
            <OwnFiltersPage active="glance" subtitle="Review daily admissions, enrolments, departures and other actions by class, section or campus.">
                <AtAGlance />
            </OwnFiltersPage>
        );
    if (report === "funnel")
        return (
            <OwnFiltersPage active="funnel" subtitle="Admission tests booked, sat, passed, registered and enrolled, by campus, class and month of booking">
                <FunnelReport />
            </OwnFiltersPage>
        );
    return <StrengthReport />;
}

export default function StudentReportsPage() {
    return (
        <Suspense
            fallback={
                <div className="py-20 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
                </div>
            }
        >
            <ReportsRouter />
        </Suspense>
    );
}
