"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, Landmark, LayoutDashboard, Loader2, Receipt } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { PAYMENT_METHODS, formatPaymentMethod } from "@/lib/payment-methods";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchBanks } from "@/store/slices/banksSlice";
import { encodeParams, defaultsOf, monthRange, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar, DateRange, ExportButton } from "../_components/report-filter-bar";
import { StudentPick } from "../_components/student-pick";
import { DefaulterCriteriaFilters, NO_DEFAULTER_CRITERIA, defaulterCriteriaActive, defaulterCriteriaParams } from "../_components/defaulter-criteria";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { groupParam } from "../_components/export-dialog";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { downloadReportFile, reportExportErrorMessage } from "../_components/download-report";
import { PdfPaperDialog, type PdfPaper } from "../_components/pdf-paper";
import { ConsolidatedRecoveriesDialog, type RecoveriesOptions } from "./_components/consolidated-recoveries-dialog";
import { DEPOSITS_QUICK_REPORTS, DEPOSITS_SCHEMA, type DepositsValues } from "./_components/deposits-url";
import { formatRs, type PaginationMeta } from "../_components/report-utils";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";

type DepositRow = {
  id: number;
  deposit_date: string;
  cc: number;
  gr_number: string | null;
  student_name: string;
  campus: string;
  class_name: string;
  section: string;
  payment_method: string | null;
  bank_name: string | null;
  reference_number: string | null;
  total_amount: number;
  to_family_credit: number;
  paid_from_credit: number;
  fee_heads: number;
  late_fee: number;
  surcharge: number;
  lps_total: number;
};

type DepositTotals = {
  count: number;
  total_amount: number;
  by_type: { FEE_HEAD: number; LATE_FEE: number; SURCHARGE: number };
  lps_total: number;
  allocations_total: number;
  credit_received: number;
  credit_used: number;
  credit_used_count: number;
  reconciles: boolean;
  discounts_total: number;
  discounts_count: number;
  discounts_applied_total: number;
  discounts_applied_count: number;
};

export default function DepositsReportPage() {
  return (
    <Suspense fallback={null}>
      <DepositsReport />
    </Suspense>
  );
}

