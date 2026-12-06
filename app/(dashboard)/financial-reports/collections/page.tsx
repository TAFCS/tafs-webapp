"use client";

import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Landmark, LayoutDashboard, Loader2, Search, Tags, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId } from "@/components/filters/filter-params";
import { PAYMENT_METHODS, formatPaymentMethod } from "@/lib/payment-methods";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { useDebounce } from "@/hooks/use-debounce";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchBanks } from "@/store/slices/banksSlice";
import { encodeParams, defaultsOf, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar, DateRange, ExportButton, Segmented } from "../_components/report-filter-bar";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { downloadReportFile, reportExportErrorMessage } from "../_components/download-report";
import { PdfPaperDialog, type PdfPaper } from "../_components/pdf-paper";
import { formatRs, type PaginationMeta } from "../_components/report-utils";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import {
  BUCKETS,
  COLLECTIONS_QUICK_REPORTS,
  COLLECTIONS_SCHEMA,
  GROUP_BY,
  SUMMARY_BY,
  type Bucket,
  type CollectionsValues,
  type GroupBy,
  type SummaryBy,
} from "./_components/collections-url";

/**
 * TAFSD-640: Collections Summary — the money received in a period, each rupee
 * split into current month, defaulters (arrears carried onto the voucher) and
 * advance (months after the month it was received). The rules live in the
 * backend's collections-summary.ts.
 */

type Split = {
  cash: number;
  from_credit: number;
  current: number;
  defaulters: number;
  advance: number;
  late_fee: number;
  collected: number;
  to_credit: number;
  unallocated: number;
  discount_applied: number;
};

type CollectionRow = Split & {
  /** The deposit id, or with group_by=money "<deposit id>:<part>". */
  id: string;
  deposit_id: number;
  group_key: string;
  /** With group_by=money, the part of the payment this line is. */
  part: string | null;
  /** The line's money: the part's, or the whole payment's. */
  amount: number;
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
  fee_months: string;
  buckets: Bucket[];
};

type CollectionGroup = Split & { key: string; label: string; count: number };
type ListGroup = CollectionGroup & { amount: number };

function formatPktDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

/** Cash plus family credit spent: everything that paid a fee in this period. */
const received = (s: Split | null | undefined) => (s?.cash ?? 0) + (s?.from_credit ?? 0);

export default function CollectionsSummaryPage() {
  return (
    <Suspense fallback={null}>
      <CollectionsSummary />
    </Suspense>
  );
}

