"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Info, LayoutDashboard, Sigma } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { choices } from "@/components/reports/report-toolbar";
import { FinancialHeader } from "../_components/report-tabs";
import { STUDENT_FILTER_SCHEMA, studentFilterParams, todayPk, type Schema } from "@/lib/report-url-params";
import { ReportFilterBar, MonthsShown } from "../_components/report-filter-bar";
import { StudentSearch, studentPickFilter } from "../_components/student-pick";
import { DEFAULTER_CRITERIA_SCHEMA, NO_DEFAULTER_CRITERIA, defaulterCriteriaFilters, defaulterCriteriaParams } from "../_components/defaulter-criteria";
import { useReportUrlState } from "../_components/use-report-url-state";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { AsOfPeriod, ComparePanel, SortBy, sortNote, useComparison, type CompareLine } from "../_components/report-compare";
import { comparePeriod, sortRows, type SortOption } from "@/lib/report-compare";
import { ReportNote, ReportTable, ReportTiles, TH } from "../_components/report-layout";
import { ReportExport } from "@/components/reports/report-export";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import { formatRs, type PaginationMeta } from "../_components/report-utils";

const FEE_STATUSES = [
  { id: "NOT_ISSUED", label: "Not issued" },
  { id: "ISSUED", label: "Issued" },
  { id: "PARTIALLY_PAID", label: "Partially paid" },
  { id: "PAID", label: "Paid" },
  { id: "DISCOUNT", label: "Discount" },
] as const;

const STATUS_LEGEND = [
  { status: "NOT_ISSUED", label: "Not issued", dot: "bg-line-strong", hint: "scheduled but not yet put on a voucher" },
  { status: "ISSUED", label: "Issued", dot: "bg-brand", hint: "billed on a voucher, still unpaid" },
  { status: "PAID", label: "Paid", dot: "bg-ok", hint: "fully paid" },
] as const;

const STATUS_LEGEND_SECONDARY = [
  { status: "PARTIALLY_PAID", label: "Partially paid", dot: "bg-warn" },
  { status: "DISCOUNT", label: "Discount", dot: "bg-brand-ink" },
] as const;

const ALL_STATUS_DOTS = [
  ...STATUS_LEGEND,
  ...STATUS_LEGEND_SECONDARY.map((s) => ({ ...s, hint: s.label.toLowerCase() })),
] as const;

type MatrixColumn = {
  year: number;
  month: number;
  label: string;
};

type MatrixHeadCell = {
  id: number;
  fee_type: string;
  amount: number;
  status: string;
};

type MatrixRow = {
  cc: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  cells: MatrixHeadCell[][];
  row_total: number;
};

type MatrixTotals = {
  student_count: number;
  column_totals: number[];
  grand_total: number;
};

const compareLines = (t: MatrixTotals | null): CompareLine[] => [
  { label: "Students", value: t?.student_count ?? 0 },
  { label: "Grand total", value: t?.grand_total ?? 0, money: true },
];

const SORTS: SortOption<MatrixRow>[] = [
  { id: "total", label: "Total", by: (r) => r.row_total },
  { id: "name", label: "Student name", by: (r) => r.student_name, ascending: true },
  { id: "class", label: "Class", by: (r) => r.class_name + " " + r.section, ascending: true },
];

type DistributionStats = {
  count: number;
  sum: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  mode: number[];
  variance_population: number;
  variance_sample: number;
  stddev_population: number;
  stddev_sample: number;
};

type FeeTypeStatistics = DistributionStats & {
  fee_type_id: number;
  fee_type: string;
};

type MatrixStatistics = {
  student_totals: DistributionStats;
  fee_amounts: DistributionStats;
  by_fee_type: FeeTypeStatistics[];
  truncated: boolean;
};

function statusDotClass(status: string): string {
  return ALL_STATUS_DOTS.find((s) => s.status === status)?.dot ?? "bg-line-strong";
}

function formatMode(mode: number[]): string {
  if (mode.length === 0) return "No repeats";
  const shown = mode.slice(0, 3).map((v) => formatRs(v));
  const extra = mode.length > 3 ? ` +${mode.length - 3} more` : "";
  return shown.join(", ") + extra;
}

