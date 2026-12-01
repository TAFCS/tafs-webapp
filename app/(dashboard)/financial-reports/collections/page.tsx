"use client";

import { Fragment, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banknote, Download, FilterX, Landmark, LayoutDashboard, Loader2, Search, Tags, X,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { serializeIds, toggleId } from "@/components/filters/filter-params";
import { PAYMENT_METHODS, formatPaymentMethod } from "@/lib/payment-methods";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { useDebounce } from "@/hooks/use-debounce";
import { parseIds, parseList, useUrlSync } from "@/features/extracurricular/url-state";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchBanks } from "@/store/slices/banksSlice";
import { ReportFilters, STUDENT_STATUS_OPTIONS, type YesNoFilter } from "../_components/report-filters";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { downloadReportFile, reportExportErrorMessage } from "../_components/download-report";
import { PdfPaperDialog, type PdfPaper } from "../_components/pdf-paper";
import { currentMonthRange, formatRs, type PaginationMeta } from "../_components/report-utils";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import { useLockedCampusId } from "@/hooks/use-tile-access";

/**
 * TAFSD-640: Collections Summary — the money received in a period, each rupee
 * split into current month, defaulters (arrears carried onto the voucher) and
 * advance (months after the month it was received). The rules live in the
 * backend's collections-summary.ts.
 */

const BUCKETS = [
  { id: "CURRENT", label: "Current month", hint: "Fees for the voucher's own month, no arrears" },
  { id: "DEFAULTERS", label: "Defaulters (arrears)", hint: "Old dues carried onto the voucher, and arrear surcharges" },
  { id: "ADVANCE", label: "Advance", hint: "Fees for a month after the month the money came in" },
] as const;
type Bucket = (typeof BUCKETS)[number]["id"];
const BUCKET_IDS = BUCKETS.map((b) => b.id);

/** The Summary table's rows. */
const SUMMARY_BY = [
  { id: "day", label: "Day" },
  { id: "campus", label: "Campus" },
  { id: "class", label: "Class" },
  { id: "payment_method", label: "Payment method" },
] as const;
type SummaryBy = (typeof SUMMARY_BY)[number]["id"];
const SUMMARY_BY_IDS = SUMMARY_BY.map((g) => g.id);

/**
 * The payments list's groups, as on the other reports: a heading per group,
 * its payments, a subtotal. "money" lists each payment under what it paid for,
 * one line per part.
 */
const GROUP_BY = [
  { id: "money", label: "Money for (current / defaulters / advance)" },
  { id: "class", label: "Class" },
  { id: "section", label: "Section" },
  { id: "family", label: "Family" },
  { id: "none", label: "None" },
] as const;
type GroupBy = (typeof GROUP_BY)[number]["id"];
const GROUP_BY_IDS = GROUP_BY.map((g) => g.id);

const STATUS_IDS = STUDENT_STATUS_OPTIONS.map((s) => s.id as string);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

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

