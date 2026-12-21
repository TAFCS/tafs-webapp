"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, CheckSquare, Info, LayoutDashboard, Loader2, Search } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { toggleId } from "@/components/filters/filter-params";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { encodeParams, defaultsOf, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar, DateField, ExportButton, Segmented, STUDENT_STATUS_OPTIONS, Toggle } from "../_components/report-filter-bar";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { groupParam } from "../_components/export-dialog";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { downloadReportFile, reportExportErrorMessage } from "../_components/download-report";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import { formatRs, type PaginationMeta } from "../_components/report-utils";
import {
  SEVERITY_BANDS, SEVERITY_BY_ID, type SeverityBand,
} from "../_components/severity";
import { MonthStrip, StripLegend, type StripCell } from "./_components/month-strip";
import { SeverityBar, type SeverityDistributionRow } from "./_components/severity-bar";
import {
  DEFAULT_EXPORT_KEYS,
  isDefaultExportColumns,
  ExportColumnsDialog,
  type DefaulterExportColumn,
  type DefaulterExportFormat,
  type PdfPaper,
} from "./_components/export-columns-dialog";
import { NotifyDefaulterDialog, type LastNotified } from "./_components/notify-defaulter-dialog";
import { DefaulterAsOfPanel, DefaulterComparePanel, formatDay } from "./_components/defaulter-history-panel";
import { SnapshotPicker, resolveSnapshotId, snapshotsOn } from "./_components/snapshot-picker";
import { defaulterHistoryService, type SnapshotCatalog } from "@/lib/defaulter-history.service";
import { BulkNotifyDefaultersDialog } from "./_components/bulk-notify-dialog";
import {
  DEFAULTERS_QUICK_REPORTS,
  DEFAULTERS_SCHEMA,
  SORTS,
  VIEWS,
  type DefaultersValues,
  type View,
} from "./_components/defaulters-url";

/**
 * Quick picks for students no longer at the school. Quit is LEFT only —
 * expelled and graduated students are separate options, never part of it.
 */
const LEAVER_STATUSES = [
  { id: "LEFT", label: "Left (quit)", hint: "Students who left the school" },
  { id: "EXPELLED", label: "Expelled", hint: "Expelled students" },
  { id: "GRADUATED", label: "Graduated", hint: "Graduated students" },
] as const;
type LeaverStatus = (typeof LEAVER_STATUSES)[number]["id"];

type StudentRow = {
  cc: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  student_status: string;
  /** ARREARS: an active voucher already bundles real arrears. EXPIRING: no
   *  arrears yet, but the current voucher's own window has lapsed unpaid. */
  category: "ARREARS" | "EXPIRING";
  months_behind: number;
  severity: SeverityBand;
  arrears_outstanding: number;
  arrear_head_count: number;
  oldest_arrear_fee_date: string | null;
  oldest_arrear_month_label: string | null;
  lps_charged: number;
  lps_outstanding: number;
  lps_waived: number;
  lps_projected_next_voucher: number;
  unreleased_voucher_count: number;
  last_payment_date: string | null;
  days_since_last_payment: number | null;
  payments_last_6m: number;
  payments_last_12m: number;
  strip: StripCell[];
  arrear_months_in_window: number;
  arrear_months_outside_window: number;
  /** Owed on fees dated in the selected arrear month; null when no month is picked. */
  arrear_month_owed: number | null;
  /** TAFSD-764: fee month of the latest voucher ("YYYY-MM", "Nov 26"). */
  last_billed_month: string | null;
  last_billed_label: string | null;
  /** TAFSD-764: due months with no voucher yet; never in the arrears figure. */
  not_billed_labels: string[];
  not_billed_amount: number;
  /** TAFSD-764: months behind + unpaid billed months + months not billed yet. */
  months_unpaid_total: number;
  /** TAFSD-384: latest "Notify through app" for this student. */
  last_notified?: LastNotified | null;
};

type RollupRow = {
  class_id?: number | null;
  class_name?: string;
  campus_id?: number | null;
  campus?: string;
  in_scope_students: number;
  defaulter_count: number;
  defaulter_rate: number;
  band_counts: Record<SeverityBand, number>;
  months_behind_avg: number;
  months_behind_max: number;
  arrears_outstanding: number;
  arrears_avg: number;
  lps_projected: number;
};

type AgingRow = {
  band: SeverityBand;
  label: string;
  months_behind_label: string;
  student_count: number;
  share_of_defaulters: number;
  share_of_in_scope: number;
  arrears_outstanding: number;
  arrears_avg: number;
  arrears_max: number;
  lps_projected: number;
};

type Totals = {
  in_scope_students: number;
  defaulter_count: number;
  defaulter_rate: number;
  expiring_count: number;
  watch_count: number;
  defaulter_band_count: number;
  severe_count: number;
  critical_count: number;
  arrears_outstanding: number;
  arrear_head_count: number;
  months_behind_total: number;
  months_behind_avg: number;
  months_behind_max: number;
  lps_charged: number;
  lps_outstanding: number;
  lps_waived: number;
  lps_projected_next_voucher: number;
  months_behind_distribution: { mode: number[]; median: number };
};

export default function DefaultersReportPage() {
  return (
    <Suspense fallback={null}>
      <DefaultersReport />
    </Suspense>
  );
}

