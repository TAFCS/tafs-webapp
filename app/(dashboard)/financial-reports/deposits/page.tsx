"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, LayoutDashboard, Receipt } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { choices } from "@/components/reports/report-toolbar";
import { FinancialHeader } from "../_components/report-tabs";
import { PAYMENT_METHODS, formatPaymentMethod } from "@/lib/payment-methods";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchBanks } from "@/store/slices/banksSlice";
import { encodeParams, defaultsOf, monthRange, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar } from "../_components/report-filter-bar";
import { StudentSearch, studentPickFilter } from "../_components/student-pick";
import { NO_DEFAULTER_CRITERIA, defaulterCriteriaFilters, defaulterCriteriaParams } from "../_components/defaulter-criteria";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { AsOfPeriod, ComparePanel, SortBy, sortNote, useComparison, type CompareLine } from "../_components/report-compare";
import { comparePeriod, sortRows, type SortOption } from "@/lib/report-compare";
import { ReportNote, ReportTable, ReportTiles, TH } from "../_components/report-layout";
import { OptionCheck, OptionChoice, ReportExport } from "@/components/reports/report-export";
import type { ExportFormat, PdfPaper } from "@/lib/report-export";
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

const SORTS: SortOption<DepositRow>[] = [
  { id: "newest", label: "Newest first", by: (r) => r.deposit_date },
  { id: "amount", label: "Total", by: (r) => r.total_amount },
  { id: "name", label: "Student name", by: (r) => r.student_name, ascending: true },
];

const compareLines = (t: DepositTotals | null): CompareLine[] => [
  { label: "Deposits", value: t?.count ?? 0 },
  { label: "Cash banked", value: t?.total_amount ?? 0, money: true },
  { label: "Fee heads", value: t?.by_type?.FEE_HEAD ?? 0, money: true },
  { label: "Late fee", value: t?.by_type?.LATE_FEE ?? 0, money: true },
  { label: "Arrear surcharge", value: t?.by_type?.SURCHARGE ?? 0, money: true },
  { label: "Discounts scheduled (non-cash)", value: t?.discounts_total ?? 0, money: true },
  { label: "Discounts applied (non-cash)", value: t?.discounts_applied_total ?? 0, money: true },
  { label: "Family credit received", value: t?.credit_received ?? 0, money: true },
  { label: "Family credit used (non-cash)", value: t?.credit_used ?? 0, money: true },
];

