"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Info, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { fetchSections } from "@/src/store/slices/sectionsSlice";
import { ReportToolbar, choices } from "@/components/reports/report-toolbar";
import { DateField, Segmented } from "@/app/(dashboard)/financial-reports/_components/report-filter-bar";
import { StudentExports } from "./StudentExports";
import { downloadReportFile, reportExportErrorMessage } from "@/app/(dashboard)/financial-reports/_components/download-report";
import { savePaper, type PdfPaper } from "@/app/(dashboard)/financial-reports/_components/pdf-paper";
import {
    GLANCE_ACTIONS,
    glanceParams,
    glanceService,
    type GlanceAction,
    type GlanceColumns,
    type GlanceFilters,
    type GlanceGrid,
    type StrengthColumn,
    type StrengthRow,
} from "@/lib/student-reports.service";
import { MovementStudentsPanel, pktToday, sessionStart } from "./MovementReport";
import { StrengthTable } from "./StrengthTable";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ids = (v: string | null) => (v ? v.split(",").map(Number).filter((n) => Number.isInteger(n)) : []);
const ACTION_IDS = new Set<string>(GLANCE_ACTIONS.map((a) => a.id));
const actionLabel = (id: GlanceAction) => GLANCE_ACTIONS.find((a) => a.id === id)?.label ?? id;
const COLUMNS: Array<{ id: GlanceColumns; label: string }> = [
    { id: "class", label: "Class" },
    { id: "section", label: "Class & section" },
    { id: "campus", label: "Campus" },
];
function fromUrl(sp: URLSearchParams): GlanceFilters {
    const today = pktToday();
    const from = sp.get("from") ?? "";
    const to = sp.get("to") ?? "";
    const columns = sp.get("columns");
    return {
        campus_id: ids(sp.get("campus_id")),
        class_id: ids(sp.get("class_id")),
        section_id: ids(sp.get("section_id")),
        action: (sp.get("action") ?? "").split(",").filter((a): a is GlanceAction => ACTION_IDS.has(a)),
        columns: columns === "section" || columns === "campus" ? columns : "class",
        from: DATE.test(from) ? from : sessionStart(today),
        to: DATE.test(to) ? to : today,
    };
}

function toUrl(f: GlanceFilters): string {
    return new URLSearchParams({ report: "glance", ...glanceParams(f) }).toString();
}

/**
 * TAFSD-730: Admissions at a Glance, the front office's register. A row per day
 * that had an admission, a column per class, a total for each day and each
 * class, and the grand total. Every number opens its students.
 *
 * TAFSD-734: the same register for every student action (several at once, every
 * action when none is picked), with the columns switchable to class and section,
 * or campus, and a section filter.
 */
