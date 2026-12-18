"use client";

import { useState, useEffect, useRef } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  ChevronLeft,
  Download,
  FileSearch,
  FileText,
  Layers,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Search,
  UserSearch,
} from "lucide-react";
import Link from "next/link";

import {
  Avatar,
  Block,
  Button,
  EmptyState,
  FieldLabel,
  Modal,
  PageHeader,
  Panel,
  StatCard,
  Status,
  Switch,
  Tag,
  buttonCls,
  cx,
  inputCls,
  searchCls,
} from "@/components/ui";
import api from "@/lib/api";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { buildVoucherFilename } from "@/lib/voucher-filename";
import toast from "react-hot-toast";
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
import { Stepper, type StepNo } from "./_components/Stepper";
import { VoucherCard, type FeeLine } from "./_components/VoucherCard";
import { fmtDate, fmtDay, monthOf, rs, shortMonthOf } from "./_components/format";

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

/** The voucher already covering these fees, if any. */
function existingVoucherId(fees: StudentFee[]): number | null {
  for (const fee of fees) {
    const id = fee.voucher_heads?.[0]?.vouchers?.id;
    if (id) return id;
  }
  return null;
}

/** Net amount a fee adds to the voucher: discounts subtract, write-offs add nothing. */
const feeNet = (f: StudentFee) =>
  f.status === "WAIVED" ? 0 : f.is_discount ? -Number(f.amount) : Number(f.amount);

const installLabelOf = (f: StudentFee) =>
  f.installment_sequence && f.installment_total
    ? ` (${f.installment_sequence} of ${f.installment_total})`
    : f.installment_sequence && f.student_fee_installments
      ? ` (${f.installment_sequence} of ${f.student_fee_installments.installment_count})`
      : "";

const feeLinesOf = (fees: StudentFee[]): FeeLine[] =>
  fees.map((f) =>
    f.is_discount
      ? { key: f.id, label: f.discount_presets?.title || "Discount", amount: Number(f.amount), kind: "discount" }
      : {
          key: f.id,
          label: `${f.fee_types?.description || "Fee"}${installLabelOf(f)}`,
          amount: Number(f.amount),
          kind: f.status === "WAIVED" ? "waived" : "fee",
        },
  );

/** Where a voucher stands: a dot and a word, plus "Held" while parents can't see it. */
function VoucherGenStatusView({
  status,
  issuedNow,
  voucherId,
}: {
  status: VoucherGenStatus;
  /** Issued from this screen in this visit. */
  issuedNow: boolean;
  voucherId: number | null;
}) {
  const vch = voucherId ? `VCH-${voucherId}` : null;
  return (
    <>
      {status.allWaived ? (
        <Status tone="ok" title="Every fee here is a permanent write-off">Waived</Status>
      ) : status.anyPaid ? (
        <Status tone="ok" title={vch ?? undefined}>Already paid</Status>
      ) : status.anyPartiallyPaid ? (
        <Status tone="warn" title={vch ?? undefined}>Partially paid</Status>
      ) : issuedNow ? (
        <Status tone="ok">{vch ? `${vch} issued` : "Issued"}</Status>
      ) : status.anyGenerated ? (
        <Status tone="info" title="A voucher already covers these fees">{vch ?? "Already issued"}</Status>
      ) : (
        <Status tone="muted">Not issued</Status>
      )}
      {status.anyUnreleased && (
        <Status tone="warn" title="Held: not yet released to parents (invisible and silent until an admin releases it)">
          Held
        </Status>
      )}
    </>
  );
}