/** Today as YYYY-MM-DD in Pakistan time. */
function todayPkt(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
}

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
  const params = useSearchParams();
  const lockedCampusId = useLockedCampusId();
  const access = useFinancialReportsAccess();
  const canViewAnalytics =
    user?.role === "SUPER_ADMIN" ||
    user?.permissions?.includes("system.analytics.view");
  const campusLocked = lockedCampusId != null;
  const dispatch = useAppDispatch();
  const banks = useAppSelector((s) => s.banks.items);

  const today = todayPkt();
  const urlDate = (key: string) => {
    const v = params.get(key);
    return v && DATE_ONLY.test(v) ? v : today;
  };

  const [fromDate, setFromDate] = useState(() => urlDate("from"));
  const [toDate, setToDate] = useState(() => urlDate("to"));
  const [campusIds, setCampusIds] = useState<number[]>(() =>
    campusLocked && lockedCampusId != null ? [lockedCampusId] : parseIds(params.get("campus")),
  );
  const [classIds, setClassIds] = useState<number[]>(() => parseIds(params.get("class")));
  const [sectionIds, setSectionIds] = useState<number[]>(() => parseIds(params.get("section")));
  const [segmentIds, setSegmentIds] = useState<number[]>(() => parseIds(params.get("segment")));
  const [studentStatuses, setStudentStatuses] = useState<string[]>(() => parseList(params.get("status"), STATUS_IDS));
  const [feeEndowment, setFeeEndowment] = useState<YesNoFilter>("");
  const [isComplementary, setIsComplementary] = useState<YesNoFilter>("");
  const [graduatedFromClassIds, setGraduatedFromClassIds] = useState<number[]>([]);
  const [graduatedYearRange, setGraduatedYearRange] = useState("");
  const [paymentMethods, setPaymentMethods] = useState<string[]>(() =>
    parseList(params.get("method"), PAYMENT_METHODS.map((m) => m.value)),
  );
  const [bankNames, setBankNames] = useState<string[]>(() =>
    (params.get("bank") ?? "").split(",").map((b) => b.trim()).filter(Boolean),
  );
  const [buckets, setBuckets] = useState<Bucket[]>(() => parseList(params.get("money"), BUCKET_IDS));
  const [studentIds, setStudentIds] = useState<number[]>(() => parseIds(params.get("student")));
  const [studentNames, setStudentNames] = useState<Record<number, string>>({});
  const [summaryBy, setSummaryBy] = useState<SummaryBy>(() => parseList(params.get("summary"), SUMMARY_BY_IDS)[0] ?? "day");
  const [groupBy, setGroupBy] = useState<GroupBy>(() => parseList(params.get("group"), GROUP_BY_IDS)[0] ?? "money");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [items, setItems] = useState<CollectionRow[]>([]);
  const [summary, setSummary] = useState<CollectionGroup[]>([]);
  const [listGroups, setListGroups] = useState<ListGroup[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<(Split & { count: number }) | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState<"xlsx" | "csv" | "pdf" | null>(null);
  const [exportView, setExportView] = useState<"payments" | "summary">("payments");
  const [pickingPaper, setPickingPaper] = useState(false);

  // Rule 1: the filtered view lives in the URL, so it can be shared and reloaded.
  useUrlSync({
    from: fromDate === today ? undefined : fromDate,
    to: toDate === today ? undefined : toDate,
    campus: campusLocked ? undefined : campusIds,
    class: classIds,
    section: sectionIds,
    segment: segmentIds,
    status: studentStatuses,
    method: paymentMethods,
    bank: bankNames,
    money: buckets,
    student: studentIds,
    summary: summaryBy === "day" ? undefined : summaryBy,
    group: groupBy === "money" ? undefined : groupBy,
  });

  useEffect(() => {
    if (banks.length === 0) dispatch(fetchBanks());
  }, [banks.length, dispatch]);

  const buildParams = useCallback(() => ({
    from_date: fromDate,
    to_date: toDate,
    campus_id: serializeIds(campusIds),
    class_id: serializeIds(classIds),
    section_id: serializeIds(sectionIds),
    segment_id: serializeIds(segmentIds),
    student_status: serializeIds(studentStatuses),
    is_fee_endowment: feeEndowment || undefined,
    is_complementary: isComplementary || undefined,
    graduated_from_class_id: serializeIds(graduatedFromClassIds),
    graduated_year_range: graduatedYearRange || undefined,
    payment_method: serializeIds(paymentMethods),
    bank_name: serializeIds(bankNames),
    bucket: serializeIds(buckets),
    student_id: serializeIds(studentIds),
    summary_by: summaryBy,
    group_by: groupBy,
  }), [fromDate, toDate, campusIds, classIds, sectionIds, segmentIds, studentStatuses, feeEndowment, isComplementary, graduatedFromClassIds, graduatedYearRange, paymentMethods, bankNames, buckets, studentIds, summaryBy, groupBy]);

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

  const filtersActive =
    (!campusLocked && campusIds.length > 0) || classIds.length > 0 || sectionIds.length > 0 ||
    segmentIds.length > 0 || studentStatuses.length > 0 || feeEndowment !== "" || isComplementary !== "" ||
    graduatedFromClassIds.length > 0 || graduatedYearRange !== "" || paymentMethods.length > 0 ||
    bankNames.length > 0 || buckets.length > 0 || studentIds.length > 0;

  const clearFilters = () => {
    if (!campusLocked) setCampusIds([]);
    setClassIds([]);
    setSectionIds([]);
    setSegmentIds([]);
    setStudentStatuses([]);
    setFeeEndowment("");
    setIsComplementary("");
    setGraduatedFromClassIds([]);
    setGraduatedYearRange("");
    setPaymentMethods([]);
    setBankNames([]);
    setBuckets([]);
    setStudentIds([]);
  };

  const setRange = (from: string, to: string) => {
    setFromDate(from);
    setToDate(to);
  };
  const month = currentMonthRange();
  const isToday = fromDate === today && toDate === today;
  const isThisMonth = fromDate === month.from && toDate === month.to;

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

  const exportButton = (format: "xlsx" | "csv", label: string, tone: string) => (
    <button
      type="button"
      onClick={() => handleExport(format)}
      disabled={isExporting !== null}
      className={`flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold rounded-xl transition-colors disabled:opacity-50 ${tone}`}
    >
      {isExporting === format ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
            Collections Summary
          </h1>
          <p className="text-sm font-medium text-zinc-400 mt-1 max-w-2xl">
            Money received, split by what it paid for: the current month, arrears carried onto the voucher
            (defaulters), or months not yet due (advance).
          </p>
        </div>
        {access.can("export") && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Export sheet" className="flex items-center rounded-xl bg-zinc-100 dark:bg-zinc-800 p-0.5">
              {([
                ["payments", groupBy === "none" ? "Payments" : `Payments by ${groupBy === "money" ? "money" : groupBy}`],
                ["summary", `Summary by ${SUMMARY_BY.find((g) => g.id === summaryBy)?.label.toLowerCase()}`],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={exportView === value}
                  onClick={() => setExportView(value)}
                  className={`px-2.5 h-8 text-[11px] font-bold rounded-[10px] transition-colors ${
                    exportView === value
                      ? "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm"
                      : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {exportButton("xlsx", "Excel", "text-emerald-700 bg-emerald-50 hover:bg-emerald-100")}
            {exportButton("csv", "CSV", "text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700")}
            <button
              type="button"
              onClick={() => setPickingPaper(true)}
              disabled={isExporting !== null}
              title="School-format PDF (up to 2,000 rows)"
              className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-rose-700 bg-rose-50 rounded-xl hover:bg-rose-100 transition-colors disabled:opacity-50"
            >
              {isExporting === "pdf" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              PDF
            </button>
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
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wide text-zinc-500">Period</span>
            <button
              type="button"
              aria-pressed={isToday}
              onClick={() => setRange(today, today)}
              className={`px-3 h-8 text-[11px] font-bold rounded-xl transition-colors ${
                isToday ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              aria-pressed={isThisMonth}
              onClick={() => setRange(month.from, month.to)}
              className={`px-3 h-8 text-[11px] font-bold rounded-xl transition-colors ${
                isThisMonth ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200"
              }`}
            >
              This month
            </button>
            <span className="text-[11px] font-medium text-zinc-400">or pick any range below</span>
          </div>
          {filtersActive && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1.5 px-3 h-8 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-xl hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              <FilterX className="h-3.5 w-3.5" />
              Clear filters
            </button>
          )}
        </div>

        <StudentSearch
          selected={studentIds}
          names={studentNames}
          campusId={campusIds.length === 1 ? campusIds[0] : undefined}
          onAdd={(s) => {
            setStudentNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? `CC ${s.cc}` }));
            setStudentIds((prev) => (prev.includes(s.cc) ? prev : [...prev, s.cc]));
          }}
          onRemove={(cc) => setStudentIds((prev) => prev.filter((x) => x !== cc))}
        />

        <ReportFilters
          campusIds={campusIds}
          setCampusIds={setCampusIds}
          classIds={classIds}
          setClassIds={setClassIds}
          sectionIds={sectionIds}
          setSectionIds={setSectionIds}
          segmentIds={segmentIds}
          setSegmentIds={setSegmentIds}
          fromDate={fromDate}
          setFromDate={setFromDate}
          toDate={toDate}
          setToDate={setToDate}
          studentStatuses={studentStatuses}
          setStudentStatuses={setStudentStatuses}
          feeEndowment={feeEndowment}
          setFeeEndowment={setFeeEndowment}
          isComplementary={isComplementary}
          setIsComplementary={setIsComplementary}
          graduatedFromClassIds={graduatedFromClassIds}
          setGraduatedFromClassIds={setGraduatedFromClassIds}
          graduatedYearRange={graduatedYearRange}
          setGraduatedYearRange={setGraduatedYearRange}
          extra={
            <>
              <div className="min-w-[200px]">
                <FilterDropdown
                  label="Money for"
                  icon={Tags}
                  value={buckets}
                  options={BUCKETS.map((b) => ({ id: b.id, label: b.label, sub: b.hint }))}
                  placeholder="All money"
                  hint="multi"
                  onToggle={(id) => setBuckets((prev) => toggleId(prev, id as Bucket))}
                  onSetValue={(ids) => setBuckets(ids as Bucket[])}
                  onClear={() => setBuckets([])}
                />
              </div>
              <div className="min-w-[200px]">
                <FilterDropdown
                  label="Payment method"
                  icon={Banknote}
                  value={paymentMethods}
                  options={PAYMENT_METHODS.map((m) => ({ id: m.value, label: m.label }))}
                  placeholder="All methods"
                  hint="multi"
                  onToggle={(id) => setPaymentMethods((prev) => toggleId(prev, id))}
                  onSetValue={setPaymentMethods}
                  onClear={() => setPaymentMethods([])}
                />
              </div>
              <div className="min-w-[200px]">
                <FilterDropdown
                  label="Bank"
                  icon={Landmark}
                  value={bankNames}
                  options={bankOptions}
                  placeholder="All banks"
                  hint="multi"
                  onToggle={(id) => setBankNames((prev) => toggleId(prev, id))}
                  onSetValue={setBankNames}
                  onClear={() => setBankNames([])}
                />
              </div>
            </>
          }
        />
      </div>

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
          <div role="group" aria-label="Summary by" className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-black uppercase tracking-wide text-zinc-500 mr-1">Summary by</span>
            {SUMMARY_BY.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={summaryBy === g.id}
                onClick={() => setSummaryBy(g.id)}
                className={`px-2.5 h-7 text-[11px] font-bold rounded-lg transition-colors ${
                  summaryBy === g.id ? "bg-primary text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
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
          <label
            className="flex items-center gap-2 h-9 pl-3 pr-1 rounded-xl text-[11px] font-bold text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 select-none"
            title="List the payments in groups, each with a heading and a subtotal; the export follows"
          >
            Group by
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupBy)}
              className="h-7 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-200"
            >
              {GROUP_BY.map((g) => (
                <option key={g.id} value={g.id}>{g.label}</option>
              ))}
            </select>
          </label>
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