export function AtAGlance() {
    const dispatch = useAppDispatch();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const { items: campuses } = useAppSelector((s) => s.campuses);
    const { items: classes } = useAppSelector((s) => s.classes);
    const { items: sections } = useAppSelector((s) => s.sections);

    const [filters, setFilters] = useState<GlanceFilters>(() => fromUrl(new URLSearchParams(searchParams.toString())));
    const [grid, setGrid] = useState<GlanceGrid | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cell, setCell] = useState<{ row?: string; column?: string; title: string } | null>(null);
    const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchClasses());
        dispatch(fetchSections());
    }, [dispatch]);

    // Keep the URL in step, so a view can be shared and reloaded.
    useEffect(() => {
        const next = toUrl(filters);
        if (next !== searchParams.toString()) router.replace(`${pathname}?${next}`, { scroll: false });
    }, [filters, pathname, router, searchParams]);

    useEffect(() => {
        if (!filters.from || !filters.to) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        glanceService
            .grid(filters)
            .then((g) => !cancelled && setGrid(g))
            .catch((e) => !cancelled && setError(e?.response?.data?.message || "Could not load the report."))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [filters]);

    const set = <K extends keyof GlanceFilters>(key: K, value: GlanceFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
    const campusOptions = campuses.map((c: { id: number; campus_name: string }) => ({ id: c.id, label: c.campus_name }));
    const classOptions = classes.map((c: { id: number; description: string }) => ({ id: c.id, label: c.description }));
    const sectionOptions = sections.map((s: { id: number; description: string }) => ({ id: s.id, label: s.description }));
    const actionOptions = GLANCE_ACTIONS.map((a) => ({ id: a.id as GlanceAction, label: a.label, sub: a.hint }));
    const hasFilters = filters.campus_id.length + filters.class_id.length + filters.section_id.length + filters.action.length > 0;
    const one = filters.action.length === 1 ? filters.action[0] : null;
    const counted = one ? actionLabel(one).toLowerCase() : filters.action.length ? filters.action.map(actionLabel).join(", ").toLowerCase() : "every action";

    const openCell = ({ row, column }: { row?: StrengthRow; column?: StrengthColumn }) => {
        const col = column ? [column.group, column.label].filter(Boolean).join(" ") : null;
        const title = [row?.label ?? "All days", col].filter(Boolean).join(" — ");
        setCell({ row: row?.key, column: column?.key, title });
    };
    const cellQuery = useMemo(() => (cell ? { row: cell.row, column: cell.column } : null), [cell]);
    const loadCell = useCallback(() => glanceService.cellStudents(filters, cellQuery ?? {}), [filters, cellQuery]);

    const exportReport = async (format: "xlsx" | "pdf", paper: PdfPaper) => {
        setExporting(format);
        try {
            await downloadReportFile(
                "/v1/student-reports/glance/export",
                { ...glanceParams(filters), format, ...(format === "pdf" ? { paper } : {}) },
                `${one === "ADMITTED" ? "admissions" : one ? one.toLowerCase().replace(/_/g, "-") : "students"}-at-a-glance-${filters.from}-to-${filters.to}.${format}`,
            );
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
            <ReportToolbar
                page="student-glance"
                period={<div className="flex flex-wrap items-end gap-2">
                    <DateField label="From" value={filters.from} max={filters.to} onChange={(v) => v && set("from", v)} />
                    <DateField label="To" value={filters.to} min={filters.from} onChange={(v) => v && set("to", v)} />
                </div>}
                filters={[
                    choices("Campus", filters.campus_id, campusOptions, (v) => set("campus_id", v), "All campuses"),
                    choices("Class", filters.class_id, classOptions, (v) => set("class_id", v), "All classes"),
                    choices("Section", filters.section_id, sectionOptions, (v) => set("section_id", v), "All sections"),
                    choices("Action", filters.action, actionOptions, (v) => set("action", v), "Every action"),
                ]}
                onClear={() => setFilters((f) => ({ ...f, campus_id: [], class_id: [], section_id: [], action: [] }))}
                show={<Segmented label="Columns" value={filters.columns} options={COLUMNS} onChange={(v) => set("columns", v)} />}
                exportSlot={<StudentExports busy={exporting} ready={!!grid && !loading && !error} onExport={exportReport}
                    note={filters.columns === "campus" ? "One column per campus fits on A4." : "With every class or section as a column, A3 is usually the better fit."} />}
            />
            {error && <p className="rounded-xl bg-bad-tint text-bad text-sm px-4 py-3">{error}</p>}
            {!grid && loading && (
                <div className="py-20 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
                </div>
            )}
            {grid && !error && grid.student_count === 0 && !loading && (
                <p className="py-16 text-center text-sm text-ink-3">Nothing recorded for {counted} in these dates{hasFilters ? " and filters" : ""}.</p>
            )}
            {grid && !error && grid.student_count > 0 && (
                <div className={loading ? "opacity-60 transition-opacity" : ""}>
                    <p className="mb-2 text-xs text-ink-3">
                        <strong className="text-ink-2">{grid.student_count.toLocaleString()}</strong> counted ({counted}) on{" "}
                        <strong className="text-ink-2">{grid.rows.length.toLocaleString()}</strong> day{grid.rows.length === 1 ? "" : "s"}
                    </p>
                    <StrengthTable grid={grid} onCell={openCell} />
                    {grid.notes.map((n) => (
                        <p key={n} className="mt-2 flex items-start gap-1.5 text-xs text-warn">
                            <Info className="h-3.5 w-3.5 shrink-0 mt-px" /> {n}.
                        </p>
                    ))}
                    <p className="mt-2 text-xs text-ink-3">
                        Only days with something counted are listed. Admitted counts by date of admission, in the class joined (the same admissions as Admissions &amp;
                        Withdrawals). Soft admissions count on the day Form #1 was registered. Every other action counts on the day it was recorded in the
                        student&apos;s history, in the class it placed them in (for a leaver, the class they left). A departure later undone by reinstatement is not
                        counted. Click any number to see the students and what each one did.{" "}
                        {filters.columns === "campus"
                            ? "Excel and PDF have one sheet with a column per campus."
                            : "Excel and PDF have an All Campuses sheet, then one sheet per campus."}
                    </p>
                </div>
            )}

            {cell && cellQuery && <MovementStudentsPanel key={`${cell.row ?? ""}|${cell.column ?? ""}`} load={loadCell} title={cell.title} onClose={() => setCell(null)} />}
        </div>
    );
}
