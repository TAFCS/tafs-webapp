"use client";

import { voucherDateError } from "@/lib/voucher-date-order";
import { useState, useEffect, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  Download,
  FileSearch,
  FileText,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";

import { useRef } from "react";
import api from "@/lib/api";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { buildVoucherFilename } from "@/lib/voucher-filename";
import toast from "react-hot-toast";
import {
  AmountInput,
  Avatar,
  Button,
  Checkbox,
  EmptyState,
  Field,
  FieldLabel,
  Modal,
  PageHeader,
  Panel,
  Status,
  StatusPill,
  buttonCls,
  cx,
  inputBox,
  inputCls,
  searchCls,
} from "@/components/ui";
import { useSelector } from "react-redux";
import { RootState } from "@/store/store";
import { bankAccountsService, BankAccount } from "@/lib/bank-accounts.service";
import { useSingleVoucherAccess } from "@/hooks/use-single-voucher-access";
import {
  MONTHS,
  MONTH_TO_NUM,
  getCurrentAcademicYear,
} from "@/lib/fee-utils";
// SHARED voucher-issuance settings form — the SAME component the voucher-split
// modals use. Any setting added here / in the split modals must be threaded
// through BOTH the create-voucher and split-partially-paid backends. See the
// banner in VoucherSettingsPanel.tsx.
import { PayImmediateDatesNote } from "@/features/vouchers/components/PayImmediateDatesNote";
import VoucherSettingsPanel, {
  type VoucherSettings,
} from "@/features/vouchers/components/VoucherSettingsPanel";
import { todayPk } from "@/lib/report-url-params";
import { useNoticeCheck, type NoticeChange } from "@/components/notice-check";
import { previewVoucherNotice } from "@/lib/notice-previews";

// ─── Dev flags ───────────────────────────────────────────────────────────────
// Kill switch: set to true to re-enable discount display in voucher generation.
const DEV_SHOW_DISCOUNTS = false;

// --- Types ---
interface StudentProfile {
  cc: number;
  student_full_name: string;
  gr_number: string;
  campus: string;
  class_id: number | null;
  grade_and_section: string;
  campus_id?: number;
  section_id?: number;
  gender?: string;
  father_name?: string;
  photograph_url?: string | null;
  classes?: { description: string };
  sections?: { description: string };
}

interface VoucherHead {
  id: number;
  discount_amount: number | string | null;
  net_amount: number | string;
  vouchers?: {
    id: number;
    issue_date: string;
    status: string | null;
    // null => covering voucher is HELD (unreleased): parents can't see it yet.
    released_to_parent_at?: string | null;
  } | null;
}

interface StudentFee {
  id: number;
  fee_type_id: number;
  amount_before_discount: number;
  amount: number;
  month: number;
  target_month?: number;
  academic_year: string;
  due_date: string;
  status: string;
  fee_types?: {
    id: number;
    description: string;
    freq: string;
  };
  voucher_heads?: VoucherHead[];
  installment_id?: number | null;
  installment_sequence?: number | null;
  installment_total?: number | null;
  student_fee_installments?: {
    id: number;
    fee_type_id: number;
    installment_count: number;
  } | null;
  student_fee_bundles?: {
    id: number;
    bundle_name: string;
  } | null;
  is_discount?: boolean;
  discount_presets?: {
    id: number;
    title: string;
  } | null;
}

type VoucherGenStatus = {
  anyGenerated: boolean;
  anyPaid: boolean;
  anyPartiallyPaid: boolean;
  // At least one covering voucher is HELD (released_to_parent_at == null):
  // generated but not yet released to parents.
  anyUnreleased: boolean;
  // Every non-discount fee in the group is a permanent write-off (status =
  // 'WAIVED') — issuing this group produces a written-off WAIVED voucher.
  allWaived: boolean;
};

function computeVoucherGenStatus(fees: StudentFee[]): VoucherGenStatus {
  let anyGenerated = false;
  let anyPaid = false;
  let anyPartiallyPaid = false;
  let anyUnreleased = false;
  for (const fee of fees) {
    const head = fee.voucher_heads?.[0];
    if (head) {
      anyGenerated = true;
      const voucher = head.vouchers;
      const voucherStatus = voucher?.status;
      if (voucherStatus === "PAID") anyPaid = true;
      if (voucherStatus === "PARTIALLY_PAID") anyPartiallyPaid = true;
      if (voucher && voucherStatus !== "VOID" && voucher.released_to_parent_at == null) {
        anyUnreleased = true;
      }
    }
  }
  const nonDiscount = fees.filter((f) => !f.is_discount);
  const allWaived = nonDiscount.length > 0 && nonDiscount.every((f) => f.status === "WAIVED");
  return { anyGenerated, anyPaid, anyPartiallyPaid, anyUnreleased, allWaived };
}

function VoucherGenBadge({ status }: { status: VoucherGenStatus }) {
  if (status.allWaived) return <Status tone="ok">Waived</Status>;
  if (!status.anyGenerated) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      {status.anyPaid ? (
        <Status tone="ok">Already paid</Status>
      ) : status.anyPartiallyPaid ? (
        <Status tone="warn">Partially paid</Status>
      ) : (
        <Status tone="info">Already generated</Status>
      )}
      {status.anyUnreleased && (
        <Status tone="warn" title="Held: not yet released to parents (invisible and silent until an admin releases it)">
          Unreleased
        </Status>
      )}
    </span>
  );
}

/** "2026-12-01" or an ISO timestamp as "1 Dec 2026". The day is read as written, so no time zone can move it. */
function fmtDay(value: string | null | undefined): string {
  const [y, m, d] = (value ?? "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "Not set";
  return `${d} ${new Date(Date.UTC(y, m - 1, d)).toLocaleString("en", { month: "short", timeZone: "UTC" })} ${y}`;
}

const pkr = (n: number) => `PKR ${n.toLocaleString()}`;

/** A step's number, name and one line, with its own buttons on the right. */
function StepHead({ n, title, note, done, children }: { n: number; title: string; note: string; done?: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={cx(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
            done ? "bg-ok-tint text-ok" : "bg-brand-ink text-white",
          )}
        >
          {done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : n}
        </span>
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-x-3 text-[15px] font-semibold leading-6 text-ink">
            <span>
              <span className="sr-only">Step {n}: </span>
              {title}
            </span>
            {done && <span className="text-[12px] font-medium text-ok">Completed</span>}
          </h2>
          <p className="text-[12px] text-ink-3">{note}</p>
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** One setting of a finished step, to read back. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-3">{label}</dt>
      <dd className="break-words text-[13px] tabular-nums text-ink">{children}</dd>
    </div>
  );
}

/** Tick to add a reprint fee, with its amount beside it. */
function ReprintFee({ id, apply, amount, onApply, onAmount }: { id: string; apply: boolean; amount: number; onApply: (on: boolean) => void; onAmount: (n: number) => void }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
      <label className="flex cursor-pointer select-none items-center gap-2 text-[13px] text-ink-2">
        <Checkbox checked={apply} onChange={onApply} />
        Add reprint fee
      </label>
      {apply && (
        <div className="flex items-center gap-2">
          <label htmlFor={id} className="text-[12px] font-medium text-ink-2">
            Amount (PKR)
          </label>
          <AmountInput
            id={id}
            value={amount}
            onChange={(e) => onAmount(Number(e.target.value))}
            placeholder="100"
            className={cx(inputBox, "h-9 w-24 px-3 text-right tabular-nums")}
          />
        </div>
      )}
    </div>
  );
}

