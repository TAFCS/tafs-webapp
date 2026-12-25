"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, TriangleAlert } from "lucide-react";
import toast from "react-hot-toast";
import Link from "next/link";
import { PageHeader, SearchPill, buttonCls } from "@/components/ui";
import { ReportExport } from "@/components/reports/report-export";
import { ReportNav } from "@/components/reports/report-nav";
import { ReportToolbar, choices, fieldFilter } from "@/components/reports/report-toolbar";
import { TotalTile } from "../../financial-reports/_components/total-tile";
import { ReportNote, ReportTable, ReportTiles, TH } from "../../financial-reports/_components/report-layout";
import { ReportPager } from "../../financial-reports/_components/report-pager";
import { AsOfPeriod, ComparePanel, SortBy, sortNote, useComparison, type CompareLine } from "../../financial-reports/_components/report-compare";
import { comparePeriod, sortRows, type SortOption } from "@/lib/report-compare";
import { campusesService, type Campus, type CampusClassInfo, type SectionInfo } from "@/lib/campuses.service";
import { ecFeesService } from "@/lib/ec-fees.service";
import {
    EC_VOUCHER_STATE_LABEL,
    ecDate,
    ecErrMsg,
    ecRs,
    type EcFeeHeadOption,
    type EcOutstandingReport,
    type EcOutstandingState,
    type EcPaymentsReport,
    type EcReportFilters,
    type EcSummaryReport,
} from "@/lib/ec-fees.types";
import { MANUAL_PAYMENT_METHODS, formatPaymentMethod } from "@/lib/payment-methods";
import { getAcademicYears } from "@/lib/fee-utils";
import { EC_TILES, useExtracurricularAccess } from "@/hooks/use-extracurricular-access";
import { useUserScope } from "@/hooks/use-tile-access";
import { parseIds, parseList, useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { EcPageFallback } from "@/features/extracurricular/ui";
import { EcStateBadge, EcVoucherDrawer } from "@/features/extracurricular/EcVoucherBits";
import { todayPk } from "@/lib/report-url-params";

type Tab = "summary" | "outstanding" | "payments";
const TABS: { id: Tab; label: string }[] = [
    { id: "summary", label: "Summary by head" },
    { id: "outstanding", label: "Outstanding & lapsed" },
    { id: "payments", label: "Payments" },
];
const OUTSTANDING_STATES: EcOutstandingState[] = ["UNPAID", "PARTIALLY_PAID", "EXPIRED"];
const METHOD_IDS = MANUAL_PAYMENT_METHODS.map((m) => m.value);
const SUMMARY_SORTS: SortOption<EcSummaryReport["rows"][number]>[] = [
    { id: "outstanding", label: "Outstanding", by: (r) => r.outstanding },
    { id: "charged", label: "Charged", by: (r) => r.charged },
    { id: "received", label: "Received", by: (r) => r.received },
    { id: "name", label: "Head name", by: (r) => r.name, ascending: true },
];
const OUTSTANDING_SORTS: SortOption<EcOutstandingReport["items"][number]>[] = [
    { id: "balance", label: "Balance", by: (r) => r.balance },
    { id: "expiry", label: "Valid till, soonest", by: (r) => r.expiry_date, ascending: true },
    { id: "name", label: "Student name", by: (r) => r.student.full_name, ascending: true },
];
const PAYMENT_SORTS: SortOption<EcPaymentsReport["items"][number]>[] = [
    { id: "newest", label: "Newest first", by: (r) => r.deposit_date },
    { id: "amount", label: "Amount", by: (r) => r.amount },
    { id: "name", label: "Student name", by: (r) => r.student.full_name, ascending: true },
];
const compareLines = (r: EcPaymentsReport): CompareLine[] => [
    { label: "Received", value: r.summary.amount, money: true },
    { label: "Payments", value: r.summary.count },
];
const PAGE_SIZE = 50;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * TAFSD-605: Extracurricular Fees → Reports. Built from the extracurricular
 * tables only. Summary checks that every rupee charged is accounted for
 * (received, waived, not issued, outstanding or lapsed). All filters are
 * multi-select and live in the URL; searches run on the server.
 */
export default function EcReportsPage() {
    return (
        <Suspense fallback={<EcPageFallback />}>
            <EcReportsInner />
        </Suspense>
    );
}

function EcReportsInner() {
    const access = useExtracurricularAccess(EC_TILES.reports);
    const userScope = useUserScope();
    const params = useSearchParams();
    const yearOptions = useMemo(() => getAcademicYears(3, 2).reverse(), []);

    const [tab, setTab] = useState<Tab>((["summary", "outstanding", "payments"] as const).find((t) => t === params.get("tab")) ?? "summary");
    const [campusIds, setCampusIds] = useState<number[]>(parseIds(params.get("campus")));
    const [classIds, setClassIds] = useState<number[]>(parseIds(params.get("class")));
    const [sectionIds, setSectionIds] = useState<number[]>(parseIds(params.get("section")));
    const [headIds, setHeadIds] = useState<number[]>(parseIds(params.get("heads")));
    const [years, setYears] = useState<string[]>((params.get("years") ?? "").split(",").filter((y) => /^\d{4}-\d{4}$/.test(y)));
    const [states, setStates] = useState<EcOutstandingState[]>(parseList(params.get("state"), OUTSTANDING_STATES));
    const [methods, setMethods] = useState<string[]>(parseList(params.get("method"), METHOD_IDS));
    const [dateFrom, setDateFrom] = useState(params.get("from") ?? "");
    const [dateTo, setDateTo] = useState(params.get("to") ?? "");
    const [compare, setCompare] = useState(params.get("compare") ?? "");
    const [sort, setSort] = useState(params.get("sort") ?? "");
    const [search, setSearch] = useState(params.get("q") ?? "");
    const [page, setPage] = useState(Number(params.get("page")) || 1);
    const q = useDebounced(search);
    useUrlSync({
        tab: tab === "summary" ? undefined : tab,
        campus: campusIds,
        class: classIds,
        section: sectionIds,
        heads: headIds,
        years,
        state: states,
        method: methods,
        from: dateFrom,
        to: dateTo,
        compare,
        sort,
        q: q.trim(),
        page: page > 1 ? page : undefined,
    });

    const [campuses, setCampuses] = useState<Campus[]>([]);
    const [classes, setClasses] = useState<CampusClassInfo[]>([]);
    const [sections, setSections] = useState<SectionInfo[]>([]);
    const [heads, setHeads] = useState<EcFeeHeadOption[]>([]);
    const [summary, setSummary] = useState<EcSummaryReport | null>(null);
    const [outstanding, setOutstanding] = useState<EcOutstandingReport | null>(null);
    const [payments, setPayments] = useState<EcPaymentsReport | null>(null);
    const [loading, setLoading] = useState(false);
    const [openId, setOpenId] = useState<number | null>(null);
    const reqId = useRef(0);

    useEffect(() => {
        campusesService.list().then(setCampuses).catch(() => setCampuses([]));
        campusesService.listAllClasses().then(setClasses).catch(() => setClasses([]));
        campusesService.listAllSections().then(setSections).catch(() => setSections([]));
        ecFeesService.feeHeadOptions().then(setHeads).catch(() => setHeads([]));
    }, []);

    const base: EcReportFilters = useMemo(
        () => ({ campus_ids: campusIds, class_ids: classIds, section_ids: sectionIds, fee_head_ids: headIds, academic_years: years }),
        [campusIds, classIds, sectionIds, headIds, years],
    );
    const outstandingFilters = useMemo(() => ({ ...base, q, states }), [base, q, states]);
    const paymentFilters = useMemo(
        () => ({ ...base, q, payment_methods: methods, date_from: DATE.test(dateFrom) ? dateFrom : undefined, date_to: DATE.test(dateTo) ? dateTo : undefined }),
        [base, q, methods, dateFrom, dateTo],
    );

    const load = useCallback(async () => {
        const id = ++reqId.current;
        setLoading(true);
        try {
            if (tab === "summary") {
                const r = await ecFeesService.reportSummary(base);
                if (id === reqId.current) setSummary(r);
            } else if (tab === "outstanding") {
                const r = await ecFeesService.reportOutstanding(outstandingFilters, page, PAGE_SIZE);
                if (id === reqId.current) setOutstanding(r);
            } else {
                const r = await ecFeesService.reportPayments(paymentFilters, page, PAGE_SIZE);
                if (id === reqId.current) setPayments(r);
            }
        } catch (err) {
            if (id === reqId.current) toast.error(ecErrMsg(err, "Couldn't load the report"));
        } finally {
            if (id === reqId.current) setLoading(false);
        }
    }, [tab, base, outstandingFilters, paymentFilters, page]);

    useEffect(() => {
        void load();
    }, [load]);

    // A new tab, filter or search starts again from page 1.
    const firstRender = useRef(true);
    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;
            return;
        }
        setPage(1);
    }, [tab, base, q, states, methods, dateFrom, dateTo]);

    const filtersActive = campusIds.length + classIds.length + sectionIds.length + headIds.length + years.length > 0 || !!search.trim() ||
        (tab === "payments" ? !!(methods.length || dateFrom || dateTo) : states.length > 0);
    const clearFilters = () => {
        setCampusIds([]);
        setClassIds([]);
        setSectionIds([]);
        setHeadIds([]);
        setYears([]);
        setStates([]);
        setMethods([]);
        setDateFrom("");
        setDateTo("");
        setSearch("");
    };

    const asOf = DATE.test(dateTo) ? dateTo : todayPk();
    const comparing = useMemo(
        () => (tab === "payments" ? comparePeriod(DATE.test(dateFrom) ? dateFrom : "", asOf, compare) : null),
        [tab, dateFrom, asOf, compare],
    );
    const loadCompare = useMemo(
        () =>
            comparing &&
            (() => ecFeesService.reportPayments({ ...paymentFilters, date_from: comparing.from || undefined, date_to: comparing.to }, 1, 1).then(compareLines)),
        [comparing, paymentFilters],
    );
    const compared = useComparison(loadCompare);
    const sorts: SortOption<never>[] = tab === "summary" ? SUMMARY_SORTS : tab === "outstanding" ? OUTSTANDING_SORTS : PAYMENT_SORTS;

    const campusOptions = userScope.filterOptions("campuses", campuses, (c) => c.id).map((c) => ({ id: c.id, label: c.campus_name }));
    const meta = tab === "outstanding" ? outstanding?.meta : tab === "payments" ? payments?.meta : undefined;
    const pager = meta && <ReportPager page={page} pageSize={PAGE_SIZE} pagination={meta} onPageChange={setPage} />;
    const typing = search.trim() !== q.trim();

    return (
        <div className="min-w-0 space-y-5">
            <PageHeader
                eyebrow="Finance / Extracurricular fees"
                title="EC financial reports"
                subtitle="Track extracurricular charges, collections, waivers, unissued fees, outstanding balances and lapsed vouchers separately from academic fees."
                actions={<Link href="/extracurricular" className={buttonCls()}>Extracurricular fees</Link>}
            />
            <ReportNav
                label="EC financial reports"
                active={tab}
                tabs={TABS.map((t) => {
                    const query = new URLSearchParams(params);
                    query.set("tab", t.id);
                    query.delete("page");
                    return { ...t, href: "/extracurricular/reports?" + query };
                })}
                onPick={(id) => {
                    setTab(id as Tab);
                    return true;
                }}
            />
            <ReportToolbar
                page={"ec-" + tab}
                period={tab === "payments" && <AsOfPeriod label="Paid" from={dateFrom} to={dateTo} compare={compare} onChange={({ from, to, compare }) => { setDateFrom(from); setDateTo(to); setCompare(compare); }} />}
                search={tab !== "summary" && <SearchPill label="Search" value={search} onChange={setSearch} busy={typing}
                    placeholder={tab === "payments" ? "Student, voucher or payment reference" : "Student or voucher number"} />}
                filters={[
                    choices("Campus", campusIds, campusOptions, setCampusIds, "All campuses"),
                    choices("Class", classIds, userScope.filterOptions("classes", classes, (c) => c.id).map((c) => ({ id: c.id, label: c.description })), setClassIds, "All classes"),
                    choices("Section", sectionIds, userScope.filterOptions("sections", sections, (s) => s.id).map((s) => ({ id: s.id, label: s.description })), setSectionIds, "All sections"),
                    choices("Heads", headIds, heads.map((h) => ({ id: h.id, label: h.name })), setHeadIds, "All heads"),
                    choices("Academic year", years, yearOptions.map((y) => ({ id: y, label: y })), setYears, "All years"),
                    ...(tab === "outstanding" ? [choices("State", states, OUTSTANDING_STATES.map((s) => ({ id: s, label: EC_VOUCHER_STATE_LABEL[s] })), setStates, "Open and lapsed")] : []),
                    ...(tab === "payments" ? [
                        choices("Method", methods, MANUAL_PAYMENT_METHODS.map((m) => ({ id: m.value, label: m.label })), setMethods, "Every method"),
                        fieldFilter("Paid from", dateFrom, () => setDateFrom("")),
                        fieldFilter("As of", dateTo, () => setDateTo("")),
                    ] : []),
                    ...(tab !== "summary" ? [fieldFilter("Search", search, () => setSearch(""))] : []),
                ]}
                onClear={clearFilters}
                show={<SortBy options={sorts} value={sort} onChange={setSort} />}
                exportSlot={access.can("export") && (
                    <ReportExport
                        report={"ec-" + tab}
                        name={TABS.find((t) => t.id === tab)!.label}
                        path={`/v1/ec-reports/${tab}/export`}
                        params={{ ...(tab === "summary" ? base : tab === "outstanding" ? outstandingFilters : paymentFilters) }}
                        fileName={`extracurricular-${tab}-${todayPk()}`}
                    />
                )}
            />

            {loading && ((tab === "summary" && !summary) || (tab === "outstanding" && !outstanding) || (tab === "payments" && !payments)) ? (
                <div className="py-16 text-center text-ink-3">
                    <Loader2 className="h-5 w-5 animate-spin inline" />
                </div>
            ) : tab === "summary" && summary ? (
                <SummaryTab report={{ ...summary, rows: sortRows(summary.rows, SUMMARY_SORTS, sort) }} loading={loading} />
            ) : tab === "outstanding" && outstanding ? (
                <div className="space-y-5">
                    <ReportTiles>
                        <TotalTile label="Open (valid vouchers)" value={ecRs(outstanding.summary.open_balance)} sub={`${outstanding.summary.open_count} voucher(s)`} accent />
                        <TotalTile label="Lapsed (expired)" value={ecRs(outstanding.summary.lapsed_balance)} sub={`${outstanding.summary.lapsed_count} voucher(s)`} />
                    </ReportTiles>
                    <EcTable
                        pager={pager}
                        note={sortNote(sorts, sort, meta?.pages)}
                        loading={loading}
                        empty={typing || loading ? "Searching…" : filtersActive ? "No voucher matches these filters." : "Nothing is outstanding."}
                        head={["Voucher", "Student", "Class", "Valid till", "State", "Total (Rs)", "Received (Rs)", "Balance (Rs)"]}
                        rows={sortRows(outstanding.items, OUTSTANDING_SORTS, sort).map((v) => [
                            <button key="v" type="button" onClick={() => setOpenId(v.id)} className="font-semibold text-brand hover:underline">
                                {v.voucher_number}
                            </button>,
                            <span key="s">
                                {v.student.full_name}
                                <span className="block text-xs text-ink-3">C.C. # {v.student.cc}</span>
                            </span>,
                            `${v.class_name}${v.section_name ? ` ${v.section_name}` : ""}`,
                            ecDate(v.expiry_date),
                            <EcStateBadge key="b" state={v.state} />,
                            v.total_amount.toLocaleString("en-PK"),
                            v.amount_paid.toLocaleString("en-PK"),
                            <strong key="bal">{v.balance.toLocaleString("en-PK")}</strong>,
                        ])}
                        numeric={[5, 6, 7]}
                    />
                </div>
            ) : tab === "payments" && payments ? (
                <div className="space-y-5">
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                        <TotalTile label="Received" value={ecRs(payments.summary.amount)} sub={`${payments.summary.count} payment(s)`} accent />
                        <Breakdown title="By method" rows={payments.summary.by_method.map((m) => ({ label: formatPaymentMethod(m.payment_method), amount: m.amount }))} />
                        <Breakdown title="By head" rows={payments.summary.by_head.map((h) => ({ label: h.name, amount: h.amount }))} />
                    </div>
                    {comparing && (
                        <ComparePanel
                            now={{ from: DATE.test(dateFrom) ? dateFrom : "", to: asOf }}
                            then={comparing}
                            nowLines={loading ? null : compareLines(payments)}
                            thenLines={compared.data}
                            loading={compared.loading}
                            failed={compared.failed}
                        />
                    )}
                    <EcTable
                        pager={pager}
                        note={sortNote(sorts, sort, meta?.pages)}
                        loading={loading}
                        empty={typing || loading ? "Searching…" : filtersActive ? "No payment matches these filters." : "No payment recorded yet."}
                        head={["Paid on", "Student", "Voucher", "Method", "Reference", "Recorded by", "Amount (Rs)"]}
                        rows={sortRows(payments.items, PAYMENT_SORTS, sort).map((p) => [
                            ecDate(p.deposit_date),
                            <span key="s">
                                {p.student.full_name}
                                <span className="block text-xs text-ink-3">
                                    C.C. # {p.student.cc} · {p.class_name}
                                    {p.section_name ? ` ${p.section_name}` : ""}
                                </span>
                            </span>,
                            <button key="v" type="button" onClick={() => setOpenId(p.voucher.id)} className="font-semibold text-brand hover:underline">
                                {p.voucher.voucher_number}
                            </button>,
                            formatPaymentMethod(p.payment_method),
                            p.reference_number ?? "—",
                            p.recorded_by_name ?? "—",
                            <strong key="a">{p.amount.toLocaleString("en-PK")}</strong>,
                        ])}
                        numeric={[6]}
                    />
                </div>
            ) : null}

            <EcVoucherDrawer voucherId={openId} onClose={() => setOpenId(null)} onOpenVoucher={setOpenId} canDownload={false} />
        </div>
    );
}

