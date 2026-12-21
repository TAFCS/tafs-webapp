"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, FileText, Info, LayoutDashboard, Loader2, Scale } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { encodeParams, defaultsOf, monthRange, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar, DateRange, ExportButton, Segmented, Toggle } from "../_components/report-filter-bar";
import { StudentPick } from "../_components/student-pick";
import { DefaulterCriteriaFilters, NO_DEFAULTER_CRITERIA, defaulterCriteriaActive, defaulterCriteriaParams } from "../_components/defaulter-criteria";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { groupParam } from "../_components/export-dialog";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { ReportSnapshotsPanel } from "../_components/report-snapshots-panel";
import { downloadReportFile, reportExportErrorMessage } from "../_components/download-report";
import { PdfPaperDialog, type PdfPaper } from "../_components/pdf-paper";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import { formatRs, type PaginationMeta } from "../_components/report-utils";
import { FeePositionDialog, type FeePositionOptions } from "./_components/fee-position-dialog";
import {
  FEE_HEADS_QUICK_REPORTS,
  FEE_HEADS_SCHEMA,
  FEE_STATUSES,
  VIEW_OPTIONS,
  type FeeHeadsValues,
  type ReportView,
} from "./_components/fee-heads-url";

type FeeHeadRow = {
  id: number;
  cc: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  fee_type: string;
  period_label: string;
  fee_date: string | null;
  status: string;
  amount: number;
  amount_paid: number;
  waived_amount: number;
  outstanding: number;
};

type FeeHeadTotals = {
  count: number;
  student_count: number;
  billed_count: number;
  to_be_billed_count: number;
  waived_count: number;
  billed: number;
  to_be_billed: number;
  waived: number;
  amount: number;
  amount_paid: number;
  outstanding: number;
  reconciles?: boolean;
  billed_plus_to_be_billed?: boolean;
  paid_plus_outstanding?: boolean;
};

type StudentRollupRow = {
  cc: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  head_count: number;
  amount: number;
  amount_paid: number;
  waived: number;
  outstanding: number;
};

type FeeTypeRollupRow = {
  fee_type_id: number;
  fee_type: string;
  head_count: number;
  amount: number;
  amount_paid: number;
  waived: number;
  outstanding: number;
};

type PeriodRollupRow = {
  target_month: number;
  academic_year: number;
  period_label: string;
  head_count: number;
  amount: number;
  amount_paid: number;
  waived: number;
  outstanding: number;
};

type ClassRollupRow = {
  class_id: number | null;
  class_name: string;
  student_count: number;
  head_count: number;
  amount: number;
  amount_paid: number;
  waived: number;
  outstanding: number;
};

// One row per fee date. `billed` is fee heads before discount, `discount` is
// negative, `amount` = billed + discount (net), `amount_paid` is cash only.
type FeeDateRollupRow = {
  fee_date: string | null;
  head_count: number;
  discount_count: number;
  billed: number;
  discount: number;
  amount: number;
  amount_paid: number;
  waived: number;
  outstanding: number;
};

function statusClass(status: string): string {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900";
    case "PARTIALLY_PAID":
      return "bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900";
    case "ISSUED":
      return "bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900";
    case "DISCOUNT":
      return "bg-violet-50 text-violet-700 border-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900";
    case "WAIVED":
      return "bg-teal-50 text-teal-700 border-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900";
    default:
      return "bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700";
  }
}

export default function FeeHeadsReportPage() {
  return (
    <Suspense fallback={null}>
      <FeeHeadsReport />
    </Suspense>
  );
}

