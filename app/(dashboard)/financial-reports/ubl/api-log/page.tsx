"use client";

import { Fragment, Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, LayoutDashboard, Loader2, Lock } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import { ReportToolbar, choices, fieldFilter } from "@/components/reports/report-toolbar";
import { SearchPill, buttonCls } from "@/components/ui";
import { FinancialHeader } from "../../_components/report-tabs";
import { serializeIds } from "@/components/filters/filter-params";
import {
  UBL_API_ENDPOINTS,
  UBL_RESPONSE_CODES,
  ublReconciliationService,
  type UblApiLogRow,
} from "@/lib/ubl-reconciliation.service";
import { ReportPager } from "../../_components/report-pager";
import { DateRange } from "../../_components/report-filter-bar";
import type { PaginationMeta } from "../../_components/report-utils";

const listParam = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);
const todayPk = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
const CODE_LABEL: Record<string, string> = Object.fromEntries(UBL_RESPONSE_CODES.map((c) => [c.value, c.label]));
const ENDPOINT_LABEL: Record<string, string> = Object.fromEntries(UBL_API_ENDPOINTS.map((e) => [e.value, e.label]));

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function CodeBadge({ code, httpStatus }: { code: string | null; httpStatus: number }) {
  const tone =
    code === "00" || code === "08"
      ? "bg-ok-tint text-ok border-ok/20"
      : code === "03"
        ? "bg-brand-tint text-brand border-brand/20"
        : "bg-bad-tint text-bad border-bad/20";
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 h-6 rounded-lg border text-xs font-semibold whitespace-nowrap ${tone}`}>
      <span className="tabular-nums">{code ?? "—"}</span>
      {httpStatus !== 200 && <span className="font-medium opacity-70">HTTP {httpStatus}</span>}
    </span>
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-ink-3 mb-1">{label}</div>
      <pre className="text-xs leading-relaxed font-mono bg-sunken border border-line rounded-xl p-3 overflow-auto max-h-72 text-ink-2 whitespace-pre-wrap break-all">
        {value === null || value === undefined ? "Nothing" : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function UblApiLogContent() {
  const { user } = useAuthState();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canViewAnalytics = user?.role === "SUPER_ADMIN" || user?.permissions?.includes("system.analytics.view");
  const today = todayPk();

  // Filters round-trip through the URL so a filtered view can be shared.
  const [fromDate, setFromDate] = useState(searchParams.get("from") ?? today);
  const [toDate, setToDate] = useState(searchParams.get("to") ?? today);
  const [codes, setCodes] = useState<string[]>(listParam(searchParams.get("code")));
  const [endpoints, setEndpoints] = useState<string[]>(listParam(searchParams.get("endpoint")));
  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [items, setItems] = useState<UblApiLogRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [byCode, setByCode] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set("from", fromDate);
    params.set("to", toDate);
    if (codes.length) params.set("code", codes.join(","));
    if (endpoints.length) params.set("endpoint", endpoints.join(","));
    if (q) params.set("q", q);
    const next = `${pathname}?${params.toString()}`;
    if (next !== `${pathname}?${searchParams.toString()}`) router.replace(next, { scroll: false });
  }, [fromDate, toDate, codes, endpoints, q, pathname, router, searchParams]);

  useEffect(() => {
    setPage(1);
  }, [fromDate, toDate, codes, endpoints, q, pageSize]);

  useEffect(() => {
    if (!canViewAnalytics || !fromDate || !toDate) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      try {
        const data = await ublReconciliationService.apiLogs({
          from_date: fromDate,
          to_date: toDate,
          response_code: serializeIds(codes),
          endpoint: serializeIds(endpoints),
          q: q || undefined,
          page,
          limit: pageSize,
        });
        if (cancelled) return;
        setItems(data?.items ?? []);
        setPagination(data?.pagination ?? null);
        setByCode(data?.by_code ?? {});
        setForbidden(null);
      } catch (err) {
        if (cancelled) return;
        const res = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
        if (res?.status === 403) setForbidden(res.data?.message ?? "You don't have access to the UBL API log.");
        else toast.error(res?.data?.message ?? "Failed to load the UBL API log");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canViewAnalytics, fromDate, toDate, codes, endpoints, q, page, pageSize]);

  const hasFilters = codes.length > 0 || endpoints.length > 0 || q !== "";
  const clearFilters = () => {
    setCodes([]);
    setEndpoints([]);
    setSearchInput("");
    setQ("");
  };
  const codeOptions = useMemo(
    () => UBL_RESPONSE_CODES.map((c) => ({ id: c.value as string, label: c.label, sub: `${byCode[c.value] ?? 0}` })),
    [byCode],
  );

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

  return (
    <div className="min-w-0 space-y-5">
      <FinancialHeader title="UBL API log" subtitle="Review UBL requests and TAFS responses. A missing payment attempt did not reach TAFS."
        actions={<Link href="/financial-reports/ubl" className={buttonCls()}><ArrowLeft size={16} />UBL collections</Link>} />
      <ReportToolbar page="ubl-api-log"
        period={<DateRange label="Received" from={fromDate} to={toDate} onChange={({ from, to }) => {
          setFromDate(from);
          setToDate(to);
        }} />}
        search={<SearchPill value={searchInput} onChange={setSearchInput} label="Search" placeholder="C.C., consumer number or UBL transaction ID" />}
        filters={[
          choices("Response code", codes, codeOptions, setCodes, "All codes"),
          choices("Request", endpoints, UBL_API_ENDPOINTS.map((e) => ({ id: e.value as string, label: e.label })), setEndpoints, "Inquiries and payments"),
          fieldFilter("Search", searchInput, () => { setSearchInput(""); setQ(""); }),
        ]}
        onClear={clearFilters}
      />

      <div className="overflow-hidden rounded-xl border border-line bg-canvas">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-4">
          <span className="text-sm font-semibold text-ink-2">
            {isLoading ? "Loading…" : `${(pagination?.total ?? 0).toLocaleString()} requests`}
          </span>
          <span className="text-xs font-medium text-ink-3">Times are Pakistan time. Click a row for the full request and reply.</span>
        </div>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-brand/30" />
            <p className="text-xs font-medium text-ink-3">Loading requests…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-ink-3">
            {hasFilters
              ? "No request matches these filters."
              : "UBL made no requests to TAFS in this period."}
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-[13px] tabular-nums">
              <thead className="sticky top-0 z-10 bg-sunken border-b border-line">
                <tr>
                  {["", "Received", "Request", "Consumer number", "Transaction id", "Answer", "Meaning", "From", "Time"].map((h, i) => (
                    <th
                      key={`${h}-${i}`}
                      className={`px-4 py-3 text-xs font-medium text-ink-3 ${h === "Time" ? "text-right" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const expanded = open === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() => setOpen(expanded ? null : row.id)}
                        className="border-t border-line align-top cursor-pointer hover:bg-sunken"
                      >
                        <td className="pl-4 py-3 text-ink-3">
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </td>
                        <td className="px-4 py-3 text-ink-3 whitespace-nowrap tabular-nums">{timeFmt.format(new Date(row.created_at))}</td>
                        <td className="px-4 py-3 text-ink-2 whitespace-nowrap">{ENDPOINT_LABEL[row.endpoint] ?? row.endpoint}</td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{row.consumer_number ?? "—"}</td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-2">{row.transaction_id ?? "—"}</td>
                        <td className="px-4 py-3">
                          <CodeBadge code={row.response_code} httpStatus={row.http_status} />
                        </td>
                        <td className="px-4 py-3 text-ink-2 min-w-[220px]">
                          {row.response_desc ?? (row.response_code ? CODE_LABEL[row.response_code] : "—")}
                          {!row.credentials_sent && <span className="block text-xs text-bad">No UBL credentials sent</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-3 whitespace-nowrap">{row.client_ip ?? "—"}</td>
                        <td className="px-4 py-3 text-right text-ink-3 tabular-nums whitespace-nowrap">{row.duration_ms} ms</td>
                      </tr>
                      {expanded && (
                        <tr className="bg-sunken">
                          <td colSpan={9} className="px-6 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <Json label="What UBL sent (credentials removed)" value={row.request} />
                              <Json label="What TAFS answered" value={row.response} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <ReportPager page={page} pageSize={pageSize} pagination={pagination} onPageChange={setPage} onPageSizeChange={setPageSize} />
      </div>
    </div>
  );
}

export default function UblApiLogPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-10 w-10 animate-spin text-brand/30" />
        </div>
      }
    >
      <UblApiLogContent />
    </Suspense>
  );
}
