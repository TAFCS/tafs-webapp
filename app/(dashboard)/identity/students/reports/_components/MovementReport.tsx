"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Info, Loader2, X } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { ReportToolbar, choices } from "@/components/reports/report-toolbar";
import { DateField, Segmented } from "@/app/(dashboard)/financial-reports/_components/report-filter-bar";
import { OptionChoice, ReportExport } from "@/components/reports/report-export";
import { useStudentAccess } from "@/hooks/use-student-access";
import { Button, Checkbox } from "@/components/ui";
import { toggleId } from "@/components/filters/filter-params";
import {
    movementParams,
    movementService,
    type MovementCellStudent,
    type MovementDeparture,
    type MovementFilters,
    type MovementGrid,
    type MovementMeasure,
    type StrengthColumn,
    type StrengthRow,
} from "@/lib/student-reports.service";
import { StrengthTable } from "./StrengthTable";

const parseIds = (raw: string | null) => (raw ?? "").split(",").map(Number).filter((id) => Number.isInteger(id) && id > 0);
const MEASURES: { id: MovementMeasure; label: string }[] = [
    { id: "both", label: "Both, with net" },
    { id: "admissions", label: "Admissions" },
    { id: "withdrawals", label: "Withdrawals" },
];
const DEPARTURES: { id: MovementDeparture; label: string }[] = [
    { id: "LEFT", label: "Left" },
    { id: "EXPELLED", label: "Expelled" },
    { id: "GRADUATED", label: "Graduated" },
];

export const pktToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
/** 1 August of the current session. */
export const sessionStart = (today: string) => {
    const y = Number(today.slice(0, 4));
    return `${Number(today.slice(5, 7)) >= 8 ? y : y - 1}-08-01`;
};
const shortDate = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * TAFSD-453: Admissions and Withdrawals (report C). Admissions by date of
 * admission; withdrawals on the day the student was marked as left. Rows by
 * campus or class, columns by month or session, every number opens its students.
 */