function DefaultersReport() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  // TAFSD-384: the row being notified, and sends made since the list loaded.
  const [notifyRow, setNotifyRow] = useState<StudentRow | null>(null);
  const [sentNow, setSentNow] = useState<Record<number, LastNotified>>({});
  const [selectedCcs, setSelectedCcs] = useState<Set<number>>(new Set());
  const [isBulkNotifyOpen, setIsBulkNotifyOpen] = useState(false);
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");

  // TAFSD-674: every filter and export option lives in the URL.
  const { values: f, set, replaceAll, qs } = useReportUrlState(DEFAULTERS_SCHEMA);
  const today = todayPk();
  const asOfDate = f.as_of || today;
  const view = f.view as View;
  const sortBy = f.sort;
  const stripMonths = Math.min(24, Math.max(1, Number(f.strip) || 12));
  const minMonthsBehind = Math.max(1, Number(f.min) || 1);
  const maxMonthsBehind = f.max;
  const arrearMonth = f.arrear_month;
  const severities = f.severity;
  const lastBilled = f.last_billed;
  const ccSearch = f.cc;
  const studentStatuses = f.student_status;
  // TAFSD-675: a day plus which of its saved lists (12:00 AM / 4:00 PM backup,
  // nightly); today with no pick is the live list. A second day compares.
  const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const [catalog, setCatalog] = useState<SnapshotCatalog | null>(null);
  useEffect(() => {
    defaulterHistoryService.snapshots().then(setCatalog).catch(() => setCatalog(null));
  }, []);
  const shownDay = isDay(f.day) && f.day < today ? f.day : today;
  const shownSnap = resolveSnapshotId(catalog, shownDay, f.snap);
  const compareDay = isDay(f.compare) && f.compare <= today ? f.compare : "";
  const compareSnap = compareDay ? resolveSnapshotId(catalog, compareDay, f.compare_snap) : null;
  const mode: "live" | "history" | "compare" = compareDay
    ? "compare"
    : shownDay < today || shownSnap != null
      ? "history"
      : "live";
  // One-click former-student lists (TAFSD-292). Picking one narrows the status
  // filter to exactly the picked leaver statuses; they combine with each other.
  // Unpicking the last one goes back to the page default (enrolled).
  const toggleLeaverStatus = (status: LeaverStatus) => {
    const picked = studentStatuses.filter((s): s is LeaverStatus => LEAVER_STATUSES.some((l) => l.id === s));
    const next = picked.includes(status) ? picked.filter((s) => s !== status) : [...picked, status];
    set({ student_status: next.length ? next : ["ENROLLED"] });
  };

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<StudentRow[] | RollupRow[] | AgingRow[]>([]);
  // The view `items` was fetched for. Switching tabs changes `view` a render
  // before the fetch effect even starts, so rendering off `view` alone would
  // hand the previous tab's rows to the new tab's table (student rows into
  // RollupTable has no defaulter_count, and crashes).
  const [itemsView, setItemsView] = useState<View | null>(null);
  const [columns, setColumns] = useState<{ label: string }[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [distribution, setDistribution] = useState<SeverityDistributionRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState<DefaulterExportFormat | null>(null);
  // TAFSD-301: the Students view's export asks which columns to include first.
  const [pickingColumnsFor, setPickingColumnsFor] = useState<DefaulterExportFormat | null>(null);

  const buildParams = useCallback(() => ({
    ...studentFilterParams(f),
    as_of_date: asOfDate,
    strip_months: stripMonths,
    min_months_behind: minMonthsBehind,
    max_months_behind: maxMonthsBehind.trim() ? Number(maxMonthsBehind.trim()) : undefined,
    arrear_month: arrearMonth || undefined,
    severity: severities.length ? severities.join(",") : undefined,
    last_billed_month: lastBilled.length ? lastBilled.join(",") : undefined,
    sort_by: sortBy,
    // Last billed ascending: held back longest first.
    sort_dir: sortBy === "student_name" || sortBy === "oldest_arrear" || sortBy === "last_billed" ? "asc" : "desc",
    view,
    cc: ccSearch.trim() ? Number(ccSearch.trim()) : undefined,
  }), [f, asOfDate, stripMonths, minMonthsBehind, maxMonthsBehind, arrearMonth, severities, lastBilled, sortBy, view, ccSearch]);

  useEffect(() => {
    setPage(1);
    setSelectedCcs(new Set());
  }, [buildParams, pageSize]);

  const currentStudentRows = useMemo(() => {
    return view === "students" ? (items as StudentRow[]) : [];
  }, [view, items]);

  const handleToggleSelect = useCallback((cc: number) => {
    setSelectedCcs((prev) => {
      const next = new Set(prev);
      if (next.has(cc)) next.delete(cc);
      else next.add(cc);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedCcs((prev) => {
      const allOnPage = currentStudentRows.map((r) => r.cc);
      const allSelected = allOnPage.length > 0 && allOnPage.every((cc) => prev.has(cc));
      const next = new Set(prev);
      if (allSelected) {
        allOnPage.forEach((cc) => next.delete(cc));
      } else {
        allOnPage.forEach((cc) => next.add(cc));
      }
      return next;
    });
  }, [currentStudentRows]);

  const handleNotifyAllPage = useCallback(() => {
    const allIds = currentStudentRows.map((r) => r.cc);
    setSelectedCcs(new Set(allIds));
    setIsBulkNotifyOpen(true);
  }, [currentStudentRows]);

  const selectedStudentsForNotify = useMemo(() => {
    const map = new Map<number, StudentRow>();
    currentStudentRows.forEach((r) => map.set(r.cc, r));
    return Array.from(selectedCcs)
      .map((cc) => map.get(cc))
      .filter((s): s is StudentRow => Boolean(s));
  }, [selectedCcs, currentStudentRows]);

  useEffect(() => {
    if (!canViewAnalytics || mode !== "live") {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const fetchRows = async () => {
      setIsLoading(true);
      const params = buildParams();
      try {
        const { data } = await api.get("/v1/financial-reports/defaulters", {
          params: { ...params, page, limit: pageSize },
        });
        if (cancelled) return;
        setItems(data?.data?.items ?? []);
        setItemsView(params.view);
        setColumns(data?.data?.columns ?? []);
        setPagination(data?.data?.pagination ?? null);
        setTotals(data?.data?.totals ?? null);
        setDistribution(data?.data?.severity_distribution ?? []);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load defaulters report");
        if (!cancelled) {
          setItems([]);
          setItemsView(params.view);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchRows();
    return () => {
      cancelled = true;
    };
  }, [buildParams, canViewAnalytics, page, pageSize, mode]);

  const handleExport = async (
    format: DefaulterExportFormat,
    columns?: DefaulterExportColumn[],
    monthsBack?: number,
    paper?: PdfPaper,
  ) => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    setIsExporting(format);
    try {
      await downloadReportFile(
        "/v1/financial-reports/defaulters/export",
        {
          ...buildParams(),
          format,
          breakdown_by_head: view === "students" && f.breakdown ? "true" : undefined,
          group_by: view === "students" ? groupParam(f.group) : undefined,
          columns: view === "students" && columns ? columns.join(",") : undefined,
          months_back: view === "students" && monthsBack ? monthsBack : undefined,
          paper: format === "pdf" ? paper : undefined,
        },
        `defaulters-${view}.${format}`,
      );
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export defaulters report"));
    } finally {
      setIsExporting(null);
    }
  };

  // TAFSD-675: filters a saved list can answer, as API params.
  const historyParams = {
    ...studentFilterParams(f),
    severity: severities.length ? severities.join(",") : undefined,
    min_months_behind: minMonthsBehind > 1 ? minMonthsBehind : undefined,
    max_months_behind: maxMonthsBehind.trim() ? Number(maxMonthsBehind.trim()) : undefined,
  };
  // Earlier list first: by day, then by the time of the picked list (latest / live counts as the end of the day).
  const sideKey = (day: string, snap: number | null) =>
    `${day} ${snap != null ? (snapshotsOn(catalog, day).find((x) => x.id === snap)?.taken_at ?? "") : "~"}`;
  const compareFirst = sideKey(compareDay, compareSnap) < sideKey(shownDay, shownSnap);
  const [compareFrom, compareFromId, compareTo, compareToId] = compareFirst
    ? [compareDay, compareSnap, shownDay, shownSnap]
    : [shownDay, shownSnap, compareDay, compareSnap];
  const historySort = ["months_behind", "arrears_outstanding", "student_name"].includes(sortBy) ? sortBy : "months_behind";

  const handleHistoryExport = async (format: "xlsx" | "csv") => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    setIsExporting(format);
    try {
      if (mode === "compare") {
        await downloadReportFile(
          "/v1/financial-reports/defaulters/compare/export",
          {
            ...historyParams,
            from: compareFrom,
            to: compareTo,
            from_id: compareFromId ?? undefined,
            to_id: compareToId ?? undefined,
            format,
          },
          `defaulters-${compareFrom}-to-${compareTo}.${format}`,
        );
      } else {
        await downloadReportFile(
          "/v1/financial-reports/defaulters/as-of/export",
          {
            ...historyParams,
            date: shownDay,
            snapshot_id: shownSnap ?? undefined,
            sort_by: historySort,
            sort_dir: historySort === "student_name" ? "asc" : "desc",
            format,
          },
          `defaulters-as-of-${shownDay}.${format}`,
        );
      }
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export the defaulters list"));
    } finally {
      setIsExporting(null);
    }
  };

  if (!canViewAnalytics) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center px-6">
        <LayoutDashboard className="h-12 w-12 text-zinc-300 mb-4" />
        <h2 className="text-xl font-bold text-zinc-800 dark:text-zinc-100">Access Restricted</h2>
        <p className="text-zinc-500 mt-2 max-w-md">
          You do not have permission to view financial reports.
        </p>
      </div>
    );
  }

  const modeMonths = totals?.months_behind_distribution?.mode ?? [];
  const encodeReport = (values: Partial<DefaultersValues>) =>
    encodeParams(DEFAULTERS_SCHEMA, { ...defaultsOf(DEFAULTERS_SCHEMA), ...values });
  const pickedColumns: DefaulterExportColumn[] = f.cols.length ? (f.cols as DefaulterExportColumn[]) : DEFAULT_EXPORT_KEYS;
  const monthsBack = Math.min(24, Math.max(1, Number(f.months_back) || stripMonths));
  const numberInput = "h-11 w-24 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400";
  const smallLabel = "text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em] ml-1";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
          Defaulters Report
        </h1>
        <p className="text-sm font-medium text-zinc-400 mt-1">
          Students carrying arrears across multiple months, ranked by how far behind they are.
        </p>
      </div>

      {notifyRow && (
        <NotifyDefaulterDialog
          cc={notifyRow.cc}
          studentName={notifyRow.student_name}
          asOfDate={asOfDate}
          onClose={() => setNotifyRow(null)}
          onSent={(last) => {
            setSentNow((prev) => ({ ...prev, [notifyRow.cc]: last }));
            setNotifyRow(null);
          }}
        />
      )}

      {isBulkNotifyOpen && selectedStudentsForNotify.length > 0 && (
        <BulkNotifyDefaultersDialog
          students={selectedStudentsForNotify}
          asOfDate={asOfDate}
          onClose={() => setIsBulkNotifyOpen(false)}
          onComplete={(results) => {
            setSentNow((prev) => ({ ...prev, ...results }));
            setSelectedCcs(new Set());
          }}
        />
      )}

      {pickingColumnsFor && (
        <ExportColumnsDialog
          format={pickingColumnsFor}
          breakdownByHead={f.breakdown}
          picked={pickedColumns}
          monthsBack={monthsBack}
          paper={f.paper as PdfPaper}
          onChange={({ picked, monthsBack: mb, paper }) =>
            set({
              ...(picked !== undefined && { cols: isDefaultExportColumns(picked) ? [] : picked }),
              ...(mb !== undefined && { months_back: mb === stripMonths ? "" : String(mb) }),
              ...(paper !== undefined && { paper }),
            })
          }
          asOfDate={asOfDate}
          onCancel={() => setPickingColumnsFor(null)}
          onExport={(columns, mb, paper) => {
            const format = pickingColumnsFor;
            setPickingColumnsFor(null);
            void handleExport(format, columns, mb, paper);
          }}
        />
      )}

      <QuickReports
        reports={DEFAULTERS_QUICK_REPORTS}
        currentQs={qs}
        encode={encodeReport}
        onApply={(report, values) => {
          replaceAll(values);
          if (report.opens === "columns" && access.can("export")) setPickingColumnsFor("xlsx");
        }}
      />

      <ReportFilterBar
        values={f}
        set={set}
        period={
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-start gap-4">
              <SnapshotPicker
                label="As of"
                day={shownDay}
                snapshotId={shownSnap}
                today={today}
                catalog={catalog}
                onChange={({ day, snap }) => set({ day: !day || day >= today ? "" : day, snap })}
              />
              <SnapshotPicker
                label="Compare with"
                day={compareDay}
                snapshotId={compareSnap}
                today={today}
                catalog={catalog}
                placeholder="Pick a day to see who joined or left the list."
                onChange={({ day, snap }) => set({ compare: day, compare_snap: snap })}
              />
              {compareDay && (
                <button
                  type="button"
                  onClick={() => set({ compare: "", compare_snap: "" })}
                  className="mt-[22px] h-11 px-3 rounded-xl text-xs font-bold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                >
                  Stop comparing
                </button>
              )}
              {mode !== "live" && !compareDay && (
                <button
                  type="button"
                  onClick={() => set({ day: "", snap: "" })}
                  className="mt-[22px] h-11 px-3 rounded-xl text-xs font-bold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                >
                  Back to the live list
                </button>
              )}
            </div>
            <span className="text-xs font-medium text-zinc-400 ml-1">
              {catalog?.set_up === false
                ? "Past days appear once the first list has been saved."
                : catalog?.days.length
                  ? `Now is worked out live. Saved lists go back to ${formatDay(catalog.days[0].date)}, each with the time it was taken.`
                  : "Now is worked out live. Saved lists show the time they were taken."}
            </span>
          </div>
        }
        who={
          <>
            <div className="flex flex-col gap-1.5">
              <span className={smallLabel}>Former students</span>
              <div className="flex items-center gap-1 h-11">
                {LEAVER_STATUSES.map((l) => {
                  const active = studentStatuses.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleLeaverStatus(l.id)}
                      title={l.hint}
                      className={`h-9 px-3 rounded-xl text-xs font-bold transition-colors ${
                        active
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {l.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className={smallLabel}>Months behind, from</span>
              <input
                type="number"
                min={1}
                max={60}
                value={minMonthsBehind}
                onChange={(e) => set({ min: String(Math.max(1, Number(e.target.value) || 1)) })}
                className={numberInput}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={smallLabel}>to</span>
              <input
                type="number"
                min={1}
                max={60}
                placeholder="no cap"
                value={maxMonthsBehind}
                onChange={(e) => set({ max: e.target.value.replace(/\D/g, "") })}
                className={numberInput}
              />
            </label>
            <div className="min-w-[190px]">
              <FilterDropdown
                label="Severity"
                icon={AlertTriangle}
                value={severities}
                options={SEVERITY_BANDS.map((b) => ({ id: b.id as string, label: `${b.label} (${b.monthsLabel})` }))}
                placeholder="All severities"
                onToggle={(id) => set({ severity: toggleId(severities, id) })}
                onSetValue={(ids) => set({ severity: ids })}
                onClear={() => set({ severity: [] })}
              />
            </div>
            {/* TAFSD-764: vouchers aren't generated for students who haven't paid, so
                separate them by the month of their latest voucher. Live list only: the
                saved lists don't carry it. */}
            {mode === "live" && (
            <div className="min-w-[190px]">
              <FilterDropdown
                label="Last billed"
                icon={CalendarClock}
                value={lastBilled}
                options={lastBilledOptions(asOfDate)}
                placeholder="Any month"
                onToggle={(id) => set({ last_billed: toggleId(lastBilled, id) })}
                onSetValue={(ids) => set({ last_billed: ids })}
                onClear={() => set({ last_billed: [] })}
              />
            </div>
            )}
          </>
        }
        more={
          <>
            {mode === "live" && (
              <DateField
                label="Fees dated before"
                value={asOfDate}
                onChange={(v) => set({ as_of: v === today ? "" : v })}
              />
            )}
            <label className="flex flex-col gap-1.5">
              <span className={smallLabel}>Owes the fee of month</span>
              <span className="flex items-center gap-1">
                <input
                  type="month"
                  value={arrearMonth}
                  onChange={(e) => set({ arrear_month: e.target.value })}
                  title="Only students who still owe a fee that fell due in this month"
                  className="h-11 w-44 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400"
                />
              </span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={`${smallLabel} flex items-center gap-1.5`}>
                <Search className="h-3 w-3" /> One student (C.C. #)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={ccSearch}
                onChange={(e) => set({ cc: e.target.value.replace(/\D/g, "") })}
                placeholder="Student C.C. #"
                className="h-11 w-32 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400"
              />
            </label>
          </>
        }
        moreActive={arrearMonth !== "" || ccSearch !== "" || f.as_of !== ""}
        whoActive={minMonthsBehind !== 1 || maxMonthsBehind !== "" || severities.length > 0 || lastBilled.length > 0}
        onClear={() => set({ min: "1", max: "", severity: [], last_billed: [], arrear_month: "", cc: "" })}
        show={
          mode === "compare" ? undefined : mode === "history" ? (
            <Segmented
              label="Sort by"
              value={(["months_behind", "arrears_outstanding", "student_name"].includes(sortBy) ? sortBy : "months_behind") as "months_behind" | "arrears_outstanding" | "student_name"}
              options={SORTS.filter((s) => ["months_behind", "arrears_outstanding", "student_name"].includes(s.id)) as { id: "months_behind" | "arrears_outstanding" | "student_name"; label: string }[]}
              onChange={(v) => set({ sort: v })}
            />
          ) : (
          <>
            <Segmented label="View" value={view} options={VIEWS} onChange={(v) => set({ view: v })} />
            {view === "students" && (
              <>
                <Segmented label="Sort by" value={sortBy as (typeof SORTS)[number]["id"]} options={SORTS} onChange={(v) => set({ sort: v })} />
                <label className="flex flex-col gap-1.5">
                  <span className={smallLabel}>Months shown</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={stripMonths}
                    onChange={(e) => set({ strip: String(Math.min(24, Math.max(1, Number(e.target.value) || 12))) })}
                    className={numberInput}
                  />
                </label>
              </>
            )}
          </>
          )
        }
        exportSlot={
          access.can("export") && mode !== "live" ? (
            <>
              <ExportButton
                label="Excel"
                onClick={() => void handleHistoryExport("xlsx")}
                disabled={isExporting !== null}
                busy={isExporting === "xlsx"}
              />
              <ExportButton
                label="CSV"
                onClick={() => void handleHistoryExport("csv")}
                disabled={isExporting !== null}
                busy={isExporting === "csv"}
              />
            </>
          ) : access.can("export") ? (
            <>
              {view === "students" && (
                <>
                  <Segmented
                    label="Group by"
                    value={f.group as "none" | "class" | "section" | "family" | "last_billed"}
                    options={[
                      { id: "none", label: "None" },
                      { id: "class", label: "Class" },
                      { id: "section", label: "Section" },
                      { id: "family", label: "Family" },
                      { id: "last_billed", label: "Last billed" },
                    ]}
                    onChange={(v) => set({ group: v })}
                  />
                  <Toggle
                    label="Break down by fee head"
                    title="In the exported file, list every fee head owed in each month with its own amount"
                    checked={f.breakdown}
                    onChange={(v) => set({ breakdown: v })}
                  />
                </>
              )}
              <ExportButton
                label="Excel"
                onClick={() => (view === "students" ? setPickingColumnsFor("xlsx") : handleExport("xlsx"))}
                disabled={isExporting !== null}
                busy={isExporting === "xlsx"}
              />
              <ExportButton
                label="CSV"
                onClick={() => (view === "students" ? setPickingColumnsFor("csv") : handleExport("csv"))}
                disabled={isExporting !== null}
                busy={isExporting === "csv"}
              />
              {/* TAFSD-417: a landscape print of the Excel sheet, students view only. */}
              {view === "students" && (
                <ExportButton
                  label="PDF"
                  onClick={() => setPickingColumnsFor("pdf")}
                  disabled={isExporting !== null}
                  busy={isExporting === "pdf"}
                />
              )}
            </>
          ) : undefined
        }
      />

      {mode === "history" && (
        <DefaulterAsOfPanel day={shownDay} snapshotId={shownSnap} params={historyParams} sortBy={historySort} />
      )}
      {mode === "compare" && (
        <DefaulterComparePanel
          from={compareFrom}
          fromId={compareFromId}
          to={compareTo}
          toId={compareToId}
          params={historyParams}
        />
      )}
      {mode === "live" && (
        <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-8 gap-4">
        <TotalTile
          label="Defaulters"
          value={(totals?.defaulter_count ?? 0).toLocaleString()}
          sub={`${totals?.defaulter_rate ?? 0}% of ${(totals?.in_scope_students ?? 0).toLocaleString()} in scope`}
        />
        <TotalTile
          label="Expired bills · unpaid"
          value={(totals?.expiring_count ?? 0).toLocaleString()}
          sub="past expiry date; becomes arrears on the next voucher"
        />
        <TotalTile label="Watch · 1 month" value={(totals?.watch_count ?? 0).toLocaleString()} />
        <TotalTile label="Defaulter · 2 months" value={(totals?.defaulter_band_count ?? 0).toLocaleString()} accent />
        <TotalTile label="Severe · 3 months" value={(totals?.severe_count ?? 0).toLocaleString()} accent />
        <TotalTile label="Critical · 4+ months" value={(totals?.critical_count ?? 0).toLocaleString()} accent />
        <TotalTile
          label="Arrears outstanding"
          value={formatRs(totals?.arrears_outstanding)}
          sub={`${(totals?.arrear_head_count ?? 0).toLocaleString()} unpaid heads`}
        />
        <TotalTile
          label="LPS on next voucher"
          value={formatRs(totals?.lps_projected_next_voucher)}
          sub={`Rs. 1,000 x ${(totals?.months_behind_total ?? 0).toLocaleString()} arrear months`}
          accent
        />
      </div>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] p-5 shadow-sm space-y-4">
        <SeverityBar rows={distribution} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 border-t border-zinc-100 dark:border-zinc-800 pt-3">
          <span>Avg <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{totals?.months_behind_avg ?? 0}</b> months behind</span>
          <span>Worst <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{totals?.months_behind_max ?? 0}</b> months</span>
          <span>Median <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{totals?.months_behind_distribution?.median ?? 0}</b></span>
          {modeMonths.length > 0 && (
            <span>Most common <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{modeMonths.join(", ")}</b> months</span>
          )}
          <span>LPS already charged <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{formatRs(totals?.lps_charged)}</b>, of which <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{formatRs(totals?.lps_outstanding)}</b> unpaid</span>
          <span>Waived <b className="text-zinc-700 dark:text-zinc-200 tabular-nums">{formatRs(totals?.lps_waived)}</b></span>
          {(totals?.expiring_count ?? 0) > 0 && (
            <span className="text-sky-600 dark:text-sky-400">
              <b className="tabular-nums">{totals?.expiring_count}</b> student{totals?.expiring_count === 1 ? " has an" : "s have an"} unpaid bill past its expiry date. It becomes arrears on their next voucher
            </span>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl p-4 text-sm border bg-zinc-50 border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300">
        <Info className="h-5 w-5 text-zinc-400 flex-shrink-0 mt-0.5" />
        <p>
          A student appears here only if a real voucher says so. <b>Defaulter</b> (and Watch/Severe/Critical)
          means an active voucher already has real arrears bundled into it — months behind counts the
          distinct months already charged Rs. 1,000 late payment surcharge each. <b>Expired bill</b> means
          the student&apos;s bill was not paid by its expiry date, so it can no longer be paid. Nothing has
          been carried forward yet; the amount becomes arrears when their next voucher is issued. It is an
          early warning, not a severity level. A student billed a whole year of fees on one voucher is <b>not</b>{" "}
          counted as many months behind just because that one bill is now overdue — only once the office
          actually rolls it forward as an arrear does it show up here, with the real count. These figures
          come from the voucher engine&apos;s own arrears ledger and will not match the arrears shown on
          the dashboard or a student&apos;s profile, which use two older and mutually inconsistent
          definitions. See{" "}
          <Link href="/financial-reports/fee-heads" className="font-bold underline underline-offset-2">
            Fee Heads
          </Link>{" "}
          for what was billed and{" "}
          <Link href="/financial-reports/deposits" className="font-bold underline underline-offset-2">
            Deposits
          </Link>{" "}
          for what was collected.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        {view === "students" && !isLoading && itemsView === "students" && currentStudentRows.length > 0 && (
          <div className="px-6 py-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/50 dark:bg-zinc-900/40">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="h-8 px-3 rounded-lg text-xs font-bold border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors shadow-sm flex items-center gap-1.5"
              >
                <CheckSquare className="h-3.5 w-3.5 text-zinc-500" />
                {currentStudentRows.length > 0 && currentStudentRows.every((r) => selectedCcs.has(r.cc))
                  ? "Deselect Page"
                  : `Select All on Page (${currentStudentRows.length})`}
              </button>

              {selectedCcs.size > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                    {selectedCcs.size.toLocaleString()} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCcs(new Set())}
                    className="text-xs font-semibold text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 underline"
                  >
                    Clear selection
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {access.can("defaulters.notify") && (
                <>
                  {selectedCcs.size > 0 ? (
                    <button
                      type="button"
                      onClick={() => setIsBulkNotifyOpen(true)}
                      className="h-8 px-3.5 rounded-lg text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-1.5"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      Notify Selected ({selectedCcs.size.toLocaleString()})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleNotifyAllPage}
                      className="h-8 px-3.5 rounded-lg text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-1.5"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      Notify All ({currentStudentRows.length})
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {view === "students" && columns.length > 0 && (
          <div className="px-6 py-3 border-b border-zinc-100 dark:border-zinc-800">
            <StripLegend columns={columns} />
          </div>
        )}
        <div className="overflow-x-auto">
          {isLoading || itemsView !== view ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-zinc-300" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm font-bold text-zinc-500 dark:text-zinc-400">
                No students are behind on payments for these filters.
              </p>
            </div>
          ) : view === "students" ? (
            <StudentsTable
              rows={(items as StudentRow[]).map((r) => (sentNow[r.cc] ? { ...r, last_notified: sentNow[r.cc] } : r))}
              onNotify={access.can("defaulters.notify") ? setNotifyRow : undefined}
              selectedCcs={selectedCcs}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
            />
          ) : view === "aging" ? (
            <AgingTable rows={items as AgingRow[]} />
          ) : (
            <RollupTable rows={items as RollupRow[]} isCampus={view === "by_campus"} />
          )}
        </div>
        {pagination && view !== "aging" && (
          <ReportPager
            page={page}
            pageSize={pageSize}
            pagination={pagination}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        )}
      </div>
        </>
      )}
    </div>
  );
}

// TAFSD-339: the student's status as its own column, so a widened status
// filter (Left, Expelled, Graduated…) reads at a glance.
const STATUS_LABEL: Record<string, string> = Object.fromEntries(STUDENT_STATUS_OPTIONS.map((o) => [o.id, o.label]));
const STATUS_CHIP: Record<string, string> = {
  ENROLLED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  LEFT: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  EXPELLED: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
  GRADUATED: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
};

/**
 * TAFSD-764: the fee months a student's latest voucher can be for — the 12
 * months ending at the as-of month, newest first ("2026-12" → "Dec 2026").
 */
function lastBilledOptions(asOfDate: string): { id: string; label: string }[] {
  const [y, m] = asOfDate.split("-").map(Number);
  if (!y || !m) return [];
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const end = y * 12 + (m - 1);
  return Array.from({ length: 12 }, (_, i) => {
    const idx = end - i;
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    return { id: `${year}-${String(month).padStart(2, "0")}`, label: `${names[month - 1]} ${year}` };
  });
}

const TH = "px-3 py-3 text-left text-[10px] font-black uppercase tracking-widest text-zinc-400 whitespace-nowrap";
const TD = "px-3 py-3 text-sm text-zinc-700 dark:text-zinc-200 whitespace-nowrap";

function NotifiedNote({ last }: { last: LastNotified }) {
  const d = new Date(last.sent_at);
  return (
    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1" title={last.sent_by_name ? `Sent by ${last.sent_by_name}` : undefined}>
      Notified {d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}
      {last.count > 1 ? ` · ${last.count}×` : ""}
    </p>
  );
}

function StudentsTable({
  rows,
  onNotify,
  selectedCcs,
  onToggleSelect,
  onToggleSelectAll,
}: {
  rows: StudentRow[];
  onNotify?: (row: StudentRow) => void;
  selectedCcs: Set<number>;
  onToggleSelect: (cc: number) => void;
  onToggleSelectAll: () => void;
}) {
  const allSelected = rows.length > 0 && rows.every((r) => selectedCcs.has(r.cc));
  const someSelected = rows.some((r) => selectedCcs.has(r.cc));

  return (
    <table className="w-full">
      <thead className="bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-800">
        <tr>
          <th className="w-10 px-3.5 py-3 text-left">
            <input
              type="checkbox"
              aria-label="Select all students on this page"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = someSelected && !allSelected;
              }}
              onChange={onToggleSelectAll}
              className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 text-primary focus:ring-primary/20 cursor-pointer"
            />
          </th>
          <th className={TH}>Student</th>
          <th className={TH}>Status</th>
          <th className={TH}>Class</th>
          <th className={TH}>Behind</th>
          <th className={TH}>Billing</th>
          <th className={TH}>Payment history</th>
          <th className={TH}>Oldest arrear</th>
          <th className={`${TH} text-right`}>Arrears</th>
          <th className={`${TH} text-right`}>LPS unpaid</th>
          <th className={`${TH} text-right`}>LPS next</th>
          <th className={TH}>Last payment</th>
          {onNotify && <th className={TH}>Notify</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows.map((row) => {
          const spec = SEVERITY_BY_ID[row.severity];
          const isSelected = selectedCcs.has(row.cc);
          return (
            <tr
              key={row.cc}
              className={`${isSelected ? "bg-primary/5 dark:bg-primary/10" : spec?.row ?? ""} transition-colors`}
            >
              <td className="w-10 px-3.5 py-3 text-left" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  aria-label={`Select ${row.student_name}`}
                  checked={isSelected}
                  onChange={() => onToggleSelect(row.cc)}
                  className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 text-primary focus:ring-primary/20 cursor-pointer"
                />
              </td>
              <td className={TD}>
                <p className="font-bold text-zinc-900 dark:text-zinc-50">{row.student_name}</p>
                <p className="text-[11px] text-zinc-400">
                  C.C. # {row.cc}
                  {row.gr_number ? ` · G.R. # ${row.gr_number}` : ""} · {row.campus}
                </p>
              </td>
              <td className={TD}>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                    STATUS_CHIP[row.student_status] ?? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {STATUS_LABEL[row.student_status] ?? row.student_status}
                </span>
              </td>
              <td className={TD}>
                <p className="font-semibold">{row.class_name || "—"}</p>
                <p className="text-[11px] text-zinc-400">{row.section || "—"}</p>
              </td>
              <td className={TD}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-black tabular-nums ${spec?.chip ?? ""}`}>
                    {row.category === "EXPIRING" ? "Expired bill" : `${row.months_behind} mo`}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {row.category === "EXPIRING"
                    ? "unpaid past expiry; arrears on next voucher"
                    : `${spec?.label} · ${row.arrear_head_count} head${row.arrear_head_count === 1 ? "" : "s"}`}
                </p>
              </td>
              {/* TAFSD-764: when they were last billed, and what is due but not billed. */}
              <td className={TD}>
                <p className="font-semibold whitespace-nowrap">
                  {row.last_billed_label ? `Last billed ${row.last_billed_label}` : "—"}
                </p>
                {row.not_billed_labels.length > 0 && (
                  <p
                    className="text-[11px] font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap"
                    title="Due, but no voucher was generated. Not included in the Arrears figure."
                  >
                    Not billed: {row.not_billed_labels.join(", ")}
                    {row.not_billed_amount > 0 ? ` (${formatRs(row.not_billed_amount)})` : ""}
                  </p>
                )}
                <p className="text-[11px] text-zinc-400 whitespace-nowrap">
                  {row.months_unpaid_total} month{row.months_unpaid_total === 1 ? "" : "s"} unpaid
                </p>
              </td>
              <td className={TD}>
                <MonthStrip cells={row.strip} />
                {row.arrear_months_outside_window > 0 && (
                  <p
                    className="text-[10px] font-bold text-zinc-400 mt-1"
                    title="Fees billed on one date can carry target months beyond this window — those arrear months cannot be drawn here."
                  >
                    +{row.arrear_months_outside_window} outside this window
                  </p>
                )}
              </td>
              <td className={TD}>
                <p className="font-semibold">{row.oldest_arrear_month_label ?? "—"}</p>
                <p className="text-[11px] text-zinc-400">{row.oldest_arrear_fee_date ?? ""}</p>
              </td>
              <td className={`${TD} text-right font-bold tabular-nums`}>
                {formatRs(row.arrears_outstanding)}
                {row.arrear_month_owed != null && (
                  <p className="text-[10px] font-bold text-red-600 dark:text-red-400">
                    {formatRs(row.arrear_month_owed)} from the selected month
                  </p>
                )}
              </td>
              <td className={`${TD} text-right tabular-nums`}>
                {formatRs(row.lps_outstanding)}
                {row.unreleased_voucher_count > 0 && (
                  <p
                    className="text-[10px] font-bold text-amber-600 dark:text-amber-400"
                    title="Vouchers billed but never released to the parent — they have not seen this charge."
                  >
                    {row.unreleased_voucher_count} unreleased
                  </p>
                )}
              </td>
              <td className={`${TD} text-right tabular-nums font-bold text-red-600 dark:text-red-400`}>
                {formatRs(row.lps_projected_next_voucher)}
              </td>
              <td className={TD}>
                {row.last_payment_date ? (
                  <>
                    <p className="font-semibold">{row.last_payment_date.slice(0, 10)}</p>
                    <p className="text-[11px] text-zinc-400">
                      {row.days_since_last_payment} days ago · {row.payments_last_12m} in 12mo
                    </p>
                  </>
                ) : (
                  <span className="text-[11px] font-black uppercase tracking-widest text-red-500">
                    Never paid
                  </span>
                )}
              </td>
              {onNotify && (
                <td className={TD}>
                  <button
                    type="button"
                    onClick={() => onNotify(row)}
                    title="Send this family a notice in the parent app about the outstanding fees"
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      row.last_notified
                        ? "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                        : "border-primary/30 text-primary hover:bg-primary/5"
                    }`}
                  >
                    <BellRing className="h-3.5 w-3.5" /> {row.last_notified ? "Notify again" : "Notify through app"}
                  </button>
                  {row.last_notified && <NotifiedNote last={row.last_notified} />}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function BandBar({ counts, total }: { counts: Record<SeverityBand, number>; total: number }) {
  if (!total) return null;
  return (
    <div className="flex h-2 w-32 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
      {SEVERITY_BANDS.map((b) =>
        counts[b.id] ? (
          <div
            key={b.id}
            className={b.bar}
            style={{ width: `${(counts[b.id] / total) * 100}%` }}
            title={`${b.label}: ${counts[b.id]}`}
          />
        ) : null,
      )}
    </div>
  );
}

function RollupTable({ rows, isCampus }: { rows: RollupRow[]; isCampus: boolean }) {
  return (
    <table className="w-full">
      <thead className="bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-800">
        <tr>
          <th className={TH}>{isCampus ? "Campus" : "Class"}</th>
          <th className={`${TH} text-right`}>Defaulters</th>
          <th className={`${TH} text-right`}>Rate</th>
          <th className={TH}>Severity mix</th>
          <th className={`${TH} text-right`}>Avg behind</th>
          <th className={`${TH} text-right`}>Worst</th>
          <th className={`${TH} text-right`}>Arrears</th>
          <th className={`${TH} text-right`}>Avg arrears</th>
          <th className={`${TH} text-right`}>LPS next</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows.map((row) => (
          <tr key={`${row.campus_id ?? row.class_id}-${row.campus ?? row.class_name}`}>
            <td className={`${TD} font-bold text-zinc-900 dark:text-zinc-50`}>
              {isCampus ? row.campus : row.class_name}
            </td>
            <td className={`${TD} text-right tabular-nums font-bold`}>
              {row.defaulter_count.toLocaleString()}
              <span className="text-zinc-400 font-medium"> / {row.in_scope_students.toLocaleString()}</span>
            </td>
            <td className={`${TD} text-right tabular-nums font-bold`}>{row.defaulter_rate}%</td>
            <td className={TD}>
              <BandBar counts={row.band_counts} total={row.defaulter_count} />
            </td>
            <td className={`${TD} text-right tabular-nums`}>{row.months_behind_avg}</td>
            <td className={`${TD} text-right tabular-nums`}>{row.months_behind_max}</td>
            <td className={`${TD} text-right tabular-nums font-bold`}>{formatRs(row.arrears_outstanding)}</td>
            <td className={`${TD} text-right tabular-nums`}>{formatRs(row.arrears_avg)}</td>
            <td className={`${TD} text-right tabular-nums text-red-600 dark:text-red-400`}>
              {formatRs(row.lps_projected)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AgingTable({ rows }: { rows: AgingRow[] }) {
  return (
    <table className="w-full">
      <thead className="bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-800">
        <tr>
          <th className={TH}>Band</th>
          <th className={`${TH} text-right`}>Students</th>
          <th className={`${TH} text-right`}>% of defaulters</th>
          <th className={`${TH} text-right`}>% of all students</th>
          <th className={`${TH} text-right`}>Arrears</th>
          <th className={`${TH} text-right`}>Avg</th>
          <th className={`${TH} text-right`}>Worst</th>
          <th className={`${TH} text-right`}>LPS next</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows.map((row) => {
          const spec = SEVERITY_BY_ID[row.band];
          return (
            <tr key={row.band} className={spec?.row ?? ""}>
              <td className={TD}>
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-black ${spec?.chip ?? ""}`}>
                  {row.label}
                </span>
                <span className="ml-2 text-[11px] font-bold text-zinc-400 tabular-nums">
                  {row.months_behind_label} month{row.months_behind_label === "1" ? "" : "s"}
                </span>
              </td>
              <td className={`${TD} text-right tabular-nums font-bold`}>{row.student_count.toLocaleString()}</td>
              <td className={`${TD} text-right tabular-nums`}>{row.share_of_defaulters}%</td>
              <td className={`${TD} text-right tabular-nums`}>{row.share_of_in_scope}%</td>
              <td className={`${TD} text-right tabular-nums font-bold`}>{formatRs(row.arrears_outstanding)}</td>
              <td className={`${TD} text-right tabular-nums`}>{formatRs(row.arrears_avg)}</td>
              <td className={`${TD} text-right tabular-nums`}>{formatRs(row.arrears_max)}</td>
              <td className={`${TD} text-right tabular-nums text-red-600 dark:text-red-400`}>
                {formatRs(row.lps_projected)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