function CollectionsSummary() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");
  const dispatch = useAppDispatch();
  const banks = useAppSelector((s) => s.banks.items);

  // TAFSD-674: every filter lives in the URL (the keys TAFSD-640 already used).
  const { values: f, set, replaceAll, qs } = useReportUrlState(COLLECTIONS_SCHEMA);
  const today = todayPk();
  const fromDate = f.from || today;
  const toDate = f.to || today;
  const buckets = f.money as Bucket[];
  const studentIds = f.student;
  const summaryBy = f.summary as SummaryBy;
  const groupBy = f.group as GroupBy;
  const exportView = f.sheet as "payments" | "summary";
  const [studentNames, setStudentNames] = useState<Record<number, string>>({});

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<CollectionRow[]>([]);
  const [summary, setSummary] = useState<CollectionGroup[]>([]);
  const [listGroups, setListGroups] = useState<ListGroup[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<(Split & { count: number }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState<"xlsx" | "csv" | "pdf" | null>(null);
  const [pickingPaper, setPickingPaper] = useState(false);

  useEffect(() => {
    if (banks.length === 0) dispatch(fetchBanks());
  }, [banks.length, dispatch]);

  const filterParams = useMemo(() => ({
    ...studentFilterParams(f),
    from_date: fromDate,
    to_date: toDate,
    payment_method: f.method.length ? f.method.join(",") : undefined,
    bank_name: f.bank.length ? f.bank.join(",") : undefined,
    bucket: buckets.length ? buckets.join(",") : undefined,
    student_id: studentIds.length ? studentIds.join(",") : undefined,
    summary_by: summaryBy,
    group_by: groupBy,
  }), [f, fromDate, toDate, buckets, studentIds, summaryBy, groupBy]);
  const buildParams = useCallback(() => filterParams, [filterParams]);

  useEffect(() => {
    setPage(1);
  }, [buildParams, pageSize]);

  useEffect(() => {
    if (!canViewAnalytics) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    const fetchRows = async () => {
      setIsLoading(true);
      try {
        const { data } = await api.get("/v1/financial-reports/collections", {
          params: { ...buildParams(), page, limit: pageSize },
        });
        if (cancelled) return;
        setItems(data?.data?.items ?? []);
        setSummary(data?.data?.summary ?? []);
        setListGroups(data?.data?.list_groups ?? []);
        setPagination(data?.data?.pagination ?? null);
        setTotals(data?.data?.totals ?? null);
      } catch (err) {
        console.error(err);
        if (!cancelled) toast.error(await reportExportErrorMessage(err, "Failed to load the collections summary"));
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
        "/v1/financial-reports/collections/export",
        { ...buildParams(), view: exportView, format, paper: format === "pdf" ? paper : undefined },
        `collections-summary.${format}`,
      );
    } catch (err) {
      console.error(err);
      toast.error(await reportExportErrorMessage(err, "Failed to export the collections summary"));
    } finally {
      setIsExporting(null);
    }
  };

  const encodeReport = useCallback(
    (values: Partial<CollectionsValues>) => encodeParams(COLLECTIONS_SCHEMA, { ...defaultsOf(COLLECTIONS_SCHEMA), ...values }),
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
          Collections Summary
        </h1>
        <p className="text-sm font-medium text-zinc-400 mt-1 max-w-2xl">
          Money received, split by what it paid for: the current month, arrears carried onto the voucher
          (defaulters), or months not yet due (advance).
        </p>
      </div>

      <QuickReports
        reports={COLLECTIONS_QUICK_REPORTS}
        currentQs={qs}
        encode={encodeReport}
        onApply={(_report, values) => replaceAll(values)}
      />

      <ReportFilterBar
        values={f}
        set={set}
        period={
          <DateRange
            label="Money received between"
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => set({ from: from === today ? "" : from, to: to === today ? "" : to })}
          />
        }
        who={
          <>
            <div className="min-w-[190px]">
              <FilterDropdown
                label="Money for"
                icon={Tags}
                value={buckets}
                options={BUCKETS.map((b) => ({ id: b.id, label: b.label, sub: b.hint }))}
                placeholder="All money"
                onToggle={(id) => set({ money: toggleId(buckets, id as Bucket) })}
                onSetValue={(ids) => set({ money: ids })}
                onClear={() => set({ money: [] })}
              />
            </div>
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
          </>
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
              <StudentSearch
                selected={studentIds}
                names={studentNames}
                campusId={f.campus.length === 1 ? f.campus[0] : undefined}
                onAdd={(s) => {
                  setStudentNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? `CC ${s.cc}` }));
                  if (!studentIds.includes(s.cc)) set({ student: [...studentIds, s.cc] });
                }}
                onRemove={(cc) => set({ student: studentIds.filter((x) => x !== cc) })}
              />
            </div>
          </>
        }
        moreActive={f.bank.length > 0 || studentIds.length > 0}
        whoActive={buckets.length > 0 || f.method.length > 0}
        onClear={() => set({ money: [], method: [], bank: [], student: [] })}
        show={
          <>
            <Segmented label="Summary by" value={summaryBy} options={SUMMARY_BY} onChange={(v) => set({ summary: v })} />
            <Segmented label="Payments grouped by" value={groupBy} options={GROUP_BY} onChange={(v) => set({ group: v })} />
          </>
        }
        exportSlot={
          access.can("export") ? (
            <>
              <Segmented
                label="Sheet"
                value={exportView}
                options={[
                  { id: "payments", label: groupBy === "none" ? "Payments" : `Payments by ${groupBy === "money" ? "money" : groupBy}` },
                  { id: "summary", label: `Summary by ${SUMMARY_BY.find((g) => g.id === summaryBy)?.label.toLowerCase()}` },
                ]}
                onChange={(v) => set({ sheet: v })}
              />
              <ExportButton label="Excel" onClick={() => handleExport("xlsx")} disabled={isExporting !== null} busy={isExporting === "xlsx"} />
              <ExportButton label="CSV" onClick={() => handleExport("csv")} disabled={isExporting !== null} busy={isExporting === "csv"} />
              <ExportButton
                label="PDF"
                title="School-format PDF (up to 2,000 rows)"
                onClick={() => setPickingPaper(true)}
                disabled={isExporting !== null}
                busy={isExporting === "pdf"}
              />
              {pickingPaper && (
                <PdfPaperDialog
                  reportName="Collections Summary"
                  onCancel={() => setPickingPaper(false)}
                  onExport={(paper) => {
                    setPickingPaper(false);
                    void handleExport("pdf", paper);
                  }}
                />
              )}
            </>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <TotalTile
          label="Total received"
          value={formatRs(received(totals))}
          sub={`${(totals?.count ?? 0).toLocaleString()} payments · cash ${formatRs(totals?.cash)}${
            (totals?.from_credit ?? 0) > 0 ? ` + family credit ${formatRs(totals?.from_credit)}` : ""
          }`}
        />
        <TotalTile label="Current month" value={formatRs(totals?.current)} sub="Fees for the voucher's own month" />
        <TotalTile label="Defaulters (arrears)" value={formatRs(totals?.defaulters)} sub="Old dues carried onto the voucher" accent />
        <TotalTile label="Advance" value={formatRs(totals?.advance)} sub="Months after the month received" />
        <TotalTile label="Late fee" value={formatRs(totals?.late_fee)} />
      </div>

      {totals && (totals.to_credit > 0 || totals.unallocated !== 0 || totals.discount_applied > 0) && (
        <div className="flex items-start gap-3 rounded-2xl p-4 text-sm border bg-zinc-50 border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300">
          <Banknote className="h-5 w-5 text-zinc-400 flex-shrink-0 mt-0.5" />
          <p>
            {totals.to_credit > 0 && <>{formatRs(totals.to_credit)} of the cash was kept as family credit for later vouchers. </>}
            {totals.unallocated !== 0 && <>{formatRs(totals.unallocated)} is on payments with no fee allocation on record (old data). </>}
            {totals.discount_applied > 0 && <>Discounts of {formatRs(totals.discount_applied)} were applied; they are not money and are not counted above.</>}
          </p>
        </div>
      )}

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Summary</span>
          <span className="text-xs font-medium text-zinc-400">by {SUMMARY_BY.find((g) => g.id === summaryBy)?.label.toLowerCase()}</span>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary/30" />
          </div>
        ) : summary.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-400">No money received in this range with these filters.</div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-900/95 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {[SUMMARY_BY.find((g) => g.id === summaryBy)?.label ?? "", "Payments", "Received", "Current month", "Defaulters", "Advance", "Late fee"].map((h, i) => (
                    <th key={h} className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${i === 0 ? "text-left" : "text-right"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.map((g) => (
                  <tr key={g.key} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="px-4 py-2.5 font-semibold text-zinc-800 dark:text-zinc-100 whitespace-nowrap">
                      {summaryBy === "payment_method" ? formatPaymentMethod(g.label) || g.label : g.label}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-500">{g.count.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatRs(received(g))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-300">{formatRs(g.current)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-300">{formatRs(g.defaulters)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-600 dark:text-zinc-300">{formatRs(g.advance)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-500">{formatRs(g.late_fee)}</td>
                  </tr>
                ))}
                {totals && summary.length > 1 && (
                  <tr className="border-t-2 border-zinc-200 dark:border-zinc-700 bg-zinc-50/60 dark:bg-zinc-900/60 font-black">
                    <td className="px-4 py-2.5 text-zinc-900 dark:text-zinc-50">Total</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{totals.count.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRs(received(totals))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRs(totals.current)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRs(totals.defaulters)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRs(totals.advance)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatRs(totals.late_fee)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
            {isLoading
              ? "Loading…"
              : groupBy === "money"
                ? `${(totals?.count ?? 0).toLocaleString()} payments · ${(pagination?.total ?? 0).toLocaleString()} lines`
                : `${(pagination?.total ?? 0).toLocaleString()} payments`}
          </span>
        </div>
        {groupBy === "money" && !isLoading && items.length > 0 && (
          <p className="px-6 py-2.5 text-[11px] font-medium text-zinc-500 bg-zinc-50/60 dark:bg-zinc-900/40 border-b border-zinc-100 dark:border-zinc-800">
            A payment that paid for more than one thing is listed under each, with that part&apos;s amount. The groups add up to the total received.
          </p>
        )}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Fetching payments…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-zinc-400">No payments in this range with these filters.</div>
        ) : (
          <div className="overflow-auto">
            <PaymentsTable items={items} groups={listGroups} byMoney={groupBy === "money"} grouped={groupBy !== "none"} />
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

const LEAD_HEADERS = ["Received on", "CC", "GR", "Name", "Class", "Method", "Fee months paid"];

/**
 * The payments, a heading row wherever the group changes (and at the top of
 * the page), carrying the whole group's count and subtotal, not just this
 * page's.
 */
function PaymentsTable({
  items,
  groups,
  byMoney,
  grouped,
}: {
  items: CollectionRow[];
  groups: ListGroup[];
  byMoney: boolean;
  grouped: boolean;
}) {
  const headers = byMoney
    ? [...LEAD_HEADERS, "Amount", "Whole payment"]
    : [...LEAD_HEADERS, "Received", "Current month", "Defaulters", "Advance", "Late fee"];
  const groupOf = new Map(groups.map((g) => [g.key, g]));
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <tr>
          {headers.map((h, i) => (
            <th key={h} className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${i >= LEAD_HEADERS.length ? "text-right" : "text-left"}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((row, i) => {
          const group = groupOf.get(row.group_key);
          const heading = grouped && group && (i === 0 || items[i - 1].group_key !== row.group_key);
          return (
            <Fragment key={row.id}>
              {heading && (
                <tr className="border-t-2 border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900">
                  <td colSpan={LEAD_HEADERS.length} className="px-4 py-2.5 text-[11px] font-black uppercase tracking-wide text-zinc-700 dark:text-zinc-200">
                    {group.label}
                    <span className="ml-2 font-bold normal-case tracking-normal text-zinc-500">
                      {group.count.toLocaleString()} {group.count === 1 ? "payment" : "payments"}
                    </span>
                  </td>
                  {byMoney ? (
                    <>
                      <td className="px-4 py-2.5 text-right tabular-nums font-black">{formatRs(group.amount)}</td>
                      <td />
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-2.5 text-right tabular-nums font-black">{formatRs(received(group))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatRs(group.current)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatRs(group.defaulters)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatRs(group.advance)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold">{formatRs(group.late_fee)}</td>
                    </>
                  )}
                </tr>
              )}
              <tr className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{formatPktDateTime(row.deposit_date)}</td>
                <td className="px-4 py-3 font-bold text-zinc-700 dark:text-zinc-200">{row.cc}</td>
                <td className="px-4 py-3 text-zinc-500">{row.gr_number ?? "—"}</td>
                <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{row.student_name}</td>
                <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">
                  {row.class_name}{row.section ? ` · ${row.section}` : ""}
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">{formatPaymentMethod(row.payment_method ?? "") || "—"}</td>
                <td className="px-4 py-3 text-zinc-500">{row.fee_months || "—"}</td>
                {byMoney ? (
                  <>
                    <td className="px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap">{formatRs(row.amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-zinc-500">
                      {formatRs(received(row))}
                      {row.from_credit > 0 && (
                        <span className="block text-[11px] font-medium">from family credit</span>
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap">
                      {formatRs(received(row))}
                      {row.from_credit > 0 && (
                        <span className="block text-[11px] font-medium text-zinc-500">from family credit</span>
                      )}
                      {row.to_credit > 0 && (
                        <span className="block text-[11px] font-medium text-zinc-500">{formatRs(row.to_credit)} to family credit</span>
                      )}
                    </td>
                    <MoneyCell value={row.current} />
                    <MoneyCell value={row.defaulters} />
                    <MoneyCell value={row.advance} />
                    <MoneyCell value={row.late_fee} />
                  </>
                )}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function MoneyCell({ value }: { value: number }) {
  return (
    <td className={`px-4 py-3 text-right tabular-nums ${value ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-300 dark:text-zinc-600"}`}>
      {value ? formatRs(value) : "—"}
    </td>
  );
}

/**
 * Rule 2: a server-side student search (students/search-simple, which merges
 * the caller's scope). Picked students narrow the report; the list is scoped
 * again on the server either way.
 */
function StudentSearch({
  selected,
  names,
  campusId,
  onAdd,
  onRemove,
}: {
  selected: number[];
  names: Record<number, string>;
  campusId?: number;
  onAdd: (s: SimpleStudentSearchResult) => void;
  onRemove: (cc: number) => void;
}) {
  const [query, setQuery] = useState("");
  const debounced = useDebounce(query.trim(), 350);
  // The hits remember which query they answer, so "still searching" is derived, not set.
  const [hits, setHits] = useState<{ q: string; items: SimpleStudentSearchResult[] } | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    let cancelled = false;
    studentsService
      .searchSimple({ q: debounced, campus_id: campusId })
      .then((items) => {
        if (!cancelled) setHits({ q: debounced, items });
      })
      .catch(() => {
        if (!cancelled) setHits({ q: debounced, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, campusId]);

  const searching = debounced.length >= 2 && hits?.q !== debounced;
  const results = hits?.q === debounced ? hits.items : [];

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const typing = query.trim() !== debounced || searching;
  let status: string | null = null;
  if (query.trim().length > 0 && query.trim().length < 2) status = "Keep typing: at least 2 characters.";
  else if (query.trim().length >= 2 && typing) status = "Searching…";
  else if (debounced.length >= 2 && results.length === 0) status = `No student found for "${debounced}".`;

  return (
    <div className="space-y-2">
      <label htmlFor="collections-student-search" className="block text-[11px] font-black uppercase tracking-wide text-zinc-500">
        Student
      </label>
      <div ref={boxRef} className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
        <input
          id="collections-student-search"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Name, CC, GR number or parent phone"
          className="w-full h-10 pl-9 pr-3 text-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {open && query.trim().length > 0 && (
          <div className="absolute z-20 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg">
            {status ? (
              <p className="px-3 py-3 text-xs font-medium text-zinc-400">{status}</p>
            ) : (
              results.map((s) => (
                <button
                  key={s.cc}
                  type="button"
                  onClick={() => {
                    onAdd(s);
                    setQuery("");
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {s.full_name ?? "—"} <span className="font-medium text-zinc-400">· CC {s.cc}</span>
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    {[s.gr_number && `GR ${s.gr_number}`, s.classes?.description, s.sections?.description, s.campuses?.campus_name]
                      .filter(Boolean)
                      .join(" · ")}
                    {s.matched_on ? ` — ${s.matched_on}` : ""}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((cc) => (
            <span key={cc} className="inline-flex items-center gap-1 pl-2.5 pr-1 h-7 rounded-lg bg-primary/10 text-primary text-[11px] font-bold">
              {names[cc] ? `${names[cc]} · CC ${cc}` : `CC ${cc}`}
              <button
                type="button"
                onClick={() => onRemove(cc)}
                aria-label={`Remove CC ${cc}`}
                className="p-0.5 rounded hover:bg-primary/20"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
