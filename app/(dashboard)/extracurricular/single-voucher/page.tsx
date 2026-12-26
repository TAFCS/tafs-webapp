"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
    AlertCircle,
    ArrowRight,
    Bell,
    Building2,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    CreditCard,
    Download,
    FileSearch,
    FileText,
    Info,
    Layers,
    Loader2,
    Printer,
    RefreshCw,
    Search,
    Settings as SettingsIcon,
    UserCircle,
    UserSearch,
    X,
} from "lucide-react";
import toast from "react-hot-toast";
import { bankAccountsService, type BankAccount } from "@/lib/bank-accounts.service";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { ecDownload, ecFeesService } from "@/lib/ec-fees.service";
import { ecAddDays, ecDate, ecErrMsg, ecTodayKey, type EcIssuable, type EcIssuableCharge, type EcVoucherDetail } from "@/lib/ec-fees.types";
import { EC_TILES, useExtracurricularAccess } from "@/hooks/use-extracurricular-access";
import { useDebounced, useUrlSync } from "@/features/extracurricular/url-state";
import { EcPageFallback } from "@/features/extracurricular/ui";
import { useNoticeCheck, type NoticeChange } from "@/components/notice-check";

/**
 * TAFSD-605 / TAFSD-700: Extracurricular Fees → EC Single Voucher Issuance,
 * laid out like Finance → Single Voucher Issuance (/fee-challan): the same
 * three cards (Select Student → Define Parameters → Review & Generate), the
 * same fee-date range, and one voucher per fee date in the review.
 *
 * What stays EC (rules: tafs-backend/src/modules/extracurricular/CLAUDE.md):
 *   - no arrears: the student's other open EC vouchers are only listed, never
 *     added, and nothing is voided;
 *   - a valid-till date instead of a due date, and no late fee;
 *   - one academic year per voucher;
 *   - no hold / release step: parents see (and are notified of) a voucher as
 *     soon as it is issued.
 * Issuing goes through POST /ec-vouchers with the charges of one fee date.
 */
export default function EcSingleVoucherPage() {
    return (
        <Suspense fallback={<EcPageFallback />}>
            <EcSingleVoucherInner />
        </Suspense>
    );
}

type Step = 1 | 2 | 3;
interface FeeGroup {
    fee_date: string;
    charges: EcIssuableCharge[];
}
interface Generated {
    fee_date: string;
    voucher: EcVoucherDetail;
}

const MONTH = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pkr = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
const isDateKey = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

const stepCard = (active: boolean) =>
    `bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[40px] shadow-xl transition-all duration-500 w-full ${
        active ? "ring-4 ring-primary/5 active-step" : "opacity-60 grayscale-[0.5] hover:grayscale-0 hover:opacity-100 cursor-pointer"
    }`;
const completedBadge = (
    <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-3 py-1 rounded-full uppercase tracking-widest font-black">Completed</span>
);
const fieldLabel = "text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1";
const dateInput = "w-full h-12 px-5 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-black";