export default function FeeChallanGenerator() {
  const access = useSingleVoucherAccess();
  // --- Form States ---
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SimpleStudentSearchResult[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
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

  // Search effect (server-side search-simple, debounced). `searchedFor` keeps
  // the query the shown results belong to, so the dropdown can tell "still
  // typing" from "nothing found" from "search failed".
  const [searchedFor, setSearchedFor] = useState<{ q: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowSearchDropdown(false);
      setSearchedFor(null);
      return;
    }

    const q = searchQuery.trim();
    const timer = setTimeout(async () => {
      try {
        setSearchResults(await studentsService.searchSimple({ q }));
        setSearchedFor({ q, failed: false });
        setShowSearchDropdown(true);
      } catch (err) {
        console.error("Search failed:", err);
        setSearchResults([]);
        setSearchedFor({ q, failed: true });
        setShowSearchDropdown(true);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);
  const searchPending = !!searchQuery.trim() && searchedFor?.q !== searchQuery.trim();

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
        toast.success(`${foundStudent.student_full_name} selected.`);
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

  const handleSaveVoucher = async () => {
    if (!access.can("create"))
      return toast.error("You do not have permission to issue a voucher.");
    if (!student || !selectedBank)
      return toast.error("Select student and bank.");
    if (!student.class_id)
      return toast.error(
        "This student has no class assigned and no graduated-class record, so a voucher cannot be generated.",
      );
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

      toast.success("Voucher generated.");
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
  }, includeReprintFee = false) => {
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
    setIsGeneratingAll(true);
    for (const g of feeGroupsByDate)
      if (!generatedGroupDates.has(g.fee_date))
        await handleSaveVoucherForGroup(g);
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

  // ── Derived for the layout ────────────────────────────────────────────────
  const step = currentStep as StepNo;
  const hasGroups = feeGroupsByDate.length > 0;
  const voucherCount = hasGroups ? feeGroupsByDate.length : studentFees.length > 0 ? 1 : 0;
  const toBill = hasGroups
    ? feeGroupsByDate.reduce((a, g) => a + g.fees.reduce((b, f) => b + feeNet(f), 0), 0)
    : studentFees.reduce((a, f) => a + feeNet(f), 0);
  const issuedCount = hasGroups
    ? feeGroupsByDate.filter((g) => generatedGroupDates.has(g.fee_date)).length
    : voucherSaved
      ? 1
      : 0;
  const pendingCount = feeGroupsByDate.filter((g) => !generatedGroupDates.has(g.fee_date)).length;
  // What the arrears lines will add, surcharge rows included (worked out on
  // the review step, or by the last preview / issue, for that fee date).
  const arrearsTotal = arrearsData ? arrearsData.rows.reduce((a, r) => a + Number(r.outstanding), 0) : null;
  const singleFeeDate = dateFrom || issueDate;
  const studentLine = student
    ? [
        student.classes?.description
          ? [student.classes.description, student.sections?.description].filter(Boolean).join(" · ")
          : student.grade_and_section,
        student.campus,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  // Review needs a bank: the same check the old "Preview & Generate" made.
  const goToStep = (n: StepNo) => {
    if (n === 3 && !selectedBank) {
      toast.error("Pick a collection bank first.");
      return;
    }
    setCurrentStep(n);
  };

  const spin = <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />;

  const loadingCards = (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
      <span className="sr-only">Loading fees</span>
      {[0, 1].map((i) => (
        <Panel key={i} className="p-5">
          <div className="h-5 w-32 rounded-md bg-fill" />
          <div className="mt-2 h-3 w-44 rounded-md bg-fill" />
          <div className="mt-5 h-8 w-36 rounded-md bg-fill" />
          <div className="mt-5 space-y-2">
            {[0, 1, 2].map((j) => (
              <div key={j} className="h-4 rounded-md bg-fill" />
            ))}
          </div>
        </Panel>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 pb-16">
      <PageHeader
        title="Single Voucher Issuance"
        subtitle="Pick a student, set the voucher once, and issue one voucher per fee date."
        actions={
          <>
            <Button onClick={handleRefresh} disabled={isRefreshing} title={isRefreshing ? "Refreshing…" : "Reload bank accounts and this student's fees"}>
              <RefreshCw className={cx("h-4 w-4", isRefreshing && "animate-spin")} aria-hidden /> Refresh
            </Button>
            <Link href="/bulk-voucher" className={buttonCls("secondary")}>
              <Layers className="h-4 w-4" aria-hidden /> Bulk issuance
            </Link>
          </>
        }
      />

      <Stepper step={step} reachable={(n) => n === 1 || !!student} onGo={goToStep} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          {/* ── Step 1: who ─────────────────────────────────────────────── */}
          {step === 1 && (
            <Block icon={UserSearch} title="Who is this voucher for?">
              <div className="relative" ref={searchDropdownRef}>
                <FieldLabel htmlFor="fc-find">Find student</FieldLabel>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
                  <input
                    id="fc-find"
                    type="search"
                    autoComplete="off"
                    placeholder={STUDENT_SEARCH_PLACEHOLDER}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => {
                      if (searchQuery.trim() && searchedFor) setShowSearchDropdown(true);
                    }}
                    disabled={currentStep !== 1}
                    className={cx(searchCls, "border-transparent bg-fill text-ink hover:bg-fill-2")}
                  />
                  {(isSearching || searchPending) && (
                    <Loader2
                      className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-3"
                      aria-label={isSearching ? "Loading the student" : "Searching"}
                    />
                  )}
                </div>
                {showSearchDropdown && currentStep === 1 && !!searchQuery.trim() && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[400px] overflow-y-auto rounded-xl border border-line bg-canvas shadow-float">
                    {searchResults.length > 0 ? (
                      searchResults.map((res) => {
                        const where = [res.classes?.description, res.sections?.description, res.campuses?.campus_name].filter(Boolean).join(" · ");
                        return (
                          <button
                            key={res.cc}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectStudent(res);
                            }}
                            className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left transition-colors duration-100 last:border-0 hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none"
                          >
                            <Avatar name={res.full_name || "?"} size={36} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-semibold text-ink">{res.full_name}</span>
                              <span className="block truncate text-[12px] tabular-nums text-ink-3">
                                CC {res.cc} · GR {res.gr_number ?? "—"}
                                {where && ` · ${where}`}
                              </span>
                              <StudentMatchReason matchedOn={res.matched_on} className="mt-0.5" />
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="px-4 py-3 text-[13px] text-ink-3">
                        {searchPending
                          ? "Searching…"
                          : searchedFor?.failed
                            ? "Search failed. Check the connection and try again."
                            : `No student matches “${searchQuery.trim()}”.`}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {student && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <p className="text-[13px] text-ink-2">
                    Picked <span className="font-semibold text-ink">{student.student_full_name}</span>
                  </p>
                  <Button variant="cta" onClick={() => goToStep(2)}>
                    Continue <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              )}
            </Block>
          )}

          {/* ── Step 2: the voucher ─────────────────────────────────────── */}
          {step === 2 && student && (
            <>
              <Block
                icon={Calendar}
                title="Which fees"
                aside={
                  !isFetchingFees && voucherCount > 0 ? (
                    <span className="text-[12px] text-ink-3">
                      {hasGroups
                        ? `${feeGroupsByDate.length} fee date${feeGroupsByDate.length === 1 ? "" : "s"} · one voucher each`
                        : `${studentFees.length} fee${studentFees.length === 1 ? "" : "s"} · one voucher`}
                    </span>
                  ) : undefined
                }
              >
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-full sm:w-44">
                    <FieldLabel htmlFor="fc-from">Fee dates from</FieldLabel>
                    <input id="fc-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                  </div>
                  <ArrowRight className="mb-2.5 hidden h-4 w-4 text-ink-3 sm:block" aria-hidden />
                  <div className="w-full sm:w-44">
                    <FieldLabel htmlFor="fc-to">To</FieldLabel>
                    <input id="fc-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                  </div>
                  <Button onClick={handleApplyDateFilter}>Apply dates</Button>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {isFetchingFees ? (
                    <>
                      <span className="sr-only">Loading fees</span>
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="h-8 w-36 rounded-full bg-fill" aria-hidden />
                      ))}
                    </>
                  ) : hasGroups ? (
                    feeGroupsByDate.map((g) => (
                      <span
                        key={g.fee_date}
                        title={`Fee date ${fmtDate(g.fee_date)}`}
                        className="inline-flex h-8 items-center gap-2 rounded-full bg-fill px-3.5 text-[13px] text-ink"
                      >
                        <span className="font-semibold">{shortMonthOf(g.fee_date)}</span>
                        <span className="tabular-nums text-ink-2">{rs(g.fees.reduce((a, f) => a + feeNet(f), 0))}</span>
                      </span>
                    ))
                  ) : studentFees.length > 0 ? (
                    <span className="inline-flex h-8 items-center gap-2 rounded-full bg-fill px-3.5 text-[13px] text-ink">
                      <span className="font-semibold">
                        {month} {academicYear}
                      </span>
                      <span className="tabular-nums text-ink-2">{rs(toBill)}</span>
                    </span>
                  ) : (
                    <span className="text-[13px] text-ink-3">No fees in these dates.</span>
                  )}
                </div>
              </Block>

              {/* SHARED with the voucher-split modals — see the banner in
                  VoucherSettingsPanel.tsx. Do not re-inline these controls
                  here; extend the shared component instead. Fee dates stay
                  above because they pick WHICH fees to bill, not a setting. */}
              <VoucherSettingsPanel
                value={panelSettings}
                onChange={handlePanelChange}
                banks={banks}
                variant="full"
                showReprintFee={false}
                disabled={currentStep !== 2}
                lockDates={!!payImmediate?.all && !payImmediateCustom}
                datesNote={
                  payImmediate && (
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
                  )
                }
              />

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="ghost" onClick={() => setCurrentStep(1)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden /> Change student
                </Button>
                <Button variant="cta" onClick={() => goToStep(3)}>
                  {voucherCount > 0 ? `Review ${voucherCount} voucher${voucherCount === 1 ? "" : "s"}` : "Review and issue"}
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </>
          )}

          {/* ── Step 3: one card per fee date ───────────────────────────── */}
          {step === 3 && student && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="ghost" onClick={() => setCurrentStep(2)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden /> Back to settings
                </Button>
                {hasGroups && !isFetchingFees && access.can("create") && (
                  <Button
                    variant="cta"
                    onClick={handleGenerateAllGroups}
                    disabled={isGeneratingAll || pendingCount === 0}
                    title={!isGeneratingAll && pendingCount === 0 ? "Every fee date here was issued in this visit" : undefined}
                  >
                    {isGeneratingAll ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Printer className="h-4 w-4" aria-hidden />}
                    {isGeneratingAll ? "Issuing…" : `Issue all ${pendingCount}`}
                  </Button>
                )}
              </div>

              {isFetchingFees ? (
                loadingCards
              ) : hasGroups ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {feeGroupsByDate.map((g) => {
                    const genStatus = computeVoucherGenStatus(g.fees);
                    const issuedNow = generatedGroupDates.has(g.fee_date);
                    const pdfUrl = savedGroupVoucherPdfUrls[g.fee_date];
                    const fileName = () =>
                      buildVoucherFilename({ grNumber: student?.gr_number, cc: student?.cc, feeDate: g.fee_date, voucherId: savedGroupVoucherIds[g.fee_date] });
                    const generating = generatingGroupDate === g.fee_date;
                    const blocked = issuedNow && genStatus.anyPartiallyPaid;
                    return (
                      <VoucherCard
                        key={g.fee_date}
                        title={monthOf(g.fee_date)}
                        sub={`Fee date ${fmtDate(g.fee_date)} · ${g.fees.length} fee${g.fees.length === 1 ? "" : "s"}`}
                        status={
                          <VoucherGenStatusView
                            status={genStatus}
                            issuedNow={issuedNow}
                            voucherId={savedGroupVoucherIds[g.fee_date] ?? existingVoucherId(g.fees)}
                          />
                        }
                        total={g.fees.reduce((a, f) => a + feeNet(f), 0)}
                        lines={feeLinesOf(g.fees)}
                        reprint={{
                          apply: !!groupReprintFee[g.fee_date]?.apply,
                          amount: groupReprintFee[g.fee_date]?.amount ?? 100,
                          onApply: (checked) =>
                            setGroupReprintFee((prev) => ({
                              ...prev,
                              [g.fee_date]: { apply: checked, amount: prev[g.fee_date]?.amount || 100 },
                            })),
                          onAmount: (amount) =>
                            setGroupReprintFee((prev) => ({
                              ...prev,
                              [g.fee_date]: { apply: true, amount },
                            })),
                        }}
                        actions={
                          <>
                            <Button size="sm" onClick={() => handleShowPreviewForGroup(g)} disabled={previewingGroupDate === g.fee_date}>
                              {previewingGroupDate === g.fee_date ? spin : <FileSearch className="h-3.5 w-3.5" aria-hidden />} Preview
                            </Button>
                            {issuedNow && pdfUrl && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setPreviewPdfUrl(pdfUrl);
                                    setPreviewFilename(fileName());
                                    setPreviewModalOpen(true);
                                  }}
                                >
                                  <FileText className="h-3.5 w-3.5" aria-hidden /> PDF
                                </Button>
                                <Button size="sm" onClick={() => downloadPdf(pdfUrl, fileName())}>
                                  <Download className="h-3.5 w-3.5" aria-hidden /> Download
                                </Button>
                              </>
                            )}
                            {access.can("create") && (
                              <Button
                                size="sm"
                                variant={issuedNow ? "secondary" : "primary"}
                                className="ml-auto"
                                onClick={() => handleSaveVoucherForGroup(g, true)}
                                disabled={generating || blocked}
                                title={blocked ? "Can't reissue: this voucher has part payments" : undefined}
                              >
                                {generating ? spin : <Printer className="h-3.5 w-3.5" aria-hidden />} {issuedNow ? "Reissue" : "Issue"}
                              </Button>
                            )}
                          </>
                        }
                      />
                    );
                  })}
                </div>
              ) : studentFees.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <VoucherCard
                    title={`${month} ${academicYear}`}
                    sub={`Fee date ${fmtDate(singleFeeDate)} · ${studentFees.length} fee${studentFees.length === 1 ? "" : "s"}`}
                    status={
                      <VoucherGenStatusView
                        status={computeVoucherGenStatus(studentFees)}
                        issuedNow={voucherSaved}
                        voucherId={savedVoucherId ?? existingVoucherId(studentFees)}
                      />
                    }
                    total={toBill}
                    lines={feeLinesOf(studentFees)}
                    reprint={{
                      apply: applyReprintFee,
                      amount: reprintFeeAmount,
                      onApply: (checked) => {
                        setApplyReprintFee(checked);
                        if (checked && !reprintFeeAmount) setReprintFeeAmount(100);
                      },
                      onAmount: (amount) => setReprintFeeAmount(amount),
                    }}
                    actions={
                      <>
                        <Button size="sm" onClick={() => handleShowPreview(studentFees, singleFeeDate)} disabled={isFetchingArrears}>
                          {isFetchingArrears ? spin : <FileSearch className="h-3.5 w-3.5" aria-hidden />} Preview
                        </Button>
                        {voucherSaved && savedVoucherPdfUrl && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => {
                                setPreviewPdfUrl(savedVoucherPdfUrl);
                                setPreviewFilename(buildVoucherFilename({ grNumber: student?.gr_number, cc: student?.cc, feeDate: dateFrom || issueDate, voucherId: savedVoucherId! }));
                                setPreviewModalOpen(true);
                              }}
                            >
                              <FileText className="h-3.5 w-3.5" aria-hidden /> PDF
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                downloadPdf(savedVoucherPdfUrl!, buildVoucherFilename({ grNumber: student?.gr_number, cc: student?.cc, feeDate: dateFrom || issueDate, voucherId: savedVoucherId! }))
                              }
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden /> Download
                            </Button>
                          </>
                        )}
                        {access.can("create") && (
                          <Button size="sm" variant={voucherSaved ? "secondary" : "primary"} className="ml-auto" onClick={handleSaveVoucher} disabled={isSavingVoucher}>
                            {isSavingVoucher ? spin : <Printer className="h-3.5 w-3.5" aria-hidden />} {voucherSaved ? "Reissue" : "Issue"}
                          </Button>
                        )}
                      </>
                    }
                  />
                </div>
              ) : (
                <Panel>
                  <EmptyState
                    icon={AlertCircle}
                    title="No fees in these dates"
                    action={<Button onClick={() => setCurrentStep(2)}>Change the fee dates</Button>}
                  />
                </Panel>
              )}
            </>
          )}
        </div>

        {/* ── The student, and what this run will bill ─────────────────── */}
        <aside className="min-w-0 space-y-3 xl:sticky xl:top-4">
          {student ? (
            <>
              <Panel className="p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={student.student_full_name} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[17px] font-semibold text-ink">{student.student_full_name}</p>
                    <p className="truncate text-[13px] text-ink-2" title={studentLine}>
                      {studentLine}
                    </p>
                  </div>
                  {step !== 1 && (
                    <Button size="sm" variant="ghost" onClick={() => setCurrentStep(1)}>
                      Change
                    </Button>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Tag>CC {student.cc}</Tag>
                  <Tag>GR {student.gr_number}</Tag>
                  {student.father_name && <Tag title="Father">{student.father_name}</Tag>}
                </div>
                {!student.class_id && <p className="mt-3 text-[12px] text-bad">No class on record, so a voucher can&apos;t be issued.</p>}
              </Panel>
              {/* One column on phones so a figure like "Rs 123,456" isn't cut off;
                  four across while the aside sits under the steps at full width. */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2">
                <StatCard tone="peach" label="Vouchers" value={voucherCount} loading={isFetchingFees} sub={issuedCount ? `${issuedCount} issued` : "One per fee date"} />
                <StatCard tone="blue" label="To bill" value={rs(toBill)} loading={isFetchingFees} sub="Current fees" />
                <StatCard
                  label="Arrears"
                  value={arrearsTotal == null ? "—" : rs(arrearsTotal)}
                  valueTone={arrearsTotal != null && arrearsTotal > 0 ? "bad" : undefined}
                  loading={isFetchingArrears && arrearsTotal == null}
                  sub={
                    arrearsTotal == null
                      ? "Worked out at review"
                      : arrearsTotal > 0
                        ? arrearsData && arrearsData.total_surcharge > 0
                          ? waiveSurcharge
                            ? "Surcharge waived"
                            : "Incl. surcharge"
                          : `Before ${fmtDay(arrearsFetchedForDate)}`
                        : "Nothing owed"
                  }
                />
                <StatCard label="Due" value={fmtDay(dueDate)} sub={applyLateFee ? `Then ${rs(lateFeeAmount || 0)} late fee` : "No late fee"} />
              </div>
              {step === 3 && (
                <Panel className="divide-y divide-line">
                  <p className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-ink-2">
                    <Building2 className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                    <span className="truncate">{selectedBank ? `${selectedBank.bank_name}, ${selectedBank.account_number}` : "No bank picked"}</span>
                  </p>
                  <p className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] tabular-nums text-ink-2">
                    <Calendar className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                    Issued {fmtDay(issueDate)} · valid till {fmtDay(validityDate)}
                  </p>
                  {holdForRelease ? (
                    <p
                      className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-ink-2"
                      title="Held: invisible and silent until an admin releases it from Pending Release"
                    >
                      <Lock className="h-4 w-4 shrink-0 text-ink-3" aria-hidden /> Held until released
                    </p>
                  ) : (
                    <div className="flex items-center justify-between gap-3 px-4 py-2 text-[13px] text-ink-2">
                      <span className="flex items-center gap-2.5">
                        <Bell className="h-4 w-4 shrink-0 text-ink-3" aria-hidden /> Notify parents
                      </span>
                      <span
                        title={
                          sendNotification
                            ? "Parents will be notified in the app the moment each voucher is generated"
                            : "No notification at generation. Due, overdue and expiry reminders are still sent on schedule."
                        }
                      >
                        <Switch label="Notify parents" checked={sendNotification} onChange={setSendNotification} />
                      </span>
                    </div>
                  )}
                  {markRevised && (
                    <p className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-ink-2">
                      <FileText className="h-4 w-4 shrink-0 text-ink-3" aria-hidden /> Stamped REVISED
                    </p>
                  )}
                </Panel>
              )}
            </>
          ) : (
            <Panel className="px-5 py-8 text-center text-[13px] text-ink-3">No student picked yet.</Panel>
          )}
        </aside>
      </div>

      {/* Content preview (soft run: no voucher, no PDF) */}
      {contentPreviewOpen && (
        <Modal
          title="Voucher preview"
          subtitle="Not issued yet. Check it before issuing."
          icon={FileSearch}
          onClose={() => setContentPreviewOpen(false)}
          width={600}
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] text-ink-2">
              <span>
                <span className="font-semibold text-ink">{selectedBank?.bank_name}</span> {selectedBank?.account_number}
              </span>
              <span className="tabular-nums">
                Issued {fmtDate(issueDate)} · due {fmtDate(dueDate)}
              </span>
            </div>
          }
        >
          <p className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-[12px] tabular-nums text-ink-3">
            <span className="font-semibold text-ink">{student?.student_full_name}</span>
            <span>GR {student?.gr_number}</span>
            <span>Fee date {fmtDate(contentPreviewFeeDate)}</span>
            <span>Year {academicYear}</span>
          </p>
          <div className="space-y-4">
            {(contentPreviewArrears?.rows ?? []).length > 0 && (
              <section>
                <h3 className="mb-1 text-[13px] font-semibold text-ink">Arrears</h3>
                <ul>
                  {contentPreviewArrears!.rows.map((r, i) => {
                    const isPartial = Number(r.amount_paid) > 0;
                    return (
                      <li key={i} className="flex items-center justify-between gap-4 border-b border-line py-1.5 text-[13px] last:border-0">
                        <span className="text-ink-2">
                          {isPartial ? "Balance: " : ""}
                          {r.fee_type} ({shortMonthOf(r.fee_date)})
                        </span>
                        <span className="shrink-0 tabular-nums text-ink">{rs(Number(r.outstanding))}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {contentPreviewFees.length > 0 && (
              <section>
                <h3 className="mb-1 text-[13px] font-semibold text-ink">Current fees</h3>
                <ul>
                  {contentPreviewFees.map((f) => {
                    const installLabel = installLabelOf(f);
                    const row = "flex items-center justify-between gap-4 border-b border-line py-1.5 text-[13px] last:border-0";
                    if (f.is_discount) {
                      return (
                        <li key={f.id} className={row}>
                          <span className="text-ink-2">{f.discount_presets?.title || "Discount"}</span>
                          <span className="shrink-0 tabular-nums text-ink">− {rs(Number(f.amount))}</span>
                        </li>
                      );
                    }
                    if (f.status === "WAIVED") {
                      // Permanent write-off: shown for the record, adds 0 to the total.
                      return (
                        <li key={f.id} className={row}>
                          <span className="flex items-center gap-2 text-ink-3">
                            {f.fee_types?.description || "Fee"}
                            {installLabel}
                            <Tag tone="ok">Waived</Tag>
                          </span>
                          <span className="shrink-0 tabular-nums text-ink-3 line-through">{rs(Number(f.amount))}</span>
                        </li>
                      );
                    }
                    const discount = Math.max(0, Number(f.amount_before_discount || 0) - Number(f.amount || 0));
                    return (
                      <li key={f.id} className={row}>
                        <span className="text-ink-2">
                          {f.fee_types?.description || "Fee"}
                          {installLabel}
                          {DEV_SHOW_DISCOUNTS && discount > 0 && <span className="ml-2 text-[12px] text-ink-3">(−{discount.toLocaleString()} disc)</span>}
                        </span>
                        <span className="shrink-0 tabular-nums text-ink">{rs(Number(f.amount))}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <div className="flex items-center justify-between rounded-lg bg-sunken px-3 py-2.5">
              <span className="text-[13px] font-medium text-ink">Estimated total</span>
              <span className="text-[17px] font-bold tabular-nums text-ink">
                {rs(
                  (contentPreviewArrears?.rows ?? []).reduce((s, r) => s + Number(r.outstanding), 0) +
                    contentPreviewFees.reduce((s, f) => s + (f.status === "WAIVED" ? 0 : f.is_discount ? -Number(f.amount) : Number(f.amount)), 0),
                )}
              </span>
            </div>
          </div>
        </Modal>
      )}

      {/* The issued voucher's PDF */}
      {previewModalOpen && previewPdfUrl && (
        <Modal
          title="Voucher PDF"
          subtitle={previewFilename}
          icon={FileText}
          onClose={() => setPreviewModalOpen(false)}
          width={960}
          footer={
            <>
              <Button onClick={() => setPreviewModalOpen(false)}>Close</Button>
              <Button variant="primary" onClick={() => downloadPdf(previewPdfUrl!, previewFilename)}>
                <Download className="h-4 w-4" aria-hidden /> Download
              </Button>
            </>
          }
        >
          <iframe src={previewPdfUrl} className="h-[68vh] w-full rounded-lg border border-line bg-sunken" title="Voucher PDF" />
        </Modal>
      )}
    </div>
  );
}
