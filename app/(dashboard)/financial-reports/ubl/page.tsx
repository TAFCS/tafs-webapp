"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Activity, AlertTriangle, FileSpreadsheet, LayoutDashboard, Loader2, Lock, Scale, Trash2, Upload } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import { ReportToolbar, choices, fieldFilter } from "@/components/reports/report-toolbar";
import { SearchPill, buttonCls, Button } from "@/components/ui";
import { FinancialHeader } from "../_components/report-tabs";
import { serializeIds, toggleId } from "@/components/filters/filter-params";
import { useFinancialReportsAccess } from "@/hooks/use-financial-reports-access";
import {
  UBL_CHANNELS,
  UBL_RECON_STATUSES,
  ublReconciliationService,
  type UblDailyTotal,
  type UblReconRow,
  type UblReconStatus,
  type UblReconTotals,
  type UblSettlementImport,
} from "@/lib/ubl-reconciliation.service";
import { ReportPager } from "../_components/report-pager";
import { TotalTile } from "../_components/total-tile";
import { AsOfPeriod, ComparePanel, SortBy, sortNote, useComparison, type CompareLine } from "../_components/report-compare";
import { comparePeriod, sortRows, type SortOption } from "@/lib/report-compare";
import { ReportNote, ReportTable, ReportTiles, TH } from "../_components/report-layout";
import { ReportExport } from "@/components/reports/report-export";
import { currentMonthRange, formatRs, type PaginationMeta } from "../_components/report-utils";
import { SettlementUploadDialog } from "./_components/settlement-upload-dialog";

const TONE: Record<string, string> = {
  emerald: "bg-ok-tint text-ok border-ok/20",
  amber: "bg-warn-tint text-warn border-warn/20",
  sky: "bg-brand-tint text-brand border-brand/20",
  rose: "bg-bad-tint text-bad border-bad/20",
  zinc: "bg-fill text-ink-2 border-line",
};
const STATUS_META = Object.fromEntries(UBL_RECON_STATUSES.map((s) => [s.value, s])) as Record<
  UblReconStatus,
  (typeof UBL_RECON_STATUSES)[number]
>;
const CHANNEL_LABEL: Record<string, string> = Object.fromEntries(UBL_CHANNELS.map((c) => [c.value, c.label]));
const channelLabel = (c: string | null) => (c ? CHANNEL_LABEL[c] ?? c : "—");

