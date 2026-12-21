"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, Download, GraduationCap, Loader2, Printer, SlidersHorizontal, X } from "lucide-react";
import toast from "react-hot-toast";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { useStudentAccess } from "@/hooks/use-student-access";
import { downloadReportFile, reportExportErrorMessage } from "@/app/(dashboard)/financial-reports/_components/download-report";
import { PaperPicker, loadSavedPaper, savePaper, type PdfPaper } from "@/app/(dashboard)/financial-reports/_components/pdf-paper";
import { funnelParams, funnelService, type FunnelFilters, type FunnelGrid, type FunnelRow } from "@/lib/student-reports.service";
import { pktToday, sessionStart } from "./MovementReport";

const caption = "block text-[10px] font-black uppercase tracking-widest text-zinc-400";
const inputCls =
    "h-9 px-3 text-[12px] font-bold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-primary";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ids = (v: string | null) => (v ? v.split(",").map(Number).filter((n) => Number.isInteger(n)) : []);

function fromUrl(sp: URLSearchParams): FunnelFilters {
    const today = pktToday();
    const from = sp.get("from") ?? "";
    const to = sp.get("to") ?? "";
    return {
        campus_id: ids(sp.get("campus_id")),
        class_id: ids(sp.get("class_id")),
        from: DATE.test(from) ? from : sessionStart(today),
        to: DATE.test(to) ? to : today,
    };
}

const toUrl = (f: FunnelFilters) => new URLSearchParams({ report: "funnel", ...funnelParams(f) }).toString();

/**
 * TAFSD-754: the admissions funnel. For each campus, a row per class and month
 * of booking: how many booked an admission test, sat it, were absent, passed,
 * failed, were registered and are enrolled now; and, beside them, the new
 * children registered without a test, by reason.
 */