function FeeHeadsReport() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");

  // TAFSD-674: every filter and export option lives in the URL.
  const { values: f, set, replaceAll, qs } = useReportUrlState(FEE_HEADS_SCHEMA);
  const thisMonth = monthRange(todayPk());
  const fromDate = f.from || thisMonth.from;
  const toDate = f.to || thisMonth.to;
  const view = f.view as ReportView;

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<FeeHeadRow[]>([]);
  const [studentItems, setStudentItems] = useState<StudentRollupRow[]>([]);
  const [feeTypeItems, setFeeTypeItems] = useState<FeeTypeRollupRow[]>([]);
  const [periodItems, setPeriodItems] = useState<PeriodRollupRow[]>([]);
  const [classItems, setClassItems] = useState<ClassRollupRow[]>([]);
  const [feeDateItems, setFeeDateItems] = useState<FeeDateRollupRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<FeeHeadTotals | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState<"xlsx" | "csv" | "pdf" | null>(null);
  // TAFSD-425: the PDF asks for its paper first.
  const [pickingPaper, setPickingPaper] = useState(false);

  // One params builder: the student filters come from the shared codec.
  const filterParams = useMemo(() => ({
    ...studentFilterParams(f),
    from_date: fromDate,
    to_date: toDate,
    status: f.fee_status.length ? f.fee_status.join(",") : undefined,
    student_id: f.student.length ? f.student.join(",") : undefined,
    ...defaulterCriteriaParams(f),
  }), [f, fromDate, toDate]);
  const buildParams = useCallback(() => ({ ...filterParams, view }), [filterParams, view]);

  useEffect(() => {
    setPage(1);
  }, [filterParams, pageSize, view]);

  useEffect(() => {
    if (!canViewAnalytics) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const fetchRows = async () => {
      setIsLoading(true);
      try {
        const { data } = await api.get("/v1/financial-reports/fee-heads", {
          params: { ...buildParams(), page, limit: pageSize },
        });
        if (cancelled) return;
        const responseItems = data?.data?.items ?? [];
        setItems(view === "heads" ? responseItems : []);
        setStudentItems(view === "student" ? responseItems : []);
        setFeeTypeItems(view === "fee_type" ? responseItems : []);
        setPeriodItems(view === "period" ? responseItems : []);
        setClassItems(view === "class" ? responseItems : []);
        setFeeDateItems(view === "fee_date" ? responseItems : []);
        setPagination(data?.data?.pagination ?? null);
        setTotals(data?.data?.totals ?? null);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load fee heads report");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchRows();
    return () => {
      cancelled = true;
    };
  }, [buildParams, canViewAnalytics, page, pageSize, view]);

  const handleExport = async (format: "xlsx" | "csv" | "pdf", paper?: PdfPaper) => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    setIsExporting(format);
    try {
      await downloadReportFile(
        "/v1/financial-reports/fee-heads/export",
        {
          ...buildParams(),
          format,
          // TAFSD-425: the PDF prints the same sheet, so it takes the same options.
          breakdown_by_head: view === "student" && f.breakdown ? "true" : undefined,
          group_by: view === "student" ? groupParam(f.group) : undefined,
          split_by_fee_date: view === "student" && f.split ? "true" : undefined,
          paper: format === "pdf" ? paper : undefined,
        },
        `fee-heads-report.${format}`,
      );
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export fee heads report"));
    } finally {
      setIsExporting(null);
    }
  };

  // TAFSD-620: Consolidated Fee Position asks for its layout first.
  const [feePositionOpen, setFeePositionOpen] = useState(false);
  const [feePositionExporting, setFeePositionExporting] = useState(false);
  const feePositionOptions: FeePositionOptions = {
    layout: f.fp_layout as FeePositionOptions["layout"],
    groupBy: f.fp_group as FeePositionOptions["groupBy"],
    includeUnbilledAfterLeaving: f.fp_unbilled,
    format: f.fp_format as FeePositionOptions["format"],
    paper: f.paper as PdfPaper,
  };
  const setFeePositionOptions = (patch: Partial<FeePositionOptions>) =>
    set({
      ...(patch.layout !== undefined && { fp_layout: patch.layout }),
      ...(patch.groupBy !== undefined && { fp_group: patch.groupBy }),
      ...(patch.includeUnbilledAfterLeaving !== undefined && { fp_unbilled: patch.includeUnbilledAfterLeaving }),
      ...(patch.format !== undefined && { fp_format: patch.format }),
      ...(patch.paper !== undefined && { paper: patch.paper }),
    });
  const handleFeePositionExport = async () => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    const { layout, groupBy, includeUnbilledAfterLeaving, format, paper } = feePositionOptions;
    setFeePositionExporting(true);
    try {
      // The page's view is how the table is rolled up, not a filter.
      await downloadReportFile(
        "/v1/financial-reports/fee-position/export",
        {
          ...filterParams,
          format,
          layout,
          paper: format === "pdf" ? paper : undefined,
          group_by: layout !== "summary" ? groupParam(groupBy) : undefined,
          include_unbilled_after_leaving: includeUnbilledAfterLeaving ? "true" : undefined,
        },
        `consolidated-fee-position.${format}`,
      );
      setFeePositionOpen(false);
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export Consolidated Fee Position"));
    } finally {
      setFeePositionExporting(false);
    }
  };

  const encodeReport = useCallback(
    (values: Partial<FeeHeadsValues>) => encodeParams(FEE_HEADS_SCHEMA, { ...defaultsOf(FEE_HEADS_SCHEMA), ...values }),
    [],
  );

  const viewLabel = VIEW_OPTIONS.find((option) => option.id === view)?.label.toLowerCase() ?? "rows";
  const isEmpty =
    view === "heads" ? items.length === 0
    : view === "student" ? studentItems.length === 0
    : view === "fee_type" ? feeTypeItems.length === 0
    : view === "period" ? periodItems.length === 0
    : view === "fee_date" ? feeDateItems.length === 0
    : classItems.length === 0;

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
          Fee Heads Report
        </h1>
        <p className="text-sm font-medium text-zinc-400 mt-1">
          Accrual — issued on a voucher vs scheduled but not yet billed. Discounts are netted in as negative amounts; late payment surcharges are excluded.
        </p>
      </div>

      <QuickReports
        reports={FEE_HEADS_QUICK_REPORTS}
        currentQs={qs}
        encode={encodeReport}
        onApply={(report, values) => {
          replaceAll(values);
          if (report.opens === "fee-position" && access.can("export")) setFeePositionOpen(true);
        }}
      />

      <ReportFilterBar
        values={f}
        set={set}
        period={
          <DateRange
            label="Fee months"
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => set({ from, to })}
          />
        }
        who={
          <div className="min-w-[180px]">
            <FilterDropdown
              label="Fee status"
              icon={FileText}
              value={f.fee_status}
              options={FEE_STATUSES.map((s) => ({ id: s.id, label: s.label }))}
              placeholder="All statuses"
              onToggle={(id) => set({ fee_status: toggleId(f.fee_status, id) })}
              onSetValue={(ids) => set({ fee_status: ids })}
              onClear={() => set({ fee_status: [] })}
            />
          </div>
        }
        more={
          <>
            <div className="w-full">
              <StudentPick
                id="fee-heads-student-search"
                value={f.student}
                onChange={(next) => set({ student: next })}
                campusId={f.campus.length === 1 ? f.campus[0] : undefined}
              />
            </div>
            <DefaulterCriteriaFilters idPrefix="fee-heads-defaulters" values={f} set={set} today={todayPk()} />
          </>
        }
        moreActive={f.student.length > 0 || defaulterCriteriaActive(f)}
        whoActive={f.fee_status.length > 0}
        onClear={() => set({ fee_status: [], student: [], ...NO_DEFAULTER_CRITERIA })}
        show={
          <>
            <Segmented label="View" value={view} options={VIEW_OPTIONS} onChange={(v) => set({ view: v })} />
            {view === "student" && (
              <>
                <Segmented
                  label="Group by (export)"
                  value={f.group as "none" | "class" | "section" | "family"}
                  options={[
                    { id: "none", label: "None" },
                    { id: "class", label: "Class" },
                    { id: "section", label: "Section" },
                    { id: "family", label: "Family" },
                  ]}
                  onChange={(v) => set({ group: v })}
                />
                <Toggle
                  label="Break down by fee head"
                  title="In the export, list every fee head billed in each month with its own amount"
                  checked={f.breakdown}
                  onChange={(v) => set({ breakdown: v })}
                />
                <Toggle
                  label="Split months by fee date"
                  title="In the export, a column per date when a month was billed on more than one (with the fee head breakdown, listed in REMARKS instead)"
                  checked={f.split}
                  onChange={(v) => set({ split: v })}
                />
              </>
            )}
          </>
        }
        exportSlot={
          access.can("export") ? (
            <>
              <ExportButton label="Excel" onClick={() => handleExport("xlsx")} disabled={isExporting !== null} busy={isExporting === "xlsx"} />
              <ExportButton label="CSV" onClick={() => handleExport("csv")} disabled={isExporting !== null} busy={isExporting === "csv"} />
              <ExportButton
                label="PDF"
                title="School-format PDF (up to 2,000 rows)"
                onClick={() => setPickingPaper(true)}
                disabled={isExporting !== null}
                busy={isExporting === "pdf"}
              />
              <ExportButton
                label="Consolidated Fee Position…"
                icon={Scale}
                title="Receivables, recoveries and balance side by side for these fee months and filters, ending in the net balance"
                onClick={() => setFeePositionOpen(true)}
                disabled={feePositionExporting}
                busy={feePositionExporting}
              />
              {pickingPaper && (
                <PdfPaperDialog
                  reportName={view === "heads" ? "Fee Heads" : `Fee Heads ${viewLabel}`}
                  onCancel={() => setPickingPaper(false)}
                  onExport={(paper) => {
                    setPickingPaper(false);
                    void handleExport("pdf", paper);
                  }}
                />
              )}
              {feePositionOpen && (
                <FeePositionDialog
                  options={feePositionOptions}
                  onChange={setFeePositionOptions}
                  exporting={feePositionExporting}
                  onCancel={() => setFeePositionOpen(false)}
                  onExport={() => void handleFeePositionExport()}
                />
              )}
            </>
          ) : undefined
        }
      />

      <div className="flex items-start gap-3 bg-zinc-50 border border-zinc-200 text-zinc-600 rounded-2xl p-4 text-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300">
        <Info className="h-5 w-5 text-zinc-400 flex-shrink-0 mt-0.5" />
        <p>
          Fee months filter on each head&apos;s fee date. Not issued heads are scheduled but not yet billed.
          Late payment surcharges are excluded; for LPS see{" "}
          <Link href="/financial-reports/deposits" className="font-bold underline underline-offset-2">
            Deposits
          </Link>
          . Discounts are negative amounts that net out of billed and outstanding; paid is cash only. Graduated students
          show their graduation class: include <strong>Graduated</strong> in student status to filter them by class.
        </p>
      </div>

      {totals && totals.reconciles === false && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-100 text-amber-900 rounded-2xl p-4 text-sm dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-200">
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <p>
            Totals did not reconcile for the current filters. Billed + to-be-billed should equal total amount, and paid + outstanding should match total.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-4">
        <TotalTile label="Heads" value={(totals?.count ?? 0).toLocaleString()} />
        <TotalTile label="Students" value={(totals?.student_count ?? 0).toLocaleString()} />
        <TotalTile
          label="To be billed"
          value={formatRs(totals?.to_be_billed)}
          sub={`${(totals?.to_be_billed_count ?? 0).toLocaleString()} not issued`}
        />
        <TotalTile
          label="Billed"
          value={formatRs(totals?.billed)}
          sub={`${(totals?.billed_count ?? 0).toLocaleString()} on a voucher`}
        />
        <TotalTile
          label="Waived"
          value={formatRs(totals?.waived)}
          sub={`${(totals?.waived_count ?? 0).toLocaleString()} written off`}
        />
        <TotalTile label="Total" value={formatRs(totals?.amount)} />
        <TotalTile label="Paid" value={formatRs(totals?.amount_paid)} />
        <TotalTile label="Outstanding" value={formatRs(totals?.outstanding)} />
      </div>

      <ReportSnapshotsPanel
        buildParams={buildParams}
        canFinalize={access.can("snapshot.finalize")}
        canManage={access.can("snapshot.manage")}
      />

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
            {isLoading ? "Loading…" : `${(pagination?.total ?? 0).toLocaleString()} ${viewLabel}`}
          </span>
        </div>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">
              Fetching report…
            </p>
          </div>
        ) : isEmpty ? (
          <div className="py-24 text-center text-sm text-zinc-400">
            No fee heads in this range.
          </div>
        ) : view === "student" ? (
          <RollupTable
            headers={["C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Heads", "Amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={6}
            rows={studentItems.map((row) => [
              row.cc,
              row.gr_number ?? "—",
              row.student_name,
              row.campus,
              row.class_name,
              row.section,
              row.head_count.toLocaleString(),
              formatRs(row.amount),
              formatRs(row.amount_paid),
              formatRs(row.waived),
              formatRs(row.outstanding),
            ])}
            rowKey={(row) => String(row[0])}
          />
        ) : view === "fee_type" ? (
          <RollupTable
            headers={["Fee type", "Heads", "Amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={1}
            rows={feeTypeItems.map((row) => [
              row.fee_type,
              row.head_count.toLocaleString(),
              formatRs(row.amount),
              formatRs(row.amount_paid),
              formatRs(row.waived),
              formatRs(row.outstanding),
            ])}
            rowKey={(row) => String(row[0])}
          />
        ) : view === "period" ? (
          <RollupTable
            headers={["Period", "Academic year", "Heads", "Amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={2}
            rows={periodItems.map((row) => [
              row.period_label,
              row.academic_year,
              row.head_count.toLocaleString(),
              formatRs(row.amount),
              formatRs(row.amount_paid),
              formatRs(row.waived),
              formatRs(row.outstanding),
            ])}
            rowKey={(row) => `${row[0]}-${row[1]}`}
          />
        ) : view === "class" ? (
          <RollupTable
            headers={["Class", "Students", "Heads", "Amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={1}
            rows={classItems.map((row) => [
              row.class_name,
              row.student_count.toLocaleString(),
              row.head_count.toLocaleString(),
              formatRs(row.amount),
              formatRs(row.amount_paid),
              formatRs(row.waived),
              formatRs(row.outstanding),
            ])}
            rowKey={(row) => String(row[0])}
          />
        ) : view === "fee_date" ? (
          <RollupTable
            headers={["Fee date", "Heads", "Billed", "Discount", "Net amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={1}
            rows={feeDateItems.map((row) => [
              row.fee_date ?? "No fee date",
              row.head_count.toLocaleString(),
              formatRs(row.billed),
              row.discount
                ? `${formatRs(row.discount)} (${row.discount_count})`
                : "—",
              formatRs(row.amount),
              formatRs(row.amount_paid),
              formatRs(row.waived),
              formatRs(row.outstanding),
            ])}
            rowKey={(row) => String(row[0])}
          />
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {["C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Fee type", "Period", "Fee date", "Status", "Amount", "Paid", "Waived", "Outstanding"].map((h) => (
                    <th
                      key={h}
                      className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${["Amount", "Paid", "Waived", "Outstanding"].includes(h) ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="px-4 py-3 font-bold text-zinc-700 dark:text-zinc-200">{row.cc}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.gr_number ?? "—"}</td>
                    <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{row.student_name}</td>
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{row.campus}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.class_name}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.section}</td>
                    <td className="px-4 py-3 text-zinc-700 dark:text-zinc-200">{row.fee_type}</td>
                    <td className="px-4 py-3 font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap">{row.period_label}</td>
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{row.fee_date ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusClass(row.status)}`}>
                        {row.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatRs(row.amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-500">{formatRs(row.amount_paid)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-teal-600 dark:text-teal-400">{row.waived_amount ? formatRs(row.waived_amount) : "—"}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatRs(row.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ReportPager
          page={page}
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      </div>
    </div>
  );
}

function RollupTable({
  headers,
  rightAlignFrom,
  rows,
  rowKey,
}: {
  headers: string[];
  rightAlignFrom: number;
  rows: (string | number)[][];
  rowKey: (row: (string | number)[]) => string;
}) {
  return (
    <div className="overflow-auto">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            {headers.map((header, index) => (
              <th
                key={header}
                className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${index >= rightAlignFrom ? "text-right" : "text-left"}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-t border-zinc-100 dark:border-zinc-800">
              {row.map((cell, index) => (
                <td
                  key={`${rowKey(row)}-${index}`}
                  className={`px-4 py-3 ${index >= rightAlignFrom ? "text-right tabular-nums" : ""} ${index === 0 ? "font-semibold text-zinc-900 dark:text-zinc-100" : "text-zinc-500"} ${index >= rightAlignFrom - 1 && index >= 2 ? "font-bold" : ""}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