function addMonths(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

const YEAR_MONTH = /^\d{4}-\d{2}$/;

/** TAFSD-674: the Fee Matrix's filters, in the URL like every other tab. */
const FEE_MATRIX_SCHEMA = {
  ...STUDENT_FILTER_SCHEMA,
  // Fee months, YYYY-MM. Empty = the twelve months ending this month.
  from: { kind: "text" },
  to: { kind: "text" },
  fee_status: { kind: "list", allowed: FEE_STATUSES.map((s) => s.id) },
  cc: { kind: "text" },
  // TAFSD-813: the Defaulters filters: who is behind, and by how much.
  ...DEFAULTER_CRITERIA_SCHEMA,
  // TAFSD-853: a month to compare the totals with, and the order of the rows on the page.
  compare: { kind: "text" },
  sort: { kind: "text" },
} as const satisfies Schema;

export default function FeeMatrixReportPage() {
  return (
    <Suspense fallback={null}>
      <FeeMatrixReport />
    </Suspense>
  );
}

function FeeMatrixReport() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");

  const { values: f, set } = useReportUrlState(FEE_MATRIX_SCHEMA);
  const thisMonth = todayPk().slice(0, 7);
  const toMonth = YEAR_MONTH.test(f.to) ? f.to : thisMonth;
  const fromMonth = YEAR_MONTH.test(f.from) ? f.from : addMonths(toMonth, -11);
  const selectedCc = /^\d+$/.test(f.cc) ? Number(f.cc) : null;
  const setSelectedCc = (cc: number | null) => set({ cc: cc == null ? "" : String(cc) });

  const [studentNames, setStudentNames] = useState<Record<number, string>>({});

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [columns, setColumns] = useState<MatrixColumn[]>([]);
  const [items, setItems] = useState<MatrixRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<MatrixTotals | null>(null);
  const [statistics, setStatistics] = useState<MatrixStatistics | null>(null);
  const [showStats, setShowStats] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  const buildParams = useCallback(() => ({
    ...studentFilterParams(f),
    from_month: fromMonth,
    to_month: toMonth,
    cc: selectedCc ?? undefined,
    status: f.fee_status.length ? f.fee_status.join(",") : undefined,
    ...defaulterCriteriaParams(f),
  }), [f, fromMonth, toMonth, selectedCc]);

  useEffect(() => {
    setPage(1);
  }, [buildParams, pageSize]);

  const rangeValid = fromMonth <= toMonth;
  const monthNo = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5));
  const monthsShown = Math.max(1, monthNo(toMonth) - monthNo(fromMonth) + 1);

  useEffect(() => {
    if (!canViewAnalytics) {
      setIsLoading(false);
      return;
    }
    if (!rangeValid) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const fetchRows = async () => {
      setIsLoading(true);
      try {
        const { data } = await api.get("/v1/financial-reports/fee-matrix", {
          params: { ...buildParams(), page, limit: pageSize },
        });
        if (cancelled) return;
        setColumns(data?.data?.columns ?? []);
        setItems(data?.data?.items ?? []);
        setPagination(data?.data?.pagination ?? null);
        setTotals(data?.data?.totals ?? null);
        setStatistics(data?.data?.statistics ?? null);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load fee matrix report");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchRows();
    return () => {
      cancelled = true;
    };
  }, [buildParams, canViewAnalytics, page, pageSize, rangeValid]);

  const comparing = useMemo(() => comparePeriod(fromMonth, toMonth, f.compare), [fromMonth, toMonth, f.compare]);
  const loadCompare = useMemo(
    () =>
      comparing && canViewAnalytics
        ? () =>
            api
              .get("/v1/financial-reports/fee-matrix", { params: { ...buildParams(), from_month: comparing.from, to_month: comparing.to, page: 1, limit: 1 } })
              .then(({ data }) => compareLines(data?.data?.totals ?? null))
        : null,
    [comparing, canViewAnalytics, buildParams],
  );
  const compared = useComparison(loadCompare);

  if (!canViewAnalytics) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center px-6">
        <LayoutDashboard className="h-12 w-12 text-ink-3 mb-4" />
        <h2 className="text-xl font-semibold text-ink">Access restricted</h2>
        <p className="text-ink-3 mt-2 max-w-md">
          You do not have permission to view financial reports.
        </p>
      </div>
    );
  }

  const rangeLabel = columns.length
    ? `${columns[0].label} – ${columns[columns.length - 1].label}`
    : "";

  return (
    <div className="min-w-0 space-y-5">
      <FinancialHeader title="Fee matrix" subtitle="Compare monthly fees for each student, including discounts and excluding late payment surcharges." />

      <ReportFilterBar
        values={f}
        set={set}
        period={<AsOfPeriod label="Fee months" type="month" from={fromMonth} to={toMonth} compare={f.compare} onChange={set} />}
        filters={[
          choices("Fee status", f.fee_status, FEE_STATUSES.map(({ id, label }) => ({ id, label })), (fee_status) => set({ fee_status }), "All statuses"),
          studentPickFilter(selectedCc == null ? [] : [selectedCc], studentNames, () => setSelectedCc(null)),
          ...defaulterCriteriaFilters({ idPrefix: "fee-matrix-defaulters", values: f, set, today: todayPk() }),
        ]}
        search={
          <StudentSearch
            id="fee-matrix-student-search"
            onAdd={(s) => {
              setStudentNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? "" }));
              setSelectedCc(s.cc);
            }}
          />
        }
        onClear={() => set({ fee_status: [], cc: "", ...NO_DEFAULTER_CRITERIA })}
        show={
          <>
            <SortBy options={SORTS} value={f.sort} onChange={(sort) => set({ sort })} />
            <MonthsShown value={monthsShown} onChange={(n) => set({ from: addMonths(toMonth, 1 - n), to: toMonth })} />
          </>
        }
        exportSlot={
          access.can("export") ? (
            <ReportExport
              report="fee-matrix"
              name="Fee matrix"
              path="/v1/financial-reports/fee-matrix/export"
              params={buildParams()}
              fileName={`fee-matrix-${fromMonth}-to-${toMonth}`}
              disabledReason={!rangeValid && "From month must be on or before to month"}
            />
          ) : undefined
        }
      />

      {!rangeValid && (
        <ReportNote tone="bad" icon={Info}>From month must be on or before to month.</ReportNote>
      )}

      <ReportTiles>
        <TotalTile label="Students" value={(totals?.student_count ?? 0).toLocaleString()} />
        <TotalTile label="Grand total" value={formatRs(totals?.grand_total)} accent />
        <TotalTile label="Range" value={rangeLabel || "—"} sub={`${columns.length} month${columns.length === 1 ? "" : "s"}`} />
      </ReportTiles>

      {comparing && (
        <ComparePanel
          now={{ from: fromMonth, to: toMonth }}
          then={comparing}
          nowLines={isLoading ? null : compareLines(totals)}
          thenLines={compared.data}
          loading={compared.loading}
          failed={compared.failed}
        />
      )}

      <div className="bg-canvas border border-line rounded-xl p-4 space-y-2">
        <p className="text-xs font-medium text-ink-3">Cell status legend</p>
        <div className="flex flex-col gap-1.5">
          {STATUS_LEGEND.map((s) => (
            <div key={s.status} className="flex items-center gap-2 text-sm">
              <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${s.dot}`} />
              <span className="font-semibold text-ink-2">{s.label}</span>
              <span className="text-ink-3">— {s.hint}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-3">
          {STATUS_LEGEND_SECONDARY.map((s, i) => (
            <span key={s.status} className="inline-flex items-center gap-1.5 mr-3">
              <span className={`h-1.5 w-1.5 rounded-full inline-block ${s.dot}`} />
              {s.label.toLowerCase()}
              {i < STATUS_LEGEND_SECONDARY.length - 1 && " and"}
            </span>
          ))}
          are present too, just less common in most filters.
        </p>
      </div>

      {statistics && (
        <div className="overflow-hidden rounded-xl border border-line bg-canvas">
          <button
            type="button"
            onClick={() => setShowStats((v) => !v)}
            className="w-full flex items-center justify-between px-6 py-4"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-ink-2">
              <Sigma className="h-4 w-4 text-ink-3" /> Statistics for the current filters
            </span>
            {showStats ? <ChevronUp className="h-4 w-4 text-ink-3" /> : <ChevronDown className="h-4 w-4 text-ink-3" />}
          </button>
          {showStats && (
            <div className="px-6 pb-6 space-y-5">
              <p className="text-xs text-ink-3 font-medium">
                Computed across every student and head matching the filters above — not just the rows on this page. Variance and standard deviation are given both ways: population (n) and sample (n-1).
                {statistics.truncated && " The underlying head list was capped for this computation, so these figures may undercount an unusually large filtered set."}
              </p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <DistributionCard title="Student totals (row totals)" stats={statistics.student_totals} />
                <DistributionCard title="Individual fee amounts (all heads)" stats={statistics.fee_amounts} />
              </div>
              <div>
                <p className="text-xs font-medium text-ink-3 mb-2">Variation by fee type</p>
                <div className="overflow-auto rounded-xl border border-line">
                  <table className="w-full text-[13px] tabular-nums">
                    <thead className="bg-sunken border-b border-line">
                      <tr>
                        {["Fee type", "Count", "Sum", "Mean", "Median", "Mode", "Min", "Max", "Var (pop)", "Var (sample)", "SD (pop)", "SD (sample)"].map((h, i) => (
                          <th key={h} className={`px-3 py-2 text-xs font-medium text-ink-3 whitespace-nowrap ${i === 0 ? "text-left" : "text-right"}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {statistics.by_fee_type.map((row) => (
                        <tr key={row.fee_type_id} className="border-t border-line">
                          <td className="px-3 py-2 font-semibold text-ink whitespace-nowrap">{row.fee_type}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{row.count.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatRs(row.sum)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.mean)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.median)}</td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatMode(row.mode)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.min)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.max)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.variance_population)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.variance_sample)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.stddev_population)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatRs(row.stddev_sample)}</td>
                        </tr>
                      ))}
                      {statistics.by_fee_type.length === 0 && (
                        <tr>
                          <td colSpan={12} className="px-3 py-6 text-center text-ink-3">No heads match these filters.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {rangeValid && (
        <ReportNote tone="info" icon={Info}>
          Fees follow each class’s term dates (April to March for VI–X, August to July for other classes). Discounts reduce the row, column and grand totals. Statistics include every matching student across all pages.
        </ReportNote>
      )}

      <ReportTable
        count={`${(pagination?.total ?? 0).toLocaleString()} students`}
        note={sortNote(SORTS, f.sort, pagination?.pages)}
        loading={isLoading}
        loadingText="Fetching matrix…"
        empty={items.length === 0 && ("No students match these filters.")}
        pager={<ReportPager
          page={page}
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />}
      >
        <table className="w-full text-[13px] tabular-nums">
              <thead className="bg-sunken border-b border-line">
                <tr>
                  {["C.C. #", "G.R. #", "Name", "Campus", "Class", "Section"].map((h) => (
                    <th key={h} className={`${TH} text-left`}>
                      {h}
                    </th>
                  ))}
                  {columns.map((col) => (
                    <th key={`${col.year}-${col.month}`} className={`${TH} text-right`}>
                      {col.label}
                    </th>
                  ))}
                  <th className={`${TH} text-right`}>
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortRows(items, SORTS, f.sort).map((row) => (
                  <tr key={row.cc} className="border-t border-line align-top">
                    <td className="px-3 py-3 font-semibold text-ink-2 whitespace-nowrap">{row.cc}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.gr_number ?? "—"}</td>
                    <td className="px-3 py-3 font-semibold text-ink whitespace-nowrap">{row.student_name}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.campus}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.class_name}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.section}</td>
                    {row.cells.map((cell, idx) => (
                      <td key={idx} className="px-3 py-3 text-right min-w-[110px]">
                        {cell.length === 0 ? (
                          <span className="text-ink-3">—</span>
                        ) : (
                          <div className="flex flex-col gap-1 items-end">
                            {cell.map((head) => (
                              <div key={head.id} className="flex items-center gap-1.5 justify-end">
                                <span className="text-xs text-ink-3 truncate max-w-[90px]" title={head.fee_type}>
                                  {head.fee_type}
                                </span>
                                <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${statusDotClass(head.status)}`} />
                                <span className="font-semibold tabular-nums whitespace-nowrap">{formatRs(head.amount)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap">{formatRs(row.row_total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line bg-sunken">
                  <td colSpan={6} className="px-3 py-3 text-xs font-medium text-ink-3">
                    Total (all filtered students)
                  </td>
                  {(totals?.column_totals ?? columns.map(() => 0)).map((value, idx) => (
                    <td key={idx} className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatRs(value)}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                    {formatRs(totals?.grand_total)}
                  </td>
                </tr>
              </tfoot>
            </table>
      </ReportTable>
    </div>
  );
}

function DistributionCard({ title, stats }: { title: string; stats: DistributionStats }) {
  const rows: [string, string][] = [
    ["Count", stats.count.toLocaleString()],
    ["Sum", formatRs(stats.sum)],
    ["Mean", formatRs(stats.mean)],
    ["Median", formatRs(stats.median)],
    ["Mode", formatMode(stats.mode)],
    ["Min", formatRs(stats.min)],
    ["Max", formatRs(stats.max)],
    ["Variance (population)", formatRs(stats.variance_population)],
    ["Variance (sample)", formatRs(stats.variance_sample)],
    ["Std deviation (population)", formatRs(stats.stddev_population)],
    ["Std deviation (sample)", formatRs(stats.stddev_sample)],
  ];
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="text-xs font-medium text-ink-3 mb-3">{title}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-xs text-ink-3 font-medium">{label}</dt>
            <dd className="text-xs font-semibold text-ink text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