export function MovementReport() {
    const dispatch = useAppDispatch();
    const { items: campuses } = useAppSelector((s) => s.campuses);
    const { items: classes } = useAppSelector((s) => s.classes);

    const params = useSearchParams();
    const pathname = usePathname();
    const router = useRouter();
    const [filters, setFilters] = useState<MovementFilters>(() => {
        const today = pktToday();
        const measure = params.get("measure");
        const departures = DEPARTURES.filter((d) => params.get("departures")?.split(",").includes(d.id)).map((d) => d.id);
        const date = (key: string, fallback: string) => /^\d{4}-\d{2}-\d{2}$/.test(params.get(key) ?? "") ? params.get(key)! : fallback;
        return {
            campus_id: parseIds(params.get("campus_id")), class_id: parseIds(params.get("class_id")),
            measure: measure === "admissions" || measure === "withdrawals" ? measure : "both",
            rows: params.get("rows") === "campus" ? "campus" : "class",
            period: params.get("period") === "session" ? "session" : "month",
            from: date("from", sessionStart(today)), to: date("to", today),
            departures: departures.length ? departures : ["LEFT"],
        };
    });
    useEffect(() => {
        const qs = new URLSearchParams({ report: "movement", ...movementParams(filters) }).toString();
        if (qs !== params.toString()) router.replace(pathname + "?" + qs, { scroll: false });
    }, [filters, params, pathname, router]);
    const [grid, setGrid] = useState<MovementGrid | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cell, setCell] = useState<{ row?: string; column?: string; title: string } | null>(null);
    const access = useStudentAccess();
    const [part, setPart] = useState<"summary" | "list">("summary");

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchClasses());
    }, [dispatch]);

    useEffect(() => {
        if (!filters.from || !filters.to) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        movementService
            .grid(filters)
            .then((g) => !cancelled && setGrid(g))
            .catch((e) => !cancelled && setError(e?.response?.data?.message || "Could not load the report."))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [filters]);

    const set = <K extends keyof MovementFilters>(key: K, value: MovementFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
    const campusOptions = campuses.map((c: { id: number; campus_name: string }) => ({ id: c.id, label: c.campus_name }));
    const classOptions = classes.map((c: { id: number; description: string }) => ({ id: c.id, label: c.description }));

    const openCell = ({ row, column }: { row?: StrengthRow; column?: StrengthColumn }) => {
        const where = row ? (row.level === "class" ? `${row.campus} · ${row.label}` : row.label) : "All campuses";
        const what = column ? [column.group, column.label].filter(Boolean).join(" · ") : null;
        setCell({ row: row?.key, column: column?.key, title: what ? `${where} — ${what}` : where });
    };
    const cellQuery = useMemo(() => (cell ? { row: cell.row, column: cell.column } : null), [cell]);
    const loadCell = useCallback(() => movementService.cellStudents(filters, cellQuery ?? {}), [filters, cellQuery]);

    return (
        <div className="min-w-0 space-y-5">
            <ReportToolbar
                page="student-movement"
                period={<div className="flex flex-wrap items-end gap-2">
                    <DateField label="From" value={filters.from} max={filters.to} onChange={(v) => v && set("from", v)} />
                    <DateField label="To" value={filters.to} min={filters.from} onChange={(v) => v && set("to", v)} />
                </div>}
                filters={[
                    choices("Campus", filters.campus_id, campusOptions, (v) => set("campus_id", v), "All campuses"),
                    choices("Class", filters.class_id, classOptions, (v) => set("class_id", v), "All classes"),
                ]}
                onClear={() => setFilters((f) => ({ ...f, campus_id: [], class_id: [] }))}
                show={<>
                    <Segmented label="Show" value={filters.measure} options={MEASURES} onChange={(v) => set("measure", v)} />
                    <Segmented label="Rows" value={filters.rows} options={[{ id: "campus", label: "Campus" }, { id: "class", label: "+ Class" }]} onChange={(v) => set("rows", v)} />
                    <Segmented label="Columns" value={filters.period} options={[{ id: "month", label: "Month by month" }, { id: "session", label: "Session by session" }]} onChange={(v) => set("period", v)} />
                    {filters.measure !== "admissions" && (
                        <fieldset className="min-w-0">
                            <legend className="text-xs font-medium text-ink-2">Count as withdrawals</legend>
                            <div className="flex min-h-9 flex-wrap items-center gap-3">
                                {DEPARTURES.map((d) => (
                                    <label key={d.id} className="flex items-center gap-1.5 text-[13px] text-ink">
                                        <Checkbox checked={filters.departures.includes(d.id)}
                                            disabled={filters.departures.length === 1 && filters.departures.includes(d.id)}
                                            title="Keep at least one withdrawal type selected"
                                            onChange={() => set("departures", toggleId(filters.departures, d.id))} />
                                        {d.label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    )}
                </>}
                exportSlot={<>
                    <GlanceToggle on={false} keep={filters} />
                    {access.can("export") && (
                        <ReportExport
                            report={part === "list" ? "movement-list" : "movement"}
                            name="Admissions & withdrawals"
                            path="/v1/student-reports/movement/export"
                            params={{ ...movementParams(filters), part }}
                            fileName={`admissions-withdrawals${part === "list" ? "-list" : ""}-${filters.from}-to-${filters.to}`}
                            disabledReason={(!grid || loading || !!error) && "Wait for the report to load"}
                            options={
                                <OptionChoice
                                    label="What to download"
                                    value={part}
                                    options={[{ id: "summary", label: "Summary (counts)" }, { id: "list", label: "Student list" }]}
                                    columns={2}
                                    onChange={setPart}
                                />
                            }
                        />
                    )}
                </>}
            />
            {error && <p className="rounded-xl bg-bad-tint text-bad text-sm px-4 py-3">{error}</p>}
            {!grid && loading && (
                <div className="py-20 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
                </div>
            )}
            {grid && !error && grid.student_count === 0 && !loading && (
                <p className="py-16 text-center text-sm text-ink-3">No admissions or withdrawals in these dates.</p>
            )}
            {grid && !error && grid.student_count > 0 && (
                <div className={loading ? "opacity-60 transition-opacity" : ""}>
                    <StrengthTable grid={grid} onCell={openCell} totalLabel={grid.total_label} />
                    {grid.notes.map((n) => (
                        <p key={n} className="mt-2 flex items-start gap-1.5 text-xs text-warn">
                            <Info className="h-3.5 w-3.5 shrink-0 mt-px" /> {n}.
                        </p>
                    ))}
                    <p className="mt-2 text-xs text-ink-3">
                        Admissions count by date of admission, whatever the student&apos;s status now. Withdrawals count on the day the student was marked as left, in the class they left.
                        {filters.measure === "both" && " Net = admitted minus withdrawn."} Click any number to see the students.
                    </p>
                </div>
            )}

            {cell && cellQuery && (
                <MovementStudentsPanel key={`${cell.row ?? ""}|${cell.column ?? ""}`} load={loadCell} title={cell.title} onClose={() => setCell(null)} />
            )}
        </div>
    );
}

/**
 * TAFSD-891: At a Glance is a view of Admissions & Withdrawals, not a report of its own. This
 * button sits beside the exports in both views and swaps between them, keeping the dates,
 * campuses and classes. It is pressed (ink) while At a Glance is open.
 */
export function GlanceToggle({ on, keep }: { on: boolean; keep: { from: string; to: string; campus_id: number[]; class_id: number[] } }) {
    const router = useRouter();
    const pathname = usePathname();
    const swap = () => {
        const p = new URLSearchParams({ report: on ? "movement" : "glance", from: keep.from, to: keep.to });
        if (keep.campus_id.length) p.set("campus_id", keep.campus_id.join(","));
        if (keep.class_id.length) p.set("class_id", keep.class_id.join(","));
        router.push(`${pathname}?${p}`, { scroll: false });
    };
    return (
        <Button variant={on ? "ink" : "secondary"} aria-pressed={on} onClick={swap}>
            At a glance
        </Button>
    );
}

/** The students behind a number. TAFSD-730 / TAFSD-734: At a Glance opens the same panel. */
export function MovementStudentsPanel({
    load,
    title,
    onClose,
}: {
    /** Keep it stable (useCallback): the panel reloads when it changes. */
    load: () => Promise<{ total: number; truncated: boolean; items: MovementCellStudent[] }>;
    title: string;
    onClose: () => void;
}) {
    const [data, setData] = useState<{ total: number; truncated: boolean; items: MovementCellStudent[] } | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        load()
            .then((d) => !cancelled && setData(d))
            .catch((e) => !cancelled && setError(e?.response?.data?.message || "Could not load the students."));
        return () => {
            cancelled = true;
        };
    }, [load]);

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
            <div className="h-full w-full max-w-xl bg-canvas shadow-window flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-3 p-5 border-b border-line">
                    <div>
                        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
                        <p className="text-xs text-ink-3 mt-0.5">
                            {data ? `${data.total.toLocaleString()} student${data.total === 1 ? "" : "s"}` : "Loading…"}
                            {data?.truncated && ` · showing the first ${data.items.length.toLocaleString()}`}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-ink-3 hover:bg-fill">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="flex-1 overflow-auto">
                    {error && <p className="p-5 text-sm text-bad">{error}</p>}
                    {!data && !error && (
                        <div className="p-10 flex justify-center">
                            <Loader2 className="h-5 w-5 animate-spin text-ink-3" />
                        </div>
                    )}
                    {data && (
                        <table className="w-full text-xs">
                            <thead className="sticky top-0 bg-sunken text-xs font-medium text-ink-3">
                                <tr>
                                    <th className="text-left px-4 py-2">Student</th>
                                    <th className="text-left px-2 py-2">Class</th>
                                    <th className="text-left px-2 py-2">What</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.items.map((s, i) => (
                                    <tr key={`${s.cc}-${s.type}-${i}`} className="border-t border-line align-top">
                                        <td className="px-4 py-2">
                                            <Link href={`/identity/students?cc=${s.cc}`} className="font-semibold text-ink hover:text-brand">
                                                {s.full_name || `C.C. # ${s.cc}`}
                                            </Link>
                                            <div className="text-xs text-ink-3">
                                                C.C. # {s.cc}
                                                {s.gr_number ? ` · G.R. # ${s.gr_number}` : ""} · now {s.status.replace(/_/g, " ").toLowerCase()}
                                            </div>
                                        </td>
                                        <td className="px-2 py-2 text-ink-2">
                                            {[s.class_name, s.section].filter(Boolean).join(" ") || "Not recorded"}
                                            <div className="text-xs text-ink-3">{s.campus}</div>
                                        </td>
                                        <td className="px-2 py-2">
                                            <div className={`text-xs font-semibold ${s.type === "ADMITTED" ? "text-ok" : "text-bad"}`}>
                                                {s.type_label} · {shortDate(s.date)}
                                            </div>
                                            {s.note && <div className="text-xs text-ink-3">{s.note}</div>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}
