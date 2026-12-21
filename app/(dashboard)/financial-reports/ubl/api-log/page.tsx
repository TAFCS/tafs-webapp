"use client";

import { Fragment, Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, Filter, LayoutDashboard, Loader2, Lock, Route, Search, X } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { serializeIds, toggleId } from "@/components/filters/filter-params";
import {
  UBL_API_ENDPOINTS,
  UBL_RESPONSE_CODES,
  ublReconciliationService,
  type UblApiLogRow,
} from "@/lib/ubl-reconciliation.service";
import { ReportPager } from "../../_components/report-pager";
import { DateRange, FilterCard, FilterRow } from "../../_components/report-filter-bar";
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
      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/40"
      : code === "03"
        ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-900/40"
        : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-900/40";
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 h-6 rounded-lg border text-[11px] font-bold whitespace-nowrap ${tone}`}>
      <span className="tabular-nums">{code ?? "—"}</span>
      {httpStatus !== 200 && <span className="font-medium opacity-70">HTTP {httpStatus}</span>}
    </span>
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 mb-1">{label}</div>
      <pre className="text-[11px] leading-relaxed font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 overflow-auto max-h-72 text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap break-all">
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
        <LayoutDashboard className="h-12 w-12 text-zinc-300 mb-4" />
        <h2 className="text-xl font-bold text-zinc-800 dark:text-zinc-100">Access Restricted</h2>
        <p className="text-zinc-500 mt-2 max-w-md">You do not have permission to view financial reports.</p>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <Lock className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />
        <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{forbidden}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/financial-reports/ubl"
          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          UBL Collections
        </Link>
        <h1 className="text-2xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">UBL API log</h1>
        <p className="text-sm font-medium text-zinc-400 mt-1">
          Every request UBL&apos;s systems made to TAFS, and what TAFS answered. If a parent&apos;s attempt isn&apos;t here, it never reached TAFS.
        </p>
      </div>

      <FilterCard>
        <FilterRow label="Period">
          <DateRange
            label="Received between"
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => {
              setFromDate(from);
              setToDate(to);
            }}
          />
        </FilterRow>
        <FilterRow label="Which">
          <div className="min-w-[260px]">
            <FilterDropdown<string>
              label="Response code"
              icon={Filter}
              value={codes}
              options={codeOptions}
              placeholder="All codes"
              onToggle={(id) => setCodes((prev) => toggleId(prev, id))}
              onSetValue={setCodes}
              onClear={() => setCodes([])}
            />
          </div>
          <div className="min-w-[200px]">
            <FilterDropdown<string>
              label="Request"
              icon={Route}
              value={endpoints}
              options={UBL_API_ENDPOINTS.map((e) => ({ id: e.value as string, label: e.label }))}
              placeholder="Inquiries and payments"
              onToggle={(id) => setEndpoints((prev) => toggleId(prev, id))}
              onSetValue={setEndpoints}
              onClear={() => setEndpoints([])}
            />
          </div>
          <label className="flex flex-col gap-1.5 flex-1 min-w-[240px]">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 ml-1">Search</span>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="C.C. #, consumer number or UBL transaction id"
                className="h-11 w-full pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-400"
              />
            </div>
          </label>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1.5 h-11 px-3 rounded-xl text-xs font-bold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
              Clear filters
            </button>
          )}
        </FilterRow>
      </FilterCard>

      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <span className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
            {isLoading ? "Loading…" : `${(pagination?.total ?? 0).toLocaleString()} requests`}
          </span>
          <span className="text-[11px] font-medium text-zinc-400">Times are Pakistan time. Click a row for the full request and reply.</span>
        </div>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Loading requests…</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-zinc-400">
            {hasFilters
              ? "No request matches these filters."
              : "UBL made no requests to TAFS in this period."}
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {["", "Received", "Request", "Consumer number", "Transaction id", "Answer", "Meaning", "From", "Time"].map((h, i) => (
                    <th
                      key={`${h}-${i}`}
                      className={`px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 ${h === "Time" ? "text-right" : "text-left"}`}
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
                        className="border-t border-zinc-100 dark:border-zinc-800 align-top cursor-pointer hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40"
                      >
                        <td className="pl-4 py-3 text-zinc-400">
                          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </td>
                        <td className="px-4 py-3 text-zinc-500 whitespace-nowrap tabular-nums">{timeFmt.format(new Date(row.created_at))}</td>
                        <td className="px-4 py-3 text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{ENDPOINT_LABEL[row.endpoint] ?? row.endpoint}</td>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-zinc-800 dark:text-zinc-100">{row.consumer_number ?? "—"}</td>
                        <td className="px-4 py-3 font-mono text-xs text-zinc-600 dark:text-zinc-300">{row.transaction_id ?? "—"}</td>
                        <td className="px-4 py-3">
                          <CodeBadge code={row.response_code} httpStatus={row.http_status} />
                        </td>
                        <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300 min-w-[220px]">
                          {row.response_desc ?? (row.response_code ? CODE_LABEL[row.response_code] : "—")}
                          {!row.credentials_sent && <span className="block text-[11px] text-rose-500">No UBL credentials sent</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-zinc-400 whitespace-nowrap">{row.client_ip ?? "—"}</td>
                        <td className="px-4 py-3 text-right text-zinc-400 tabular-nums whitespace-nowrap">{row.duration_ms} ms</td>
                      </tr>
                      {expanded && (
                        <tr className="bg-zinc-50/50 dark:bg-zinc-900/30">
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
          <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
        </div>
      }
    >
      <UblApiLogContent />
    </Suspense>
  );
}
