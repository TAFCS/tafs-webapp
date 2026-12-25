"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Info, LayoutDashboard, Scale } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useAuthState } from "@/context/AuthContext";
import { choices } from "@/components/reports/report-toolbar";
import { FinancialHeader } from "../_components/report-tabs";
import { encodeParams, defaultsOf, monthRange, studentFilterParams, todayPk } from "@/lib/report-url-params";
import { ReportFilterBar, Segmented } from "../_components/report-filter-bar";
import { StudentSearch, studentPickFilter } from "../_components/student-pick";
import { NO_DEFAULTER_CRITERIA, defaulterCriteriaFilters, defaulterCriteriaParams } from "../_components/defaulter-criteria";
import { QuickReports } from "../_components/quick-reports";
import { useReportUrlState } from "../_components/use-report-url-state";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { AsOfPeriod, ComparePanel, SortBy, sortNote, useComparison, type CompareLine } from "../_components/report-compare";
import { comparePeriod, sortRows, type SortOption } from "@/lib/report-compare";
import { ReportNote, ReportTable, ReportTiles, TH } from "../_components/report-layout";
import { ReportSnapshotsPanel } from "../_components/report-snapshots-panel";
import { OptionCheck, OptionChoice, ReportExport } from "@/components/reports/report-export";
import type { ExportFormat, PdfPaper } from "@/lib/report-export";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import { formatRs, type PaginationMeta } from "../_components/report-utils";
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

const compareLines = (t: FeeHeadTotals | null): CompareLine[] => [
  { label: "Heads", value: t?.count ?? 0 },
  { label: "Students", value: t?.student_count ?? 0 },
  { label: "To be billed", value: t?.to_be_billed ?? 0, money: true },
  { label: "Billed", value: t?.billed ?? 0, money: true },
  { label: "Waived", value: t?.waived ?? 0, money: true },
  { label: "Total", value: t?.amount ?? 0, money: true },
  { label: "Paid", value: t?.amount_paid ?? 0, money: true },
  { label: "Outstanding", value: t?.outstanding ?? 0, money: true },
];

/** Every view has these amounts; the lists of students also sort by name. */
type SortableRow = { amount: number; amount_paid: number; outstanding: number; student_name?: string };
const AMOUNT_SORTS: SortOption<SortableRow>[] = [
  { id: "outstanding", label: "Outstanding", by: (r) => r.outstanding },
  { id: "amount", label: "Amount", by: (r) => r.amount },
  { id: "paid", label: "Paid", by: (r) => r.amount_paid },
];
const NAME_SORT: SortOption<SortableRow> = { id: "name", label: "Student name", by: (r) => r.student_name, ascending: true };

function statusClass(status: string): string {
  switch (status) {
    case "PAID":
      return "bg-ok-tint text-ok border-ok/20";
    case "PARTIALLY_PAID":
      return "bg-warn-tint text-warn border-warn/20";
    case "ISSUED":
      return "bg-brand-tint text-brand border-brand/20";
    case "DISCOUNT":
      return "bg-brand-tint text-brand border-brand/20";
    case "WAIVED":
      return "bg-ok-tint text-ok border-ok/20";
    default:
      return "bg-sunken text-ink-2 border-line";
  }
}

/** Each view is its own sheet in the server report catalog. */
const FEE_HEADS_EXPORT: Record<ReportView, string> = {
  heads: "fee-heads",
  student: "fee-heads-student",
  fee_type: "fee-heads-summary",
  period: "fee-heads-summary",
  class: "fee-heads-summary",
  fee_date: "fee-heads-date",
};