const RECOVERIES_MONTH_BY = [
  { id: "fee", label: "Fee month paid for", hint: "The month each fee head was billed for, like the receivables sheet." },
  { id: "deposit", label: "Month received", hint: "The month the money came in." },
];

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
  const [studentNames, setStudentNames] = useState<Record<number, string>>({});
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<DepositRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<DepositTotals | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // TAFSD-604: a quick report opens the Consolidated Recoveries export.
  const [recoveriesOpen, setRecoveriesOpen] = useState(false);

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

  const encodeReport = useCallback(
    (values: Partial<DepositsValues>) => encodeParams(DEPOSITS_SCHEMA, { ...defaultsOf(DEPOSITS_SCHEMA), ...values }),
    [],
  );

  const comparing = useMemo(() => comparePeriod(fromDate, toDate, f.compare), [fromDate, toDate, f.compare]);
  const loadCompare = useMemo(
    () =>
      comparing && canViewAnalytics
        ? () =>
            api
              .get("/v1/financial-reports/deposits", { params: { ...buildParams(), from_date: comparing.from, to_date: comparing.to, page: 1, limit: 1 } })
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

  const bankOptions = Array.from(
    new Map(banks.map((b) => [b.bank_name, b.bank_name])).values(),
  ).map((name) => ({ id: name, label: name }));

  return (
    <div className="min-w-0 space-y-5">
      <FinancialHeader title="Deposits" subtitle="See cash banked, including late fees and arrear surcharges." />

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
          <AsOfPeriod label="Paid" from={fromDate} to={toDate} compare={f.compare} onChange={set} />
        }
        filters={[
          choices("Payment method", f.method, PAYMENT_METHODS.map((m) => ({ id: m.value, label: m.label })), (method) => set({ method }), "All methods"),
          choices("Bank", f.bank, bankOptions, (bank) => set({ bank }), "All banks"),
          studentPickFilter(f.student, studentNames, (student) => set({ student })),
          ...defaulterCriteriaFilters({ idPrefix: "deposits-defaulters", values: f, set, today: todayPk() }),
        ]}
        search={
          <StudentSearch
            id="deposits-student-search"
            campusId={f.campus.length === 1 ? f.campus[0] : undefined}
            onAdd={(s) => {
              setStudentNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? "" }));
              if (!f.student.includes(s.cc)) set({ student: [...f.student, s.cc] });
            }}
          />
        }
        onClear={() => set({ method: [], bank: [], student: [], ...NO_DEFAULTER_CRITERIA })}
        show={<SortBy options={SORTS} value={f.sort} onChange={(sort) => set({ sort })} />}
        exportSlot={
          access.can("export") ? (
            <>
              <ReportExport
                report="deposits"
                name="Deposits"
                path="/v1/financial-reports/deposits/export"
                params={buildParams()}
                fileName="deposits-report"
              />
              <ReportExport
                report="recoveries"
                name="Consolidated Recoveries"
                description="What each student paid in this date range, by fee head, in the defaulters sheet format."
                path="/v1/financial-reports/deposits/export"
                params={{ ...buildParams(), view: "recoveries", month_by: f.rc_month, breakdown_by_head: f.rc_breakdown ? "true" : undefined }}
                fileName="consolidated-recoveries"
                button={{
                  label: "Consolidated Recoveries…",
                  icon: Receipt,
                  title: "What each student paid in this date range, against which fee head and month, in the defaulters sheet format",
                }}
                values={{ group: f.rc_group, format: f.rc_format as ExportFormat, paper: f.paper as PdfPaper }}
                onChange={({ group, format, paper }) =>
                  set({
                    ...(group !== undefined && { rc_group: group }),
                    ...(format !== undefined && { rc_format: format }),
                    ...(paper !== undefined && { paper }),
                  })
                }
                open={recoveriesOpen}
                onOpenChange={setRecoveriesOpen}
                options={
                  <>
                    <OptionChoice label="Month columns" value={f.rc_month} options={RECOVERIES_MONTH_BY} columns={2} onChange={(v) => set({ rc_month: v })} />
                    <OptionCheck
                      label="Break down by fee head"
                      hint="A column per fee head under each month, then the month total."
                      checked={f.rc_breakdown}
                      onChange={(v) => set({ rc_breakdown: v })}
                    />
                  </>
                }
              />
            </>
          ) : undefined
        }
      />

      <ReportTiles>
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
      </ReportTiles>

      {comparing && (
        <ComparePanel
          now={{ from: fromDate, to: toDate }}
          then={comparing}
          nowLines={isLoading ? null : compareLines(totals)}
          thenLines={compared.data}
          loading={compared.loading}
          failed={compared.failed}
        />
      )}

      <ReportNote
        tone={totals && !totals.reconciles ? "warn" : "neutral"}
        icon={totals && !totals.reconciles ? AlertTriangle : Banknote}
      >
          Cash banked {formatRs(totals?.total_amount)} vs allocations {formatRs(totals?.allocations_total)}
          {(totals?.credit_received ?? 0) > 0 ? ` plus family credit ${formatRs(totals?.credit_received)}` : ""}
          {totals && !totals.reconciles
            ? " — these do not match. This is a data bug, not rounding: report it."
            : " — reconciled."}
      </ReportNote>

      <ReportNote tone="info" icon={Banknote}>
          Discounts are shown for context only, never as cash. &quot;Scheduled&quot; is dated by each discount&apos;s own fee date, whether or not it has closed a voucher yet; &quot;Applied&quot; is dated by the deposit that actually consumed it. Neither is part of the cash-vs-allocations reconciliation above. See{" "}
          <Link href="/financial-reports/fee-heads" className="font-semibold underline underline-offset-2">
            Fee Heads Report
          </Link>
          {" "}for how discounts net into billed/outstanding totals.
      </ReportNote>

      <ReportTable
        count={`${(pagination?.total ?? 0).toLocaleString()} deposits`}
        note={sortNote(SORTS, f.sort, pagination?.pages)}
        loading={isLoading}
        loadingText="Fetching deposits…"
        empty={items.length === 0 && ("No deposits in this range.")}
        pager={<ReportPager
          page={page}
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />}
      >
        <table className="w-full text-[13px] tabular-nums [&_td]:whitespace-nowrap">
              <thead className="bg-sunken border-b border-line">
                <tr>
                  {["ID", "Date", "C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Method", "Bank", "Reference", "Total", "Fee heads", "Late fee", "Surcharge"].map((h) => (
                    <th
                      key={h}
                      className={`${TH} ${["Total", "Fee heads", "Late fee", "Surcharge"].includes(h) ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortRows(items, SORTS, f.sort).map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-3 py-3 font-semibold text-ink-2">{row.id}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.deposit_date.slice(0, 10)}</td>
                    <td className="px-3 py-3 font-semibold text-ink-2">{row.cc}</td>
                    <td className="px-3 py-3 text-ink-3">{row.gr_number ?? "—"}</td>
                    <td className="px-3 py-3 font-semibold text-ink whitespace-nowrap">{row.student_name}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.campus}</td>
                    <td className="px-3 py-3 text-ink-3">{row.class_name}</td>
                    <td className="px-3 py-3 text-ink-3">{row.section}</td>
                    <td className="px-3 py-3 text-ink-2 whitespace-nowrap">{formatPaymentMethod(row.payment_method ?? "")}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.bank_name ?? "—"}</td>
                    <td className="px-3 py-3 text-ink-3">{row.reference_number ?? "—"}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {formatRs(row.total_amount)}
                      {row.to_family_credit > 0 && (
                        <span className="block text-xs font-medium text-ink-3">{formatRs(row.to_family_credit)} to family credit</span>
                      )}
                      {row.paid_from_credit > 0 && (
                        <span className="block text-xs font-medium text-ink-3">{formatRs(row.paid_from_credit)} from family credit</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink-3">{formatRs(row.fee_heads)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink-3">{formatRs(row.late_fee)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink-3">{formatRs(row.surcharge)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
      </ReportTable>
    </div>
  );
}