function DepositsReport() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");
  const dispatch = useAppDispatch();
  const banks = useAppSelector((s) => s.banks.items);

  // TAFSD-674: every filter and export option lives in the URL.
  const { values: f, set, replaceAll, qs } = useReportUrlState(DEPOSITS_SCHEMA);
  const thisMonth = monthRange(todayPk());
  const fromDate = f.from || thisMonth.from;
  const toDate = f.to || thisMonth.to;

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<DepositRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<DepositTotals | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState<"xlsx" | "csv" | "pdf" | null>(null);
  // TAFSD-425: the PDF asks for its paper first.
  const [pickingPaper, setPickingPaper] = useState(false);
  // TAFSD-604: Consolidated Recoveries asks for its options first.
  const [recoveriesOpen, setRecoveriesOpen] = useState(false);
  const [recoveriesExporting, setRecoveriesExporting] = useState(false);

  useEffect(() => {
    if (banks.length === 0) dispatch(fetchBanks());
  }, [banks.length, dispatch]);

  const filterParams = useMemo(() => ({
    ...studentFilterParams(f),
    from_date: fromDate,
    to_date: toDate,
    payment_method: f.method.length ? f.method.join(",") : undefined,
    bank_name: f.bank.length ? f.bank.join(",") : undefined,
    student_id: f.student.length ? f.student.join(",") : undefined,
    ...defaulterCriteriaParams(f),
  }), [f, fromDate, toDate]);
  const buildParams = useCallback(() => filterParams, [filterParams]);

  useEffect(() => {
    setPage(1);
  }, [filterParams, pageSize]);

  useEffect(() => {
    if (!canViewAnalytics) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const fetchRows = async () => {
      setIsLoading(true);
      try {
        const { data } = await api.get("/v1/financial-reports/deposits", {
          params: { ...buildParams(), page, limit: pageSize },
        });
        if (cancelled) return;
        setItems(data?.data?.items ?? []);
        setPagination(data?.data?.pagination ?? null);
        setTotals(data?.data?.totals ?? null);
      } catch (err) {
        console.error(err);
        toast.error("Failed to load deposits report");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchRows();
    return () => {
      cancelled = true;
    };
  }, [buildParams, canViewAnalytics, page, pageSize]);

  const handleExport = async (format: "xlsx" | "csv" | "pdf", paper?: PdfPaper) => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    setIsExporting(format);
    try {
      await downloadReportFile(
        "/v1/financial-reports/deposits/export",
        { ...buildParams(), format, paper: format === "pdf" ? paper : undefined },
        `deposits-report.${format}`,
      );
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export deposits report"));
    } finally {
      setIsExporting(null);
    }
  };

  const recoveriesOptions: RecoveriesOptions = {
    monthBy: f.rc_month as RecoveriesOptions["monthBy"],
    breakdownByHead: f.rc_breakdown,
    groupBy: f.rc_group as RecoveriesOptions["groupBy"],
    format: f.rc_format as RecoveriesOptions["format"],
    paper: f.paper as PdfPaper,
  };
  const setRecoveriesOptions = (patch: Partial<RecoveriesOptions>) =>
    set({
      ...(patch.monthBy !== undefined && { rc_month: patch.monthBy }),
      ...(patch.breakdownByHead !== undefined && { rc_breakdown: patch.breakdownByHead }),
      ...(patch.groupBy !== undefined && { rc_group: patch.groupBy }),
      ...(patch.format !== undefined && { rc_format: patch.format }),
      ...(patch.paper !== undefined && { paper: patch.paper }),
    });
  const handleRecoveriesExport = async () => {
    if (!access.can("export")) {
      toast.error("You do not have permission to export this report.");
      return;
    }
    const { format, paper, breakdownByHead, groupBy, monthBy } = recoveriesOptions;
    setRecoveriesExporting(true);
    try {
      await downloadReportFile(
        "/v1/financial-reports/deposits/export",
        {
          ...buildParams(),
          view: "recoveries",
          format,
          paper: format === "pdf" ? paper : undefined,
          breakdown_by_head: breakdownByHead ? "true" : undefined,
          group_by: groupParam(groupBy),
          month_by: monthBy,
        },
        `consolidated-recoveries.${format}`,
      );
      setRecoveriesOpen(false);
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export Consolidated Recoveries"));
    } finally {
      setRecoveriesExporting(false);
    }
  };

  const encodeReport = useCallback(
    (values: Partial<DepositsValues>) => encodeParams(DEPOSITS_SCHEMA, { ...defaultsOf(DEPOSITS_SCHEMA), ...values }),
    [],
  );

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

  const bankOptions = Array.from(
    new Map(banks.map((b) => [b.bank_name, b.bank_name])).values(),
  ).map((name) => ({ id: name, label: name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
          Deposits Report
        </h1>
        <p className="text-sm font-medium text-zinc-400 mt-1">
          Cash — what was actually banked, including late fees and arrear surcharges.
        </p>
      </div>

      <QuickReports
        reports={DEPOSITS_QUICK_REPORTS}
        currentQs={qs}
        encode={encodeReport}
        onApply={(report, values) => {
          replaceAll(values);
          if (report.opens === "recoveries" && access.can("export")) setRecoveriesOpen(true);
        }}
      />

      <ReportFilterBar
        values={f}
        set={set}
        period={
          <DateRange
            label="Money received between"
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => set({ from, to })}
          />
        }
        who={
          <div className="min-w-[190px]">
            <FilterDropdown
              label="Payment method"
              icon={Banknote}
              value={f.method}
              options={PAYMENT_METHODS.map((m) => ({ id: m.value, label: m.label }))}
              placeholder="All methods"
              onToggle={(id) => set({ method: toggleId(f.method, id) })}
              onSetValue={(ids) => set({ method: ids })}
              onClear={() => set({ method: [] })}
            />
          </div>
        }
        more={
          <>
            <div className="min-w-[190px]">
              <FilterDropdown
                label="Bank"
                icon={Landmark}
                value={f.bank}
                options={bankOptions}
                placeholder="All banks"
                onToggle={(id) => set({ bank: toggleId(f.bank, id) })}
                onSetValue={(ids) => set({ bank: ids })}
                onClear={() => set({ bank: [] })}
              />
            </div>
            <div className="w-full">
              <StudentPick
                id="deposits-student-search"
                value={f.student}
                onChange={(next) => set({ student: next })}
                campusId={f.campus.length === 1 ? f.campus[0] : undefined}
              />
            </div>
            <DefaulterCriteriaFilters idPrefix="deposits-defaulters" values={f} set={set} today={todayPk()} />
          </>
        }
        moreActive={f.bank.length > 0 || f.student.length > 0 || defaulterCriteriaActive(f)}
        whoActive={f.method.length > 0}
        onClear={() => set({ method: [], bank: [], student: [], ...NO_DEFAULTER_CRITERIA })}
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
                label="Consolidated Recoveries…"
                icon={Receipt}
                title="What each student paid in this date range, against which fee head and month, in the defaulters sheet format"
                onClick={() => setRecoveriesOpen(true)}
                disabled={recoveriesExporting}
                busy={recoveriesExporting}
              />
              {pickingPaper && (
                <PdfPaperDialog
                  reportName="Deposits"
                  onCancel={() => setPickingPaper(false)}
                  onExport={(paper) => {
                    setPickingPaper(false);
                    void handleExport("pdf", paper);
                  }}
                />
              )}
              {recoveriesOpen && (
                <ConsolidatedRecoveriesDialog
                  options={recoveriesOptions}
                  onChange={setRecoveriesOptions}
                  exporting={recoveriesExporting}
                  onCancel={() => setRecoveriesOpen(false)}
                  onExport={() => void handleRecoveriesExport()}
                />
              )}
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-4">
        <TotalTile label="Cash banked" value={formatRs(totals?.total_amount)} sub={`${(totals?.count ?? 0).toLocaleString()} deposits`} />
        <TotalTile label="Fee heads" value={formatRs(totals?.by_type?.FEE_HEAD)} />
        <TotalTile label="Late fee" value={formatRs(totals?.by_type?.LATE_FEE)} />
        <TotalTile label="Arrear surcharge" value={formatRs(totals?.by_type?.SURCHARGE)} />
        <TotalTile
          label="LPS (late fee + surcharge)"
          value={formatRs(totals?.lps_total)}
          accent
        />
        <TotalTile
          label="Discounts scheduled (non-cash)"
          value={formatRs(totals?.discounts_total)}
          sub={`${(totals?.discounts_count ?? 0).toLocaleString()} discount(s), by fee date`}
        />
        <TotalTile
          label="Discounts applied (non-cash)"
          value={formatRs(totals?.discounts_applied_total)}
          sub={`${(totals?.discounts_applied_count ?? 0).toLocaleString()} applied to a deposit in this period`}
        />
        <TotalTile
          label="Family credit received"
          value={formatRs(totals?.credit_received)}
          sub="Part of cash banked, kept for later vouchers"
        />
        <TotalTile
          label="Family credit used (non-cash)"
          value={formatRs(totals?.credit_used)}
          sub={`${(totals?.credit_used_count ?? 0).toLocaleString()} voucher payment(s), not in cash banked`}
        />
      </div>

      <div
        className={`flex items-start gap-3 rounded-2xl p-4 text-sm border ${
          totals && !totals.reconciles
            ? "bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/20 dark:border-amber-900/40 dark:text-amber-200"
            : "bg-zinc-50 border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300"
        }`}
      >
        {totals && !totals.reconciles ? (
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
        ) : (
          <Banknote className="h-5 w-5 text-zinc-400 flex-shrink-0 mt-0.5" />
        )}
        <p>
          Cash banked {formatRs(totals?.total_amount)} vs allocations {formatRs(totals?.allocations_total)}
          {(totals?.credit_received ?? 0) > 0 ? ` plus family credit ${formatRs(totals?.credit_received)}` : ""}
          {totals && !totals.reconciles
            ? " — these do not match. This is a data bug, not rounding: report it."
            : " — reconciled."}
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-2xl p-4 text-sm border bg-violet-50 border-violet-100 text-violet-900 dark:bg-violet-950/20 dark:border-violet-900/30 dark:text-violet-200">
        <Banknote className="h-5 w-5 text-violet-500 flex-shrink-0 mt-0.5" />
        <p>
          Discounts are shown for context only, never as cash. &quot;Scheduled&quot; is dated by each discount&apos;s own fee date, whether or not it has closed a voucher yet; &quot;Applied&quot; is dated by the deposit that actually consumed it. Neither is part of the cash-vs-allocations reconciliation above. See{" "}
          <Link href="/financial-reports/fee-heads" className="font-bold underline underline-offset-2">
            Fee Heads Report
          </Link>
          {" "}for how discounts net into billed/outstanding totals.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
            {isLoading ? "Loading…" : `${(pagination?.total ?? 0).toLocaleString()} deposits`}
          </span>
        </div>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Fetching deposits…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-zinc-400">No deposits in this range.</div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {["ID", "Date", "C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Method", "Bank", "Reference", "Total", "Fee heads", "Late fee", "Surcharge"].map((h) => (
                    <th
                      key={h}
                      className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${["Total", "Fee heads", "Late fee", "Surcharge"].includes(h) ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="px-4 py-3 font-bold text-zinc-700 dark:text-zinc-200">{row.id}</td>
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{row.deposit_date.slice(0, 10)}</td>
                    <td className="px-4 py-3 font-bold text-zinc-700 dark:text-zinc-200">{row.cc}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.gr_number ?? "—"}</td>
                    <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{row.student_name}</td>
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{row.campus}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.class_name}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.section}</td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">{formatPaymentMethod(row.payment_method ?? "")}</td>
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{row.bank_name ?? "—"}</td>
                    <td className="px-4 py-3 text-zinc-500">{row.reference_number ?? "—"}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {formatRs(row.total_amount)}
                      {row.to_family_credit > 0 && (
                        <span className="block text-[11px] font-medium text-zinc-500">{formatRs(row.to_family_credit)} to family credit</span>
                      )}
                      {row.paid_from_credit > 0 && (
                        <span className="block text-[11px] font-medium text-zinc-500">{formatRs(row.paid_from_credit)} from family credit</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-500">{formatRs(row.fee_heads)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-500">{formatRs(row.late_fee)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-500">{formatRs(row.surcharge)}</td>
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