function PreviewLine({ label, amount, tone }: { label: ReactNode; amount: ReactNode; tone?: "ok" }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <span className={cx("min-w-0", tone === "ok" ? "text-ok" : "text-ink-2")}>{label}</span>
      <span className={cx("shrink-0 font-medium tabular-nums", tone === "ok" ? "text-ok" : "text-ink")}>{amount}</span>
    </div>
  );
}

export default function FeeChallanGenerator() {
  const access = useSingleVoucherAccess();
  // --- Form States ---
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SimpleStudentSearchResult[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  // The words the shown results belong to, so "nothing found" never shows while still typing.
  const [searchedFor, setSearchedFor] = useState<string | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  const user = useSelector((state: RootState) => state.auth.user);

  const [student, setStudent] = useState<StudentProfile | null>(null);

  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear);

  const [month, setMonth] = useState(
    MONTHS[
      new Date().getMonth() === 0
        ? 5
        : new Date().getMonth() >= 8
          ? new Date().getMonth() - 8
          : new Date().getMonth() + 4
    ],
  );
  const [issueDate, setIssueDate] = useState(
    todayPk(),
  );
  const [dueDate, setDueDate] = useState("");
  const [validityDate, setValidityDate] = useState("");

  // --- Bank States ---
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [isBanksLoading, setIsBanksLoading] = useState(true);
  const [selectedBank, setSelectedBank] = useState<BankAccount | null>(null);

  // Editable Bank Fields
  const [accTitle, setAccTitle] = useState("");
  const [accNo, setAccNo] = useState("");
  const [branchCode, setBranchCode] = useState("");
  const [bankAddress, setBankAddress] = useState("");
  const [iban, setIban] = useState("");

  const [applyLateFee, setApplyLateFee] = useState(true);
  const [lateFeeAmount, setLateFeeAmount] = useState(1000);
  const [waiveSurcharge, setWaiveSurcharge] = useState(false);
  // Instant "voucher issued" push to the parents at generation time. Turning it off
  // only suppresses that one push — the scheduled due/overdue/expiry reminders still go out.
  const [sendNotification, setSendNotification] = useState(true);
  const [holdForRelease, setHoldForRelease] = useState(false);
  const [markRevised, setMarkRevised] = useState(false);
  const [applyReprintFee, setApplyReprintFee] = useState(false);
  const [reprintFeeAmount, setReprintFeeAmount] = useState(100);
  // Per fee_date, since Part 3 can show multiple independent voucher-group cards
  // at once — a shared toggle would leak an admin's reprint-fee choice from one
  // group's card onto whichever group's Generate button gets clicked next.
  const [groupReprintFee, setGroupReprintFee] = useState<Record<string, { apply: boolean; amount: number }>>({});

  // --- Date Range Selection ---
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // --- Fees States ---
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [isFetchingFees, setIsFetchingFees] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [voucherSaved, setVoucherSaved] = useState(false);
  const [isSavingVoucher, setIsSavingVoucher] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState<string>("voucher.pdf");

  const [contentPreviewOpen, setContentPreviewOpen] = useState(false);
  const [contentPreviewFees, setContentPreviewFees] = useState<StudentFee[]>([]);
  const [contentPreviewArrears, setContentPreviewArrears] = useState<{
    total_arrears: number;
    arrear_fee_ids: number[];
    total_surcharge: number;
    rows: { student_fee_id: number; fee_type: string; fee_date: string; amount: string; amount_paid: string; outstanding: string; }[];
  } | null>(null);
  const [contentPreviewFeeDate, setContentPreviewFeeDate] = useState<string>('');
  const [previewingGroupDate, setPreviewingGroupDate] = useState<string | null>(null);

  // Grouped fees by fee_date (from backend)
  const [feeGroupsByDate, setFeeGroupsByDate] = useState<
    { fee_date: string; fees: StudentFee[] }[]
  >([]);
  const [generatingGroupDate, setGeneratingGroupDate] = useState<string | null>(
    null,
  );
  const [generatedGroupDates, setGeneratedGroupDates] = useState<Set<string>>(
    new Set(),
  );
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);

  // --- Saved Voucher PDF URLs ---
  const [savedVoucherPdfUrl, setSavedVoucherPdfUrl] = useState<string | null>(null);
  const [savedVoucherId, setSavedVoucherId] = useState<number | null>(null);
  const [savedGroupVoucherPdfUrls, setSavedGroupVoucherPdfUrls] = useState<Record<string, string>>({});
  const [savedGroupVoucherIds, setSavedGroupVoucherIds] = useState<Record<string, number>>({});

  // --- Arrears State ---
  const [arrearsData, setArrearsData] = useState<{
    total_arrears: number;
    arrear_fee_ids: number[];
    total_surcharge: number;
    rows: {
      student_fee_id: number;
      fee_type: string;
      fee_date: string;
      amount: string;
      amount_paid: string;
      outstanding: string;
      
    }[];
  } | null>(null);
  const [isFetchingArrears, setIsFetchingArrears] = useState(false);
  // Track which fee_date we last fetched arrears for (group view)
  const [arrearsFetchedForDate, setArrearsFetchedForDate] = useState<
    string | null
  >(null);

  const [currentStep, setCurrentStep] = useState(1);

  useEffect(() => {
    setVoucherSaved(false);
    setSavedVoucherPdfUrl(null);
    setSavedVoucherId(null);
    setSavedGroupVoucherPdfUrls({});
    setSavedGroupVoucherIds({});
    setGeneratedGroupDates(new Set());
    setArrearsData(null);
    setArrearsFetchedForDate(null);
  }, [
    issueDate,
    dueDate,
    validityDate,
    dateFrom,
    dateTo,
    applyLateFee,
    lateFeeAmount,
    waiveSurcharge,
    selectedBank,
    accTitle,
    accNo,
    branchCode,
    bankAddress,
    iban,
    academicYear,
    month,
    studentFees,
  ]);

  useEffect(() => {
    if (currentStep < 3) {
      setSavedVoucherPdfUrl(null);
      setSavedVoucherId(null);
      setSavedGroupVoucherPdfUrls({});
      setSavedGroupVoucherIds({});
      setGeneratedGroupDates(new Set());
      setVoucherSaved(false);
    }
  }, [currentStep]);

  useEffect(() => {
    fetchBanks();

    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchDropdownRef.current &&
        !searchDropdownRef.current.contains(e.target as Node)
      ) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Search effect
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowSearchDropdown(false);
      setSearchedFor(null);
      return;
    }

    let stale = false;
    const q = searchQuery.trim();
    const timer = setTimeout(async () => {
      try {
        const found = await studentsService.searchSimple({ q });
        if (stale) return;
        setSearchResults(found);
        setSearchedFor(q);
        setShowSearchDropdown(true);
      } catch (err) {
        console.error("Search failed:", err);
      }
    }, 300);

    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    setVoucherSaved(false);
    setStudentFees([]);

    if (student && month && academicYear) {
      fetchStudentFees(student.cc, month, academicYear);
    }
  }, [student, month, academicYear]);

  const fetchStudentFees = async (
    cc: number,
    selectedMonth: string,
    selectedYear: string,
  ) => {
    setIsFetchingFees(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const queryStr = params.toString() ? `?${params.toString()}` : "";

      const { data } = await api.get(
        `/v1/student-fees/by-student/${cc}${queryStr}`,
      );
      const responseData = data?.data;
      const groups: { fee_date: string; fees: StudentFee[] }[] =
        responseData?.groups || [];
      setFeeGroupsByDate(groups);

      const allFees: StudentFee[] = responseData?.fees || [];

      if (!dateFrom && !dateTo) {
        const monthNum = MONTH_TO_NUM[selectedMonth];
        const applicableFees = allFees.filter(
          (f) =>
            (f.month === monthNum || f.target_month === monthNum) &&
            f.academic_year === selectedYear,
        );
        setStudentFees(applicableFees);
        // Sync academicYear from actual fee data so the PDF always reflects the DB value
        const feeAcademicYear = applicableFees.find(
          (f) => f.academic_year,
        )?.academic_year;
        if (feeAcademicYear) setAcademicYear(feeAcademicYear);
      } else {
        setStudentFees(allFees);
        // Sync academicYear from actual fee data so the PDF always reflects the DB value
        const feeAcademicYear = allFees.find(
          (f) => f.academic_year,
        )?.academic_year;
        if (feeAcademicYear) setAcademicYear(feeAcademicYear);
      }

    } catch (err) {
      console.error(err);
      toast.error("Failed to fetch applicable fees.");
    } finally {
      setIsFetchingFees(false);
    }
  };

  const handleApplyDateFilter = () => {
    if (!student || !month || !academicYear) {
      toast.error("Select a student, month, and academic year first.");
      return;
    }
    if (dateFrom && dateTo && dateFrom > dateTo) {
      toast.error("Start date cannot be after end date.");
      return;
    }
    setArrearsData(null);
    setArrearsFetchedForDate(null);
    fetchStudentFees(student.cc, month, academicYear);
  };

  const fetchBanks = async () => {
    setIsBanksLoading(true);
    try {
      const data = await bankAccountsService.getAll();
      setBanks(data);
      if (data.length > 0) {
        selectBank(data[0]);
      }
    } catch (err) {
      toast.error("Failed to load bank accounts");
    } finally {
      setIsBanksLoading(false);
    }
  };

  const selectBank = (bank: BankAccount) => {
    setSelectedBank(bank);
    setAccTitle(bank.account_title);
    setAccNo(bank.account_number);
    setBranchCode(bank.branch_code || "");
    setBankAddress(bank.bank_address || "");
    setIban(bank.iban || "");
  };

  // ── Adapter for the SHARED VoucherSettingsPanel ────────────────────────────
  // This page keeps its own individual state fields (used across FormData
  // building, effects and Step 3 badges); the panel is driven as a controlled
  // component by projecting those fields in and fanning changes back out.
  // balanceDisposition is unused here (single issuance always issues).
  const panelSettings: VoucherSettings = {
    bankAccountId: selectedBank?.id ?? null,
    issueDate,
    dueDate,
    validityDate,
    applyLateFee,
    lateFeeAmount,
    waiveSurcharge,
    sendNotification,
    holdForRelease,
    markRevised,
    applyReprintFee,
    reprintFeeAmount,
    balanceDisposition: "ISSUE_AND_NOTIFY",
  };
  const dateError = voucherDateError(panelSettings);
  const handlePanelChange = (n: VoucherSettings) => {
    if ((n.bankAccountId ?? null) !== (selectedBank?.id ?? null)) {
      const b = banks.find((x) => x.id === n.bankAccountId);
      if (b) selectBank(b);
    }
    setIssueDate(n.issueDate);
    setDueDate(n.dueDate);
    setValidityDate(n.validityDate);
    setApplyLateFee(n.applyLateFee);
    setLateFeeAmount(n.lateFeeAmount);
    setWaiveSurcharge(n.waiveSurcharge);
    setSendNotification(n.sendNotification);
    setHoldForRelease(n.holdForRelease);
    setMarkRevised(n.markRevised);
    setApplyReprintFee(n.applyReprintFee);
    setReprintFeeAmount(n.reprintFeeAmount);
  };

  // ── PAY IMMEDIATELY (TAFSD-174) ───────────────────────────────────────────
  // Ask the backend, per fee_date this page will issue, whether that voucher is
  // PAY IMMEDIATELY. Such a voucher defaults to issue date + 4 days (Monday if
  // that's a Sunday) for both dates; the issuer can keep their own dates instead
  // (pay_immediately_custom_dates). When every voucher here is PAY IMMEDIATELY
  // the default is prefilled and the dates locked until they opt out.
  const [payImmediate, setPayImmediate] = useState<{ feeDates: string[]; due: string; all: boolean } | null>(null);
  const [payImmediateCustom, setPayImmediateCustom] = useState(false);
  const payImmediateFeeDates = (
    feeGroupsByDate.length > 0 ? feeGroupsByDate.map((g) => g.fee_date) : [dateFrom || issueDate]
  )
    .filter(Boolean)
    .map((d) => d.slice(0, 10));
  const payImmediateKey = payImmediateFeeDates.join(",");
  useEffect(() => {
    setPayImmediateCustom(false);
  }, [student?.cc]);
  useEffect(() => {
    if (!student?.cc || !issueDate || !payImmediateKey) {
      setPayImmediate(null);
      return;
    }
    let cancelled = false;
    const feeDates = payImmediateKey.split(",");
    Promise.all(
      feeDates.map((fd) =>
        api
          .get("/v1/vouchers/pay-immediate-preview", {
            params: { student_id: student.cc, fee_date: fd, issue_date: issueDate.slice(0, 10) },
          })
          .then(({ data }) => ({ fd, res: data?.data as { pay_immediately: boolean; due_date: string | null } }))
          .catch(() => null),
      ),
    ).then((results) => {
      if (cancelled) return;
      const hits = results.filter((r): r is NonNullable<typeof r> => !!r?.res?.pay_immediately && !!r.res.due_date);
      setPayImmediate(
        hits.length > 0
          ? { feeDates: hits.map((h) => h.fd), due: hits[0].res.due_date!, all: hits.length === feeDates.length }
          : null,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [student?.cc, issueDate, payImmediateKey]);
  useEffect(() => {
    if (payImmediate?.all && !payImmediateCustom) {
      setDueDate(payImmediate.due);
      setValidityDate(payImmediate.due);
    }
  }, [payImmediate, payImmediateCustom]);
  const sendPayImmediateCustom = !!payImmediate && payImmediateCustom;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        fetchBanks(),
        student ? fetchStudentFees(student.cc, month, academicYear) : Promise.resolve(),
      ]);
      toast.success("Refreshed.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectStudent = async (studentBrief: { cc: number }) => {
    setIsSearching(true);
    try {
      const { data } = await api.get(`/v1/students/${studentBrief.cc}`);
      const foundStudent = data?.data;
      if (foundStudent) {
        setStudent(foundStudent);
        setSearchQuery("");
        setShowSearchDropdown(false);
        setCurrentStep(2);
        toast.success(`Student ${foundStudent.student_full_name} found!`);
      }
    } catch (e) {
      toast.error("Failed to load student details.");
    } finally {
      setIsSearching(false);
    }
  };

  // --- Default Dates ---
  useEffect(() => {
    const d = new Date();
    const next10 = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 10);
    const next15 = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 15);
    if (!dueDate) setDueDate(next10.toISOString().split("T")[0]);
    if (!validityDate) setValidityDate(next15.toISOString().split("T")[0]);
  }, [dueDate, validityDate]);

  // Auto-fetch arrears when entering Review Step
  useEffect(() => {
    if (
      currentStep === 3 &&
      student &&
      (studentFees.length > 0 || feeGroupsByDate.length > 0) &&
      !arrearsFetchedForDate &&
      !isFetchingArrears
    ) {
      const earliestFeeDate =
        feeGroupsByDate.length > 0
          ? feeGroupsByDate[0].fee_date
          : dateFrom || issueDate;
      if (earliestFeeDate) fetchArrears(student.cc, earliestFeeDate);
    }
  }, [
    currentStep,
    student,
    studentFees,
    feeGroupsByDate,
    dateFrom,
    issueDate,
    arrearsFetchedForDate,
    isFetchingArrears,
  ]);

  // Fetch arrears for a given fee_date (called when a group card loads or before single-voucher generation)
  const fetchArrears = async (studentCc: number, feeDate: string) => {
    setIsFetchingArrears(true);
    try {
      const { data } = await api.get("/v1/vouchers/arrears", {
        params: {
          student_id: studentCc,
          fee_date: feeDate,
          _t: Date.now(),
          waive_surcharge: waiveSurcharge,
        },
      });
      const result = data.data ?? null;
      setArrearsData(result);
      setArrearsFetchedForDate(feeDate);
      return result;
    } catch (err) {
      console.error("Failed to fetch arrears:", err);
      return null;
    } finally {
      setIsFetchingArrears(false);
    }
  };

  const { checkNotice, noticeDialog } = useNoticeCheck();

  /** The message these vouchers send, checked first. {} when none is sent, null when they go back. */
  const checkVoucherNotice = async (groups: { fee_date: string; fees: StudentFee[] }[]): Promise<NoticeChange | null> => {
    if (!sendNotification || holdForRelease || !student || groups.length === 0) return {};
    return checkNotice({
      total: groups.length,
      subtitle: groups.length > 1
        ? `Each of the ${groups.length} vouchers sends its own message to the family in the parent app.`
        : "Generating the voucher sends this to the family in the parent app.",
      confirmLabel: "Generate and send",
      load: (i) =>
        previewVoucherNotice({
          student_id: student.cc,
          student_fee_ids: groups[i].fees.map((f) => Number(f.id)),
          fee_date_to: groups[i].fee_date,
          issue_date: issueDate,
          due_date: dueDate,
          pay_immediately_custom_dates: sendPayImmediateCustom,
        }),
    });
  };

  const handleSaveVoucher = async () => {
    if (dateError) return toast.error(dateError);
    if (!access.can("create"))
      return toast.error("You do not have permission to issue a voucher.");
    if (!student || !selectedBank)
      return toast.error("Select student and bank.");
    if (!student.class_id)
      return toast.error(
        "This student has no class assigned and no graduated-class record, so a voucher cannot be generated.",
      );
    const notice = await checkVoucherNotice([{ fee_date: dateFrom || issueDate, fees: studentFees }]);
    if (!notice) return;
    setIsSavingVoucher(true);

    // FORCE fresh arrears catch to ensure PDF has latest data
    const fd = dateFrom || issueDate;
    const freshArrears = await fetchArrears(student.cc, fd);
    console.log(
      `[VOUCHER_DEBUG] Manual Fresh Arrears for ${fd}:`,
      freshArrears,
    );

    try {
      // Determine fee_date for this voucher (use dateFrom if set, else today)
      const voucherFeeDate = fd;

      // Merge arrear IDs first so they appear first in the orderedFeeIds list
      const arrearIds = freshArrears?.arrear_fee_ids ?? [];
      const currentFeeIds = studentFees.map((f) => f.id);
      const allFeeIds = [...arrearIds, ...currentFeeIds];

      console.log(
        "Generating Single Voucher - Ordered Fee IDs (arrears+current):",
        allFeeIds,
      );

      // 1. Create the voucher in DB first (without PDF) to get the real ID
      const formData = new FormData();
      formData.append("student_id", student.cc.toString());
      formData.append("campus_id", (student.campus_id || 1).toString());
      formData.append("class_id", student.class_id!.toString());
      if (student.section_id)
        formData.append("section_id", student.section_id.toString());
      formData.append("bank_account_id", selectedBank.id.toString());
      formData.append("issue_date", issueDate);
      formData.append("due_date", dueDate);
      if (validityDate) formData.append("validity_date", validityDate);
      if (voucherFeeDate) formData.append("fee_date", voucherFeeDate);
      formData.append("academic_year", academicYear);
      formData.append("month", (MONTH_TO_NUM[month] || 1).toString());
      formData.append("late_fee_charge", applyLateFee.toString());
      formData.append("late_fee_amount", (lateFeeAmount || 0).toString());
      formData.append("reprint_fee_charge", applyReprintFee.toString());
      formData.append("reprint_fee_amount", (reprintFeeAmount || 100).toString());
      formData.append("waive_surcharge", waiveSurcharge.toString());
      formData.append("send_notification", sendNotification.toString());
      formData.append("requires_release", holdForRelease.toString());
      if (markRevised) formData.append("is_revised", "true");
      if (sendPayImmediateCustom) formData.append("pay_immediately_custom_dates", "true");
      Object.entries(notice).forEach(([key, value]) => formData.append(key, value));
      formData.append(
        "waived_by",
        (user?.fullName || user?.username || "Administrator").toString(),
      );
      formData.append("precedence", "1");
      allFeeIds.forEach((id) =>
        formData.append("orderedFeeIds", id.toString()),
      );

      // Build fee_lines: surcharge rows are now written by the backend to voucher_arrear_surcharges,
      // so we only pass real arrear student_fee rows (isSurcharge === false).
      const arrearLines = (freshArrears?.rows ?? [])
        .filter((r: any) => !r.isSurcharge)
        .map((r: any) => ({
          student_fee_id: r.student_fee_id,
          discount_amount: 0,
          discount_label: undefined,
        }));
      const currentLines = studentFees.map((f) => ({
        student_fee_id: Number(f.id),
        discount_amount:
          Math.round(
            Math.max(
              0,
              Number(f.amount_before_discount || 0) - Number(f.amount || 0),
            ) * 100,
          ) / 100,
        discount_label: f.voucher_heads?.[0]?.discount_amount
          ? "Applied Discount"
          : undefined,
      }));
      formData.append(
        "fee_lines",
        JSON.stringify([...arrearLines, ...currentLines]),
      );

      const { data: createRes } = await api.post("/v1/vouchers", formData);
      const voucherId: number = createRes.data.id;

      // Generate PDF using backend (single source of truth)
      const genRes = await api.post(`/v1/vouchers/${voucherId}/generate-pdf`, { regenerate: false });
      const pdfUrl = genRes.data?.data?.pdf_url || null;
      setSavedVoucherPdfUrl(pdfUrl);
      setSavedVoucherId(voucherId);
      if (pdfUrl) {
        setPreviewPdfUrl(pdfUrl);
        // The server returns the exact name it stored the object under; prefer it
        // over rebuilding from the student's current gr_number.
        setPreviewFilename(genRes.data?.data?.filename ?? buildVoucherFilename({
          grNumber: student?.gr_number,
          cc: student?.cc,
          feeDate: voucherFeeDate,
          voucherId,
        }));
        setPreviewModalOpen(true);
      }

      toast.success("Voucher generated!");
      setVoucherSaved(true);
    } catch (e: any) {
      const errorData = e.response?.data;
      console.error("Voucher Error Status:", e.response?.status);
      console.error(
        "Voucher Error Body Full:",
        JSON.stringify(errorData, null, 2),
      );

      const msg = errorData?.message || e.message;
      const finalMsg = Array.isArray(msg) ? msg.join(", ") : msg;
      toast.error(`Error: ${finalMsg}`, { duration: 6000 });
    } finally {
      setIsSavingVoucher(false);
    }
  };

  const handleSaveVoucherForGroup = async (group: {
    fee_date: string;
    fees: StudentFee[];
  }, includeReprintFee = false, checked?: NoticeChange) => {
    if (dateError) return toast.error(dateError);
    if (!access.can("create")) {
      toast.error("You do not have permission to issue a voucher.");
      return;
    }
    if (!student || !selectedBank) return;
    if (!student.class_id) {
      toast.error(
        "This student has no class assigned and no graduated-class record, so a voucher cannot be generated.",
      );
      return;
    }
    const notice = checked ?? (await checkVoucherNotice([group]));
    if (!notice) return;
    setGeneratingGroupDate(group.fee_date);

    // FORCE fresh arrears fetch before generation for this group
    const freshArrears = await fetchArrears(student.cc, group.fee_date);
    console.log(
      `[VoucherGroup] Fresh Arrears for ${group.fee_date}:`,
      freshArrears,
    );

    try {
      // Merge arrear IDs (prepend) to current group IDs
      const arrearIds = freshArrears?.arrear_fee_ids ?? [];
      const currentGroupIds = group.fees.map((f) => f.id);
      const allFeeIds = [...arrearIds, ...currentGroupIds];

      console.log(
        "Generating Group Voucher - Ordered Fee IDs (arrears+current):",
        allFeeIds,
      );

      // 1. Create the voucher in DB first to get the real ID
      const formData = new FormData();
      formData.append("student_id", student.cc.toString());
      formData.append("campus_id", (student.campus_id || 1).toString());
      formData.append("class_id", student.class_id!.toString());
      if (student.section_id)
        formData.append("section_id", student.section_id.toString());
      formData.append("bank_account_id", selectedBank.id.toString());
      formData.append("issue_date", issueDate);
      formData.append("due_date", dueDate);
      if (validityDate) formData.append("validity_date", validityDate);
      formData.append("fee_date", group.fee_date);
      formData.append("academic_year", academicYear);
      formData.append("month", (MONTH_TO_NUM[month] || 1).toString());
      const groupReprint = groupReprintFee[group.fee_date];
      formData.append("late_fee_charge", applyLateFee.toString());
      formData.append("late_fee_amount", (lateFeeAmount || 0).toString());
      formData.append("reprint_fee_charge", (includeReprintFee && !!groupReprint?.apply).toString());
      formData.append("reprint_fee_amount", (groupReprint?.amount || 100).toString());
      formData.append("waive_surcharge", waiveSurcharge.toString());
      formData.append("send_notification", sendNotification.toString());
      formData.append("requires_release", holdForRelease.toString());
      if (markRevised) formData.append("is_revised", "true");
      if (sendPayImmediateCustom) formData.append("pay_immediately_custom_dates", "true");
      Object.entries(notice).forEach(([key, value]) => formData.append(key, value));
      formData.append(
        "waived_by",
        (user?.fullName || user?.username || "Administrator").toString(),
      );
      formData.append("precedence", "1");
      allFeeIds.forEach((id) =>
        formData.append("orderedFeeIds", id.toString()),
      );

      const arrearLines = (freshArrears?.rows ?? [])
        .filter((r: any) => !r.isSurcharge)
        .map((r: any) => ({
          student_fee_id: r.student_fee_id,
          discount_amount: 0,
          discount_label: undefined,
        }));
      const currentLines = group.fees.map((f) => ({
        student_fee_id: Number(f.id),
        discount_amount:
          Math.round(
            Math.max(
              0,
              Number(f.amount_before_discount || 0) - Number(f.amount || 0),
            ) * 100,
          ) / 100,
        discount_label: f.voucher_heads?.[0]?.discount_amount
          ? "Applied Discount"
          : undefined,
      }));
      formData.append(
        "fee_lines",
        JSON.stringify([...arrearLines, ...currentLines]),
      );

      const { data: createRes } = await api.post("/v1/vouchers", formData);
      const voucherId: number = createRes.data.id;

      // Generate PDF using backend (single source of truth)
      const genRes = await api.post(`/v1/vouchers/${voucherId}/generate-pdf`, { regenerate: false });
      const groupPdfUrl = genRes.data?.data?.pdf_url || null;
      if (groupPdfUrl) {
        setSavedGroupVoucherPdfUrls((prev) => ({ ...prev, [group.fee_date]: groupPdfUrl }));
        setSavedGroupVoucherIds((prev) => ({ ...prev, [group.fee_date]: voucherId }));
        setPreviewPdfUrl(groupPdfUrl);
        // Prefer the server's stored name (see the single-voucher flow above).
        setPreviewFilename(genRes.data?.data?.filename ?? buildVoucherFilename({
          grNumber: student?.gr_number,
          cc: student?.cc,
          feeDate: group.fee_date,
          voucherId,
        }));
        setPreviewModalOpen(true);
      }

      setGeneratedGroupDates((p) => new Set([...p, group.fee_date]));
      toast.success(`Generated for ${group.fee_date}`);
    } catch (e: any) {
      const errorData = e.response?.data;
      console.error("Voucher Error Status:", e.response?.status);
      console.error(
        "Voucher Error Body Full:",
        JSON.stringify(errorData, null, 2),
      );

      const msg = errorData?.message || e.message;
      const finalMsg = Array.isArray(msg) ? msg.join(", ") : msg;
      toast.error(`Error: ${finalMsg}`, { duration: 6000 });
    } finally {
      setGeneratingGroupDate(null);
    }
  };

  const handleGenerateAllGroups = async () => {
    if (dateError) return toast.error(dateError);
    const pending = feeGroupsByDate.filter((g) => !generatedGroupDates.has(g.fee_date));
    const notice = access.can("create") && selectedBank && student?.class_id ? await checkVoucherNotice(pending) : {};
    if (!notice) return;
    setIsGeneratingAll(true);
    for (const g of pending) await handleSaveVoucherForGroup(g, false, notice);
    setIsGeneratingAll(false);
  };

  const handleShowPreview = async (fees: StudentFee[], feeDate: string) => {
    if (!student) return;
    const arrears = await fetchArrears(student.cc, feeDate);
    setContentPreviewFees(fees);
    setContentPreviewArrears(arrears);
    setContentPreviewFeeDate(feeDate);
    setContentPreviewOpen(true);
  };

  const handleShowPreviewForGroup = async (group: { fee_date: string; fees: StudentFee[] }) => {
    if (!student) return;
    setPreviewingGroupDate(group.fee_date);
    const arrears = await fetchArrears(student.cc, group.fee_date);
    setContentPreviewFees(group.fees);
    setContentPreviewArrears(arrears);
    setContentPreviewFeeDate(group.fee_date);
    setContentPreviewOpen(true);
    setPreviewingGroupDate(null);
  };

  const downloadPdf = async (pdfUrl: string, filename: string) => {
    try {
      const res = await fetch(pdfUrl);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(pdfUrl, '_blank');
    }
  };

  const singleFeeDate = dateFrom || issueDate;
  const canCreate = access.can("create");
  const openPdf = (url: string, feeDate: string, voucherId: number) => {
    setPreviewPdfUrl(url);
    setPreviewFilename(pdfName(feeDate, voucherId));
    setPreviewModalOpen(true);
  };
  const pdfName = (feeDate: string, voucherId: number) =>
    buildVoucherFilename({ grNumber: student?.gr_number, cc: student?.cc, feeDate, voucherId });
  const spinner = <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;

  const payImmediateNote = payImmediate && (
    <PayImmediateDatesNote
      defaultDate={payImmediate.due}
      custom={payImmediateCustom}
      disabled={currentStep !== 2}
      subject={
        payImmediate.all
          ? "this voucher"
          : `the PAY IMMEDIATELY voucher (fee date ${payImmediate.feeDates.join(", ")})`
      }
      onCustomChange={setPayImmediateCustom}
    />
  );

  const previewTotal =
    (contentPreviewArrears?.rows ?? []).reduce((s, r) => s + Number(r.outstanding), 0) +
    contentPreviewFees.reduce((s, f) => s + (f.status === "WAIVED" ? 0 : f.is_discount ? -Number(f.amount) : Number(f.amount)), 0);

  return (
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Fee Challan Generator"
        subtitle="Issue and manage student fee vouchers with custom validity."
        actions={
          <>
            <Button onClick={handleRefresh} disabled={isRefreshing} title={isRefreshing ? "Refreshing…" : "Reload bank accounts and this student's fees"}>
              <RefreshCw className={cx("h-4 w-4", isRefreshing && "animate-spin")} aria-hidden /> Refresh
            </Button>
            <Link href="/bulk-voucher" className={buttonCls("secondary")}>
              <Layers className="h-4 w-4" aria-hidden /> Bulk voucher generation
            </Link>
          </>
        }
      />

      <div className="max-w-[1200px] space-y-4">
        {/* ── Step 1: who. Once picked, the student frames the rest of the page. ── */}
        {currentStep === 1 || !student ? (
          <Panel>
            <StepHead n={1} title="Select student" note="Search student profile to begin" />
            <div className="grid gap-5 border-t border-line p-4 sm:p-5 md:grid-cols-2">
              <div className="relative" ref={searchDropdownRef}>
                <FieldLabel htmlFor="fc-find">Find student</FieldLabel>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
                  <input
                    id="fc-find"
                    type="text"
                    autoComplete="off"
                    placeholder={STUDENT_SEARCH_PLACEHOLDER}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={cx(searchCls, "border-transparent bg-fill text-ink hover:bg-fill-2")}
                  />
                  {isSearching && <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-brand" aria-label="Loading the student" />}
                </div>
                {showSearchDropdown && (searchResults.length > 0 || searchedFor === searchQuery.trim()) && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[400px] overflow-y-auto rounded-xl border border-line bg-canvas shadow-float">
                    {searchResults.map((res) => (
                      <button
                        key={res.cc}
                        type="button"
                        onClick={() => handleSelectStudent(res)}
                        className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left transition-colors duration-100 last:border-0 hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none"
                      >
                        <Avatar name={res.full_name || "?"} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold text-ink">{res.full_name}</span>
                          <span className="block text-[12px] tabular-nums text-ink-3">
                            C.C. # {res.cc} · G.R. # {res.gr_number}
                          </span>
                          <StudentMatchReason matchedOn={res.matched_on} className="mt-0.5" />
                        </span>
                      </button>
                    ))}
                    {searchResults.length === 0 && (
                      <p className="px-4 py-3 text-[13px] text-ink-3">No student matches “{searchQuery.trim()}”.</p>
                    )}
                  </div>
                )}
              </div>
              {student && (
                <div className="flex min-w-0 items-center gap-3 md:border-l md:border-line md:pl-5">
                  <Avatar name={student.student_full_name} src={student.photograph_url} size={44} />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-ink">{student.student_full_name}</p>
                    <p className="text-[13px] tabular-nums text-ink-2">
                      {student.campus} · C.C. # {student.cc} · G.R. # {student.gr_number}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        ) : (
          <Panel className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={student.student_full_name} src={student.photograph_url} size={64} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                  <Check className="h-3.5 w-3.5 text-ok" strokeWidth={2.5} aria-hidden /> Select student · Completed
                </p>
                <h2 className="break-words text-[17px] font-semibold leading-6 text-ink">{student.student_full_name}</h2>
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
              <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-3">
                {[
                  ["Campus", student.campus],
                  ["C.C. #", student.cc],
                  ["G.R. #", student.gr_number],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[12px] text-ink-3">{label}</dt>
                    <dd className="break-words text-[13px] font-semibold tabular-nums text-ink">{value || "—"}</dd>
                  </div>
                ))}
              </dl>
              <Button onClick={() => setCurrentStep(1)}>Change student</Button>
            </div>
          </Panel>
        )}

        {/* ── Step 2: the voucher's settings ─────────────────────────── */}
        {(currentStep >= 2 || student) && (
          <Panel>
            <StepHead n={2} title="Define parameters" note="Configure voucher constraints and banking" done={currentStep > 2}>
              {currentStep !== 2 && (
                <Button size="sm" onClick={() => setCurrentStep(2)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit parameters
                </Button>
              )}
            </StepHead>

            {currentStep === 2 ? (
              <>
                {/* Bank / dates / late fee / waiver / notification / hold live
                    in the SHARED VoucherSettingsPanel below, the same form the
                    voucher-split modals render. Fee date range stays here
                    because it selects WHICH fees to bill, not a voucher setting. */}
                <div className="space-y-5 border-t border-line p-4 sm:p-5">
                  <fieldset>
                    <legend className="mb-2 text-[13px] font-semibold text-ink">Fee date range</legend>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-full sm:w-44">
                        <Field label="Start date" htmlFor="fc-from">
                          <input id="fc-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                        </Field>
                      </div>
                      <div className="w-full sm:w-44">
                        <Field label="End date" htmlFor="fc-to">
                          <input id="fc-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                        </Field>
                      </div>
                      <Button onClick={handleApplyDateFilter}>Apply</Button>
                    </div>
                  </fieldset>

                  {/* SHARED with the voucher-split modals: see the banner in
                      VoucherSettingsPanel.tsx. Do not re-inline these controls
                      here; extend the shared component instead. */}
                  <div className="border-t border-line pt-5">
                    <VoucherSettingsPanel
                      value={panelSettings}
                      onChange={handlePanelChange}
                      banks={banks}
                      variant="full"
                      showReprintFee={false}
                      lockDates={!!payImmediate?.all && !payImmediateCustom}
                      datesNote={payImmediateNote}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 rounded-b-xl border-t border-line bg-sunken px-4 py-3 sm:px-5">
                  <Button variant="ghost" onClick={() => setCurrentStep(1)}>
                    <ChevronLeft className="h-4 w-4" aria-hidden /> Change student
                  </Button>
                  <Button
                    variant="cta"
                    onClick={() => {
                      if (!selectedBank) return toast.error("Select bank");
                      if (dateError) return toast.error(dateError);
                      setCurrentStep(3);
                    }}
                  >
                    Preview & generate <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-4 border-t border-line p-4 sm:p-5">
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3 lg:grid-cols-6">
                  <div className="col-span-2 min-w-0 md:col-span-3">
                    <Fact label="Collection bank">
                      {selectedBank ? `${selectedBank.bank_name}, ${selectedBank.account_title} (${selectedBank.account_number})` : "Not set"}
                    </Fact>
                  </div>
                  <Fact label="Issue">{fmtDay(issueDate)}</Fact>
                  <Fact label="Due">{fmtDay(dueDate)}</Fact>
                  <Fact label="Valid till">{fmtDay(validityDate)}</Fact>
                  <Fact label="Fee date range">
                    {dateFrom || dateTo ? `${dateFrom ? fmtDay(dateFrom) : "Any"} to ${dateTo ? fmtDay(dateTo) : "any"}` : "Not set"}
                  </Fact>
                  <Fact label="Due-date late fee">{applyLateFee ? pkr(lateFeeAmount) : "None"}</Fact>
                  <Fact label="Arrear surcharge">{waiveSurcharge ? "Waive" : "Charge"}</Fact>
                  <Fact label="Parent notification">{sendNotification ? "Notify now" : "Don't notify"}</Fact>
                  <Fact label="Hold for release">{holdForRelease ? "Hold" : "Release now"}</Fact>
                  <Fact label="Marked as REVISED">{markRevised ? "Yes" : "No"}</Fact>
                </dl>
                {payImmediateNote}
              </div>
            )}
          </Panel>
        )}

        {/* ── Step 3: one row per voucher ────────────────────────────── */}
        {currentStep === 3 && (
          <Panel>
            <StepHead n={3} title="Review & generate" note="Final verification and voucher generation">
              {holdForRelease ? (
                <StatusPill tone="highlight" icon={Lock}>
                  Held, pending release
                </StatusPill>
              ) : (
                <Button
                  variant={sendNotification ? "ink" : "secondary"}
                  aria-pressed={sendNotification}
                  onClick={() => setSendNotification(!sendNotification)}
                  title={
                    sendNotification
                      ? "Parents will be notified in the app the moment each voucher is generated"
                      : "No notification at generation. Due, overdue and expiry reminders are still sent on schedule."
                  }
                >
                  <Bell className="h-4 w-4" aria-hidden /> {sendNotification ? "Notify parents: On" : "Notify parents: Off"}
                </Button>
              )}
              <Button onClick={() => setCurrentStep(2)}>
                <ChevronLeft className="h-4 w-4" aria-hidden /> Back to parameters
              </Button>
            </StepHead>

            {isFetchingFees ? (
              <div className="border-t border-line" role="status">
                <p className="px-4 pt-4 text-[13px] text-ink-3 sm:px-5">Loading the student&apos;s fees…</p>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5" aria-hidden>
                    <span className="h-5 w-40 rounded-md bg-fill" />
                    <span className="h-9 w-32 rounded-full bg-fill" />
                  </div>
                ))}
              </div>
            ) : feeGroupsByDate.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sunken px-4 py-3 sm:px-5">
                  <p className="text-[13px] text-ink-2">
                    <span className="font-semibold text-ink">
                      {feeGroupsByDate.length} voucher group{feeGroupsByDate.length === 1 ? "" : "s"} found.
                    </span>{" "}
                    Each fee date becomes a separate voucher.
                  </p>
                  {canCreate && (
                    <Button variant="cta" onClick={handleGenerateAllGroups} disabled={isGeneratingAll} title={isGeneratingAll ? "Generating the vouchers…" : undefined}>
                      {isGeneratingAll ? spinner : <Printer className="h-4 w-4" aria-hidden />} Generate all
                    </Button>
                  )}
                </div>
                <ul className="divide-y divide-line border-t border-line">
                  {feeGroupsByDate.map((g) => {
                    const genStatus = computeVoucherGenStatus(g.fees);
                    const generated = generatedGroupDates.has(g.fee_date);
                    const generating = generatingGroupDate === g.fee_date;
                    const previewing = previewingGroupDate === g.fee_date;
                    const blocked = generated && genStatus.anyPartiallyPaid;
                    const pdfUrl = savedGroupVoucherPdfUrls[g.fee_date];
                    const voucherId = savedGroupVoucherIds[g.fee_date];
                    return (
                      <li key={g.fee_date} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5 sm:px-5">
                        <div className="min-w-0 grow basis-60">
                          <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-semibold tabular-nums text-ink">
                            Fee date: {fmtDay(g.fee_date)}
                            <span className="font-normal">
                              <VoucherGenBadge status={genStatus} />
                            </span>
                          </h3>
                          <p className="text-[12px] text-ink-3">
                            {g.fees.length} fee{g.fees.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        <ReprintFee
                          id={`fc-reprint-${g.fee_date}`}
                          apply={!!groupReprintFee[g.fee_date]?.apply}
                          amount={groupReprintFee[g.fee_date]?.amount ?? 100}
                          onApply={(checked) =>
                            setGroupReprintFee((prev) => ({
                              ...prev,
                              [g.fee_date]: { apply: checked, amount: prev[g.fee_date]?.amount || 100 },
                            }))
                          }
                          onAmount={(amount) =>
                            setGroupReprintFee((prev) => ({
                              ...prev,
                              [g.fee_date]: { apply: true, amount },
                            }))
                          }
                        />
                        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                          <Button onClick={() => handleShowPreviewForGroup(g)} disabled={previewing} title={previewing ? "Loading the preview…" : undefined}>
                            {previewing ? spinner : <FileSearch className="h-4 w-4" aria-hidden />} Preview
                          </Button>
                          {canCreate && (
                            <Button
                              variant={generated ? "secondary" : "primary"}
                              onClick={() => handleSaveVoucherForGroup(g, true)}
                              disabled={generating || blocked}
                              title={blocked ? "Cannot regenerate: this voucher has partial payments" : generating ? "Generating the voucher…" : undefined}
                            >
                              {generating ? spinner : <Printer className="h-4 w-4" aria-hidden />} {generated ? "Regenerate" : "Generate"}
                            </Button>
                          )}
                          {generated && pdfUrl && (
                            <>
                              <Button onClick={() => openPdf(pdfUrl, g.fee_date, voucherId)}>
                                <FileText className="h-4 w-4" aria-hidden /> View PDF
                              </Button>
                              <Button onClick={() => downloadPdf(pdfUrl, pdfName(g.fee_date, voucherId))}>
                                <Download className="h-4 w-4" aria-hidden /> Download
                              </Button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : studentFees.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <VoucherGenBadge status={computeVoucherGenStatus(studentFees)} />
                  <ReprintFee
                    id="fc-reprint"
                    apply={applyReprintFee}
                    amount={reprintFeeAmount}
                    onApply={(checked) => {
                      setApplyReprintFee(checked);
                      if (checked && !reprintFeeAmount) setReprintFeeAmount(100);
                    }}
                    onAmount={setReprintFeeAmount}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => handleShowPreview(studentFees, singleFeeDate)} disabled={isFetchingArrears} title={isFetchingArrears ? "Checking arrears…" : undefined}>
                    {isFetchingArrears ? spinner : <FileSearch className="h-4 w-4" aria-hidden />} Preview
                  </Button>
                  {canCreate && (
                    <Button variant="cta" onClick={handleSaveVoucher} disabled={isSavingVoucher} title={isSavingVoucher ? "Generating the voucher…" : undefined}>
                      {isSavingVoucher ? spinner : <Printer className="h-4 w-4" aria-hidden />} Generate
                    </Button>
                  )}
                  {voucherSaved && savedVoucherPdfUrl && (
                    <>
                      <Button onClick={() => openPdf(savedVoucherPdfUrl, singleFeeDate, savedVoucherId!)}>
                        <FileText className="h-4 w-4" aria-hidden /> View PDF
                      </Button>
                      <Button onClick={() => downloadPdf(savedVoucherPdfUrl, pdfName(singleFeeDate, savedVoucherId!))}>
                        <Download className="h-4 w-4" aria-hidden /> Download
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="border-t border-line">
                <EmptyState icon={AlertCircle} title="No fees identified in range" />
              </div>
            )}
          </Panel>
        )}
      </div>

      {/* What the voucher will hold (soft run: no PDF generated) */}
      {contentPreviewOpen && (
        <Modal icon={FileSearch} title="Voucher preview" subtitle="Not yet issued. Review before generating." onClose={() => setContentPreviewOpen(false)}>
          <div className="border-b border-line pb-3">
            <p className="text-[14px] font-semibold text-ink">{student?.student_full_name}</p>
            <p className="text-[13px] tabular-nums text-ink-2">
              G.R. # {student?.gr_number} · Fee date {fmtDay(contentPreviewFeeDate)} · Year {academicYear}
            </p>
          </div>

          {(contentPreviewArrears?.rows ?? []).length > 0 && (
            <section className="border-b border-line py-3">
              <h3 className="mb-1 text-[12px] font-medium text-warn">Arrears</h3>
              {contentPreviewArrears!.rows.map((r, i) => {
                const isPartial = Number(r.amount_paid) > 0;
                const d = new Date(r.fee_date);
                const monthLabel = d.toLocaleString("en", { month: "short" }).toUpperCase() + " " + String(d.getFullYear()).slice(-2);
                return (
                  <PreviewLine
                    key={i}
                    label={
                      <>
                        {isPartial ? "BALANCE — " : ""}
                        {r.fee_type} ({monthLabel})
                      </>
                    }
                    amount={pkr(Number(r.outstanding))}
                  />
                );
              })}
            </section>
          )}

          {contentPreviewFees.length > 0 && (
            <section className="border-b border-line py-3">
              <h3 className="mb-1 text-[12px] font-medium text-ink-3">Current fees</h3>
              {contentPreviewFees.map((f) => {
                const installLabel =
                  f.installment_sequence && f.installment_total
                    ? ` (${f.installment_sequence} of ${f.installment_total})`
                    : f.installment_sequence && f.student_fee_installments
                      ? ` (${f.installment_sequence} of ${f.student_fee_installments.installment_count})`
                      : "";
                const name = `${f.fee_types?.description || "Fee"}${installLabel}`;
                if (f.is_discount)
                  return <PreviewLine key={f.id} label={f.discount_presets?.title || "Discount"} amount={<span className="text-ok">- {pkr(Number(f.amount))}</span>} />;
                // Permanent write-off: shown for the record, contributes 0 to the total.
                if (f.status === "WAIVED")
                  return <PreviewLine key={f.id} tone="ok" label={`${name} · Waived`} amount={<span className="line-through">{pkr(Number(f.amount))}</span>} />;
                const discount = Math.max(0, Number(f.amount_before_discount || 0) - Number(f.amount || 0));
                return (
                  <PreviewLine
                    key={f.id}
                    label={
                      <>
                        {name}
                        {DEV_SHOW_DISCOUNTS && discount > 0 && <span className="ml-2 text-ok">(-{discount.toLocaleString()} disc)</span>}
                      </>
                    }
                    amount={pkr(Number(f.amount))}
                  />
                );
              })}
            </section>
          )}

          <div className="flex items-baseline justify-between gap-4 py-3">
            <span className="text-[13px] font-semibold text-ink">Estimated total</span>
            <span className="text-[18px] font-bold tabular-nums text-ink">{pkr(previewTotal)}</span>
          </div>

          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 rounded-lg bg-sunken px-3 py-2.5 text-[13px] tabular-nums text-ink-2">
            <div>
              <p className="font-medium text-ink">{selectedBank?.bank_name}</p>
              <p>{selectedBank?.account_number}</p>
            </div>
            <div className="sm:text-right">
              <p>Issued: {fmtDay(issueDate)}</p>
              <p>Due: {fmtDay(dueDate)}</p>
            </div>
          </div>
        </Modal>
      )}

      {/* The generated PDF */}
      {previewModalOpen && previewPdfUrl && (
        <Modal
          icon={FileText}
          title="Voucher preview"
          width={896}
          onClose={() => setPreviewModalOpen(false)}
          footer={
            <Button variant="primary" onClick={() => downloadPdf(previewPdfUrl, previewFilename)}>
              <Download className="h-4 w-4" aria-hidden /> Download
            </Button>
          }
        >
          <iframe src={previewPdfUrl} className="h-[68vh] w-full rounded-lg border border-line bg-fill" title="Voucher preview" />
        </Modal>
      )}
      {noticeDialog}
    </div>
  );
}