const FEE_POSITION_LAYOUTS = [
  { id: "detail", label: "Student detail", hint: "A row per student: billed, discount, waived; cash and credit; on vouchers, not yet billed." },
  { id: "monthly", label: "Month by month", hint: "A row per student, each group spread over the fee months, so you see which month is behind." },
  { id: "summary", label: "Summary by class", hint: "No student rows: all campuses, then each campus by class, with % recovered." },
];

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

  const [studentNames, setStudentNames] = useState<Record<number, string>>({});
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

  // TAFSD-620: a quick report opens the Consolidated Fee Position export.
  const [feePositionOpen, setFeePositionOpen] = useState(false);

  const encodeReport = useCallback(
    (values: Partial<FeeHeadsValues>) => encodeParams(FEE_HEADS_SCHEMA, { ...defaultsOf(FEE_HEADS_SCHEMA), ...values }),
    [],
  );

  const viewLabel = VIEW_OPTIONS.find((option) => option.id === view)?.label.toLowerCase() ?? "rows";
  const sorts = view === "heads" || view === "student" ? [...AMOUNT_SORTS, NAME_SORT] : AMOUNT_SORTS;
  const isEmpty =
    view === "heads" ? items.length === 0
    : view === "student" ? studentItems.length === 0
    : view === "fee_type" ? feeTypeItems.length === 0
    : view === "period" ? periodItems.length === 0
    : view === "fee_date" ? feeDateItems.length === 0
    : classItems.length === 0;

  const comparing = useMemo(() => comparePeriod(fromDate, toDate, f.compare), [fromDate, toDate, f.compare]);
  const loadCompare = useMemo(
    () =>
      comparing && canViewAnalytics
        ? () =>
            api
              .get("/v1/financial-reports/fee-heads", { params: { ...buildParams(), from_date: comparing.from, to_date: comparing.to, page: 1, limit: 1 } })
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

  return (
    <div className="min-w-0 space-y-5">
      <FinancialHeader title="Fee heads" subtitle="Compare billed and scheduled fees, net of discounts and excluding late payment surcharges." />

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
          <AsOfPeriod
            label="Fee months"
            from={fromDate}
            to={toDate}
            compare={f.compare}
            hint="Paid and outstanding are as they stand now."
            onChange={set}
          />
        }
        filters={[
          choices("Fee status", f.fee_status, FEE_STATUSES.map(({ id, label }) => ({ id, label })), (fee_status) => set({ fee_status }), "All statuses"),
          studentPickFilter(f.student, studentNames, (student) => set({ student })),
          ...defaulterCriteriaFilters({ idPrefix: "fee-heads-defaulters", values: f, set, today: todayPk() }),
        ]}
        search={
          <StudentSearch
            id="fee-heads-student-search"
            campusId={f.campus.length === 1 ? f.campus[0] : undefined}
            onAdd={(s) => {
              setStudentNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? "" }));
              if (!f.student.includes(s.cc)) set({ student: [...f.student, s.cc] });
            }}
          />
        }
        onClear={() => set({ fee_status: [], student: [], ...NO_DEFAULTER_CRITERIA })}
        show={
          <>
            <Segmented label="View" value={view} options={VIEW_OPTIONS} onChange={(v) => set({ view: v })} />
            <SortBy options={sorts} value={f.sort} onChange={(sort) => set({ sort })} />
          </>
        }
        exportSlot={
          access.can("export") ? (
            <>
              <ReportExport
                report={FEE_HEADS_EXPORT[view]}
                name={view === "heads" ? "Fee heads" : `Fee heads ${viewLabel}`}
                path="/v1/financial-reports/fee-heads/export"
                params={{
                  ...buildParams(),
                  breakdown_by_head: view === "student" && f.breakdown ? "true" : undefined,
                  split_by_fee_date: view === "student" && f.split ? "true" : undefined,
                }}
                fileName="fee-heads-report"
                values={view === "student" ? { group: f.group } : undefined}
                onChange={({ group }) => view === "student" && group !== undefined && set({ group })}
                options={
                  view === "student" && (
                    <>
                      <OptionCheck
                        label="Break down by fee head"
                        hint="List every fee head billed in each month with its own amount."
                        checked={f.breakdown}
                        onChange={(v) => set({ breakdown: v })}
                      />
                      <OptionCheck
                        label="Split months by fee date"
                        hint="A column per date when a month was billed on more than one. With the fee head breakdown, the dates are listed in REMARKS instead."
                        checked={f.split}
                        onChange={(v) => set({ split: v })}
                      />
                    </>
                  )
                }
              />
              <ReportExport
                report={f.fp_layout === "monthly" ? "fee-position-monthly" : f.fp_layout === "summary" ? "fee-position-summary" : "fee-position"}
                name="Consolidated Fee Position"
                description="Receivables, recoveries and balance for these fee months and filters, ending in the net balance."
                path="/v1/financial-reports/fee-position/export"
                // The page's view is how the table is rolled up, not a filter.
                params={{ ...filterParams, layout: f.fp_layout, include_unbilled_after_leaving: f.fp_unbilled ? "true" : undefined }}
                fileName="consolidated-fee-position"
                button={{
                  label: "Consolidated Fee Position…",
                  icon: Scale,
                  title: "Receivables, recoveries and balance side by side for these fee months and filters, ending in the net balance",
                }}
                values={{ group: f.fp_group, format: f.fp_format as ExportFormat, paper: f.paper as PdfPaper }}
                onChange={({ group, format, paper }) =>
                  set({
                    ...(group !== undefined && { fp_group: group }),
                    ...(format !== undefined && { fp_format: format }),
                    ...(paper !== undefined && { paper }),
                  })
                }
                open={feePositionOpen}
                onOpenChange={setFeePositionOpen}
                options={
                  <>
                    <OptionChoice label="Layout" value={f.fp_layout} options={FEE_POSITION_LAYOUTS} onChange={(v) => set({ fp_layout: v })} />
                    <OptionCheck
                      label="Count fees never billed to students who have left"
                      hint="Off: fee heads of left, graduated or expelled students that were never put on a voucher are left out, since they will never be billed. The sheet says how much was left out."
                      checked={f.fp_unbilled}
                      onChange={(v) => set({ fp_unbilled: v })}
                    />
                  </>
                }
              />
            </>
          ) : undefined
        }
      />

      <ReportTiles>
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
        <TotalTile label="Total" accent value={formatRs(totals?.amount)} />
        <TotalTile label="Paid" value={formatRs(totals?.amount_paid)} />
        <TotalTile label="Outstanding" value={formatRs(totals?.outstanding)} />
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

      <ReportSnapshotsPanel
        buildParams={buildParams}
        canFinalize={access.can("snapshot.finalize")}
        canManage={access.can("snapshot.manage")}
      />

      {totals && totals.reconciles === false && (
        <ReportNote tone="warn" icon={AlertTriangle}>
            Totals did not reconcile for the current filters. Billed + to-be-billed should equal total amount, and paid + outstanding should match total.
        </ReportNote>
      )}

      <ReportNote icon={Info}>
          Fee months filter on each head&apos;s fee date. Not issued heads are scheduled but not yet billed.
          Late payment surcharges are excluded; for LPS see{" "}
          <Link href="/financial-reports/deposits" className="font-semibold underline underline-offset-2">
            Deposits
          </Link>
          . Discounts are negative amounts that net out of billed and outstanding; paid is cash only. Graduated students
          show their graduation class: include <strong>Graduated</strong> in student status to filter them by class.
      </ReportNote>

      <ReportTable
        count={`${(pagination?.total ?? 0).toLocaleString()} ${viewLabel}`}
        note={sortNote(sorts, f.sort, pagination?.pages)}
        loading={isLoading}
        loadingText="Fetching report…"
        empty={isEmpty && ("No fee heads in this range.")}
        pager={<ReportPager
          page={page}
          pageSize={pageSize}
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />}
      >
        {view === "student" ? (
          <RollupTable
            headers={["C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Heads", "Amount", "Paid", "Waived", "Outstanding"]}
            rightAlignFrom={6}
            rows={sortRows(studentItems, sorts, f.sort).map((row) => [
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
            rows={sortRows(feeTypeItems, sorts, f.sort).map((row) => [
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
            rows={sortRows(periodItems, sorts, f.sort).map((row) => [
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
            rows={sortRows(classItems, sorts, f.sort).map((row) => [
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
            rows={sortRows(feeDateItems, sorts, f.sort).map((row) => [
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
            <table className="w-full text-[13px] tabular-nums [&_td]:whitespace-nowrap">
              <thead className="bg-sunken border-b border-line">
                <tr>
                  {["C.C. #", "G.R. #", "Name", "Campus", "Class", "Section", "Fee type", "Period", "Fee date", "Status", "Amount", "Paid", "Waived", "Outstanding"].map((h) => (
                    <th
                      key={h}
                      className={`${TH} ${["Amount", "Paid", "Waived", "Outstanding"].includes(h) ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortRows(items, sorts, f.sort).map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-3 py-3 font-semibold text-ink-2">{row.cc}</td>
                    <td className="px-3 py-3 text-ink-3">{row.gr_number ?? "—"}</td>
                    <td className="px-3 py-3 font-semibold text-ink whitespace-nowrap">{row.student_name}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.campus}</td>
                    <td className="px-3 py-3 text-ink-3">{row.class_name}</td>
                    <td className="px-3 py-3 text-ink-3">{row.section}</td>
                    <td className="px-3 py-3 text-ink-2">{row.fee_type}</td>
                    <td className="px-3 py-3 font-medium text-ink-2 whitespace-nowrap">{row.period_label}</td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.fee_date ?? "—"}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold border ${statusClass(row.status)}`}>
                        {row.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatRs(row.amount)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ink-3">{formatRs(row.amount_paid)}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-ok">{row.waived_amount ? formatRs(row.waived_amount) : "—"}</td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">{formatRs(row.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>)}
      </ReportTable>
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
      <table className="w-full text-[13px] tabular-nums [&_td]:whitespace-nowrap">
        <thead className="bg-sunken border-b border-line">
          <tr>
            {headers.map((header, index) => (
              <th
                key={header}
                className={`${TH} ${index >= rightAlignFrom ? "text-right" : "text-left"}`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-t border-line">
              {row.map((cell, index) => (
                <td
                  key={`${rowKey(row)}-${index}`}
                  className={`px-3 py-3 ${index >= rightAlignFrom ? "text-right tabular-nums" : ""} ${index === 0 ? "font-semibold text-ink" : "text-ink-3"} ${index >= rightAlignFrom - 1 && index >= 2 ? "font-semibold" : ""}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
  );
}