export function FunnelReport() {
    const dispatch = useAppDispatch();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const access = useStudentAccess();
    const { items: campuses } = useAppSelector((s) => s.campuses);
    const { items: classes } = useAppSelector((s) => s.classes);

    const [filters, setFilters] = useState<FunnelFilters>(() => fromUrl(new URLSearchParams(searchParams.toString())));
    const [grid, setGrid] = useState<FunnelGrid | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
    const [paper, setPaper] = useState<PdfPaper>("A4");
    const [pdfOpen, setPdfOpen] = useState(false);

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchClasses());
        setPaper(loadSavedPaper());
    }, [dispatch]);

    // Keep the URL in step, so a view can be shared and reloaded.
    useEffect(() => {
        const next = toUrl(filters);
        if (next !== searchParams.toString()) router.replace(`${pathname}?${next}`, { scroll: false });
    }, [filters, pathname, router, searchParams]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        funnelService
            .grid(filters)
            .then((g) => !cancelled && setGrid(g))
            .catch((e) => !cancelled && setError(e?.response?.data?.message || "Could not load the report."))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [filters]);

    const set = <K extends keyof FunnelFilters>(key: K, value: FunnelFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
    const campusOptions = campuses.map((c: { id: number; campus_name: string }) => ({ id: c.id, label: c.campus_name }));
    const classOptions = classes.map((c: { id: number; description: string }) => ({ id: c.id, label: c.description }));
    const hasFilters = filters.campus_id.length + filters.class_id.length > 0;
    const empty = grid && grid.rows.length === 0;

    const exportReport = async (format: "xlsx" | "pdf") => {
        setExporting(format);
        try {
            await downloadReportFile(
                "/v1/student-reports/funnel/export",
                { ...funnelParams(filters), format, ...(format === "pdf" ? { paper } : {}) },
                `admissions-funnel-${filters.from}-to-${filters.to}.${format}`,
            );
            if (format === "pdf") {
                savePaper(paper);
                setPdfOpen(false);
            }
        } catch (err) {
            toast.error(await reportExportErrorMessage(err, "Could not download the report."));
        } finally {
            setExporting(null);
        }
    };

    return (
        <div className="space-y-5">
            <div className="flex items-end gap-2 flex-wrap">
                <SlidersHorizontal className="h-4 w-4 text-zinc-400 shrink-0 mb-3.5" />
                <label className="space-y-1">
                    <span className={caption}>Booked from</span>
                    <input type="date" className={inputCls} value={filters.from} max={filters.to} onChange={(e) => e.target.value && set("from", e.target.value)} />
                </label>
                <label className="space-y-1">
                    <span className={caption}>To</span>
                    <input type="date" className={inputCls} value={filters.to} min={filters.from} onChange={(e) => e.target.value && set("to", e.target.value)} />
                </label>
                <div className="w-[180px]">
                    <FilterDropdown label="Campus" icon={Building2} value={filters.campus_id} options={campusOptions} placeholder="All Campuses" onToggle={(id) => set("campus_id", toggleId(filters.campus_id, id))} onClear={() => set("campus_id", [])} />
                </div>
                <div className="w-[180px]">
                    <FilterDropdown label="Class" icon={GraduationCap} value={filters.class_id} options={classOptions} placeholder="All Classes" onToggle={(id) => set("class_id", toggleId(filters.class_id, id))} onClear={() => set("class_id", [])} />
                </div>
                {hasFilters && (
                    <button
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, campus_id: [], class_id: [] }))}
                        className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-rose-600 bg-rose-50 rounded-xl hover:bg-rose-100"
                    >
                        <X className="h-3 w-3" /> Clear filters
                    </button>
                )}
                {access.can("export") && (
                    <div className="relative ml-auto flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setPdfOpen((o) => !o)}
                            disabled={!!exporting || !grid}
                            className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-rose-700 bg-rose-50 rounded-xl hover:bg-rose-100 disabled:opacity-50"
                        >
                            {exporting === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
                            Download PDF
                        </button>
                        <button
                            type="button"
                            onClick={() => exportReport("xlsx")}
                            disabled={!!exporting || !grid}
                            className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-xl hover:bg-emerald-100 disabled:opacity-50"
                        >
                            {exporting === "xlsx" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            Download Excel
                        </button>
                        {pdfOpen && (
                            <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 shadow-xl space-y-3">
                                <PaperPicker paper={paper} onChange={setPaper} note="Fourteen columns: A3 is usually the better fit." />
                                <button
                                    type="button"
                                    onClick={() => exportReport("pdf")}
                                    disabled={!!exporting}
                                    className="w-full flex items-center justify-center gap-1.5 h-9 text-[11px] font-bold text-white bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 rounded-xl disabled:opacity-50"
                                >
                                    {exporting === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
                                    Download {paper} PDF
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {error && <p className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</p>}
            {!grid && loading && (
                <div className="py-20 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
                </div>
            )}
            {empty && !error && !loading && (
                <p className="py-16 text-center text-sm text-zinc-500">
                    No admission tests booked, and no children registered without a test, in these dates{hasFilters ? " and filters" : ""}.
                </p>
            )}
            {grid && !empty && !error && (
                <div className={loading ? "opacity-60 transition-opacity" : ""}>
                    <p className="mb-2 text-[12px] text-zinc-500">
                        <strong className="text-zinc-700 dark:text-zinc-300">{grid.application_count.toLocaleString()}</strong> booked a test,{" "}
                        <strong className="text-zinc-700 dark:text-zinc-300">{grid.skip_count.toLocaleString()}</strong> registered without one
                    </p>
                    <FunnelTable grid={grid} />
                    <p className="mt-2 text-[11px] text-zinc-400">
                        Each application counts once, in the class it was booked for and the month it was booked, by where it stands now: Sat is Passed plus
                        Failed; Passed includes children since registered; Absent is those not yet rebooked. A closed application, or one still waiting for its
                        test, counts only under Booked. Registered means a student was registered from the test; Enrolled, that the student is enrolled today.
                        Registered without test counts new children registered on Form #1 with a reason instead of a test, in the month registered and their
                        campus and class. The totals match the Admission Tests list for the same campus and class.
                    </p>
                </div>
            )}
        </div>
    );
}

function FunnelTable({ grid }: { grid: FunnelGrid }) {
    // Runs of columns sharing a group, for the top header row.
    const groups: { label: string; span: number }[] = [];
    for (const c of grid.columns) {
        const last = groups[groups.length - 1];
        if (last && last.label === (c.group ?? "")) last.span++;
        else groups.push({ label: c.group ?? "", span: 1 });
    }
    const th = "px-3 py-2 text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 whitespace-nowrap";
    const td = "px-3 py-2 text-[13px] text-right tabular-nums border-l border-t border-zinc-100 dark:border-zinc-800";
    const num = (n: number | undefined, strong = false) =>
        n ? <span className={strong ? "font-black" : "font-semibold"}>{n.toLocaleString()}</span> : <span className="text-zinc-300 dark:text-zinc-700">0</span>;
    // Opaque, so the sticky first column hides the numbers scrolling under it.
    const tone = (r: FunnelRow) =>
        r.level === "campus"
            ? "bg-zinc-100 dark:bg-zinc-800 font-black text-zinc-900 dark:text-zinc-50"
            : "bg-white dark:bg-zinc-950 font-medium text-zinc-700 dark:text-zinc-300";

    return (
        <div className="overflow-auto max-h-[70vh] rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <table className="min-w-full border-separate border-spacing-0">
                <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900">
                    <tr>
                        <th className={`${th} text-left sticky left-0 bg-zinc-50 dark:bg-zinc-900`} rowSpan={2}>
                            Campus / class · month booked
                        </th>
                        {groups.map((g, i) =>
                            g.label ? (
                                <th key={i} colSpan={g.span} className={`${th} text-center border-l border-b border-zinc-200 dark:border-zinc-800`}>
                                    {g.label}
                                </th>
                            ) : (
                                <th key={i} colSpan={g.span} className="border-l border-zinc-200 dark:border-zinc-800" />
                            ),
                        )}
                    </tr>
                    <tr>
                        {grid.columns.map((c) => (
                            <th key={c.key} className={`${th} text-right border-l border-b border-zinc-200 dark:border-zinc-800 ${c.subtotal ? "text-zinc-700 dark:text-zinc-200" : ""}`}>
                                {c.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {grid.rows.map((r) => (
                        <tr key={r.key} className={tone(r)}>
                            <td className={`${r.level === "campus" ? "pl-3" : "pl-7"} pr-4 py-2 text-[13px] whitespace-nowrap sticky left-0 ${tone(r)} border-t border-zinc-100 dark:border-zinc-800`}>
                                {r.label}
                            </td>
                            {grid.columns.map((c) => (
                                <td key={c.key} className={`${td} ${c.subtotal ? "bg-zinc-50/60 dark:bg-zinc-900/40" : ""}`}>
                                    {num(r.counts[c.key], r.level === "campus" || c.subtotal)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
                <tfoot className="sticky bottom-0 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                    <tr>
                        <td className="pl-3 pr-4 py-2.5 text-[12px] font-black uppercase tracking-widest sticky left-0 bg-zinc-900 dark:bg-zinc-100">Total</td>
                        {grid.columns.map((c) => (
                            <td key={c.key} className="px-3 py-2.5 text-[13px] text-right font-black tabular-nums">
                                {(grid.totals[c.key] ?? 0).toLocaleString()}
                            </td>
                        ))}
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