function SummaryTab({ report, loading }: { report: EcSummaryReport; loading: boolean }) {
    const t = report.totals;
    const unbalanced = !t.balanced || report.rows.some((r) => !r.balanced);
    return (
        <div className={`space-y-5 ${loading ? "opacity-60" : ""}`}>
            {unbalanced && (
                <ReportNote tone="warn" icon={TriangleAlert}>
                    These figures don&apos;t add up. Please report it: charged should equal received + waived + not issued + outstanding + lapsed.
                </ReportNote>
            )}
            <ReportTiles>
                <TotalTile label="Charged" value={ecRs(t.charged)} />
                <TotalTile label="Received" value={ecRs(t.received)} accent />
                <TotalTile label="Waived" value={ecRs(t.waived)} />
                <TotalTile label="Not yet issued" value={ecRs(t.not_issued)} />
                <TotalTile label="Outstanding" value={ecRs(t.outstanding)} sub="on valid vouchers" />
                <TotalTile label="Lapsed" value={ecRs(t.lapsed)} sub="expired, not reissued" />
            </ReportTiles>
            <EcTable
                loading={false}
                empty="No extracurricular charges match these filters."
                head={["Head", "Students", "Charged (Rs)", "Received (Rs)", "Waived (Rs)", "Not issued (Rs)", "Outstanding (Rs)", "Lapsed (Rs)"]}
                rows={[
                    ...report.rows.map((r) => [
                        <span key="n" className="font-semibold">
                            {r.name}
                            {!r.balanced && <TriangleAlert className="h-3.5 w-3.5 text-warn inline ml-1" />}
                        </span>,
                        r.students.toLocaleString(),
                        r.charged.toLocaleString("en-PK"),
                        r.received.toLocaleString("en-PK"),
                        r.waived.toLocaleString("en-PK"),
                        r.not_issued.toLocaleString("en-PK"),
                        r.outstanding.toLocaleString("en-PK"),
                        r.lapsed.toLocaleString("en-PK"),
                    ]),
                    ...(report.rows.length
                        ? [
                              [
                                  <strong key="t">Total</strong>,
                                  "",
                                  <strong key="c">{t.charged.toLocaleString("en-PK")}</strong>,
                                  <strong key="r">{t.received.toLocaleString("en-PK")}</strong>,
                                  <strong key="w">{t.waived.toLocaleString("en-PK")}</strong>,
                                  <strong key="ni">{t.not_issued.toLocaleString("en-PK")}</strong>,
                                  <strong key="o">{t.outstanding.toLocaleString("en-PK")}</strong>,
                                  <strong key="l">{t.lapsed.toLocaleString("en-PK")}</strong>,
                              ],
                          ]
                        : []),
                ]}
                numeric={[1, 2, 3, 4, 5, 6, 7]}
            />
        </div>
    );
}