function StatusBadge({ status }: { status: UblReconStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${TONE[meta?.tone ?? "zinc"]}`}>
      {meta?.label ?? status}
    </span>
  );
}

const money = (n: number | null | undefined) => (n == null ? "—" : formatRs(n));
const signed = (n: number) => (n === 0 ? "—" : `${n > 0 ? "+" : "−"}${formatRs(Math.abs(n))}`);
const listParam = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

const compareLines = (t: UblReconTotals | null): CompareLine[] => [
  { label: "Booked at TAFS", value: t?.tafs_booked ?? 0, money: true },
  { label: "Settled by UBL", value: t?.ubl_amount ?? 0, money: true },
  { label: "Difference (UBL − TAFS)", value: t?.difference ?? 0, money: true },
  { label: "Needs a look", value: t?.exceptions ?? 0 },
  { label: "1Bill charges", value: t?.tafs_channel_fee ?? 0, money: true },
  { label: "Reversed at TAFS", value: t?.reversed_booked ?? 0, money: true },
];

const SORTS: SortOption<UblReconRow>[] = [
  { id: "newest", label: "Newest first", by: (r) => r.date },
  { id: "difference", label: "Biggest difference", by: (r) => Math.abs(r.difference) },
  { id: "amount", label: "Booked", by: (r) => r.tafs_booked },
  { id: "name", label: "Student name", by: (r) => r.student_name, ascending: true },
];

function UblCollectionsContent() {
  const { user } = useAuthState();
  const access = useFinancialReportsAccess();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canViewAnalytics = user?.role === "SUPER_ADMIN" || user?.permissions?.includes("system.analytics.view");
  const canManage = access.can("ubl.settlements.manage");
  const month = currentMonthRange();

  // Filters round-trip through the URL so a filtered view can be shared.
  const [fromDate, setFromDate] = useState(searchParams.get("from") ?? month.from);
  const [toDate, setToDate] = useState(searchParams.get("to") ?? month.to);
  const [compare, setCompare] = useState(searchParams.get("compare") ?? "");
  const [sort, setSort] = useState(searchParams.get("sort") ?? "");
  const [statuses, setStatuses] = useState<string[]>(listParam(searchParams.get("status")));
  const [channels, setChannels] = useState<string[]>(listParam(searchParams.get("channel")));
  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [items, setItems] = useState<UblReconRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [totals, setTotals] = useState<UblReconTotals | null>(null);
  const [daily, setDaily] = useState<UblDailyTotal[]>([]);
  const [imports, setImports] = useState<UblSettlementImport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set("from", fromDate);
    params.set("to", toDate);
    if (statuses.length) params.set("status", statuses.join(","));
    if (channels.length) params.set("channel", channels.join(","));
    if (q) params.set("q", q);
    if (compare) params.set("compare", compare);
    if (sort) params.set("sort", sort);
    const next = `${pathname}?${params.toString()}`;
    if (next !== `${pathname}?${searchParams.toString()}`) router.replace(next, { scroll: false });
  }, [fromDate, toDate, statuses, channels, q, compare, sort, pathname, router, searchParams]);

  const buildParams = useCallback(() => ({
    from_date: fromDate,
    to_date: toDate,
    status: serializeIds(statuses),
    channel: serializeIds(channels),
    q: q || undefined,
  }), [fromDate, toDate, statuses, channels, q]);

  useEffect(() => {
    setPage(1);
  }, [fromDate, toDate, statuses, channels, q, pageSize]);

  useEffect(() => {
    if (!canViewAnalytics || !fromDate || !toDate) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      try {
        const data = await ublReconciliationService.reconciliation({ ...buildParams(), page, limit: pageSize });
        if (cancelled) return;
        setItems(data?.items ?? []);
        setPagination(data?.pagination ?? null);
        setTotals(data?.totals ?? null);
        setDaily(data?.daily ?? []);
        setForbidden(null);
      } catch (err) {
        if (cancelled) return;
        const res = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
        if (res?.status === 403) setForbidden(res.data?.message ?? "You don't have access to this report.");
        else toast.error(res?.data?.message ?? "Failed to load UBL collections");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [buildParams, canViewAnalytics, fromDate, toDate, page, pageSize, reloadKey]);

  useEffect(() => {
    if (!canViewAnalytics) return;
    ublReconciliationService.listSettlements().then(setImports).catch(() => setImports([]));
  }, [canViewAnalytics, reloadKey]);

  const removeImport = async (imp: UblSettlementImport) => {
    if (!window.confirm(`Remove the upload "${imp.file_name}" (${imp.row_count} lines)? Its lines stop counting as settled.`)) return;
    try {
      await ublReconciliationService.deleteSettlement(imp.id);
      toast.success("Upload removed");
      setReloadKey((k) => k + 1);
    } catch (err) {
      toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? "Could not remove the upload");
    }
  };

  const hasFilters = statuses.length > 0 || channels.length > 0 || q !== "";
  const clearFilters = () => {
    setStatuses([]);
    setChannels([]);
    setSearchInput("");
    setQ("");
  };
  const statusOptions = useMemo(
    () => [
      { id: "EXCEPTIONS", label: "Needs a look (all exceptions)" },
      ...UBL_RECON_STATUSES.map((s) => ({ id: s.value as string, label: s.label, sub: totals ? `${totals.status_counts[s.value] ?? 0}` : undefined })),
    ],
    [totals],
  );

  const comparing = useMemo(() => comparePeriod(fromDate, toDate, compare), [fromDate, toDate, compare]);
  const loadCompare = useMemo(
    () =>
      comparing && canViewAnalytics
        ? () =>
            ublReconciliationService
              .reconciliation({ ...buildParams(), from_date: comparing.from, to_date: comparing.to, page: 1, limit: 1 })
              .then((data) => compareLines(data?.totals ?? null))
        : null,
    [comparing, canViewAnalytics, buildParams],
  );
  const compared = useComparison(loadCompare);

  if (!canViewAnalytics) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center px-6">
        <LayoutDashboard className="h-12 w-12 text-ink-3 mb-4" />
        <h2 className="text-xl font-semibold text-ink">Access restricted</h2>
        <p className="text-ink-3 mt-2 max-w-md">You do not have permission to view financial reports.</p>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <Lock className="h-8 w-8 text-ink-3" />
        <p className="text-sm font-semibold text-ink-2">{forbidden}</p>
      </div>
    );
  }

  const differenceOff = (totals?.difference ?? 0) !== 0;

  return (
    <div className="min-w-0 space-y-5">
      <FinancialHeader title="UBL collections" subtitle="Match UBL payments in TAFS against bank settlement statements."
        actions={<>
          <Link href="/financial-reports/ubl/api-log" className={buttonCls()}><Activity size={16} />API log</Link>
          {canManage && <Button variant="cta" onClick={() => setUploading(true)}><Upload size={16} />Upload settlement</Button>}
        </>} />
      <ReportToolbar page="ubl-collections"
        period={<AsOfPeriod label="Paid at UBL" from={fromDate} to={toDate} compare={compare} onChange={({ from, to, compare }) => {
          setFromDate(from);
          setToDate(to);
          setCompare(compare);
        }} />}
        search={<SearchPill value={searchInput} onChange={setSearchInput} label="Search" placeholder="Transaction ID, C.C., student, voucher or receipt" />}
        filters={[
          choices("Status", statuses, statusOptions, setStatuses, "All statuses"),
          choices("Channel", channels, UBL_CHANNELS.map((c) => ({ id: c.value as string, label: c.label })), setChannels, "All channels"),
          fieldFilter("Search", searchInput, () => { setSearchInput(""); setQ(""); }),
        ]}
        onClear={clearFilters}
        show={<SortBy options={SORTS} value={sort} onChange={setSort} />}
        exportSlot={access.can("export") && (
          <ReportExport
            report="ubl"
            name="UBL collections"
            path="/v1/financial-reports/ubl/reconciliation/export"
            params={buildParams()}
            fileName={`ubl-reconciliation-${fromDate}-to-${toDate}`}
          />
        )}
      />

      <ReportTiles>
        <TotalTile
          label="Booked at TAFS"
          value={formatRs(totals?.tafs_booked)}
          sub={`${(totals?.tafs_count ?? 0).toLocaleString()} payments, what UBL should settle`}
        />
        <TotalTile
          label="Settled by UBL"
          value={formatRs(totals?.ubl_amount)}
          sub={`${(totals?.ubl_count ?? 0).toLocaleString()} settlement lines`}
        />
        <TotalTile
          label="Difference (UBL − TAFS)"
          value={signed(totals?.difference ?? 0)}
          sub={differenceOff ? "Open the exceptions below" : "Settled in full"}
          accent={differenceOff}
        />
        <TotalTile
          label="Needs a look"
          value={(totals?.exceptions ?? 0).toLocaleString()}
          sub="Transactions that don't match"
          accent={(totals?.exceptions ?? 0) > 0}
        />
        <TotalTile
          label="1Bill charges"
          value={formatRs(totals?.tafs_channel_fee)}
          sub="Paid by parents, kept by 1Bill"
        />
        <TotalTile
          label="Reversed at TAFS"
          value={formatRs(totals?.reversed_booked)}
          sub={`${(totals?.reversed_count ?? 0).toLocaleString()} payments, not expected from UBL`}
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

      {totals && (
        <div className="flex flex-wrap gap-2">
          {UBL_RECON_STATUSES.map((s) => {
            const n = totals.status_counts[s.value] ?? 0;
            const on = statuses.includes(s.value);
            return (
              <button
                key={s.value}
                type="button"
                onClick={() => setStatuses((prev) => toggleId(prev, s.value))}
                className={`flex items-center gap-2 px-3 h-8 rounded-xl border text-xs font-semibold transition-opacity ${TONE[s.tone]} ${
                  n === 0 && !on ? "opacity-40" : ""
                } ${on ? "ring-2 ring-offset-1 ring-line-strong" : ""}`}
              >
                {s.label}
                <span className="tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {imports.length === 0 && !isLoading && (
        <ReportNote tone="info" icon={FileSpreadsheet}>
            No UBL settlement has been uploaded yet, so every payment shows as not settled.
            {canManage ? " Use Upload settlement with the statement UBL sends." : " Ask whoever handles the UBL account to upload UBL's statement."}
        </ReportNote>
      )}

      {(totals?.status_counts?.NOT_AT_TAFS ?? 0) + (totals?.status_counts?.REVERSED_BUT_SETTLED ?? 0) > 0 && (
        <ReportNote tone="bad" icon={AlertTriangle}>
            UBL settled money that TAFS has not booked against any student. Find the payer from UBL&apos;s transaction id
            before recording it, so it isn&apos;t credited twice.
        </ReportNote>
      )}

      <ReportTable
        count={`${(pagination?.total ?? 0).toLocaleString()} transactions`}
        note={<>Matched on UBL&apos;s transaction id. TAFS expects the fee amount; 1Bill keeps its own charge. {sortNote(SORTS, sort, pagination?.pages)}</>}
        loading={isLoading}
        loadingText="Matching UBL payments…"
        empty={items.length === 0 && (q || hasFilters ? "No transaction matches these filters." : "No UBL payments or settlement lines in this range.")}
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
                  {["Status", "Date", "UBL transaction id", "Channel", "C.C. #", "Student", "Voucher", "Receipt", "Booked", "UBL settled", "Difference"].map((h) => (
                    <th
                      key={h}
                      className={`${TH} ${["Booked", "UBL settled", "Difference"].includes(h) ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortRows(items, SORTS, sort).map((row) => (
                  <tr key={row.transaction_id} className="border-t border-line align-top">
                    <td className="px-3 py-3">
                      <StatusBadge status={row.status} />
                      {row.note && <span className="block mt-1 text-xs text-ink-3">{row.note}</span>}
                    </td>
                    <td className="px-3 py-3 text-ink-3 whitespace-nowrap">{row.date ?? "—"}</td>
                    <td className="px-3 py-3 font-mono text-xs text-ink-2">{row.transaction_id}</td>
                    <td className="px-3 py-3 text-ink-2 whitespace-nowrap">
                      {channelLabel(row.channel)}
                      {row.payment_method && <span className="block text-xs text-ink-3">{row.payment_method.replace(/_/g, " ").toLowerCase()}</span>}
                    </td>
                    <td className="px-3 py-3 font-semibold text-ink-2">{row.cc ?? "—"}</td>
                    <td className="px-3 py-3 text-ink whitespace-nowrap">
                      {row.student_name ?? "—"}
                      {row.campus && <span className="block text-xs text-ink-3">{row.campus}</span>}
                    </td>
                    <td className="px-3 py-3 text-ink-3">{row.voucher_number ?? "—"}</td>
                    <td className="px-3 py-3 text-ink-3">
                      {row.deposit_id ?? "—"}
                      {row.deposit_reversed && <span className="block text-xs font-semibold text-bad">reversed</span>}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-semibold">
                      {money(row.tafs_booked)}
                      {(row.channel_fee ?? 0) > 0 && (
                        <span className="block text-xs font-medium text-ink-3">+{formatRs(row.channel_fee)} 1Bill charge</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {money(row.ubl_amount)}
                      {row.ubl_settlement_date && <span className="block text-xs text-ink-3">settled {row.ubl_settlement_date}</span>}
                    </td>
                    <td className={`px-3 py-3 text-right tabular-nums font-semibold ${row.difference === 0 ? "text-ink-3" : "text-warn"}`}>
                      {signed(row.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
      </ReportTable>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="overflow-hidden rounded-xl border border-line bg-canvas">
          <div className="px-6 py-4 border-b border-line flex items-center gap-2">
            <Scale className="h-4 w-4 text-ink-3" />
            <span className="text-sm font-semibold text-ink-2">Daily totals by channel</span>
          </div>
          {daily.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-3">Nothing in this range.</div>
          ) : (
            <div className="overflow-auto max-h-[420px]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-sunken">
                  <tr>
                    {["Date", "Channel", "TAFS", "UBL", "Difference"].map((h) => (
                      <th key={h} className={`px-4 py-2 text-xs font-medium text-ink-3 ${["TAFS", "UBL", "Difference"].includes(h) ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {daily.map((d) => (
                    <tr key={`${d.date}-${d.channel}`} className="border-t border-line">
                      <td className="px-4 py-2 text-ink-3 whitespace-nowrap">{d.date}</td>
                      <td className="px-4 py-2 text-ink-2">{channelLabel(d.channel)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatRs(d.tafs_amount)} <span className="text-xs text-ink-3">({d.tafs_count})</span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatRs(d.ubl_amount)} <span className="text-xs text-ink-3">({d.ubl_count})</span>
                      </td>
                      <td className={`px-4 py-2 text-right tabular-nums font-semibold ${d.difference === 0 ? "text-ink-3" : "text-warn"}`}>
                        {signed(d.difference)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-6 py-3 text-xs text-ink-3 border-t border-line">
            Each side is dated on its own day, so a payment taken late in the evening and settled the next day shows on both days.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-canvas">
          <div className="px-6 py-4 border-b border-line flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-ink-3" />
            <span className="text-sm font-semibold text-ink-2">Settlement uploads</span>
          </div>
          {imports.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-3">None yet.</div>
          ) : (
            <div className="overflow-auto max-h-[420px]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-sunken">
                  <tr>
                    {["File", "Covers", "Lines", "Amount", "Uploaded", ""].map((h) => (
                      <th key={h} className={`px-4 py-2 text-xs font-medium text-ink-3 ${["Lines", "Amount"].includes(h) ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {imports.map((imp) => (
                    <tr key={imp.id} className="border-t border-line">
                      <td className="px-4 py-2 text-ink-2 max-w-[180px] truncate" title={imp.file_name}>{imp.file_name}</td>
                      <td className="px-4 py-2 text-ink-3 whitespace-nowrap">
                        {imp.first_date ? (imp.first_date === imp.last_date ? imp.first_date : `${imp.first_date} – ${imp.last_date}`) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{imp.row_count.toLocaleString()}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatRs(imp.total_amount)}</td>
                      <td className="px-4 py-2 text-ink-3 whitespace-nowrap">
                        {new Date(imp.uploaded_at).toLocaleDateString()}
                        <span className="block text-xs text-ink-3">{imp.uploaded_by}</span>
                      </td>
                      <td className="px-4 py-2 text-right">
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => removeImport(imp)}
                            title="Remove this upload"
                            className="p-1.5 rounded-lg text-ink-3 hover:text-bad hover:bg-bad-tint"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {uploading && (
        <SettlementUploadDialog
          onClose={() => setUploading(false)}
          onImported={() => setReloadKey((k) => k + 1)}
        />
      )}
    </div>
  );
}

export default function UblCollectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-10 w-10 animate-spin text-brand/30" />
        </div>
      }
    >
      <UblCollectionsContent />
    </Suspense>
  );
}