function EcSingleVoucherInner() {
    const access = useExtracurricularAccess(EC_TILES.singleVoucher);
    const params = useSearchParams();
    const [cc, setCc] = useState<number | null>(Number(params.get("student")) || null);
    useUrlSync({ student: cc ?? undefined });

    const [step, setStep] = useState<Step>(cc ? 2 : 1);
    const [data, setData] = useState<EcIssuable | null>(null);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);

    // Step 1: student search (server side, Rule 2).
    const [text, setText] = useState("");
    const q = useDebounced(text, 300);
    const [hits, setHits] = useState<SimpleStudentSearchResult[]>([]);
    const [searching, setSearching] = useState(false);
    const [showHits, setShowHits] = useState(false);
    const reqId = useRef(0);

    // Step 2: what to bill and the voucher settings.
    const [year, setYear] = useState<string | null>(null);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
    const [banks, setBanks] = useState<BankAccount[]>([]);
    const [bankId, setBankId] = useState<number | null>(null);
    const [issueDate, setIssueDate] = useState(ecTodayKey());
    const [expiryDate, setExpiryDate] = useState(ecAddDays(ecTodayKey(), 15));

    // Step 3: generation.
    const [generated, setGenerated] = useState<Generated[]>([]);
    const [generating, setGenerating] = useState<string | null>(null);
    const [generatingAll, setGeneratingAll] = useState(false);
    const [previewGroup, setPreviewGroup] = useState<FeeGroup | null>(null);
    const [pdf, setPdf] = useState<{ url: string; filename: string } | null>(null);
    const [opening, setOpening] = useState<number | null>(null);

    useEffect(() => {
        bankAccountsService
            .getAll()
            .then((all) => {
                const active = all.filter((b) => (b as BankAccount & { is_active?: boolean }).is_active !== false);
                setBanks(active);
                setBankId((cur) => cur ?? active.find((b) => b.is_default)?.id ?? active[0]?.id ?? null);
            })
            .catch(() => setBanks([]));
    }, []);

    useEffect(() => {
        const query = q.trim();
        if (!query) {
            setHits([]);
            setSearching(false);
            return;
        }
        const id = ++reqId.current;
        setSearching(true);
        studentsService
            .searchSimple({ q: query })
            .then((r) => id === reqId.current && setHits(r))
            .catch(() => id === reqId.current && setHits([]))
            .finally(() => id === reqId.current && setSearching(false));
    }, [q]);

    const load = useCallback(async (studentCc: number, keepYear = false) => {
        setLoading(true);
        try {
            const res = await ecFeesService.issuable(studentCc);
            setData(res);
            const years = [...new Set(res.charges.map((c) => c.academic_year))].sort();
            setYear((cur) => (keepYear && cur && years.includes(cur) ? cur : years[years.length - 1] ?? null));
            if (!keepYear) setExpiryDate(ecAddDays(ecTodayKey(), res.default_validity_days));
        } catch (err) {
            toast.error(ecErrMsg(err, "Couldn't load the student's charges"));
            setData(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (cc) void load(cc);
    }, [cc, load]);

    const selectStudent = (hit: SimpleStudentSearchResult) => {
        setText("");
        setShowHits(false);
        setGenerated([]);
        setCc(hit.cc);
        setStep(2);
        toast.success(`Student ${hit.full_name ?? hit.cc} found!`);
    };

    const refresh = async () => {
        if (!cc) return;
        setRefreshing(true);
        await load(cc, true);
        setRefreshing(false);
    };

    const years = useMemo(() => [...new Set((data?.charges ?? []).map((c) => c.academic_year))].sort(), [data]);
    const groups: FeeGroup[] = useMemo(() => {
        const by = new Map<string, EcIssuableCharge[]>();
        for (const c of data?.charges ?? []) {
            if (c.academic_year !== year) continue;
            if (range.from && c.fee_date < range.from) continue;
            if (range.to && c.fee_date > range.to) continue;
            by.set(c.fee_date, [...(by.get(c.fee_date) ?? []), c]);
        }
        return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fee_date, charges]) => ({ fee_date, charges }));
    }, [data, year, range]);
    const bank = banks.find((b) => b.id === bankId) ?? null;

    const problems = [
        bankId == null && "Select a collection bank.",
        !isDateKey(issueDate) && "Give the issue date.",
        !isDateKey(expiryDate) && "Give the valid-till date.",
        isDateKey(issueDate) && isDateKey(expiryDate) && expiryDate < issueDate && "The valid-till date is before the issue date.",
        isDateKey(expiryDate) && expiryDate < ecTodayKey() && "The valid-till date has already passed.",
    ].filter(Boolean) as string[];

    const applyRange = () => {
        if (dateFrom && dateTo && dateTo < dateFrom) {
            toast.error("The end date is before the start date.");
            return;
        }
        setRange({ from: dateFrom, to: dateTo });
    };

    const toReview = () => {
        if (problems.length) {
            toast.error(problems[0]);
            return;
        }
        setStep(3);
    };

    const { checkNotice, noticeDialog } = useNoticeCheck();
    const checkGroupNotice = (list: FeeGroup[]) =>
        checkNotice({
            total: list.length,
            subtitle: "Generating the voucher sends this to the family in the parent app.",
            confirmLabel: "Generate and send",
            load: (i) => ecFeesService.noticePreview({ student_id: cc!, charge_ids: list[i].charges.map((c) => c.id), issue_date: issueDate, expiry_date: expiryDate }),
        });

    /** One voucher for one fee date's charges. Returns false when it failed. */
    const generateGroup = async (g: FeeGroup, checked?: NoticeChange): Promise<boolean> => {
        if (!cc) return false;
        if (problems.length) {
            toast.error(problems[0]);
            return false;
        }
        const notice = checked ?? (await checkGroupNotice([g]));
        if (!notice) return false;
        setGenerating(g.fee_date);
        try {
            const v = await ecFeesService.issueVoucher({
                student_id: cc,
                charge_ids: g.charges.map((c) => c.id),
                issue_date: issueDate,
                expiry_date: expiryDate,
                bank_account_id: bankId ?? undefined,
                ...notice,
            });
            setGenerated((p) => [...p, { fee_date: g.fee_date, voucher: v }]);
            toast.success(`${v.voucher_number} generated`);
            return true;
        } catch (err) {
            toast.error(ecErrMsg(err, `Couldn't generate the voucher for ${ecDate(g.fee_date)}`));
            return false;
        } finally {
            setGenerating(null);
        }
    };

    const generateOne = async (g: FeeGroup) => {
        await generateGroup(g);
        if (cc) await load(cc, true);
    };

    const generateAll = async () => {
        const notice = cc && !problems.length && groups.length ? await checkGroupNotice(groups) : {};
        if (!notice) return;
        setGeneratingAll(true);
        for (const g of groups) {
            if (!(await generateGroup(g, notice))) break;
        }
        if (cc) await load(cc, true);
        setGeneratingAll(false);
    };

    const openPdf = async (v: EcVoucherDetail, then: "view" | "download") => {
        setOpening(v.id);
        try {
            const link = await ecFeesService.voucherPdf(v.id);
            if (then === "view") setPdf(link);
            else await ecDownload(link.url, link.filename);
        } catch (err) {
            toast.error(ecErrMsg(err, "Couldn't get the challan"));
        } finally {
            setOpening(null);
        }
    };

    const student = data?.student ?? null;

    return (
        <div className="max-w-7xl mx-auto space-y-8 pb-32 mt-6 px-4">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <Link href="/extracurricular" className="text-[10px] font-black uppercase tracking-[0.2em] text-primary hover:underline">
                        Extracurricular Fees
                    </Link>
                    <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-4 mt-1">
                        <div className="h-12 w-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary shadow-inner">
                            <CreditCard className="h-7 w-7" />
                        </div>
                        EC Single Voucher Issuance
                    </h1>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-2 font-medium flex items-center gap-2">
                        <Info className="h-4 w-4 text-primary" />
                        Issue extracurricular vouchers with a valid-till date. No due date, no late fee, no arrears.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        onClick={refresh}
                        disabled={refreshing || !cc}
                        title="Refresh/Reload"
                        className="inline-flex items-center gap-2 h-12 px-5 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm font-medium text-zinc-700 dark:text-zinc-300 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all shadow-sm disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
                    </button>
                    <Link
                        href="/extracurricular/bulk-voucher"
                        className="h-12 px-6 bg-primary text-white rounded-2xl flex items-center gap-3 font-bold hover:bg-primary/90 transition-all shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <Layers className="h-5 w-5" />
                        EC Bulk Voucher Issuance
                    </Link>
                </div>
            </div>

            <div className="flex flex-col gap-10">
                {/* Step 1: Select Student */}
                <div className={`${stepCard(step === 1)} p-8 space-y-10`} onClick={() => step > 1 && setStep(1)}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-5">
                            <div className="h-14 w-14 bg-primary/10 rounded-3xl flex items-center justify-center text-primary rotate-3 shadow-sm border border-primary/5">
                                <UserSearch className="h-7 w-7" />
                            </div>
                            <div>
                                <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-3">
                                    1. Select Student
                                    {step > 1 && student && completedBadge}
                                </h2>
                                <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest mt-0.5">Search student profile to begin</p>
                            </div>
                        </div>
                        {step > 1 ? (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setStep(1);
                                }}
                                className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary hover:text-white transition-all shadow-sm"
                            >
                                Change Student
                            </button>
                        ) : (
                            student && (
                                <div className="h-8 w-8 bg-emerald-500 rounded-full flex items-center justify-center text-white shadow-lg animate-in zoom-in">
                                    <CheckCircle2 className="h-5 w-5" />
                                </div>
                            )
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                        <div className="relative">
                            <label htmlFor="ec-sv-search" className={`${fieldLabel} mb-2 block`}>
                                Find Student
                            </label>
                            <div className="relative group">
                                <input
                                    id="ec-sv-search"
                                    type="text"
                                    placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                    value={text}
                                    autoComplete="off"
                                    onChange={(e) => {
                                        setText(e.target.value);
                                        setShowHits(true);
                                    }}
                                    onFocus={() => setShowHits(true)}
                                    onBlur={() => setTimeout(() => setShowHits(false), 150)}
                                    disabled={step !== 1}
                                    className="w-full h-14 pl-14 pr-14 bg-zinc-50 dark:bg-zinc-900/50 border-2 border-zinc-100 dark:border-zinc-800 rounded-2xl text-[14px] font-bold focus:outline-none focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                />
                                <Search className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400 group-focus-within:text-primary transition-colors" />
                                {searching && <Loader2 className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-primary animate-spin" />}
                            </div>
                            {showHits && step === 1 && text.trim() && (
                                <div className="absolute top-full left-0 right-0 mt-3 bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-[28px] shadow-2xl z-[100] max-h-[400px] overflow-hidden overflow-y-auto animate-in fade-in slide-in-from-top-4 duration-300">
                                    {text.trim() !== q.trim() || searching ? (
                                        <div className="px-6 py-5 text-sm text-zinc-400">Searching…</div>
                                    ) : hits.length === 0 ? (
                                        <div className="px-6 py-5 text-sm text-zinc-400">No student matches “{q.trim()}”.</div>
                                    ) : (
                                        hits.map((res) => (
                                            <button
                                                key={res.cc}
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    selectStudent(res);
                                                }}
                                                className="w-full px-6 py-5 flex items-center gap-5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-left transition-all border-b border-zinc-50 dark:border-zinc-800/50 last:border-0 group"
                                            >
                                                <div className="h-12 w-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 group-hover:bg-primary group-hover:text-white transition-all shadow-sm">
                                                    <UserCircle className="h-7 w-7" />
                                                </div>
                                                <div className="flex-1">
                                                    <div className="flex items-center justify-between">
                                                        <p className="text-[14px] font-black text-zinc-900 dark:text-zinc-100">{res.full_name}</p>
                                                        <span className="text-[10px] font-black bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-lg text-zinc-500">G.R. # {res.gr_number ?? "—"}</span>
                                                    </div>
                                                    <p className="text-[11px] text-primary font-bold mt-0.5">C.C. # {res.cc}</p>
                                                    <StudentMatchReason matchedOn={res.matched_on} className="mt-0.5" />
                                                </div>
                                            </button>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        {student && (
                            <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-2 border-zinc-100 dark:border-zinc-800 rounded-[32px] relative overflow-hidden group hover:shadow-lg transition-all duration-500">
                                <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none group-hover:opacity-10 transition-opacity">
                                    <UserSearch className="h-16 w-16 text-primary" />
                                </div>
                                <div className="flex items-center gap-6 relative z-10">
                                    <div className="h-16 w-16 rounded-[22px] bg-white dark:bg-zinc-800 flex items-center justify-center text-zinc-300 shadow-sm ring-1 ring-zinc-100 dark:ring-zinc-700">
                                        <UserCircle className="h-10 w-10" />
                                    </div>
                                    <div className="flex-1 space-y-2">
                                        <h3 className="font-black text-lg text-zinc-900 dark:text-zinc-100 leading-tight">{student.full_name}</h3>
                                        <div className="flex flex-wrap gap-2">
                                            {student.campus_name && (
                                                <span className="px-3 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-[10px] font-black uppercase tracking-tight flex items-center gap-1.5">
                                                    <Building2 className="h-3 w-3" /> {student.campus_name}
                                                </span>
                                            )}
                                            <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-black uppercase tracking-tight">C.C. # {student.cc}</span>
                                            <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 text-[10px] font-black uppercase tracking-tight">G.R. # {student.gr_number ?? "—"}</span>
                                            {student.class_name && (
                                                <span className="px-3 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-[10px] font-black uppercase tracking-tight">
                                                    {student.class_name}
                                                    {student.section_name ? ` ${student.section_name}` : ""}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {cc && loading && !data && (
                    <div className="py-10 text-center text-zinc-400">
                        <Loader2 className="h-6 w-6 animate-spin inline" />
                    </div>
                )}

                {/* Step 2: Define Parameters */}
                {student && step >= 2 && (
                    <div className={`${stepCard(step === 2)} shadow-2xl animate-in slide-in-from-top-10`} onClick={() => step !== 2 && setStep(2)}>
                        <div className="p-8 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between bg-zinc-50/30 dark:bg-zinc-900/10 rounded-t-[40px]">
                            <div className="flex items-center gap-5">
                                <div className="h-14 w-14 bg-primary/10 rounded-3xl flex items-center justify-center text-primary shadow-sm border border-primary/5">
                                    <SettingsIcon className="h-7 w-7" />
                                </div>
                                <div>
                                    <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-3">
                                        2. Define Parameters
                                        {step > 2 && completedBadge}
                                    </h2>
                                    <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest mt-0.5">Configure voucher constraints and banking</p>
                                </div>
                            </div>
                            {step === 2 ? (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setStep(1);
                                    }}
                                    className="px-6 py-3 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-2xl text-[11px] font-black uppercase tracking-widest hover:bg-zinc-200 transition-all flex items-center gap-2"
                                >
                                    <ChevronLeft className="h-4 w-4" /> Change Student
                                </button>
                            ) : (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setStep(2);
                                    }}
                                    className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary hover:text-white transition-all shadow-sm"
                                >
                                    Edit Params
                                </button>
                            )}
                        </div>

                        <div className={`p-10 space-y-12 ${step !== 2 ? "pointer-events-none" : ""}`}>
                            {/* Academic year: one per voucher */}
                            <div className="space-y-6">
                                <SectionTitle icon={<Calendar className="h-4 w-4 text-primary" />} text="Academic Year" />
                                {years.length === 0 ? (
                                    <p className="text-sm text-zinc-500">
                                        Nothing to issue: every extracurricular charge of this student is already on a voucher. Add charges on EC Student Overrides first.
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {years.map((y) => (
                                            <button
                                                key={y}
                                                type="button"
                                                onClick={() => setYear(y)}
                                                className={`px-4 py-2.5 text-[12px] font-bold rounded-xl transition-all border ${
                                                    year === y
                                                        ? "bg-primary text-white border-primary shadow-lg shadow-primary/20"
                                                        : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-primary/40"
                                                }`}
                                            >
                                                {y}
                                            </button>
                                        ))}
                                        <span className="self-center text-[11px] font-bold text-zinc-400 ml-2">One academic year per voucher</span>
                                    </div>
                                )}
                            </div>

                            {/* Fee Date Range: which charges to bill */}
                            <div className="space-y-6">
                                <SectionTitle icon={<Calendar className="h-4 w-4 text-primary" />} text="Fee Date Range" />
                                <div className="flex flex-wrap items-end gap-6">
                                    <div className="flex-1 min-w-[140px] space-y-2">
                                        <label htmlFor="ec-sv-from" className={fieldLabel}>
                                            Start Date
                                        </label>
                                        <input id="ec-sv-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={dateInput} />
                                    </div>
                                    <div className="flex-1 min-w-[140px] space-y-2">
                                        <label htmlFor="ec-sv-to" className={fieldLabel}>
                                            End Date
                                        </label>
                                        <input id="ec-sv-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={dateInput} />
                                    </div>
                                    <button onClick={applyRange} className="h-12 px-8 bg-primary text-white rounded-2xl text-[11px] font-black uppercase tracking-widest shadow-lg active:scale-95">
                                        Apply
                                    </button>
                                    {(range.from || range.to) && (
                                        <button
                                            onClick={() => {
                                                setDateFrom("");
                                                setDateTo("");
                                                setRange({ from: "", to: "" });
                                            }}
                                            className="h-12 px-6 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-2xl text-[11px] font-black uppercase tracking-widest"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                                <p className="text-[11px] font-bold text-zinc-400 ml-1">
                                    {range.from || range.to
                                        ? `Charges with a fee date ${range.from ? `from ${ecDate(range.from)}` : ""}${range.from && range.to ? " " : ""}${range.to ? `to ${ecDate(range.to)}` : ""}.`
                                        : "Empty means every unissued charge of the year."}
                                </p>
                            </div>

                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-10">
                                {/* Collection bank */}
                                <div className="space-y-3">
                                    <SectionTitle icon={<Building2 className="h-4 w-4 text-primary" />} text="Collection Bank" />
                                    <label htmlFor="ec-sv-bank" className="sr-only">
                                        Collection bank
                                    </label>
                                    <select
                                        id="ec-sv-bank"
                                        value={bankId ?? ""}
                                        onChange={(e) => setBankId(e.target.value ? Number(e.target.value) : null)}
                                        className="w-full h-12 px-4 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-[13px] font-bold focus:outline-none focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                    >
                                        <option value="">Select bank account…</option>
                                        {banks.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.bank_name} — {b.account_title} ({b.account_number})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Timeline: issue + valid till, no due date */}
                                <div className="space-y-3">
                                    <SectionTitle icon={<Calendar className="h-4 w-4 text-primary" />} text="Voucher Timeline" />
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <label htmlFor="ec-sv-issue" className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-0.5">
                                                Issue
                                            </label>
                                            <input
                                                id="ec-sv-issue"
                                                type="date"
                                                value={issueDate}
                                                onChange={(e) => setIssueDate(e.target.value)}
                                                className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[12px] font-black focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label htmlFor="ec-sv-valid" className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-0.5">
                                                Valid Till
                                            </label>
                                            <input
                                                id="ec-sv-valid"
                                                type="date"
                                                value={expiryDate}
                                                min={issueDate}
                                                onChange={(e) => setExpiryDate(e.target.value)}
                                                className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[12px] font-black text-rose-600 focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                            />
                                        </div>
                                    </div>
                                    <p className="text-[11px] font-medium text-zinc-500 ml-0.5">
                                        Payable through the whole valid-till day. An extracurricular voucher has no due date and no late fee; after it lapses the accounts office can reissue it.
                                    </p>
                                </div>
                            </div>

                            {problems.length > 0 && step === 2 && <p className="text-[12px] font-bold text-rose-600">{problems[0]}</p>}
                        </div>

                        {step === 2 && (
                            <div className="p-10 border-t border-zinc-100 dark:border-zinc-900 flex justify-end bg-zinc-50/30 dark:bg-zinc-900/10 rounded-b-[40px]">
                                <button
                                    onClick={toReview}
                                    className="px-12 h-16 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-[24px] text-[13px] font-black uppercase tracking-[0.2em] shadow-2xl transition-all hover:-translate-y-1 active:scale-95 flex items-center gap-4 group"
                                >
                                    Preview & Generate
                                    <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* Step 3: Review & Generate */}
                {student && step === 3 && (
                    <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[40px] shadow-2xl overflow-hidden min-h-[600px] flex flex-col animate-in slide-in-from-top-10 duration-700 w-full">
                        <div className="p-10 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between bg-zinc-50/30 dark:bg-zinc-900/10">
                            <div className="flex items-center gap-5">
                                <div className="h-14 w-14 bg-emerald-500/10 rounded-3xl flex items-center justify-center text-emerald-600 shadow-sm border border-emerald-500/10">
                                    <FileSearch className="h-7 w-7" />
                                </div>
                                <div>
                                    <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-tight">3. Review & Generate</h2>
                                    <p className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.2em] mt-0.5">Final Verification & Voucher Generation</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4">
                                <div
                                    title="Parents are notified in the app as soon as an extracurricular voucher is issued. There is no hold / release step."
                                    className="px-6 py-3 rounded-2xl text-[11px] font-black uppercase tracking-widest flex items-center gap-2 border bg-primary/10 text-primary border-primary/20"
                                >
                                    <Bell className="h-4 w-4" /> Parents Notified on Issue
                                </div>
                                <button
                                    onClick={() => setStep(2)}
                                    className="px-6 py-3 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-2xl text-[11px] font-black uppercase tracking-widest hover:bg-zinc-200 transition-all flex items-center gap-2"
                                >
                                    <ChevronLeft className="h-4 w-4" /> Back to Parameters
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 p-10 overflow-y-auto bg-zinc-50/20 dark:bg-zinc-900/5">
                            <div className="space-y-10 w-full max-w-6xl mx-auto pb-10">
                                {loading && !groups.length ? (
                                    <div className="py-20 flex flex-col items-center gap-4">
                                        <Loader2 className="h-12 w-12 animate-spin text-primary" />
                                        <p className="text-zinc-400 font-bold text-[13px] uppercase tracking-widest">Scanning extracurricular charges...</p>
                                    </div>
                                ) : groups.length > 0 ? (
                                    <div className="bg-primary/5 border-2 border-primary/10 p-8 rounded-[32px] flex items-center justify-between shadow-sm">
                                        <div className="flex items-center gap-6">
                                            <div className="h-14 w-14 rounded-2xl bg-white dark:bg-zinc-800 flex items-center justify-center text-primary shadow-sm ring-1 ring-primary/10">
                                                <CreditCard className="h-7 w-7" />
                                            </div>
                                            <div>
                                                <h3 className="text-lg font-black text-primary uppercase tracking-tight">
                                                    {groups.length} Voucher Group{groups.length === 1 ? "" : "s"} Found
                                                </h3>
                                                <p className="text-[11px] font-bold text-primary/60 uppercase tracking-widest mt-0.5">Each fee date becomes a separate voucher · {year}</p>
                                            </div>
                                        </div>
                                        {access.can("create") && (
                                            <button
                                                onClick={generateAll}
                                                disabled={generatingAll || generating != null}
                                                className="h-14 px-10 bg-primary text-white rounded-2xl font-black uppercase text-[12px] tracking-widest shadow-xl flex items-center gap-4 disabled:opacity-50"
                                            >
                                                {generatingAll ? <Loader2 className="h-5 w-5 animate-spin" /> : <Printer className="h-5 w-5" />} Generate All
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    generated.length === 0 && (
                                        <div className="py-32 flex flex-col items-center gap-6 opacity-30">
                                            <AlertCircle className="h-20 w-20" />
                                            <p className="text-[16px] font-black uppercase tracking-[0.2em]">No fees identified in range</p>
                                        </div>
                                    )
                                )}

                                {(data?.open_vouchers.length ?? 0) > 0 && (
                                    <div className="rounded-[32px] border-2 border-amber-200/70 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-6">
                                        <div className="flex items-center gap-2 text-[12px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
                                            <Info className="h-4 w-4" /> Other unpaid extracurricular vouchers: not included
                                        </div>
                                        <p className="text-[11px] font-bold text-amber-700/70 dark:text-amber-400/70 mt-1">
                                            They stay as they are and are listed on the side of the new challan. Nothing is carried forward as arrears.
                                        </p>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {data!.open_vouchers.map((v) => (
                                                <span key={v.id} className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-amber-200/70 dark:border-amber-900/50 text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                                                    {v.voucher_number} · {pkr(v.balance)} · valid till {ecDate(v.expiry_date)}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-8">
                                    {groups.map((g) => {
                                        const total = g.charges.reduce((n, c) => n + c.amount, 0);
                                        const busy = generating === g.fee_date;
                                        return (
                                            <div key={g.fee_date} className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] overflow-hidden shadow-xl animate-in fade-in slide-in-from-bottom-4 duration-500">
                                                <div className="p-8 flex items-center justify-between bg-zinc-50/30 dark:bg-zinc-900/10">
                                                    <div className="flex items-center gap-5">
                                                        <Calendar className="h-6 w-6 text-zinc-400" />
                                                        <div>
                                                            <h4 className="font-black text-lg text-zinc-900 dark:text-zinc-100">FEE DATE: {g.fee_date}</h4>
                                                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">
                                                                {g.charges.length} fee{g.charges.length === 1 ? "" : "s"} · {pkr(total)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            onClick={() => setPreviewGroup(g)}
                                                            className="h-12 px-6 rounded-2xl text-[11px] uppercase font-black tracking-widest bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center gap-2 transition-all hover:bg-zinc-200 dark:hover:bg-zinc-700"
                                                        >
                                                            <FileSearch className="h-4 w-4" /> Preview
                                                        </button>
                                                        {access.can("create") && (
                                                            <button
                                                                onClick={() => generateOne(g)}
                                                                disabled={busy || generatingAll}
                                                                className="h-12 px-10 rounded-2xl text-[11px] uppercase font-black tracking-widest transition-all flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed bg-zinc-900 text-white"
                                                            >
                                                                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Generate
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="px-8 pb-6 flex flex-wrap gap-2">
                                                    {g.charges.map((c) => (
                                                        <span key={c.id} className="px-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                                                            {c.fee_head_name} ({c.period_label}) · {pkr(c.amount)}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {generated.map((gen) => (
                                        <div key={gen.voucher.id} className="bg-white dark:bg-zinc-950 border border-emerald-200 dark:border-emerald-900/60 rounded-[32px] overflow-hidden shadow-xl">
                                            <div className="p-8 flex flex-wrap items-center justify-between gap-4 bg-emerald-50/40 dark:bg-emerald-950/10">
                                                <div className="flex items-center gap-5">
                                                    <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                                                    <div>
                                                        <h4 className="font-black text-lg text-zinc-900 dark:text-zinc-100 flex items-center gap-3">
                                                            FEE DATE: {gen.fee_date}
                                                            <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-3 py-1 rounded-full uppercase tracking-widest font-black">Generated</span>
                                                        </h4>
                                                        <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">
                                                            {gen.voucher.voucher_number} · {pkr(gen.voucher.total_amount)} · valid till {ecDate(gen.voucher.expiry_date)}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <button
                                                        onClick={() => openPdf(gen.voucher, "view")}
                                                        disabled={opening === gen.voucher.id}
                                                        className="h-12 px-6 rounded-2xl text-[11px] uppercase font-black tracking-widest bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 flex items-center gap-2 disabled:opacity-50"
                                                    >
                                                        {opening === gen.voucher.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} View PDF
                                                    </button>
                                                    <button
                                                        onClick={() => openPdf(gen.voucher, "download")}
                                                        disabled={opening === gen.voucher.id}
                                                        className="h-12 px-6 rounded-2xl text-[11px] uppercase font-black tracking-widest bg-emerald-600 text-white flex items-center gap-2 disabled:opacity-50"
                                                    >
                                                        <Download className="h-4 w-4" /> Download
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Content preview (nothing issued yet) */}
            {previewGroup && student && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setPreviewGroup(null)}>
                    <div className="relative w-full max-w-xl max-h-[85vh] bg-white dark:bg-zinc-950 rounded-[32px] shadow-2xl overflow-hidden flex flex-col mx-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between p-6 border-b border-zinc-100 dark:border-zinc-900 bg-zinc-50/30 dark:bg-zinc-900/10">
                            <div>
                                <h3 className="font-black text-zinc-900 dark:text-zinc-100 text-[13px] uppercase tracking-widest flex items-center gap-2">
                                    <FileSearch className="h-5 w-5 text-primary" /> Voucher Preview
                                </h3>
                                <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest mt-0.5">Not yet issued — review before generating</p>
                            </div>
                            <button aria-label="Close preview" onClick={() => setPreviewGroup(null)} className="h-10 w-10 bg-zinc-100 dark:bg-zinc-800 rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="px-7 py-4 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/20">
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] font-bold">
                                <span className="text-zinc-700 dark:text-zinc-300 font-black">{student.full_name}</span>
                                <span className="text-primary">G.R. # {student.gr_number ?? "—"}</span>
                                <span className="text-zinc-400">Fee Date: {previewGroup.fee_date}</span>
                                <span className="text-zinc-400">Year: {year}</span>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-7 space-y-6">
                            <div className="space-y-3">
                                <h4 className="text-[10px] font-black text-zinc-400 uppercase tracking-widest border-b border-zinc-100 dark:border-zinc-800 pb-2">Extracurricular Fees</h4>
                                {previewGroup.charges.map((c) => (
                                    <div key={c.id} className="flex items-center justify-between gap-4">
                                        <span className="text-[12px] font-bold text-zinc-600 dark:text-zinc-400 flex-1">
                                            {c.fee_head_name} ({c.period_label || `${MONTH[c.target_month - 1]}`})
                                        </span>
                                        <span className="font-black text-zinc-900 dark:text-zinc-100 text-[13px] font-mono tabular-nums">{pkr(c.amount)}</span>
                                    </div>
                                ))}
                            </div>

                            {(data?.open_vouchers.length ?? 0) > 0 && (
                                <div className="space-y-3">
                                    <h4 className="text-[10px] font-black text-amber-500 uppercase tracking-widest border-b border-zinc-100 dark:border-zinc-800 pb-2">Other Open EC Vouchers (Not Included)</h4>
                                    {data!.open_vouchers.map((v) => (
                                        <div key={v.id} className="flex items-center justify-between gap-4">
                                            <span className="text-[12px] font-bold text-zinc-500 flex-1">
                                                {v.voucher_number} · valid till {ecDate(v.expiry_date)}
                                            </span>
                                            <span className="font-black text-zinc-400 text-[13px] font-mono tabular-nums">{pkr(v.balance)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="pt-2 border-t-2 border-zinc-200 dark:border-zinc-700 flex items-center justify-between">
                                <span className="text-[11px] font-black text-zinc-500 uppercase tracking-widest">Total Payable</span>
                                <span className="font-black text-zinc-900 dark:text-zinc-100 text-[18px] font-mono tabular-nums">
                                    {pkr(previewGroup.charges.reduce((n, c) => n + c.amount, 0))}
                                </span>
                            </div>
                        </div>

                        <div className="px-7 py-4 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/20 flex items-center justify-between">
                            <div className="text-[11px] font-bold space-y-0.5">
                                <p className="text-zinc-700 dark:text-zinc-300 font-black">{bank?.bank_name ?? "No bank selected"}</p>
                                <p className="text-zinc-400">{bank?.account_number}</p>
                            </div>
                            <div className="text-right text-[11px] font-bold space-y-0.5">
                                <p className="text-zinc-500">Issued: {issueDate}</p>
                                <p className="text-rose-500">Valid till: {expiryDate}</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* PDF preview */}
            {pdf && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setPdf(null)}>
                    <div className="relative w-full max-w-4xl h-[90vh] bg-white dark:bg-zinc-950 rounded-[32px] shadow-2xl overflow-hidden flex flex-col mx-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between p-6 border-b border-zinc-100 dark:border-zinc-900 bg-zinc-50/30 dark:bg-zinc-900/10">
                            <h3 className="font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-widest text-[13px] flex items-center gap-3">
                                <FileText className="h-5 w-5 text-emerald-500" />
                                Voucher Preview
                            </h3>
                            <div className="flex items-center gap-3">
                                <button
                                    onClick={() => void ecDownload(pdf.url, pdf.filename)}
                                    className="h-10 px-6 bg-emerald-600 text-white rounded-xl text-[11px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-emerald-700 transition-colors"
                                >
                                    <Download className="h-4 w-4" /> Download
                                </button>
                                <button aria-label="Close PDF" onClick={() => setPdf(null)} className="h-10 w-10 bg-zinc-100 dark:bg-zinc-800 rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>
                        <iframe src={pdf.url} className="flex-1 w-full bg-zinc-100" title="Voucher Preview" />
                    </div>
                </div>
            )}
            {noticeDialog}
        </div>
    );
}

function SectionTitle({ icon, text }: { icon: React.ReactNode; text: string }) {
    return (
        <div className="flex items-center gap-3">
            {icon}
            <h3 className="text-[12px] font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-widest">{text}</h3>
        </div>
    );
}