function Breakdown({ title, rows }: { title: string; rows: { label: string; amount: number }[] }) {
    return (
        <div className="rounded-xl border border-line bg-canvas px-5 py-4">
            <div className="text-xs font-medium text-ink-3 mb-1">{title}</div>
            {rows.length === 0 ? (
                <div className="text-sm text-ink-3">—</div>
            ) : (
                <ul className="text-sm space-y-0.5">
                    {rows.map((r) => (
                        <li key={r.label} className="flex justify-between gap-3">
                            <span className="text-ink-2">{r.label}</span>
                            <span className="tabular-nums font-semibold">{ecRs(r.amount)}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function EcTable({ head, rows, numeric, empty, loading, pager, note }: { head: string[]; rows: React.ReactNode[][]; numeric: number[]; empty: string; loading: boolean; pager?: React.ReactNode; note?: string }) {
    return (
        <div className={loading ? "opacity-60" : undefined}>
            <ReportTable loading={false} empty={rows.length === 0 && empty} pager={pager}>
                <table className="w-full text-[13px] tabular-nums">
                    <thead className="bg-sunken border-b border-line">
                        <tr>
                            {head.map((h, i) => (
                                <th key={h} className={`${TH} ${numeric.includes(i) ? "text-right" : "text-left"}`}>
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r, i) => (
                            <tr key={i} className="border-t border-line first:border-0">
                                {r.map((c, j) => (
                                    <td key={j} className={`px-3 py-3 text-ink-2 ${numeric.includes(j) ? "text-right" : ""}`}>
                                        {c}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </ReportTable>
            {note && <p className="mt-2 px-1 text-xs font-medium text-ink-3">{note}</p>}
        </div>
    );
}
