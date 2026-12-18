"use client";

import { useState, useEffect, useRef, useCallback, KeyboardEvent, useMemo, Suspense, Fragment, type ReactNode } from "react";
import { Search, Loader2, AlertCircle, AlertTriangle, GraduationCap, ChevronDown, ChevronsUpDown, Layers, X, RefreshCw, Trash2, Plus, Minus, Settings2, Calendar, LayoutGrid, CreditCard, Pencil, ClipboardList, Repeat, Ban, Undo2, Lock, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import api from "@/lib/api";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { studentsService } from "@/lib/students.service";
import axios from "axios";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import { fetchClasses } from "@/store/slices/classesSlice";
import { fetchFeeTypes } from "@/store/slices/feeTypesSlice";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import { fetchSections } from "@/store/slices/sectionsSlice";
import toast from "react-hot-toast";
import InstallmentModal from "@/components/modals/InstallmentModal";
import { getCurrentAcademicYear, getAcademicYears, MONTHS, MONTH_TO_NUM, resolveClassIdFromGrade, calculateFeeSuggestions } from "@/lib/fee-utils";
import { BulkOperationsDrawer } from "./components/BulkOperationsDrawer";
import { FinanceAuditDrawer } from "./components/FinanceAuditDrawer";
import { TransferHeadsModal } from "./components/TransferHeadsModal";
import { useStudentFeesAccess } from "@/hooks/use-student-fees-access";
import { FeeBenefitsEditor } from "@/components/students/FeeBenefitsEditor";
import {
    benefitMissing,
    benefitsFromStudent,
    benefitsPayload,
    emptyBenefits,
    heldCategories,
    useStudentCategories,
    type BenefitsState,
} from "@/lib/student-benefits";
import { StudentFeesPrintButton } from "@/components/student-fees/StudentFeesPrintButton";
import { getSiblingDiscountForStudent, ordinal, SIBLING_TIER_LABELS, type SiblingDiscount } from "@/lib/sibling-discount.service";
import type { StudentFeesLine } from "@/components/student-fees/StudentFeesPDF";
import {
    Avatar,
    Banner,
    Button,
    EmptyState,
    FieldLabel,
    InkBand,
    InkChip,
    Modal,
    PageHeader,
    Panel,
    Select,
    StatCard,
    Status,
    StatusPill,
    cx,
    inputCls,
    type Tone,
} from "@/components/ui";

// ─── Types ───────────────────────────────────────────────────────────────────

interface FeeTypeInfo {
    id: number;
    description: string;
    freq: "MONTHLY" | "ONE_TIME" | null;
    breakup: any;
    priority_order?: number;
}

interface ClassFeeRow {
    id: number;
    class_id: number;
    fee_id: number;
    amount: string;
    fee_types: FeeTypeInfo;
    classes?: { term_start_month?: number };
}

interface SpreadsheetRow {
    __id: string; // Internal tracking for stable IDs
    dbId?: number; // Database ID (student_fees.id)
    feeId: number;
    feeDescription: string;
    freq: "MONTHLY" | "ONE_TIME" | null;
    initialMonth: string; // The original month reference
    month: string;        // The editable period
    target_month: number; // The backing target month (numerical)
    amount: string; // amount AFTER system discount, BEFORE scholarship (sent as `amount` in the bulk-save payload)
    originalAmount: string; // The original template amount from class-wise schedule
    scholarshipPercentage?: string; // MTF-only (feeId === 1), 0-100
    scholarshipTypeId?: number | null;
    fee_date?: string;    // Optional exact date (YYYY-MM-DD) for multi-voucher-per-month
    isGroupStart?: boolean;
    groupSize?: number;
    isNew?: boolean;      // True for manually-added rows (not loaded from class schedule/DB)
    bundle_id?: number | null;
    bundle_name?: string | null;
    installment_id?: number | null;
    installment_amount?: string | null;
    installment_fee_type_desc?: string | null;
    installment_fee_type_id?: number | null;
    status?: "NOT_ISSUED" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "WAIVED";
    // True when this row's covering voucher exists but has not been released to
    // parents yet (released_to_parent_at == null). Shown as an "Unreleased" chip.
    heldUnreleased?: boolean;
    description_prefix?: string | null;
    // Fee waiver — set when status === "WAIVED".
    waivedAmount?: string | null;
    waiveReason?: string | null;
    // voucher id of the covering voucher, when this row sits on one (drives
    // whether "Waive" hits the voucher endpoint or the loose-head endpoint).
    voucherId?: number | null;
}

interface DiscountRow {
    id: number;          // student_fees.id
    title: string;       // discount_presets.title or custom
    amount: string;
    fee_date?: string;
    target_month: number;
    discount_type_id?: number | null;
}

interface DiscountPreset {
    id: number;
    title: string;
    description?: string | null;
    is_active: boolean;
}

interface InstallmentHead {
    id: number;
    fee_date: string | null;
    target_month: number;
    amount: number;
    status: string;
    is_merged: boolean;
}

interface InstallmentPlanData {
    id: number;
    fee_type_id: number;
    fee_type_desc: string;
    academic_year: string;
    total_amount: number;
    installment_count: number;
    heads: InstallmentHead[];
}

const MONTH_ORDER = MONTHS;
const ACADEMIC_YEARS = getAcademicYears(4, 5);

const getPreviousYear = (year: string) => {
    const parts = year.split("-");
    if (parts.length !== 2) return "";
    return `${parseInt(parts[0]) - 1}-${parseInt(parts[1]) - 1}`;
};

// Status words on the A4 print (TAFSD-755).
const PRINT_STATUS: Record<string, string> = {
    PAID: "PAID",
    PARTIALLY_PAID: "PART PAID",
    ISSUED: "ISSUED",
    NOT_ISSUED: "NOT ISSUED",
    WAIVED: "WAIVED",
};

// Keyboard navigation walks these in screen order. Adjustments (4) and Status
// (5) hold no field, so the cursor passes over them as it always has. The row
// actions sit beside the amount; Scholarship % is last so hiding it just
// shortens the range.
const COLS = ["Select", "Actions", "#", "Fee Type", "Frequency", "Month", "Fee Date", "Adjustments", "Status", "Amount", "Scholarship %"] as const;
const COL_SELECT = 0;
const COL_ACTIONS = 1;
const COL_NUM = 2;
const COL_FEE_TYPE = 3;
const COL_FREQ = 4;
const COL_MONTH = 5;
const COL_FEE_DATE = 6;
const COL_ADJUSTMENTS = 7;
const COL_STATUS = 8;
const COL_AMOUNT = 9;
const COL_SCHOLARSHIP = 10;

/** What makes a row "changed" for the unsaved count: every field Save sends. */
const rowSignature = (r: SpreadsheetRow) =>
    [r.feeId, r.initialMonth, r.month, r.target_month, r.amount, r.originalAmount, r.fee_date ?? "", r.scholarshipPercentage ?? ""].join("|");

const fmtRs = (n: number) => Math.round(n).toLocaleString();

const monthNameOf = (n: number) => Object.keys(MONTH_TO_NUM).find((k) => MONTH_TO_NUM[k] === n);

const HEAD_STATUS: Record<string, { label: string; tone: Tone }> = {
    PAID: { label: "Paid", tone: "ok" },
    PARTIALLY_PAID: { label: "Partial", tone: "info" },
    ISSUED: { label: "Issued", tone: "warn" },
    NOT_ISSUED: { label: "Pending", tone: "muted" },
    WAIVED: { label: "Waived", tone: "muted" },
};

/** The search on the ink band: a white pill with room for a spinner and a clear button. */
const bandSearchCls =
    "h-10 w-full rounded-full border border-transparent bg-canvas pl-10 pr-16 text-[14px] text-ink placeholder:text-ink-3 transition-colors duration-100 focus:outline-none focus:ring-2 focus:ring-on-brand-2";

function sortMonths(months: unknown): string[] {
    let arr = months;
    if (arr && typeof arr === "object" && !Array.isArray(arr) && Array.isArray((arr as Record<string, unknown>).months)) {
        arr = (arr as Record<string, unknown>).months;
    }
    if (typeof arr === "string") {
        try { arr = JSON.parse(arr); } catch { return []; }
    }
    if (!Array.isArray(arr)) return [];
    return [...arr].sort((a, b) => MONTH_ORDER.indexOf(a) - MONTH_ORDER.indexOf(b));
}

// Sort months for April-March academic calendar (starts April, ends March)
// Returns months in order starting from April for April-March classes
function sortMonthsForAprilMarch(months: unknown): string[] {
    const sorted = sortMonths(months);
    if (sorted.length === 0) return [];

    // April-March order: Apr, May, Jun, Jul, Aug, Sep, Oct, Nov, Dec, Jan, Feb, Mar
    const APRIL_MARCH_ORDER = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"];

    return sorted.sort((a, b) => APRIL_MARCH_ORDER.indexOf(a) - APRIL_MARCH_ORDER.indexOf(b));
}

function sortSpreadsheetRows(rows: SpreadsheetRow[], termStartMonth?: number | null): SpreadsheetRow[] {
    // Sequence value based on term start month (8=Aug-Jul, 4=Apr-Mar)
    const tsm = termStartMonth ?? 8;
    const getSeq = (m: number) => (m >= tsm ? m - tsm : m + (12 - tsm));

    const splitOrder = (prefix: string | null | undefined) => {
        if (!prefix) return 0;
        if (prefix.startsWith('PARTIAL PAYMENT OF')) return 1;
        if (prefix.startsWith('BALANCE PAYMENT OF')) return 2;
        return 0;
    };

    return [...rows].sort((a, b) => {
        // 1. Sort by fee_date (Primary)
        if (a.fee_date && b.fee_date) {
            if (a.fee_date !== b.fee_date) return a.fee_date.localeCompare(b.fee_date);
        } else if (a.fee_date) {
            return -1;
        } else if (b.fee_date) {
            return 1;
        }

        // 2. Fallback: target_month sequence using appropriate calendar
        const sa = getSeq(a.target_month);
        const sb = getSeq(b.target_month);
        if (sa !== sb) return sa - sb;

        // 3. For same fee type and same period, show PARTIAL PAYMENT OF before BALANCE PAYMENT OF
        if (a.feeId === b.feeId) {
            const so = splitOrder(a.description_prefix) - splitOrder(b.description_prefix);
            if (so !== 0) return so;
        }

        // 4. Fallback: description
        return a.feeDescription.localeCompare(b.feeDescription);
    }).map((r, i, arr) => ({
        ...r,
        isGroupStart: i === 0 || r.initialMonth !== arr[i - 1].initialMonth
    }));
}

/** The facts the ink band shows, from a /v1/students/:cc record. */
function cardOf(s: { student_full_name?: string | null; full_name?: string | null; cc_number?: number | string | null; cc?: number | string | null; gr_number?: string | null; father_name?: string | null; primary_guardian_name?: string | null }) {
    return {
        name: s.student_full_name || s.full_name || "",
        cc: String(s.cc_number || s.cc || ""),
        gr: s.gr_number || "",
        guardian: s.father_name || s.primary_guardian_name || "",
    };
}

// ─── Component ───────────────────────────────────────────────────────────────

function StudentwiseFeeEditor() {
    const dispatch = useAppDispatch();
    const searchParams = useSearchParams();
    const router = useRouter();

    const classes = useAppSelector((s) => s.classes.items);
    const feeTypes = useAppSelector((s) => s.feeTypes.items);
    const campuses = useAppSelector((s) => s.campuses.items);
    const sections = useAppSelector((s) => s.sections.items);

    const [selectedCampusId, setSelectedCampusId] = useState<number | "">("");
    const [selectedClassId, setSelectedClassId] = useState<number | "">("");
    const [selectedSectionId, setSelectedSectionId] = useState<number | "">("");
    const [selectedYear, setSelectedYear] = useState(getCurrentAcademicYear());
    const [urlHydrationReady, setUrlHydrationReady] = useState(false);
    const profileFetchedRef = useRef<string | null>(null);

    // ─── Helpers ────────────────────────────────────────────────────────────
    const calculateInitialFeeDate = useCallback((month: string, acadYear: string, feeTypeId: number, providedFt?: any, termStartMonth: number = 8) => {
        const ft = providedFt || feeTypes.find(f => f.id === feeTypeId);
        if (!ft) return undefined;

        let b = ft.breakup;
        if (typeof b === "string") {
            try { b = JSON.parse(b); } catch { return undefined; }
        }

        if (!b || typeof b !== "object") return undefined;

        let day = 0;
        if (b.collection_day_by_month) {
            day = b.collection_day_by_month[month] || 0;
        }

        if (day <= 0) return undefined;

        const startYearNum = parseInt(acadYear.split("-")[0]);
        if (isNaN(startYearNum)) return undefined;

        const monthNum = MONTH_TO_NUM[month] || 8;
        const year = monthNum >= termStartMonth ? startYearNum : startYearNum + 1;

        const formatted = `${year}-${monthNum.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
        return formatted;
    }, [feeTypes]);

    const [isSearching, setIsSearching] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [showBulkDrawer, setShowBulkDrawer] = useState(false);
    const [showAuditDrawer, setShowAuditDrawer] = useState(false);
    const [skipSearch, setSkipSearch] = useState(false);
    const [searchResults, setSearchResults] = useState<{ cc: number; full_name: string; gr_number: string; matched_on?: string }[]>([]);
    const [showSearchDropdown, setShowSearchDropdown] = useState(false);
    const searchDropdownRef = useRef<HTMLDivElement>(null);

    const [studentId, setStudentId] = useState("");
    // Who is on the ink band: read from the same profile fetch that fills the scope.
    const [studentCard, setStudentCard] = useState<{ name: string; cc: string; gr: string; guardian: string } | null>(null);

    const [projections, setProjections] = useState<{
        newTuitionMonthly: number;
        newAnnualMonthly: number;
        hasPriorYear: boolean;
        isLoading: boolean;
    } | null>(null);

    const fetchProjections = useCallback(async (sid: number, year: string) => {
        setProjections(prev => ({ ...(prev || { newTuitionMonthly: 0, newAnnualMonthly: 0, hasPriorYear: false }), isLoading: true }));
        try {
            const parts = year.split('-');
            if (parts.length !== 2) return;
            const prevYear = `${parseInt(parts[0]) - 1}-${parseInt(parts[1]) - 1}`;

            const { data } = await api.get(`/v1/student-fees/student/${sid}/schedule`, { params: { academic_year: prevYear } });
            if (data?.data?.is_template) {
                setProjections({
                    newTuitionMonthly: 0,
                    newAnnualMonthly: 0,
                    hasPriorYear: false,
                    isLoading: false,
                });
                return;
            }
            const prevFees = data?.data?.fees || [];

            const suggestions = calculateFeeSuggestions(prevFees);

            setProjections({
                newTuitionMonthly: suggestions.newTuitionMonthly,
                newAnnualMonthly: suggestions.newAnnualMonthly,
                hasPriorYear: suggestions.hasPriorYear,
                isLoading: false
            });
        } catch (err) {
            console.error("Failed to fetch projections", err);
            setProjections(null);
        }
    }, []);

    useEffect(() => {
        if (studentId && selectedYear) {
            const numericMatch = studentId.match(/\d+$/);
            const ccVal = numericMatch ? parseInt(numericMatch[0]) : Number(studentId);
            if (!isNaN(ccVal) && ccVal > 0) {
                fetchProjections(ccVal, selectedYear);
            }
        }
    }, [studentId, selectedYear, fetchProjections]);

    const [rows, setRows] = useState<SpreadsheetRow[]>([]);
    const [discountRows, setDiscountRows] = useState<DiscountRow[]>([]);
    const [discountPresets, setDiscountPresets] = useState<DiscountPreset[]>([]);
    const [installmentPlans, setInstallmentPlans] = useState<InstallmentPlanData[]>([]);
    const [editingPlan, setEditingPlan] = useState<InstallmentPlanData | null>(null);
    const [editPlanHeads, setEditPlanHeads] = useState<{ id: number; fee_date: string; amount: string; status: string; target_month: number }[]>([]);
    const [isSavingPlan, setIsSavingPlan] = useState(false);
    const [isDeletingHeadId, setIsDeletingHeadId] = useState<number | null>(null);
    const [isDeletingPlanId, setIsDeletingPlanId] = useState<number | null>(null);
    const [showDiscountModal, setShowDiscountModal] = useState(false);
    const [discountForm, setDiscountForm] = useState<{
        discount_type_id: number | "";
        custom_title: string;
        amount: string;
        fee_date: string;
        target_month: number;
    }>({ discount_type_id: "", custom_title: "", amount: "", fee_date: "", target_month: 8 });
    const [isSavingDiscount, setIsSavingDiscount] = useState(false);
    const [isDeletingDiscountId, setIsDeletingDiscountId] = useState<number | null>(null);
    const [scholarshipPresets, setScholarshipPresets] = useState<DiscountPreset[]>([]);
    const [showScholarshipModal, setShowScholarshipModal] = useState(false);
    /** Admin asked for the scholarship column on a student who has none yet. */
    const [scholarshipColRequested, setScholarshipColRequested] = useState(false);
    const [scholarshipForm, setScholarshipForm] = useState<{
        scholarship_type_id: number | "";
        custom_title: string;
        scholarship_percentage: string;
    }>({ scholarship_type_id: "", custom_title: "", scholarship_percentage: "" });
    const [isSavingScholarship, setIsSavingScholarship] = useState(false);
    const [feeToAmountMap, setFeeToAmountMap] = useState<Record<number, string>>({});
    const [isLoading, setIsLoading] = useState(false);
    // The grid as it stood when it last loaded, by row id, for the unsaved count.
    const [baseline, setBaseline] = useState<Map<string, string>>(() => new Map());
    const [isSaving, setIsSaving] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saveStatus, setSaveStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const [isTemplate, setIsTemplate] = useState(false);
    const [isTemplatePending, setIsTemplatePending] = useState(false);
    const [pendingTemplateRows, setPendingTemplateRows] = useState<SpreadsheetRow[]>([]);
    const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
    const [isGraduated, setIsGraduated] = useState(false);
    const [graduatedFromClassId, setGraduatedFromClassId] = useState<number | null>(null);
    const [graduatedFromClassObj, setGraduatedFromClassObj] = useState<any>(null);
    const [cautionFeeHistory, setCautionFeeHistory] = useState<{ id: number; amount: string; amount_paid: string; fee_date: string | null; academic_year: string; status: string }[]>([]);
    const [isAddingCautionRefund, setIsAddingCautionRefund] = useState(false);
    // TAFSD-455: Fee Endowment, Complementary, Sehm-e-Sadaat, … with reason, end and reminder dates.
    const [benefits, setBenefits] = useState<BenefitsState>(emptyBenefits);
    const { categories: studentCategories } = useStudentCategories();
    const [feeStartTerm, setFeeStartTerm] = useState("");
    const [isEditingFlags, setIsEditingFlags] = useState(false);
    const [patchingFlags, setPatchingFlags] = useState(false);

    const [showResetModal, setShowResetModal] = useState(false);
    const [isResetting, setIsResetting] = useState(false);

    const [showTransferModal, setShowTransferModal] = useState(false);

    const [showTuitionModal, setShowTuitionModal] = useState(false);
    const [tuitionAmount, setTuitionAmount] = useState("");

    const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
    const tbodyRef = useRef<HTMLTableSectionElement>(null);
    const pendingFocusId = useRef<string | null>(null);
    const feeDateSortTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Bundling States
    const [selectedForBundling, setSelectedForBundling] = useState<string[]>([]);
    const [bundleNameInput, setBundleNameInput] = useState("");
    const [isCreatingBundle, setIsCreatingBundle] = useState(false);
    const [bundleNames, setBundleNames] = useState<{ id: number; name: string }[]>([]);
    const [isInstallmentModalOpen, setIsInstallmentModalOpen] = useState(false);
    const [pendingBundles, setPendingBundles] = useState<{
        bundle_name: string;
        target_month: number;
        academic_year: string;
        fee_keys: string[]; // `${feeId}|${target_month}|${dateStr}`
        member_ids: string[]; // __id
    }[]>([]);

    // Take a fresh baseline each time a load finishes. A schedule that is still
    // the class template has nothing saved, so every row in it counts as unsaved.
    const wasLoadingRef = useRef(false);
    useEffect(() => {
        if (wasLoadingRef.current && !isLoading) {
            setBaseline(isTemplate ? new Map() : new Map(rows.map((r) => [r.__id, rowSignature(r)])));
        }
        wasLoadingRef.current = isLoading;
    }, [isLoading, rows, isTemplate]);

    // Track rows to see if we need to fix focus after a sort
    useEffect(() => {
        if (pendingFocusId.current) {
            const newIdx = rows.findIndex(r => r.__id === pendingFocusId.current);
            if (newIdx !== -1 && activeCell?.row !== newIdx) {
                setActiveCell(prev => prev ? { ...prev, row: newIdx } : null);
            }
            pendingFocusId.current = null;
        }
    }, [rows, activeCell]);

    const user = useAppSelector((s) => s.auth.user);

    // Sub-permissions of the finance.student_overrides tile. Hides and disables
    // only — the boundary is @RequireAction on every route behind this page.
    const access = useStudentFeesAccess();
    const canEditSchedule = access.can("schedule.edit");

    // The danger zone stays pinned to the two accounts it was always pinned to,
    // AND now needs the action as well, so a denial can take it away. Widening
    // it to anyone the legacy bridge covers is not the intent.
    const canResetAllHeads =
        (user?.username === "muhammad.hassan.mirza" || user?.username === "dev") &&
        access.can("reset");
    const canTransferHeads =
        (user?.username === "muhammad.hassan.mirza" || user?.username === "dev") &&
        access.can("transfer");
    const selectedClass = useMemo(() => {
        if (selectedClassId === "") return null;
        return classes.find(c => c.id === selectedClassId);
    }, [selectedClassId, classes]);

    const graduatedFromClass = useMemo(() => {
        if (!graduatedFromClassId) return null;
        const found = classes.find(c => c.id === graduatedFromClassId);
        if (found) return found;
        return graduatedFromClassObj;
    }, [graduatedFromClassId, classes, graduatedFromClassObj]);

    useEffect(() => {
        if (classes.length === 0) dispatch(fetchClasses());
        if (feeTypes.length === 0) dispatch(fetchFeeTypes());
        if (campuses.length === 0) dispatch(fetchCampuses());
        if (sections.length === 0) dispatch(fetchSections());

        // Fetch bundle names for the dropdown
        api.get("/v1/fee-types/bundle-names?activeOnly=true")
            .then(res => setBundleNames(res.data?.data || []))
            .catch(err => console.error("Failed to fetch bundle names:", err));
    }, [classes.length, feeTypes.length, campuses.length, sections.length, dispatch]);

    // Read params from URL
    useEffect(() => {
        const cc = searchParams.get("ccNumber");
        const cid = searchParams.get("classId");
        const campusIdParam = searchParams.get("campusId");
        const yearParam = searchParams.get("academicYear");

        if (cid && cid !== "null" && cid !== "undefined") {
            if (!isNaN(Number(cid))) {
                setSelectedClassId(Number(cid));
            } else if (classes.length > 0) {
                const resolved = resolveClassIdFromGrade(classes, cid);
                if (resolved !== "") {
                    setSelectedClassId(resolved);
                }
            }
        }

        if (campusIdParam && campusIdParam !== "null" && campusIdParam !== "undefined") {
            if (!isNaN(Number(campusIdParam))) {
                setSelectedCampusId(Number(campusIdParam));
            }
        }

        if (yearParam && yearParam !== "null" && yearParam !== "undefined") {
            setSelectedYear(yearParam);
        }

        if (cc) {
            if (profileFetchedRef.current !== cc) {
                profileFetchedRef.current = cc;
                setUrlHydrationReady(false);
                setStudentId(cc);
                // Auto-load student profile if CC exists
                const fetchProfile = async () => {
                    try {
                        const numericMatch = cc.match(/\d+$/);
                        const ccKey = numericMatch ? numericMatch[0] : cc;
                        const { data } = await api.get(`/v1/students/${ccKey}`);
                        const fullStudent = data?.data;
                        if (fullStudent) {
                            const isGrad = fullStudent.enrollment_status === 'GRADUATED';
                            setIsGraduated(isGrad);
                            setGraduatedFromClassId(isGrad ? (fullStudent.graduated_from_class_id ?? null) : null);
                            setGraduatedFromClassObj(isGrad ? (fullStudent.graduated_from_class ?? null) : null);
                            setBenefits(benefitsFromStudent(fullStudent));
                            setFeeStartTerm(fullStudent.fee_start_term || "");
                            if (fullStudent.campus_id) setSelectedCampusId(fullStudent.campus_id);
                            const classForFetch = isGrad
                                ? (fullStudent.graduated_from_class_id ?? null)
                                : (fullStudent.class_id ?? null);
                            if (classForFetch !== null) setSelectedClassId(classForFetch);
                            if (fullStudent.section_id) setSelectedSectionId(fullStudent.section_id);
                            setSkipSearch(true);
                            setSearchQuery(`${fullStudent.student_full_name || fullStudent.full_name} (${fullStudent.cc_number || fullStudent.cc})`);
                            setStudentCard(cardOf(fullStudent));
                        }
                    } catch (e) {
                        console.error("Auto-filling student profile failed:", e);
                    } finally {
                        setUrlHydrationReady(true);
                    }
                };
                fetchProfile();
            }
        } else {
            setUrlHydrationReady(true);
        }
    }, [searchParams, classes]);

    useEffect(() => {
        const h = (e: MouseEvent) => {
            if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) setShowSearchDropdown(false);
        };
        document.addEventListener("mousedown", h);
        return () => document.removeEventListener("mousedown", h);
    }, []);

    // ESC to close audit drawer
    useEffect(() => {
        const handleKeyDown = (e: globalThis.KeyboardEvent) => {
            if (e.key === "Escape" && showAuditDrawer) setShowAuditDrawer(false);
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [showAuditDrawer]);

    // Search effect
    useEffect(() => {
        if (skipSearch) {
            setSkipSearch(false);
            return;
        }

        if (!searchQuery.trim()) {
            setSearchResults([]);
            setShowSearchDropdown(false);
            return;
        }

        const timer = setTimeout(async () => {
            try {
                const results = await studentsService.searchSimple({ q: searchQuery.trim() });
                setSearchResults(results.map((r) => ({ cc: r.cc, full_name: r.full_name ?? "", gr_number: r.gr_number ?? "", matched_on: r.matched_on })));
                setShowSearchDropdown(true);
            } catch (err) {
                console.error("Search failed:", err);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchFeeSchedule = useCallback(async (classId: number, campusId: number | "", ccNumber: string, academicYear: string, signal?: AbortSignal, forceApplyTemplate?: boolean) => {
        setIsLoading(true); setLoadError(null); setRows([]); setActiveCell(null); setIsTemplate(false);
        setIsTemplatePending(false); if (!forceApplyTemplate) setPendingTemplateRows([]);
        try {
            // Template + (when a student is selected) schedule in parallel —
            // they do not depend on each other, and serializing them doubles
            // remote RTT in production.
            const params: any = { class_id: classId, academic_year: academicYear };
            if (campusId) params.campus_id = campusId;

            const numericMatch = ccNumber ? ccNumber.match(/\d+$/) : null;
            const studentId = numericMatch ? parseInt(numericMatch[0]) : 0;

            const templatePromise = api.get("/v1/class-fee-schedule/by-class", { params, signal });
            const schedulePromise = studentId
                ? api.get("/v1/student-fees/schedule", {
                    params: {
                        studentId,
                        academicYear,
                        classId,
                        campusId: campusId || undefined,
                    },
                    signal,
                })
                : null;

            const [{ data: templateData }, scheduleSettled] = await Promise.all([
                templatePromise,
                schedulePromise ?? Promise.resolve(null),
            ]);
            const feeRows: ClassFeeRow[] = Array.isArray(templateData?.data) ? templateData.data : [];

            // Read term_start_month from the API response (classes is included in the payload).
            // Fall back to the Redux store, then to 8 (August = standard Aug-Jul term).
            const termStartMonth =
                feeRows[0]?.classes?.term_start_month ??
                classes.find(c => c.id === classId)?.term_start_month ??
                8;

            const lookup: Record<number, string> = {};
            feeRows.forEach(f => { lookup[f.fee_id] = f.amount; });
            setFeeToAmountMap(lookup);

            if (!ccNumber || !studentId) {
                const expanded = feeRows.flatMap((fee) => {
                    // Use appropriate month ordering based on class calendar
                    const monthOrder = termStartMonth === 4
                        ? sortMonthsForAprilMarch(fee.fee_types.breakup ?? [])
                        : sortMonths(fee.fee_types.breakup ?? []);
                    return monthOrder.map((month) => ({
                        __id: Math.random().toString(36).substring(7),
                        feeId: fee.fee_id,
                        feeDescription: fee.fee_types.description,
                        freq: fee.fee_types.freq,
                        initialMonth: month,
                        month,
                        target_month: MONTH_TO_NUM[month] || 8,
                        amount: fee.amount,
                        originalAmount: fee.amount,
                        fee_date: calculateInitialFeeDate(month, academicYear, fee.fee_id, fee.fee_types, termStartMonth),
                    }));
                });
                setRows(sortSpreadsheetRows(expanded, termStartMonth));
                return;
            }

            const scheduleRes = scheduleSettled?.data;

            if (!scheduleRes || !scheduleRes.data) {
                throw new Error("Invalid response structure from student fee schedule API.");
            }
            const fees = Array.isArray(scheduleRes.data.fees) ? scheduleRes.data.fees : [];
            const is_template = !!scheduleRes.data.is_template;
            let finalRows: SpreadsheetRow[] = [];

            if (is_template) {
                // Determine previous year suggestions (10% Tuition, 10% Annual Fee)
                let suggestedTuition: number | null = null;
                let suggestedAnnual: number | null = null;

                try {
                    const prevYearStr = getPreviousYear(academicYear);
                    if (prevYearStr && studentId) {
                        const { data: prevData } = await api.get(`/v1/student-fees/student/${studentId}/schedule`, { params: { academic_year: prevYearStr } });
                        // Only use real saved fees for +10% suggestions — never class templates
                        // (templates use fee_id not fee_type_id and would zero out tuition/annual).
                        if (!prevData?.data?.is_template) {
                            const prevFees = prevData?.data?.fees || [];
                            const suggestions = calculateFeeSuggestions(prevFees);
                            if (suggestions.hasPriorYear) {
                                suggestedTuition = suggestions.newTuitionMonthly;
                                suggestedAnnual = suggestions.newAnnualMonthly * 12;
                            }
                        }
                    }
                } catch (e) { console.error("Suggestion fetch failed", e); }

                // Map from class_fee_schedule template with optional adjusted amounts
                finalRows = (fees as any[]).flatMap((fee) => {
                    // Use appropriate month ordering based on class calendar
                    const monthOrder = termStartMonth === 4
                        ? sortMonthsForAprilMarch(fee.fee_types.breakup ?? [])
                        : sortMonths(fee.fee_types.breakup ?? []);
                    return monthOrder.map((month) => {
                        let finalAmount = fee.amount;
                        if (fee.fee_id === 1 && suggestedTuition !== null) {
                            finalAmount = suggestedTuition.toString();
                        } else if (fee.fee_id === 4 && suggestedAnnual !== null) {
                            finalAmount = Math.round(suggestedAnnual / monthOrder.length).toString();
                        }

                        return {
                            __id: Math.random().toString(36).substring(7),
                            dbId: undefined,
                            feeId: fee.fee_id,
                            feeDescription: fee.fee_types.description,
                            freq: fee.fee_types.freq,
                            initialMonth: month,
                            month,
                            target_month: MONTH_TO_NUM[month] || 8,
                            amount: finalAmount,
                            originalAmount: fee.amount,
                            fee_date: calculateInitialFeeDate(month, academicYear, fee.fee_id, fee.fee_types, termStartMonth),
                        };
                    });
                });
            } else {
                // Map from student_fees (Strict Rule: do not pull template)
                // Separate discount rows and standalone installment rows from regular fee rows
                const discountFeesFromApi = (fees as any[]).filter((sf) => sf.is_discount === true);
                const allRegular = (fees as any[]).filter((sf) => !sf.is_discount);

                // Standalone installment rows: installment plan's fee type matches this row's fee type
                const isStandaloneInstallmentFee = (sf: any) =>
                    sf.installment_id != null &&
                    (!sf.student_fee_installments?.fee_types?.id ||
                        sf.student_fee_installments.fee_types.id === sf.fee_type_id);

                const regularFees = allRegular.filter((sf) => !isStandaloneInstallmentFee(sf));

                setDiscountRows(discountFeesFromApi.map((sf) => ({
                    id: sf.id,
                    title: sf.discount_presets?.title || 'Discount',
                    amount: sf.amount?.toString() || "0",
                    fee_date: sf.fee_date ? new Date(sf.fee_date).toISOString().split('T')[0] : undefined,
                    target_month: sf.target_month,
                    discount_type_id: sf.discount_type_id,
                })));

                finalRows = regularFees.map((sf) => ({
                    __id: Math.random().toString(36).substring(7),
                    dbId: sf.id,
                    feeId: sf.fee_type_id,
                    feeDescription: sf.fee_types?.description || "Unknown Fee",
                    freq: sf.fee_types?.freq || "MONTHLY",
                    initialMonth: Object.keys(MONTH_TO_NUM).find(k => MONTH_TO_NUM[k] === sf.target_month) || "August",
                    month: Object.keys(MONTH_TO_NUM).find(k => MONTH_TO_NUM[k] === sf.month) || "August",
                    target_month: sf.target_month,
                    // `amount` here is the amount AFTER any system discount but BEFORE
                    // scholarship — editing it directly is how a genuine per-row discount
                    // is applied (same as before scholarships existed). When a scholarship
                    // percentage is set, the grid also shows a separate, editable "Final
                    // Amount" field (see the Amount column render) that reverse-computes
                    // this value from whatever final figure is typed in.
                    amount: sf.amount_after_discount?.toString() || sf.amount?.toString() || sf.amount_before_discount?.toString() || "0",
                    originalAmount: sf.amount_before_discount?.toString() || sf.amount?.toString() || "0",
                    scholarshipPercentage: sf.scholarship_percentage != null ? sf.scholarship_percentage.toString() : "",
                    scholarshipTypeId: sf.scholarship_type_id ?? null,
                    fee_date: sf.fee_date ? new Date(sf.fee_date).toISOString().split('T')[0] : undefined,
                    bundle_id: sf.bundle_id,
                    bundle_name: sf.student_fee_bundles?.bundle_name,
                    installment_id: sf.installment_id,
                    installment_amount: sf.installment_amount?.toString(),
                    installment_fee_type_desc: sf.student_fee_installments?.fee_types?.description,
                    installment_fee_type_id: sf.student_fee_installments?.fee_types?.id,
                    // WAIVED is a terminal write-off — keep it as-is. Otherwise, if
                    // backend status is NOT_ISSUED but it has voucher_heads, it's
                    // effectively ISSUED or in a draft state.
                    status: sf.status === 'WAIVED'
                        ? 'WAIVED'
                        : (sf.voucher_heads && sf.voucher_heads.length > 0) ? (sf.status === 'NOT_ISSUED' ? 'ISSUED' : sf.status) : sf.status,
                    waivedAmount: sf.waived_amount != null ? sf.waived_amount.toString() : null,
                    waiveReason: sf.waive_reason ?? null,
                    voucherId: (sf.voucher_heads || [])[0]?.vouchers?.id ?? (sf.voucher_heads || [])[0]?.voucher_id ?? null,
                    // Covering voucher generated but not yet released to parents.
                    heldUnreleased: !!(sf.voucher_heads || []).some(
                        (vh: any) => vh?.vouchers && vh.vouchers.status !== 'VOID' && vh.vouchers.released_to_parent_at == null,
                    ),
                    description_prefix: sf.description_prefix,
                }));
            }
            if (is_template && !forceApplyTemplate) {
                // Store but do not apply yet (wait for user confirmation)
                setPendingTemplateRows(sortSpreadsheetRows(finalRows, termStartMonth));
                setIsTemplatePending(true);
                setDiscountRows([]);
            } else {
                setRows(sortSpreadsheetRows(finalRows, termStartMonth));
                setIsTemplatePending(false);
            }
            setIsTemplate(is_template);
        } catch (err: any) {
            if (axios.isCancel(err) || err.name === "AbortError" || err?.code === "ERR_CANCELED") return;
            setLoadError(err.response?.data?.message || "Failed to load fee schedule.");
        } finally {
            if (!signal?.aborted) setIsLoading(false);
        }
    }, [classes, sortSpreadsheetRows, calculateInitialFeeDate]);


    useEffect(() => {
        const controller = new AbortController();
        if (urlHydrationReady && selectedClassId !== "") {
            fetchFeeSchedule(Number(selectedClassId), selectedCampusId, studentId, selectedYear, controller.signal);
            setPendingBundles([]);
            setSelectedForBundling([]);
        } else {
            setRows([]);
            setDiscountRows([]);
            setBaseline(new Map());
        }
        return () => controller.abort();
    }, [urlHydrationReady, selectedClassId, selectedCampusId, studentId, selectedYear, fetchFeeSchedule]);

    const handleSelectStudent = async (student: { cc: number; full_name: string; gr_number: string }) => {
        setIsSearching(true);
        try {
            const { data } = await api.get(`/v1/students/${student.cc}`);
            const fullStudent = data?.data;

            if (fullStudent) {
                console.log(`[handleSelectStudent] Loaded profile:`, fullStudent);
                const isGrad = fullStudent.enrollment_status === 'GRADUATED';
                setIsGraduated(isGrad);
                setGraduatedFromClassId(isGrad ? (fullStudent.graduated_from_class_id ?? null) : null);
                setGraduatedFromClassObj(isGrad ? (fullStudent.graduated_from_class ?? null) : null);
                setBenefits(benefitsFromStudent(fullStudent));
                setFeeStartTerm(fullStudent.fee_start_term || "");
                setSelectedCampusId(fullStudent.campus_id || "");
                const classForFetch = isGrad
                    ? (fullStudent.graduated_from_class_id ?? null)
                    : (fullStudent.class_id ?? null);
                setSelectedClassId(classForFetch !== null ? classForFetch : "");
                setSelectedSectionId(fullStudent.section_id || "");
                const ccStr = `${fullStudent.cc_number || fullStudent.cc}`;
                profileFetchedRef.current = ccStr;
                setStudentId(ccStr);

                setSkipSearch(true);
                setSearchQuery(`${fullStudent.student_full_name || fullStudent.full_name} (${ccStr})`);
                setStudentCard(cardOf(fullStudent));

                setShowSearchDropdown(false);
                toast.success(`Loaded profile for ${fullStudent.student_full_name || fullStudent.full_name}`);
            } else {
                toast.error("Student not found.");
                handleClearSearch();
            }
        } catch (e) {
            toast.error("Failed to load student details.");
        } finally {
            setIsSearching(false);
        }
    };

    const handleClearSearch = () => {
        profileFetchedRef.current = null;
        setSearchQuery("");
        setStudentId("");
        setSelectedCampusId("");
        setSelectedClassId("");
        setSelectedSectionId("");
        setRows([]);
        setDiscountRows([]);
        setInstallmentPlans([]);
        setSearchResults([]);
        setShowSearchDropdown(false);
        setLoadError(null);
        setSaveStatus(null);
        setIsTemplatePending(false);
        setPendingTemplateRows([]);
        setIsGraduated(false);
        setGraduatedFromClassId(null);
        setBenefits(emptyBenefits());
        setFeeStartTerm("");
        setIsEditingFlags(false);
        setStudentCard(null);
        setBaseline(new Map());
    };

    // ── Discount presets fetch ─────────────────────────────────────────────
    useEffect(() => {
        api.get('/v1/discount-presets', { params: { active: 'true' } })
            .then(res => setDiscountPresets(res.data?.data || res.data || []))
            .catch(() => {/* silently ignore */});
    }, []);

    // ── Scholarship presets fetch ───────────────────────────────────────────
    useEffect(() => {
        api.get('/v1/scholarship-presets', { params: { active: 'true' } })
            .then(res => setScholarshipPresets(res.data?.data || res.data || []))
            .catch(() => {/* silently ignore */});
    }, []);

    // ── Caution fee history fetch (class_id 14 / O-3 only — REFUNDABLE/ADJUSTABLE CAUTION FEE) ──
    useEffect(() => {
        const match = studentId.match(/\d+$/);
        const cc = match ? parseInt(match[0]) : 0;
        if (cc > 0 && !isGraduated && selectedClassId === 14) {
            api.get(`/v1/student-fees/caution-fee-history/${cc}`)
                .then(res => setCautionFeeHistory(res.data?.data || []))
                .catch(() => setCautionFeeHistory([]));
        } else {
            setCautionFeeHistory([]);
        }
    }, [studentId, isGraduated, selectedClassId]);

    // ── Installment plans fetch ────────────────────────────────────────────
    const fetchInstallmentPlans = useCallback(async (cc: number, year: string) => {
        try {
            const { data } = await api.get(`/v1/installments/student/${cc}`, { params: { academic_year: year } });
            setInstallmentPlans(Array.isArray(data) ? data : []);
        } catch {
            setInstallmentPlans([]);
        }
    }, []);

    useEffect(() => {
        const match = studentId.match(/\d+$/);
        const cc = match ? parseInt(match[0]) : 0;
        if (cc > 0) {
            fetchInstallmentPlans(cc, selectedYear);
        } else {
            setInstallmentPlans([]);
        }
    }, [studentId, selectedYear, fetchInstallmentPlans]);

    // TAFSD-757: which child this is in the family and the sibling discount %
    // of MTF. Shown only; nothing is added to the schedule.
    const [siblingDiscount, setSiblingDiscount] = useState<SiblingDiscount | null>(null);
    const [siblingLoading, setSiblingLoading] = useState(false);
    useEffect(() => {
        const match = studentId.match(/\d+$/);
        const cc = match ? parseInt(match[0]) : 0;
        setSiblingDiscount(null);
        if (cc <= 0 || isGraduated) return;
        let cancelled = false;
        setSiblingLoading(true);
        getSiblingDiscountForStudent(cc)
            .then((result) => { if (!cancelled) setSiblingDiscount(result); })
            .catch(() => { /* no sibling note if it can't be read */ })
            .finally(() => { if (!cancelled) setSiblingLoading(false); });
        return () => { cancelled = true; };
    }, [studentId, isGraduated]);
    const firstMtfRow = rows.find(r => r.feeId === 1);
    const siblingMtfMonthly = firstMtfRow ? (parseFloat(firstMtfRow.amount) || 0) : null;

    // A different student starts from their own state: the column reverts to
    // hidden unless that student actually has a scholarship.
    useEffect(() => {
        setScholarshipColRequested(false);
    }, [studentId, selectedYear]);

    // Installment heads are ordinary student_fees rows, so voucher creation/deletion and
    // deposit/reversal move them through NOT_ISSUED → ISSUED → PARTIALLY_PAID/PAID exactly
    // like every other head. The plan card below reads its own endpoint, though, so a
    // refresh that only reloaded the fee schedule left it showing a stale badge (e.g. still
    // "Issued" after the covering voucher was deleted). Always reload both together.
    const refreshStudentFeeData = useCallback(async (forceApplyTemplate?: boolean) => {
        await fetchFeeSchedule(Number(selectedClassId), selectedCampusId, studentId, selectedYear, undefined, forceApplyTemplate);
        const cc = parseInt(studentId.match(/\d+$/)?.[0] ?? "0");
        if (cc > 0) await fetchInstallmentPlans(cc, selectedYear);
    }, [selectedClassId, selectedCampusId, studentId, selectedYear, fetchFeeSchedule, fetchInstallmentPlans]);

    const handleAddDiscount = async () => {
        if (!studentId) return;
        const numericMatch = studentId.match(/\d+$/);
        const ccVal = numericMatch ? parseInt(numericMatch[0]) : 0;

        const payload: any = {
            student_id: ccVal,
            amount: parseFloat(discountForm.amount),
            academic_year: selectedYear,
            target_month: discountForm.target_month,
            fee_date: discountForm.fee_date || undefined,
        };
        if (discountForm.discount_type_id !== "") {
            payload.discount_type_id = discountForm.discount_type_id;
        } else if (discountForm.custom_title) {
            payload.custom_title = discountForm.custom_title;
        } else {
            toast.error("Please select a discount preset or enter a custom title.");
            return;
        }
        if (!payload.amount || isNaN(payload.amount) || payload.amount <= 0) {
            toast.error("Please enter a valid discount amount.");
            return;
        }

        setIsSavingDiscount(true);
        try {
            const res = await api.post('/v1/student-fees/discount', payload);
            const created = res.data?.data || res.data;
            setDiscountRows(prev => [...prev, {
                id: created.id,
                title: created.discount_presets?.title || discountForm.custom_title || 'Discount',
                amount: created.amount?.toString() || discountForm.amount,
                fee_date: created.fee_date ? new Date(created.fee_date).toISOString().split('T')[0] : undefined,
                target_month: created.target_month,
                discount_type_id: created.discount_type_id,
            }]);
            toast.success("Discount added.");
            // Advance fee_date by 1 month for convenience
            if (discountForm.fee_date) {
                const d = new Date(discountForm.fee_date);
                d.setMonth(d.getMonth() + 1);
                setDiscountForm(f => ({ ...f, fee_date: d.toISOString().split('T')[0], target_month: d.getMonth() + 1 }));
            }
        } catch (err: any) {
            const msg = err.response?.data?.message;
            toast.error(Array.isArray(msg) ? msg.join("; ") : (msg || "Failed to add discount."));
        } finally {
            setIsSavingDiscount(false);
        }
    };

    // "Universal" scholarship setter — writes one percentage onto this student's
    // MTF (fee_type_id=1) rows for the academic year in one action, since a
    // student's scholarship is normally constant for the whole year. Months
    // already issued, paid or waived are left alone by the backend (TAFSD-362).

    const handleApplyScholarship = async () => {
        if (!studentId) return;
        const numericMatch = studentId.match(/\d+$/);
        const ccVal = numericMatch ? parseInt(numericMatch[0]) : 0;

        const pct = parseFloat(scholarshipForm.scholarship_percentage);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            toast.error("Please enter a valid scholarship percentage (0-100).");
            return;
        }

        const payload: any = {
            student_id: ccVal,
            academic_year: selectedYear,
            scholarship_percentage: pct,
        };
        if (scholarshipForm.scholarship_type_id !== "") {
            payload.scholarship_type_id = scholarshipForm.scholarship_type_id;
        } else if (scholarshipForm.custom_title) {
            payload.custom_title = scholarshipForm.custom_title;
        } else {
            toast.error("Please select a scholarship preset or enter a custom title.");
            return;
        }

        setIsSavingScholarship(true);
        try {
            const res = await api.post('/v1/student-fees/apply-scholarship', payload);
            const updatedCount = res.data?.data?.updated ?? 0;
            const skippedCount: number = res.data?.data?.skipped?.length ?? 0;
            toast.success(
                `Scholarship of ${pct}% applied to ${updatedCount} MTF month(s).` +
                (skippedCount > 0 ? ` ${skippedCount} already issued, paid or waived month(s) were left unchanged.` : ""),
                { duration: skippedCount > 0 ? 6000 : 4000 },
            );
            setShowScholarshipModal(false);
            // Refetch so the grid reflects the newly-applied percentage and recomputed amounts.
            await refreshStudentFeeData();
        } catch (err: any) {
            const msg = err.response?.data?.message;
            toast.error(Array.isArray(msg) ? msg.join("; ") : (msg || "Failed to apply scholarship."));
        } finally {
            setIsSavingScholarship(false);
        }
    };

    const handleDeleteDiscount = async (id: number) => {
        setIsDeletingDiscountId(id);
        try {
            await api.delete(`/v1/student-fees/discount/${id}`);
            setDiscountRows(prev => prev.filter(d => d.id !== id));
            toast.success("Discount removed.");
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to remove discount.");
        } finally {
            setIsDeletingDiscountId(null);
        }
    };

    const CAUTION_FEE_REFUND_DISCOUNT_TYPE_ID = 10; // "REFUND OF CAUTION FEE" preset

    const handleAddCautionRefund = async () => {
        if (!studentId || cautionFeeHistory.length === 0) return;
        const numericMatch = studentId.match(/\d+$/);
        const ccVal = numericMatch ? parseInt(numericMatch[0]) : 0;

        // The most recent caution fee row taken (should only ever be one, but be defensive).
        const cautionFee = cautionFeeHistory[0];
        const refundAmount = parseFloat(cautionFee.amount_paid || cautionFee.amount || "0");
        if (!refundAmount || refundAmount <= 0) {
            toast.error("No caution fee amount found to refund.");
            return;
        }

        // Land the refund on the very last fee_date of the currently viewed term.
        const datedRows = rows.filter(r => r.fee_date);
        const lastRow = datedRows.reduce<SpreadsheetRow | null>((latest, r) => {
            if (!latest || !latest.fee_date) return r;
            return (r.fee_date && r.fee_date > latest.fee_date) ? r : latest;
        }, null);
        const lastFeeDate = lastRow?.fee_date;
        const lastTargetMonth = lastRow?.target_month ?? 8;

        setIsAddingCautionRefund(true);
        try {
            const res = await api.post('/v1/student-fees/discount', {
                student_id: ccVal,
                discount_type_id: CAUTION_FEE_REFUND_DISCOUNT_TYPE_ID,
                amount: refundAmount,
                academic_year: selectedYear,
                target_month: lastTargetMonth,
                fee_date: lastFeeDate || undefined,
            });
            const created = res.data?.data || res.data;
            setDiscountRows(prev => [...prev, {
                id: created.id,
                title: created.discount_presets?.title || 'Refund of Caution Fee',
                amount: created.amount?.toString() || String(refundAmount),
                fee_date: created.fee_date ? new Date(created.fee_date).toISOString().split('T')[0] : undefined,
                target_month: created.target_month,
                discount_type_id: created.discount_type_id,
            }]);
            toast.success("Caution fee refund added to the last month of this term.");
        } catch (err: any) {
            const msg = err.response?.data?.message;
            toast.error(Array.isArray(msg) ? msg.join("; ") : (msg || "Failed to add caution fee refund."));
        } finally {
            setIsAddingCautionRefund(false);
        }
    };

    const handleOpenEditPlan = (plan: InstallmentPlanData) => {
        setEditingPlan(plan);
        // Merged heads are already editable inline in the main grid above — exclude them
        // here so the same head isn't presented for editing in two places at once.
        setEditPlanHeads(plan.heads.filter(h => !h.is_merged).map(h => ({
            id: h.id,
            fee_date: h.fee_date || '',
            amount: h.amount.toString(),
            status: h.status,
            target_month: h.target_month,
        })));
    };

    const handleSavePlanEdit = async () => {
        if (!editingPlan) return;
        setIsSavingPlan(true);
        try {
            await api.patch(`/v1/installments/${editingPlan.id}`, {
                heads: editPlanHeads
                    .filter(h => h.status === 'NOT_ISSUED')
                    .map(h => ({
                        student_fee_id: h.id,
                        fee_date: h.fee_date || undefined,
                        amount: parseFloat(h.amount) || undefined,
                    })),
            });
            toast.success("Installment plan updated.");
            setEditingPlan(null);
            const match = studentId.match(/\d+$/);
            const cc = match ? parseInt(match[0]) : 0;
            if (cc > 0) fetchInstallmentPlans(cc, selectedYear);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to update plan.");
        } finally {
            setIsSavingPlan(false);
        }
    };

    const handleDeleteHead = async (headId: number) => {
        if (!editingPlan) return;
        setIsDeletingHeadId(headId);
        try {
            await api.delete(`/v1/installments/${editingPlan.id}/heads/${headId}`);
            const remaining = editPlanHeads.filter(h => h.id !== headId);
            setEditPlanHeads(remaining);
            if (remaining.length === 0) {
                setEditingPlan(null);
            }
            toast.success("Installment head removed.");
            const match = studentId.match(/\d+$/);
            const cc = match ? parseInt(match[0]) : 0;
            if (cc > 0) fetchInstallmentPlans(cc, selectedYear);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to remove head.");
        } finally {
            setIsDeletingHeadId(null);
        }
    };

    const handleDeletePlan = async (planId: number) => {
        if (!window.confirm("Delete this entire installment plan? Pending standalone heads will be removed, and any merged head will be unmerged (its balance restored). This cannot be undone.")) return;
        setIsDeletingPlanId(planId);
        try {
            await api.delete(`/v1/installments/${planId}`);
            setInstallmentPlans(prev => prev.filter(p => p.id !== planId));
            toast.success("Installment plan deleted.");
            // Any merged head in this plan was unmerged (its amount reverted) on the backend —
            // refetch so the main grid reflects the restored amount instead of the stale merged total.
            await fetchFeeSchedule(Number(selectedClassId), selectedCampusId, studentId, selectedYear);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to delete plan.");
        } finally {
            setIsDeletingPlanId(null);
        }
    };
    const totalRows = rows.length;

    /**
     * Scholarships are rare — most students have none, and an always-present
     * column of em-dashes is noise. Show it once one exists (applying via
     * "Set Scholarship (All MTF)" reloads rows with percentages, so it appears
     * on its own), or when an admin asks for it to enter a per-row value.
     */
    const hasAnyScholarship = useMemo(
        () => rows.some((r) => Number(r.scholarshipPercentage) > 0),
        [rows],
    );
    const showScholarshipCol = hasAnyScholarship || scholarshipColRequested;

    // Scholarship is the last column, so hiding it just shortens the range
    // keyboard navigation may land on.
    const totalCols = showScholarshipCol ? COLS.length : COLS.length - 1;

    // TAFSD-755: A4 print of the rows on screen (this student, this academic year).
    const printCc = useMemo(() => {
        const m = studentId.match(/\d+$/);
        const cc = m ? parseInt(m[0]) : NaN;
        return cc > 0 ? cc : null;
    }, [studentId]);
    const printLines = useCallback((): StudentFeesLine[] => rows.map((row) => {
        const amount = parseFloat(row.amount || "0") || 0;
        // Same rule as the grid's Final figure: MTF only, final rounded to a whole number.
        const pctNum = Number(row.feeId) === 1 ? parseFloat(row.scholarshipPercentage || "0") || 0 : 0;
        const scholarshipPct = pctNum > 0 && pctNum <= 100 ? pctNum : 0;
        const scholarshipAmount = scholarshipPct > 0 ? amount - Math.round(amount * (1 - scholarshipPct / 100)) : 0;
        return {
            description: row.description_prefix ? `${row.description_prefix} — ${row.feeDescription}` : row.feeDescription,
            month: row.initialMonth,
            status: PRINT_STATUS[row.status ?? "NOT_ISSUED"] ?? String(row.status).replace(/_/g, " "),
            amount,
            scholarshipPct,
            scholarshipAmount,
        };
    }), [rows]);

    const navigate = useCallback((dr: number, dc: number) => {
        setActiveCell((prev) => {
            const r = prev ? Math.max(0, Math.min(totalRows - 1, prev.row + dr)) : 0;
            const c = prev ? Math.max(0, Math.min(totalCols - 1, prev.col + dc)) : COL_AMOUNT;
            return { row: r, col: c };
        });
    }, [totalRows, totalCols]);

    const handleTableKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
        if (!activeCell) return;

        const isInput = (e.target as HTMLElement).tagName === "INPUT";

        if (isInput) {
            if (e.key === "ArrowUp") { e.preventDefault(); navigate(-1, 0); }
            if (e.key === "ArrowDown") { e.preventDefault(); navigate(1, 0); }
            if (e.key === "Enter") { e.preventDefault(); navigate(1, 0); }
            if (e.key === "Tab") { e.preventDefault(); e.shiftKey ? navigate(0, -1) : navigate(0, 1); }
        } else {
            if (e.key === "ArrowUp") { e.preventDefault(); navigate(-1, 0); }
            if (e.key === "ArrowDown") { e.preventDefault(); navigate(1, 0); }
            if (e.key === "ArrowLeft") { e.preventDefault(); navigate(0, -1); }
            if (e.key === "ArrowRight") { e.preventDefault(); navigate(0, 1); }
            if (e.key === "Tab") { e.preventDefault(); e.shiftKey ? navigate(0, -1) : navigate(0, 1); }
            if (e.key === "Enter") { e.preventDefault(); navigate(0, 1); }
        }
    }, [activeCell, navigate]);

    useEffect(() => {
        if (!activeCell || !tbodyRef.current) return;
        const selector = `[data-row="${activeCell.row}"][data-col="${activeCell.col}"]`;
        const el = tbodyRef.current.querySelector<HTMLElement>(selector);
        if (el) {
            // Find the most appropriate element to focus:
            // 1. If the element itself is an input or select, use it.
            // 2. Otherwise, look for an input or select inside it.
            // 3. Fallback to the element itself if it has a tabIndex.
            const target = (el.tagName === "INPUT" || el.tagName === "SELECT")
                ? el
                : (el.querySelector<HTMLElement>("input, select") || (el.hasAttribute("tabindex") ? el : el));

            if (target && typeof target.focus === "function") {
                target.focus({ preventScroll: false });
            }
            el.scrollIntoView({ block: "nearest" });
        }
    }, [activeCell]);

    // ── Fee Waiver ─────────────────────────────────────────────────────
    // A waiver is a permanent write-off of an issued voucher — there is no
    // waiving a loose head before issue (TAFSD-269). Waiving from a row waives
    // the row's whole voucher: everything still owed on it, keeping any cash
    // already paid. Un-waiving works only on the student's latest voucher.
    const [waiveBusyRow, setWaiveBusyRow] = useState<string | null>(null);

    const handleWaiveRow = async (row: SpreadsheetRow) => {
        if (!row.voucherId) {
            toast.error("Only an issued voucher can be waived. Issue this head first.");
            return;
        }
        const reason = window.prompt(
            "This writes off everything still owed on this head's voucher (cash already paid is kept).\nReason (optional):",
        );
        if (reason === null) return;
        setWaiveBusyRow(row.__id);
        try {
            await api.post(`/v1/vouchers/${row.voucherId}/waive`, { reason: reason || undefined });
            toast.success("Voucher waived — fee heads written off.");
            await refreshStudentFeeData();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to waive.");
        } finally {
            setWaiveBusyRow(null);
        }
    };

    const handleUnwaiveRow = async (row: SpreadsheetRow) => {
        if (!row.voucherId) {
            toast.error("This waived head isn't on a voucher, so it can't be reversed here.");
            return;
        }
        setWaiveBusyRow(row.__id);
        try {
            await api.post(`/v1/vouchers/${row.voucherId}/unwaive`, {});
            toast.success("Waiver reversed.");
            await refreshStudentFeeData();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to reverse the waiver.");
        } finally {
            setWaiveBusyRow(null);
        }
    };

    // ── Reset All Heads ─────────────────────────────────────────────────
    const handleResetAllHeads = async () => {
        const numericMatch = studentId.match(/\d+$/);
        const ccVal = numericMatch ? parseInt(numericMatch[0]) : 0;
        if (!ccVal) return;

        setIsResetting(true);
        try {
            await api.delete(`/v1/student-fees/reset/${ccVal}`);
            toast.success("All fee heads reset. Deposits and vouchers deleted.");
            setShowResetModal(false);
            // Reload the fee schedule to reflect cleared statuses
            if (selectedClassId !== "") {
                await refreshStudentFeeData();
            }
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Reset failed. Please try again.");
        } finally {
            setIsResetting(false);
        }
    };

    const handleBulkUpdateTuition = () => {
        if (!tuitionAmount || isNaN(Number(tuitionAmount))) return;
        const newAmount = Number(tuitionAmount);
        setRows(prev => prev.map(r => {
            if (Number(r.feeId) === 1 && !isRowLocked(r)) {
                return { ...r, amount: newAmount.toString(), _modified: true };
            }
            return r;
        }));
        setShowTuitionModal(false);
        setTuitionAmount("");
        toast.success("Tuition fees updated for unlocked rows. Don't forget to save!");
    };


    // ── Saving ──────────────────────────────────────────────────────────
    const handleSave = async () => {
        if (!studentId.trim()) {
            setSaveStatus({ type: "error", message: "Please enter a Computer Code before saving." });
            return;
        }

        // Validate: every row must have a non-negative amount
        const invalidRows = rows.filter(r => !(parseFloat(r.amount || "0") >= 0));
        if (invalidRows.length > 0) {
            const names = invalidRows.map(r => `${r.feeDescription} (${r.month})`).join(", ");
            setSaveStatus({ type: "error", message: `Amount must be 0 or greater for: ${names}` });
            toast.error("Fix invalid amount rows before saving.");
            return;
        }

        setSaveStatus(null);
        setIsSaving(true);
        try {
            const items = rows.map((row) => {
                const monthNum = MONTH_TO_NUM[row.month] || 8;
                // Scholarships are MTF-only (fee_type_id=1) — never send them for other rows,
                // even if a stale value lingers in state from a fee-type switch.
                const scholarshipPct = row.feeId === 1 && row.scholarshipPercentage
                    ? parseFloat(row.scholarshipPercentage)
                    : undefined;
                const hasValidPct = scholarshipPct != null && !Number.isNaN(scholarshipPct) && scholarshipPct > 0;
                // row.amount is the amount AFTER discount, BEFORE scholarship — the API
                // computes the final (post-scholarship) amount server-side from this value
                // and scholarship_percentage.
                return {
                    // The row's identity. Without it the API can only match on
                    // (fee_type_id, target_month, academic_year, fee_date), which
                    // makes a fee-date edit look like a delete-and-add and can
                    // leave the original row behind as a duplicate.
                    ...(row.dbId ? { id: row.dbId } : {}),
                    fee_type_id: row.feeId,
                    month: monthNum,
                    target_month: row.target_month,
                    amount: parseFloat(row.amount || "0"),
                    amount_before_discount: parseFloat(row.originalAmount || row.amount || "0"),
                    academic_year: selectedYear,
                    ...(row.fee_date ? { fee_date: row.fee_date } : {}),
                    ...(hasValidPct ? { scholarship_percentage: scholarshipPct } : {}),
                    ...(hasValidPct && row.scholarshipTypeId ? { scholarship_type_id: row.scholarshipTypeId } : {}),
                };
            });

            const numericMatch = studentId.match(/\d+$/);
            const ccValue = numericMatch ? parseInt(numericMatch[0]) : 0;

            // Prepare parallel API calls
            const requests: Promise<any>[] = [
                api.post("/v1/student-fees/bulk", {
                    student_id: ccValue,
                    academic_year: selectedYear,
                    items,
                    bundles: pendingBundles.map(pb => ({
                        bundle_name: pb.bundle_name,
                        target_month: pb.target_month,
                        academic_year: pb.academic_year,
                        fee_keys: pb.fee_keys
                    }))
                })
            ];

            // If Campus/Class/Section are fully selected, also sync the Campus Config
            if (selectedCampusId && selectedClassId && selectedSectionId) {
                requests.push(
                    api.put(`/v1/campuses/${selectedCampusId}/classes/${selectedClassId}/sections/${selectedSectionId}`, {
                        is_active: true
                    })
                );
            }

            await Promise.all(requests);

            const displayId = studentId.replace(/^CC-/, "");
            const msg = `${items.length} records saved for student ${displayId}.`;
            setSaveStatus({ type: "success", message: msg });
            toast.success("Fee schedule saved successfully!");
            setPendingBundles([]);

            // Re-fetch from DB so isNew flags are cleared and rows reflect true
            // persisted state. Without this, a second edit+save on a newly-added
            // row would shift its target_month and create a duplicate.
            if (selectedClassId !== "") {
                await refreshStudentFeeData();
            }
        } catch (err: any) {
            const msg = err.response?.data?.message || "Failed to save data. Please verify all fields.";
            setSaveStatus({ type: "error", message: msg });
            toast.error(msg);
        } finally { setIsSaving(false); }
    };

    // ── Row Mutators ────────────────────────────────────────────────────
    const isRowLocked = (row?: SpreadsheetRow) =>
        row?.status === "PAID" ||
        row?.status === "PARTIALLY_PAID" ||
        row?.status === "ISSUED" ||
        row?.status === "WAIVED";

    // Scholarship dialog preview (TAFSD-362). Must sit below isRowLocked: a
    // const arrow function is not callable before its declaration runs.
    // The grid holds selectedYear's rows; unsaved rows are not touched by the setter.
    const scholarshipMtfRows = rows.filter(r => r.feeId === 1 && r.dbId != null);
    const scholarshipLockedRows = scholarshipMtfRows.filter(r => isRowLocked(r));
    const scholarshipOpenCount = scholarshipMtfRows.length - scholarshipLockedRows.length;

    const deleteRow = (idx: number) => {
        if (!canEditSchedule) {
            toast.error("You do not have permission to edit this fee schedule.");
            return;
        }
        if (isRowLocked(rows[idx])) {
            toast.error("Cannot delete a row that is paid, partially paid, or has an issued voucher.");
            return;
        }
        setRows((prev) => prev.filter((_, i) => i !== idx));
    };

    const addRow = () => {
        if (!canEditSchedule) {
            toast.error("You do not have permission to edit this fee schedule.");
            return;
        }
        if (feeTypes.length === 0) {
            toast.error("No fee types available. Please set up fee types first.");
            return;
        }

        const tsm = selectedClass?.term_start_month ?? 8;
        const MONTH_NUM_ORDER = Array.from({ length: 12 }, (_, i) => ((tsm - 1 + i) % 12) + 1);

        // Pick the first month slot (in academic order) not already used as
        // target_month for a fee type — so the new row gets a unique identity.
        // Default to MTF (id 1); if all 12 of its month slots are taken, fall
        // back to the next fee type that still has a free slot.
        const preferredType = feeTypes.find(f => f.id === 1) ?? feeTypes[0];
        const candidateTypes = [preferredType, ...feeTypes.filter(f => f.id !== preferredType.id)];

        let chosenType: FeeTypeInfo | undefined;
        let unusedMonthNum: number | undefined;
        for (const candidate of candidateTypes) {
            const usedTargetMonths = new Set(
                rows.filter(r => r.feeId === candidate.id).map(r => r.target_month)
            );
            const freeMonth = MONTH_NUM_ORDER.find(m => !usedTargetMonths.has(m));
            if (freeMonth !== undefined) {
                chosenType = candidate;
                unusedMonthNum = freeMonth;
                break;
            }
        }

        if (!chosenType || unusedMonthNum === undefined) {
            toast.error("All 12 month slots are already used for every fee type. Delete an existing row first.");
            return;
        }

        const feeId = chosenType.id;
        const unusedMonthName = Object.keys(MONTH_TO_NUM).find(k => MONTH_TO_NUM[k] === unusedMonthNum) ?? "August";
        // Default amount to the class schedule amount for this fee type (if known)
        const presetAmount = feeToAmountMap[feeId] || "0";

        const newRow: SpreadsheetRow = {
            __id: Math.random().toString(36).substring(7),
            feeId,
            feeDescription: chosenType.description,
            freq: chosenType.freq,
            initialMonth: unusedMonthName,
            month: unusedMonthName,
            target_month: unusedMonthNum,
            amount: presetAmount,
            originalAmount: presetAmount,
            // Smart Defaulting: calculate initial fee date but it remains independent
            fee_date: calculateInitialFeeDate(unusedMonthName, selectedYear, feeId, undefined, selectedClass?.term_start_month ?? 8),
            isNew: true,
        };
        pendingFocusId.current = newRow.__id;
        setRecentlyAddedId(newRow.__id);
        setRows((prev) => sortSpreadsheetRows([...prev, newRow], selectedClass?.term_start_month ?? 8));
    };

    const updateRow = (idx: number, field: keyof SpreadsheetRow, val: any) => {
        if (!canEditSchedule) {
            toast.error("You do not have permission to edit this fee schedule.");
            return;
        }
        if (isRowLocked(rows[idx])) {
            // Some updates might be internal or allowed (like UI state),
            // but here we block all field updates for settled rows.
            toast.error("Cannot modify a paid or partially paid fee head.");
            return;
        }
        pendingFocusId.current = rows[idx].__id;
        setRows((prev) => {
            const next = prev.map((r, i) => {
                if (i !== idx) return r;
                const updated = { ...r, [field]: val };

                if (field === "amount") {
                    // Prevent non-numeric junk
                    const cleaned = val.replace(/[^0-9.]/g, "");
                    if (val !== "" && cleaned === "") return r; // ignore if user typed only letters

                    updated.amount = cleaned;
                }

                if (field === "feeId") {
                    const ft = feeTypes.find(f => f.id === val);
                    if (ft) {
                        updated.feeDescription = ft.description;
                        updated.freq = ft.freq;
                        const preset = feeToAmountMap[val] || "0";
                        updated.amount = preset;
                        updated.originalAmount = preset;
                        // Default fee date only if none set
                        if (!updated.fee_date) {
                            updated.fee_date = calculateInitialFeeDate(updated.month, selectedYear, val, undefined, selectedClass?.term_start_month ?? 8);
                        }
                    }
                    // For manually-added rows, pick a fresh unused target_month
                    if (r.isNew) {
                        const usedForNewType = new Set(
                            prev.filter((x, xi) => xi !== idx && x.feeId === val).map(x => x.target_month)
                        );
                        const tsmInner = selectedClass?.term_start_month ?? 8;
                        const MONTH_NUM_ORDER = Array.from({ length: 12 }, (_, i) => ((tsmInner - 1 + i) % 12) + 1);
                        const unusedNum = MONTH_NUM_ORDER.find(m => !usedForNewType.has(m)) ?? tsmInner;
                        const unusedName = Object.keys(MONTH_TO_NUM).find(k => MONTH_TO_NUM[k] === unusedNum) ?? "August";
                        updated.target_month = unusedNum;
                        updated.month = unusedName;
                        updated.initialMonth = unusedName;
                    }
                }

                if (field === "initialMonth") {
                    updated.initialMonth = val;
                    // For identity purposes, initialMonth defines the target_month
                    updated.target_month = MONTH_TO_NUM[val] ?? updated.target_month;
                    // Seamless Independence: Changing the period label (initialMonth)
                    // DOES NOT force the fee_date to change.
                }

                if (field === "month") {
                    // Changing the billing month DOES NOT move the fee_date.
                    // This allows "May tuition" in "February".
                    if (r.isNew) {
                        updated.target_month = MONTH_TO_NUM[val] ?? updated.target_month;
                        updated.initialMonth = val;
                    }
                }

                return updated;
            });

            if (field === "fee_date") {
                // Don't sort immediately — defer so the row doesn't jump while the user is still typing
                if (feeDateSortTimerRef.current) clearTimeout(feeDateSortTimerRef.current);
                feeDateSortTimerRef.current = setTimeout(() => {
                    setRows(prev => sortSpreadsheetRows(prev, selectedClass?.term_start_month ?? 8));
                    feeDateSortTimerRef.current = null;
                }, 1500);
                return next;
            }

            return sortSpreadsheetRows(next, selectedClass?.term_start_month ?? 8);
        });
    };

    const flushFeeDateSort = () => {
        if (feeDateSortTimerRef.current) {
            clearTimeout(feeDateSortTimerRef.current);
            feeDateSortTimerRef.current = null;
            setRows(prev => sortSpreadsheetRows(prev, selectedClass?.term_start_month ?? 8));
        }
    };

    // ── Bundling Actions ────────────────────────────────────────────────
    const handleToggleSelectForBundling = (rowId: string) => {
        setSelectedForBundling(prev =>
            prev.includes(rowId) ? prev.filter(id => id !== rowId) : [...prev, rowId]
        );
    };

    const handleCreateBundle = async () => {
        if (selectedForBundling.length < 2) {
            toast.error("Select at least 2 fees to bundle.");
            return;
        }
        if (distinctDates.length > 1) {
            toast.error("All selected fees must have the same Fee Date to be bundled.");
            return;
        }

        const selectedRows = rows.filter(r => selectedForBundling.includes(r.__id));
        const firstRow = selectedRows[0];
        const targetMonth = firstRow.target_month;
        const allHaveDbId = selectedRows.every(r => !!r.dbId);

        if (allHaveDbId) {
            // All fees already exist in the DB — create bundle immediately.
            setIsCreatingBundle(true);
            try {
                const numericMatch = studentId.match(/\d+$/);
                const ccValue = numericMatch ? parseInt(numericMatch[0]) : 0;

                // Build per-fee date overrides so the backend can atomically
                // update fee_date + create bundle in a single transaction.
                const feeDateOverrides = selectedRows
                    .filter(r => !!r.fee_date && !!r.dbId)
                    .map(r => ({ id: r.dbId!, fee_date: r.fee_date! }));

                await api.post("/v1/student-fees/bundles", {
                    student_id: ccValue,
                    bundle_name: bundleNameInput.trim(),
                    target_month: targetMonth,
                    academic_year: selectedYear,
                    fee_ids: selectedRows.map(r => r.dbId),
                    fee_date_overrides: feeDateOverrides,
                });

                toast.success(`Bundle "${bundleNameInput}" created!`);
                setBundleNameInput("");
                setSelectedForBundling([]);
                if (selectedClassId !== "") {
                    refreshStudentFeeData();
                }
            } catch (err: any) {
                toast.error(err.response?.data?.message || "Failed to create bundle.");
            } finally {
                setIsCreatingBundle(false);
            }
        } else {
            // Queue as pending bundle
            const newPending = {
                bundle_name: bundleNameInput.trim(),
                target_month: targetMonth,
                academic_year: selectedYear,
                fee_keys: selectedRows.map(r => `${r.feeId}|${r.target_month}|${r.fee_date || "no-date"}`),
                member_ids: selectedRows.map(r => r.__id)
            };

            setPendingBundles(prev => [...prev, newPending]);
            setBundleNameInput("");
            setSelectedForBundling([]);
            toast.success(`Bundle "${bundleNameInput}" queued. Click "Save Schedule" to persist.`);
        }
    };

    const handleDissolveBundle = async (bundleId: number) => {
        if (!confirm("Are you sure you want to dissolve this bundle? The fees will become individual items again.")) return;

        try {
            await api.delete(`/v1/student-fees/bundles/${bundleId}`);
            toast.success("Bundle dissolved successfully.");
            // Refresh
            if (selectedClassId !== "") {
                refreshStudentFeeData();
            }
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to dissolve bundle.");
        }
    };

    const grandTotal = rows.reduce((s, r) => s + parseFloat(r.amount || "0"), 0)
        - discountRows.reduce((s, d) => s + parseFloat(d.amount || "0"), 0);

    // Auto-detect bundle constraints
    const selectedRowsForBundling = rows.filter(r => selectedForBundling.includes(r.__id));
    const distinctDates = Array.from(new Set(selectedRowsForBundling.map(r => r.fee_date || "none")));

    // Campus, class and section come from the student's record; the page shows
    // them, it does not pick them.
    const selectedCampus = campuses.find((c) => c.id === Number(selectedCampusId));
    const selectedSection = sections.find((s) => s.id === Number(selectedSectionId));

    // ── Concessions (special categories) ────────────────────────────────
    const handleSaveFlags = async () => {
        const missing = benefitMissing(benefits, studentCategories);
        if (missing) {
            toast.error(`${missing.label} requires a reason and until date.`);
            return;
        }
        setPatchingFlags(true);
        try {
            const numericMatch = studentId.match(/\d+$/);
            const ccVal = numericMatch ? parseInt(numericMatch[0]) : 0;
            await api.patch(`/v1/staff-editing/students/${ccVal}`, {
                ...benefitsPayload(benefits),
                fee_start_term: selectedYear
            });
            setFeeStartTerm(selectedYear);
            toast.success("Student configuration updated.");
            setIsEditingFlags(false);
        } catch (err: any) {
            toast.error(
                err?.response?.data?.message
                || "Failed to update student configuration.",
            );
        } finally {
            setPatchingFlags(false);
        }
    };

    // ── Unsaved changes ─────────────────────────────────────────────────
    const unsavedCount = useMemo(() => {
        // A load empties the rows before it refills them and resets the
        // baseline when it lands; counting in between would report the whole
        // previous schedule as deleted.
        if (!studentId || isLoading) return 0;
        const ids = new Set(rows.map((r) => r.__id));
        let n = 0;
        for (const r of rows) if (baseline.get(r.__id) !== rowSignature(r)) n++;
        for (const id of baseline.keys()) if (!ids.has(id)) n++;
        return n + pendingBundles.length;
    }, [studentId, isLoading, rows, baseline, pendingBundles]);

    // Drop every unsaved edit and queued bundle, and reload what is saved.
    const handleDiscard = () => {
        if (isLoading) return;
        if (!window.confirm(`Discard ${unsavedCount} unsaved change${unsavedCount === 1 ? "" : "s"}? The schedule reloads from what is saved.`)) return;
        setPendingBundles([]);
        setSelectedForBundling([]);
        setBundleNameInput("");
        setSaveStatus(null);
        refreshStudentFeeData();
    };

    // ── Figures for the tiles, the grid and its footer ──────────────────
    const discountTotal = discountRows.reduce((s, d) => s + parseFloat(d.amount || "0"), 0);
    const paidHeadsTotal = rows.filter((r) => r.status === "PAID").reduce((s, r) => s + (parseFloat(r.amount || "0") || 0), 0);
    const openRows = rows.filter((r) => !isRowLocked(r));
    const openTotal = openRows.reduce((s, r) => s + (parseFloat(r.amount || "0") || 0), 0);
    const lockedCount = rows.length - openRows.length;
    const heldNow = heldCategories(benefits, studentCategories);
    const plansWithStandalone = installmentPlans.filter((plan) => plan.heads.some((h) => !h.is_merged));
    const studentLabel = searchQuery.split(/\s\(/)[0] || "";
    const isCellActive = (r: number, c: number) => activeCell?.row === r && activeCell?.col === c;

    // TAFSD-757: the sibling note, as one pill. Same figures as SiblingDiscountNotice.
    const siblingPill = (() => {
        if (!studentId || isGraduated) return null;
        if (siblingLoading) return { text: "Checking siblings…", title: undefined as string | undefined };
        const d = siblingDiscount;
        if (!d || d.child_number <= 1) return null;
        const tierLabel = d.tier ? SIBLING_TIER_LABELS[d.tier] : `${ordinal(d.child_number)} child`;
        const pct = d.discount_percentage;
        const already = `Already studying: ${d.siblings.map((x) => `${x.full_name} (CC ${x.cc}${x.class_name ? `, ${x.class_name}` : ""}${x.campus_name ? `, ${x.campus_name}` : ""})`).join(", ")}.`;
        if (pct == null) {
            return {
                text: `${ordinal(d.child_number)} child · sibling discount not set`,
                title: `${already} The sibling discount for the ${tierLabel} hasn't been set yet. A Discount Presets editor can enter it there.`,
            };
        }
        const mtfOff = siblingMtfMonthly != null && siblingMtfMonthly > 0 ? Math.round((siblingMtfMonthly * pct) / 100) : null;
        return {
            text: `${ordinal(d.child_number)} child · sibling discount ${pct}% of MTF${mtfOff != null ? `, Rs ${mtfOff.toLocaleString("en-PK", { maximumFractionDigits: 0 })} a month` : ""}`,
            title: `${already} Shown only. Nothing is taken off the fee; add a discount if it is given.`,
        };
    })();

    // Where the draft stands, as one line of pills (DESIGN.md §12, record page).
    const statusPills: ReactNode[] = [];
    if (saveStatus?.type === "success") {
        statusPills.push(
            <StatusPill key="saved" tone="ok" onClose={() => setSaveStatus(null)}>
                {saveStatus.message}
            </StatusPill>,
        );
    }
    if (unsavedCount > 0 && canEditSchedule) {
        statusPills.push(
            <StatusPill key="unsaved" tone="highlight">
                <span className="font-semibold">
                    {unsavedCount} unsaved change{unsavedCount === 1 ? "" : "s"}
                </span>
                <button type="button" onClick={handleDiscard} className="font-semibold text-highlight-ink hover:underline">
                    Discard
                </button>
            </StatusPill>,
        );
    }
    if (studentId && lockedCount > 0) {
        statusPills.push(
            <span key="locked" title="Heads on a voucher, paid, part paid or waived can't be edited here">
                <StatusPill icon={Lock}>{lockedCount} locked by vouchers</StatusPill>
            </span>,
        );
    }
    if (studentId && !canEditSchedule) {
        statusPills.push(
            <span key="view-only" title="You can see this schedule but not change it">
                <StatusPill icon={Lock}>View only</StatusPill>
            </span>,
        );
    }
    if (isTemplate && rows.length > 0) {
        const templateText = studentId ? "Class template, nothing saved for this student yet" : "Class template";
        statusPills.push(
            <StatusPill key="template">{templateText}</StatusPill>,
        );
    }
    if (siblingPill) {
        statusPills.push(
            <StatusPill key="sibling" icon={Users} title={siblingPill.title}>
                {siblingPill.text}
            </StatusPill>,
        );
    }

    return (
        <div className="space-y-6">
            <PageHeader
                title="Student Overrides"
                subtitle="One student's fee schedule for a year. Grid edits stay a draft until you save."
                actions={
                    <>
                        {studentId && access.can("audit.view") && (
                            <Button onClick={() => setShowAuditDrawer(true)}>
                                <ClipboardList className="h-4 w-4" aria-hidden /> Finance audit
                            </Button>
                        )}
                        {access.can("bulk_ops.view") && (
                            <Button onClick={() => setShowBulkDrawer(true)}>
                                <LayoutGrid className="h-4 w-4" aria-hidden /> Bulk operations
                            </Button>
                        )}
                        {studentId.trim() !== "" && canEditSchedule && (
                            <Button
                                variant="cta"
                                onClick={handleSave}
                                disabled={isSaving || !studentId.trim()}
                                title={unsavedCount > 0 ? `${unsavedCount} unsaved change${unsavedCount === 1 ? "" : "s"}` : "Save the schedule as it stands"}
                            >
                                {isSaving ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…
                                    </>
                                ) : (
                                    <>
                                        Save schedule
                                        {unsavedCount > 0 && (
                                            <span className="rounded-full bg-canvas px-1.5 text-[11px] font-semibold tabular-nums text-highlight-ink">{unsavedCount}</span>
                                        )}
                                    </>
                                )}
                            </Button>
                        )}
                    </>
                }
            />

            {/* The student this page is about, on the ink band */}
            <InkBand>
                <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3.5">
                        {studentId ? (
                            <Avatar name={studentCard?.name || studentLabel || "?"} size={48} tone="highlight" />
                        ) : (
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-ink-2 text-on-brand-2" aria-hidden>
                                <Search className="h-5 w-5" />
                            </span>
                        )}
                        <div className="min-w-0">
                            <p className="truncate text-[20px] font-bold tracking-[-0.01em] text-white">
                                {studentId ? studentCard?.name || studentLabel || `CC ${studentId}` : "No student picked"}
                            </p>
                            <p className="truncate text-[13px] tabular-nums text-on-brand-2">
                                {studentId
                                    ? [`CC ${studentCard?.cc || studentId.replace(/^CC-/, "")}`, studentCard?.gr && `GR ${studentCard.gr}`, studentCard?.guardian].filter(Boolean).join(" · ")
                                    : "Search by name, CC, GR, phone or guardian"}
                            </p>
                        </div>
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
                        <div ref={searchDropdownRef} className="relative w-full md:w-[340px]">
                            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
                            <input
                                type="text"
                                aria-label="Search student"
                                placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={bandSearchCls}
                            />
                            {isSearching && (
                                <Loader2 className="pointer-events-none absolute right-10 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-3" aria-label="Loading the student" />
                            )}
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={handleClearSearch}
                                    title="Clear search"
                                    aria-label="Clear search"
                                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 transition-colors duration-100 hover:bg-fill hover:text-ink"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                            {showSearchDropdown && searchQuery.trim() !== "" && (
                                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl bg-canvas p-1.5 text-ink shadow-float">
                                    {searchResults.length === 0 ? (
                                        <p className="px-2.5 py-2 text-[13px] text-ink-3">No student matches “{searchQuery.trim()}”. Try a CC, GR or guardian name.</p>
                                    ) : (
                                        <ul aria-label="Matching students">
                                            {searchResults.map((s) => (
                                                <li key={s.cc}>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSelectStudent(s)}
                                                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none"
                                                    >
                                                        <span className="min-w-0">
                                                            <span className="block truncate text-[13px] font-medium text-ink">{s.full_name}</span>
                                                            <span className="block truncate text-[12px] tabular-nums text-ink-3">GR {s.gr_number || "—"}</span>
                                                            <StudentMatchReason matchedOn={s.matched_on} className="max-w-full" />
                                                        </span>
                                                        <span className="shrink-0 text-[12px] tabular-nums text-ink-3">CC {s.cc}</span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </div>
                        <label className="relative inline-flex h-10 shrink-0 items-center rounded-full bg-brand-ink-2 pl-4 text-[13px] text-on-brand-2 focus-within:ring-2 focus-within:ring-on-brand-2">
                            Year
                            <select
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(e.target.value)}
                                className="ml-1.5 cursor-pointer appearance-none bg-transparent pr-8 font-semibold tabular-nums text-white outline-none [&>option]:text-ink"
                            >
                                {ACADEMIC_YEARS.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                            <ChevronsUpDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-on-brand-2" aria-hidden />
                        </label>
                    </div>
                </div>

                {(studentId || selectedClassId !== "") && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-brand-line pt-4">
                        <InkChip label="Campus" title="From the student's record">
                            {selectedCampus?.campus_name ?? "—"}
                        </InkChip>
                        <InkChip label="Class" title={(isGraduated ? graduatedFromClass?.class_code : selectedClass?.class_code) || undefined}>
                            {isGraduated
                                ? graduatedFromClass
                                    ? `Graduated from ${graduatedFromClass.description}`
                                    : "Graduated"
                                : selectedClass
                                    ? `${selectedClass.description}${selectedSection ? ` · ${selectedSection.description}` : ""}`
                                    : "—"}
                        </InkChip>
                        {feeStartTerm && <InkChip label="Start session">{feeStartTerm}</InkChip>}
                        {studentId &&
                            (heldNow.length > 0 ? (
                                heldNow.map((b) => (
                                    <span key={b.key} title={b.description ?? undefined} className="inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-brand-ink-2 px-4 text-[13px] font-semibold text-white">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-highlight" aria-hidden />
                                        <span className="truncate">{b.label}</span>
                                        {benefits[b.key]?.until ? <span className="shrink-0 font-normal text-on-brand">· until {benefits[b.key].until}</span> : null}
                                    </span>
                                ))
                            ) : (
                                <span className="inline-flex h-9 items-center gap-2 rounded-full bg-brand-ink-2 px-4 text-[13px] font-semibold text-white">
                                    <span className="h-2 w-2 rounded-full bg-on-brand-2" aria-hidden />
                                    Standard fees
                                </span>
                            ))}
                        {studentId && access.can("flags.edit") && (
                            <Button variant="onInk" onClick={() => setIsEditingFlags(!isEditingFlags)} aria-expanded={isEditingFlags}>
                                <Settings2 className="h-3.5 w-3.5" aria-hidden /> Concessions
                            </Button>
                        )}
                    </div>
                )}

                {studentId && isEditingFlags && access.can("flags.edit") && (
                    <div className="mt-3 rounded-xl bg-canvas p-4 text-ink">
                        <FeeBenefitsEditor value={benefits} onChange={setBenefits} />
                        <div className="mt-4 flex justify-end">
                            <Button variant="primary" size="sm" disabled={patchingFlags} onClick={handleSaveFlags} title={`Also sets the start session to ${selectedYear}`}>
                                {patchingFlags && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                                Save concessions
                            </Button>
                        </div>
                    </div>
                )}
            </InkBand>

            {/* The year's figures */}
            {studentId && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        tone="peach"
                        label="Annual charges"
                        value={`Rs ${fmtRs(grandTotal)}`}
                        progress={grandTotal > 0 ? paidHeadsTotal / grandTotal : 0}
                        sub={`Rs ${fmtRs(paidHeadsTotal)} on paid heads`}
                        loading={isLoading}
                    />
                    <StatCard
                        tone="blue"
                        label="Not yet on a voucher"
                        value={`Rs ${fmtRs(openTotal)}`}
                        sub={`${openRows.length} head${openRows.length === 1 ? "" : "s"} not issued`}
                        loading={isLoading}
                    />
                    <StatCard label="Discounts" value={`Rs ${fmtRs(discountTotal)}`} sub={`${discountRows.length} on this schedule`} loading={isLoading} />
                    <div className="grid" title="+10% on the prior year's tuition and annual charges. For reference only; nothing is applied.">
                        <StatCard
                            label="Tuition projection"
                            value={projections?.hasPriorYear ? `Rs ${fmtRs(projections.newTuitionMonthly)}` : "—"}
                            sub={
                                projections?.hasPriorYear
                                    ? `A month, +10% · with annual Rs ${fmtRs(projections.newTuitionMonthly + projections.newAnnualMonthly)}`
                                    : projections
                                        ? "No prior year to project from"
                                        : "Not available"
                            }
                            loading={!!projections?.isLoading}
                        />
                    </div>
                </div>
            )}

            {/* Where the draft stands, in a line */}
            {statusPills.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" role="status">
                    {statusPills}
                </div>
            )}

            {saveStatus?.type === "error" && (
                <Banner tone="bad" icon={AlertCircle} onClose={() => setSaveStatus(null)}>
                    {saveStatus.message}
                </Banner>
            )}
            {loadError && rows.length > 0 && (
                <Banner tone="bad" icon={AlertCircle} onClose={() => setLoadError(null)}>
                    {loadError}
                </Banner>
            )}

            {/* The schedule */}
            <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                    <h2 className="text-[15px] font-semibold text-ink" title="Arrow keys, Tab and Enter move between cells. Edits stay a draft until you save the schedule.">
                        Fee schedule <span className="ml-1 text-[13px] font-semibold tabular-nums text-highlight-ink">{selectedYear}</span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {rows.length > 0 && canEditSchedule && (
                            <Button size="sm" onClick={addRow} title="Add a fee head row">
                                <Plus className="h-3.5 w-3.5" aria-hidden /> Head
                            </Button>
                        )}
                        {rows.length > 0 && studentId && access.can("discount.manage") && (
                            <Button size="sm" onClick={() => setShowDiscountModal(true)} title="Add a discount. It saves straight away.">
                                <Minus className="h-3.5 w-3.5" aria-hidden /> Discount
                            </Button>
                        )}
                        {rows.length > 0 && studentId && access.can("scholarship.manage") && (
                            <Button size="sm" onClick={() => setShowScholarshipModal(true)} title="Sets one percentage on every existing MTF (Monthly Tuition Fee) row for this student and academic year">
                                <GraduationCap className="h-3.5 w-3.5" aria-hidden /> Scholarship
                            </Button>
                        )}
                        {studentId && canEditSchedule && (
                            <Button size="sm" onClick={() => setShowTuitionModal(true)} title="New monthly tuition on every unlocked MTF row">
                                <Pencil className="h-3.5 w-3.5" aria-hidden /> Tuition
                            </Button>
                        )}
                        {studentId && access.can("installment.manage") && (
                            <Button size="sm" onClick={() => setIsInstallmentModalOpen(true)} title="Split a fee head into installments">
                                <CreditCard className="h-3.5 w-3.5" aria-hidden /> Installment
                            </Button>
                        )}
                        {rows.length > 0 && studentId && access.canAny("scholarship.manage", "schedule.edit") && !hasAnyScholarship && !scholarshipColRequested && (
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setScholarshipColRequested(true)}
                                title="This student has no scholarship, so the column is hidden. Show it to set a percentage on one row."
                            >
                                <Plus className="h-3.5 w-3.5" aria-hidden /> Scholarship column
                            </Button>
                        )}
                        {(selectedClassId !== "" || (rows.length > 0 && printCc != null)) && <span className="mx-1 h-5 w-px bg-line" aria-hidden />}
                        {selectedClassId !== "" && (
                            <button
                                type="button"
                                onClick={() => refreshStudentFeeData()}
                                disabled={isLoading}
                                title="Reload the saved schedule"
                                aria-label="Reload the schedule"
                                className="flex h-7 w-7 items-center justify-center rounded-full text-ink-2 transition-colors duration-100 hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <RefreshCw className={cx("h-3.5 w-3.5", isLoading && "animate-spin")} aria-hidden />
                            </button>
                        )}
                        {rows.length > 0 && printCc != null && (
                            <StudentFeesPrintButton
                                iconOnly
                                cc={printCc}
                                academicYear={selectedYear}
                                lines={printLines}
                                disabled={isTemplate}
                                disabledReason="Nothing is saved for this student and year yet. Save the schedule first."
                            />
                        )}
                    </div>
                </div>

                {isLoading ? (
                    <div aria-label="Loading the schedule" className="divide-y divide-line">
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="flex items-center gap-6 px-4 py-4">
                                <span className="h-3 w-4 rounded bg-fill" />
                                <span className="h-3 w-48 rounded bg-fill" />
                                <span className="h-3 w-24 rounded bg-fill" />
                                <span className="h-3 w-24 rounded bg-fill" />
                                <span className="ml-auto h-3 w-20 rounded bg-fill" />
                            </div>
                        ))}
                    </div>
                ) : rows.length === 0 ? (
                    loadError ? (
                        <EmptyState
                            icon={AlertCircle}
                            title="The schedule didn't load"
                            action={
                                selectedClassId !== "" ? (
                                    <Button onClick={() => refreshStudentFeeData()}>
                                        <RefreshCw className="h-4 w-4" aria-hidden /> Try again
                                    </Button>
                                ) : undefined
                            }
                        >
                            {loadError}
                        </EmptyState>
                    ) : (
                        <EmptyState
                            icon={!studentId ? Search : isGraduated || isTemplatePending ? GraduationCap : Trash2}
                            title={isGraduated ? "No fee records" : isTemplatePending ? `No custom schedule for ${selectedYear}` : studentId ? "Every head removed" : "Pick a student to begin"}
                            action={
                                studentId ? (
                                    isTemplatePending ? (
                                        // flex-wrap: the kit's EmptyState action row doesn't wrap, and three buttons don't fit a phone
                                        <div className="flex flex-wrap justify-center gap-2">
                                            {canEditSchedule && (
                                                <Button
                                                    variant="primary"
                                                    onClick={() => {
                                                        setRows(pendingTemplateRows);
                                                        setIsTemplatePending(false);
                                                        toast.success("Template loaded - Click Save to persist.");
                                                    }}
                                                >
                                                    <GraduationCap className="h-4 w-4" aria-hidden /> Load class template
                                                </Button>
                                            )}
                                            {canEditSchedule && (
                                                <Button
                                                    onClick={() => {
                                                        setIsTemplatePending(false);
                                                        addRow();
                                                    }}
                                                >
                                                    <Plus className="h-4 w-4" aria-hidden /> Add a head
                                                </Button>
                                            )}
                                            {access.can("discount.manage") && (
                                                <Button onClick={() => setShowDiscountModal(true)}>
                                                    <Minus className="h-4 w-4" aria-hidden /> Add discount
                                                </Button>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap justify-center gap-2">
                                            {canEditSchedule && (
                                                <Button variant="primary" onClick={() => refreshStudentFeeData(true)}>
                                                    <RefreshCw className="h-4 w-4" aria-hidden /> Restore template
                                                </Button>
                                            )}
                                            {canEditSchedule && (
                                                <Button onClick={addRow}>
                                                    <Plus className="h-4 w-4" aria-hidden /> Add a head
                                                </Button>
                                            )}
                                            {access.can("discount.manage") && (
                                                <Button onClick={() => setShowDiscountModal(true)}>
                                                    <Minus className="h-4 w-4" aria-hidden /> Add discount
                                                </Button>
                                            )}
                                        </div>
                                    )
                                ) : undefined
                            }
                        >
                            {isGraduated
                                ? `This graduated student has no fee records in ${selectedYear}.`
                                : isTemplatePending
                                    ? `Start from the ${selectedClass?.description || "class"} template, or add heads by hand.`
                                    : studentId
                                        ? `Saving now puts this student back on the ${selectedClass?.description || "class"} template.`
                                        : "Their fee schedule for the year shows here."}
                        </EmptyState>
                    )
                ) : (
                    <>
                        <div className="overflow-auto max-h-[60vh] custom-scrollbar" onKeyDown={handleTableKeyDown}>
                            {/* Original look by product decision (DESIGN.md §12). Only a min width,
                                so on narrow screens it scrolls sideways in this box instead of crushing. */}
                            <table className={`w-full border-collapse table-fixed select-none ${showScholarshipCol ? "min-w-[1200px]" : "min-w-[1100px]"}`}>
                                <thead className="sticky top-0 z-40 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md">
                                    <tr>
                                        <th className="w-10 border-b border-r border-zinc-200 dark:border-zinc-800 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                                            <div className="flex items-center justify-center">
                                                <input
                                                    type="checkbox"
                                                    checked={rows.length > 0 && rows.every(r => selectedForBundling.includes(r.__id))}
                                                    onChange={(e) => {
                                                        if (e.target.checked) setSelectedForBundling(rows.map(r => r.__id));
                                                        else setSelectedForBundling([]);
                                                    }}
                                                    className="h-3.5 w-3.5 rounded border-zinc-300 text-primary focus:ring-primary/20"
                                                />
                                            </div>
                                        </th>
                                        <th className="w-20 border-b border-r border-zinc-200 dark:border-zinc-800 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest whitespace-nowrap">Actions</th>
                                        <th className="w-10 border-b border-r border-zinc-200 dark:border-zinc-800 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">#</th>
                                        <th className="min-w-[180px] border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Fee Description</th>
                                        <th className="w-24 md:w-36 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Frequency</th>
                                        <th className="w-24 md:w-32 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Month</th>
                                        <th className="w-32 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-primary/70 uppercase tracking-widest">Fee Date</th>
                                        <th className="w-48 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Adjustments</th>
                                        <th className="w-36 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Status</th>
                                        <th
                                            className="min-w-[120px] border-r border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-right text-[10px] font-bold text-zinc-400 uppercase tracking-widest"
                                            title="Amount after any discount, before scholarship. For MTF rows with a scholarship, a second 'Final' field appears below showing the actual to-be-received amount."
                                        >
                                            Amount (Rs.)
                                        </th>
                                        {showScholarshipCol && (
                                            <th className="w-28 border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-right text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Scholarship %</th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody ref={tbodyRef} onMouseDown={() => recentlyAddedId && setRecentlyAddedId(null)}>
                                    {rows.map((row, rIdx) => {
                                        const aCell = (c: number) => isCellActive(rIdx, c);
                                        const isLocked = isRowLocked(row);
                                        // Read-only for anyone without schedule.edit, on top of the
                                        // status lock. Kept separate from isLocked so a view-only user
                                        // does not see every row painted with the "issued" tint.
                                        const isReadOnly = isLocked || !canEditSchedule;
                                        // row.amount is the amount AFTER discount, BEFORE scholarship —
                                        // editing it directly is how a genuine per-row discount is set.
                                        // The FINAL (to-be-received) amount is derived forward from it.
                                        const scholarshipPctNum = Number(row.feeId) === 1 ? parseFloat(row.scholarshipPercentage || "0") : 0;
                                        const hasScholarshipPct = scholarshipPctNum > 0 && scholarshipPctNum < 100;
                                        const beforeScholarshipAmount = parseFloat(row.amount || "0");
                                        // `amount` is the final receivable and is always stored as a
                                        // whole number (enforced by the DB trigger) — round here too so
                                        // the grid shows exactly what will be charged.
                                        const finalAmountNum = Math.round(
                                            hasScholarshipPct
                                                ? beforeScholarshipAmount * (1 - scholarshipPctNum / 100)
                                                : beforeScholarshipAmount,
                                        );
                                        const isCurrentRowActive = activeCell?.row === rIdx;
                                        const groupSeparator = row.isGroupStart && rIdx > 0 ? "border-t-2 border-zinc-100" : "";
                                        const lockedBg = row.status === "PAID" ? "bg-emerald-50/10 dark:bg-emerald-950/20" : "bg-amber-50/20 dark:bg-amber-950/20";
                                        const isRecentlyAdded = row.__id === recentlyAddedId;
                                        const rowBg = isRecentlyAdded
                                            ? "bg-amber-100/50 dark:bg-amber-900/30 animate-in fade-in zoom-in-95 duration-300 shadow-inner"
                                            : (isLocked ? lockedBg : (isCurrentRowActive ? "bg-primary/[0.04]" : "bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-900"));

                                        return (
                                            <tr key={row.__id} className={`${groupSeparator} ${rowBg} transition-all relative ${isRecentlyAdded ? 'ring-2 ring-inset ring-amber-400/50' : ''}`}>
                                                <td data-row={rIdx} data-col={COL_SELECT} className={`border-r border-b border-zinc-100 text-center ${aCell(COL_SELECT) ? "ring-2 ring-inset ring-primary/30 z-10" : ""}`}>
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedForBundling.includes(row.__id)}
                                                        onChange={() => handleToggleSelectForBundling(row.__id)}
                                                        className="h-3.5 w-3.5 rounded border-zinc-300 text-primary focus:ring-primary/20 cursor-pointer"
                                                    />
                                                </td>
                                                <td data-row={rIdx} data-col={COL_ACTIONS} tabIndex={0} onFocus={() => setActiveCell({ row: rIdx, col: COL_ACTIONS })}
                                                    className={`border-r border-b border-zinc-100 text-center ${aCell(COL_ACTIONS) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950" : ""}`}
                                                >
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button
                                                            onClick={() => deleteRow(rIdx)}
                                                            disabled={isReadOnly}
                                                            className={`p-1.5 rounded-lg transition-all active:scale-90 ${isReadOnly ? "opacity-20 cursor-not-allowed" : "hover:bg-rose-50 text-zinc-300 hover:text-rose-600"}`}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                        {!access.can("waive") || !row.voucherId ? null : row.status === "WAIVED" ? (
                                                            <button
                                                                onClick={() => handleUnwaiveRow(row)}
                                                                disabled={waiveBusyRow === row.__id}
                                                                title={row.waiveReason ? `Waived: ${row.waiveReason}` : "Reverse waiver"}
                                                                className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-teal-50 text-teal-500 hover:text-teal-700 disabled:opacity-30"
                                                            >
                                                                {waiveBusyRow === row.__id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                                                            </button>
                                                        ) : row.status !== "PAID" ? (
                                                            <button
                                                                onClick={() => handleWaiveRow(row)}
                                                                disabled={waiveBusyRow === row.__id}
                                                                title="Waive this voucher (write off what's still owed)"
                                                                className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-amber-50 text-zinc-300 hover:text-amber-600 disabled:opacity-30"
                                                            >
                                                                {waiveBusyRow === row.__id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                </td>

                                                <td className="border-r border-b border-zinc-100 text-center font-mono text-[10px] text-zinc-400">{rIdx + 1}</td>
                                                {/* Fee Type Select */}
                                                <td data-row={rIdx} data-col={COL_FEE_TYPE} className={`p-0 border-r border-b border-zinc-100 relative ${aCell(COL_FEE_TYPE) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}>
                                                    <div className="flex flex-col">
                                                        <div className="relative">
                                                            <select
                                                                data-row={rIdx} data-col={COL_FEE_TYPE}
                                                                value={row.feeId}
                                                                disabled={isReadOnly}
                                                                onChange={(e) => updateRow(rIdx, "feeId", Number(e.target.value))}
                                                                onFocus={() => setActiveCell({ row: rIdx, col: COL_FEE_TYPE })}
                                                                className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-800 dark:text-zinc-200 text-[13px] ${isReadOnly ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
                                                            >
                                                                {feeTypes.map(ft => (
                                                                    <option key={ft.id} value={ft.id}>
                                                                        {ft.id === Number(row.feeId) && row.description_prefix ? `${row.description_prefix} — ` : ""}{ft.description}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                            {!isReadOnly && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3 w-3 text-zinc-300 pointer-events-none" />}
                                                        </div>
                                                    </div>
                                                </td>

                                                {/* Frequency (Read-only) */}
                                                <td data-row={rIdx} data-col={COL_FREQ} tabIndex={0} onFocus={() => setActiveCell({ row: rIdx, col: COL_FREQ })}
                                                    className={`p-0 border-r border-b border-zinc-100 relative ${aCell(COL_FREQ) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}
                                                >
                                                    <div className="relative h-10 w-full px-5 flex items-center justify-center">
                                                        <span className={`z-10 font-bold text-[10px] uppercase tracking-wider ${row.freq === "MONTHLY" ? "text-blue-600" : "text-amber-600"}`}>
                                                            {row.freq || "MONTHLY"}
                                                        </span>
                                                        <div className={`absolute inset-x-4 inset-y-2 rounded-md ${row.freq === "MONTHLY" ? "bg-blue-50" : "bg-amber-50"}`} />
                                                    </div>
                                                </td>

                                                {/* Month (Editable) */}
                                                <td data-row={rIdx} data-col={COL_MONTH} className={`p-0 border-r border-b border-zinc-100 relative ${aCell(COL_MONTH) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}>
                                                    <select
                                                        data-row={rIdx} data-col={COL_MONTH}
                                                        value={row.initialMonth}
                                                        disabled={isReadOnly}
                                                        onChange={(e) => updateRow(rIdx, "initialMonth", e.target.value)}
                                                        onFocus={() => setActiveCell({ row: rIdx, col: COL_MONTH })}
                                                        className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-500 text-[13px] ${isReadOnly ? "cursor-not-allowed" : "cursor-pointer"}`}
                                                    >
                                                        {MONTH_ORDER.map(m => <option key={m} value={m}>{m}</option>)}
                                                    </select>
                                                    {!isReadOnly && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-300 pointer-events-none" />}
                                                </td>
                                                {/* Fee Date (optional, for multi-voucher-per-month) */}
                                                <td data-row={rIdx} data-col={COL_FEE_DATE} className={`p-0 border-r border-b border-zinc-100 relative ${aCell(COL_FEE_DATE) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}>
                                                    <input
                                                        data-row={rIdx} data-col={COL_FEE_DATE}
                                                        type="date"
                                                        value={row.fee_date || ""}
                                                        disabled={isReadOnly}
                                                        onChange={(e) => updateRow(rIdx, "fee_date", e.target.value || undefined)}
                                                        onBlur={flushFeeDateSort}
                                                        onFocus={() => setActiveCell({ row: rIdx, col: COL_FEE_DATE })}
                                                        className={`w-full h-10 px-3 outline-none bg-transparent text-[12px] font-mono transition-colors
                                                            ${row.fee_date ? "text-primary font-semibold" : "text-zinc-300"}
                                                            ${isReadOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                                    />
                                                </td>

                                                <td className={`p-0 border-r border-b border-zinc-100 relative bg-zinc-50/10`}>
                                                    <div className="flex flex-col gap-1 px-4 py-2">
                                                        {row.installment_id && row.installment_fee_type_id !== Number(row.feeId) && (
                                                            <div className="flex items-center gap-1.5 p-1.5 bg-indigo-50/50 border border-indigo-100 rounded-lg">
                                                                <CreditCard className="h-2.5 w-2.5 text-indigo-500" />
                                                                <div className="flex flex-col">
                                                                    <span className="text-[8px] font-black text-indigo-600 uppercase tracking-tighter">
                                                                        {row.installment_fee_type_desc || "Merged Installment"}
                                                                    </span>
                                                                    {row.installment_amount && (
                                                                        <span className="text-[9px] font-bold text-indigo-400 font-mono">
                                                                            Added: Rs. {parseInt(row.installment_amount).toLocaleString()}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                        {row.bundle_id && (
                                                            <div className="flex items-center gap-1.5 p-1.5 bg-primary/5 border border-primary/10 rounded-lg group/bundle">
                                                                <Layers className="h-2.5 w-2.5 text-primary" />
                                                                <span className="text-[8px] font-black text-primary uppercase tracking-tighter truncate max-w-[100px]">
                                                                    Bundled: {row.bundle_name || "Pack"}
                                                                </span>
                                                                {access.can("bundle.manage") && (
                                                                <button
                                                                    onClick={(e) => { e.stopPropagation(); handleDissolveBundle(row.bundle_id!); }}
                                                                    className="opacity-0 group-hover/bundle:opacity-100 pointer-coarse:opacity-100 p-0 text-zinc-300 hover:text-rose-500 transition-all ml-auto"
                                                                    title="Dissolve Bundle"
                                                                >
                                                                    <Trash2 className="h-2.5 w-2.5" />
                                                                </button>
                                                                )}
                                                            </div>
                                                        )}
                                                        {/* Pending Actions */}
                                                        {pendingBundles.filter(pb => pb.member_ids.includes(row.__id)).map((pb, idx) => (
                                                            <div key={idx} className="flex items-center gap-1.5 p-1.5 bg-rose-500/5 border border-rose-500/10 rounded-lg group/bundle animate-pulse">
                                                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                                                <span className="text-[8px] font-black text-rose-600 uppercase tracking-tighter">
                                                                    {pb.bundle_name} (Pending)
                                                                </span>
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setPendingBundles(prev => prev.filter(p => p !== pb));
                                                                    }}
                                                                    className="opacity-0 group-hover/bundle:opacity-100 pointer-coarse:opacity-100 text-zinc-300 hover:text-rose-500 transition-all ml-auto"
                                                                    title="Remove Pending Bundle"
                                                                >
                                                                    <Trash2 className="h-2.5 w-2.5" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                        {!row.installment_id && !row.bundle_id && pendingBundles.filter(pb => pb.member_ids.includes(row.__id)).length === 0 && (
                                                            <span className="text-[9px] font-bold text-zinc-300 italic">— No Adjustments</span>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Status Column */}
                                                <td className={`p-0 border-r border-b border-zinc-100 relative`}>
                                                    <div className="flex flex-wrap items-center gap-1 px-4 py-2">
                                                        {row.status === "PAID" && (
                                                            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded-md">
                                                                <span className="h-1 w-1 rounded-full bg-emerald-500" />
                                                                <span className="text-[8px] font-black text-emerald-600 uppercase tracking-tighter text-nowrap">Paid</span>
                                                            </div>
                                                        )}
                                                        {row.status === "PARTIALLY_PAID" && (
                                                            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-cyan-500/10 border border-cyan-500/20 rounded-md">
                                                                <span className="h-1 w-1 rounded-full bg-cyan-500" />
                                                                <span className="text-[8px] font-black text-cyan-600 uppercase tracking-tighter text-nowrap">Partial</span>
                                                            </div>
                                                        )}
                                                        {row.status === "ISSUED" && (
                                                            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/10 border border-amber-500/20 rounded-md">
                                                                <span className="h-1 w-1 rounded-full bg-amber-500" />
                                                                <span className="text-[8px] font-black text-amber-600 uppercase tracking-tighter text-nowrap">Locked</span>
                                                            </div>
                                                        )}
                                                        {(!row.status || row.status === "NOT_ISSUED") && (
                                                            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-zinc-100 border border-zinc-200 rounded-md">
                                                                <span className="h-1 w-1 rounded-full bg-zinc-300" />
                                                                <span className="text-[8px] font-black text-zinc-400 uppercase tracking-tighter text-nowrap">Pending</span>
                                                            </div>
                                                        )}
                                                        {row.status === "WAIVED" && (
                                                            <div
                                                                title={row.waiveReason ? `Waived: ${row.waiveReason}` : "Waived — written off, never expected"}
                                                                className="flex items-center gap-1 px-1.5 py-0.5 bg-teal-500/10 border border-teal-500/20 rounded-md"
                                                            >
                                                                <span className="h-1 w-1 rounded-full bg-teal-500" />
                                                                <span className="text-[8px] font-black text-teal-600 uppercase tracking-tighter text-nowrap">Waived</span>
                                                            </div>
                                                        )}
                                                        {row.heldUnreleased && (
                                                            <div
                                                                title="Held — covering voucher not yet released to parents"
                                                                className="flex items-center gap-1 px-1.5 py-0.5 bg-violet-500/10 border border-violet-500/20 rounded-md"
                                                            >
                                                                <span className="h-1 w-1 rounded-full bg-violet-500" />
                                                                <span className="text-[8px] font-black text-violet-600 dark:text-violet-300 uppercase tracking-tighter text-nowrap">Unreleased</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                                <td data-row={rIdx} data-col={COL_AMOUNT} className={`p-0 border-r border-b border-zinc-100 ${aCell(COL_AMOUNT) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}>
                                                    <div className={`flex flex-col ${hasScholarshipPct ? "py-1" : ""}`}>
                                                        <div className="relative h-10 flex items-center">
                                                            <span className="pl-5 text-[10px] font-bold text-zinc-300">Rs.</span>
                                                            <input
                                                                data-row={rIdx} data-col={COL_AMOUNT}
                                                                type="number"
                                                                value={row.amount}
                                                                disabled={isReadOnly}
                                                                onChange={(e) => updateRow(rIdx, "amount", e.target.value)}
                                                                onFocus={() => setActiveCell({ row: rIdx, col: COL_AMOUNT })}
                                                                title={hasScholarshipPct ? "Amount after discount, before scholarship" : undefined}
                                                                className={`w-full h-full px-5 text-right font-mono font-medium text-[13px] outline-none bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-200 ${isReadOnly ? "cursor-not-allowed opacity-70" : ""}`}
                                                            />
                                                        </div>
                                                        {hasScholarshipPct && (
                                                            <div className="relative h-7 flex items-center border-t border-fuchsia-100 dark:border-fuchsia-900/40 mt-0.5">
                                                                <span className="pl-5 text-[8px] font-black text-fuchsia-500 uppercase tracking-wide shrink-0">Final:</span>
                                                                <input
                                                                    type="number"
                                                                    disabled={isReadOnly}
                                                                    step={1}
                                                                    value={Number.isFinite(finalAmountNum) ? finalAmountNum : ""}
                                                                    title="Final amount after scholarship (always a whole number) — editing this back-computes the amount above"
                                                                    onChange={(e) => {
                                                                        const enteredFinal = parseFloat(e.target.value);
                                                                        if (Number.isNaN(enteredFinal)) return;
                                                                        const newBeforeScholarship = Math.round(enteredFinal) / (1 - scholarshipPctNum / 100);
                                                                        updateRow(rIdx, "amount", newBeforeScholarship.toFixed(2));
                                                                    }}
                                                                    className={`w-full h-full pl-2 pr-5 text-right font-mono font-black text-[12px] outline-none bg-transparent text-fuchsia-600 dark:text-fuchsia-400 placeholder:text-zinc-200 ${isReadOnly ? "cursor-not-allowed opacity-70" : ""}`}
                                                                />
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                                {/* Scholarship % — MTF only (fee_type_id=1); enforced server-side too. */}
                                                {showScholarshipCol && (
                                                    <td data-row={rIdx} data-col={COL_SCHOLARSHIP} className={`p-0 border-b border-zinc-100 ${aCell(COL_SCHOLARSHIP) ? "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner" : ""}`}>
                                                        {Number(row.feeId) === 1 ? (
                                                            <div className="relative h-10 flex items-center">
                                                                <input
                                                                    data-row={rIdx} data-col={COL_SCHOLARSHIP}
                                                                    type="number"
                                                                    min={0}
                                                                    max={100}
                                                                    step="0.01"
                                                                    value={row.scholarshipPercentage || ""}
                                                                    disabled={isReadOnly}
                                                                    placeholder="0"
                                                                    onChange={(e) => updateRow(rIdx, "scholarshipPercentage", e.target.value)}
                                                                    onFocus={() => setActiveCell({ row: rIdx, col: COL_SCHOLARSHIP })}
                                                                    className={`w-full h-full pl-5 pr-6 text-right font-mono font-medium text-[13px] outline-none bg-transparent text-violet-700 dark:text-violet-300 placeholder:text-zinc-200 ${isReadOnly ? "cursor-not-allowed opacity-70" : ""}`}
                                                                />
                                                                <span className="absolute right-3 text-[10px] font-bold text-zinc-300 pointer-events-none">%</span>
                                                            </div>
                                                        ) : (
                                                            <div className="h-10 flex items-center justify-end pr-5">
                                                                <span className="text-[10px] font-bold text-zinc-200">—</span>
                                                            </div>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Bundle the selected heads */}
                        {selectedForBundling.length >= 2 && access.can("bundle.manage") && (
                            <div className="flex flex-wrap items-center gap-3 border-t border-line bg-brand-ink px-4 py-2.5 text-[13px] text-on-brand">
                                <span className="font-semibold text-white">Bundle {selectedForBundling.length} heads</span>
                                <select
                                    value={bundleNameInput}
                                    onChange={(e) => setBundleNameInput(e.target.value)}
                                    aria-label="Bundle name"
                                    className="h-8 max-w-full cursor-pointer rounded-lg border border-brand-line bg-brand-ink-2 px-2 text-white focus:outline-none focus:ring-2 focus:ring-on-brand-2 [&>option]:text-ink"
                                >
                                    <option value="" disabled>
                                        Pick a bundle name…
                                    </option>
                                    {bundleNames.map((bn) => (
                                        <option key={bn.id} value={bn.name}>
                                            {bn.name}
                                        </option>
                                    ))}
                                </select>
                                {distinctDates.length > 1 ? (
                                    <span className="inline-flex items-center gap-1.5 text-[12px] text-white">
                                        <AlertCircle className="h-3.5 w-3.5" aria-hidden /> Fee dates differ; bundled heads must share one
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1.5 text-[12px] tabular-nums">
                                        <Calendar className="h-3.5 w-3.5" aria-hidden />
                                        {distinctDates[0] !== "none" ? distinctDates[0] : "No fee date set"}
                                    </span>
                                )}
                                {(user?.role === "SUPER_ADMIN" || user?.role === "CAMPUS_ADMIN") && (
                                    <Link href="/fee-types/bundle-names" className="text-[12px] underline-offset-2 hover:text-white hover:underline">
                                        Manage bundle names
                                    </Link>
                                )}
                                <div className="ml-auto flex items-center gap-2">
                                    <Button
                                        variant="onInk"
                                        size="sm"
                                        onClick={() => {
                                            setSelectedForBundling([]);
                                            setBundleNameInput("");
                                        }}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        size="sm"
                                        onClick={handleCreateBundle}
                                        disabled={isCreatingBundle || distinctDates.length > 1}
                                        title={distinctDates.length > 1 ? "Bundled heads must share a fee date" : undefined}
                                    >
                                        {isCreatingBundle && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                                        Create bundle
                                    </Button>
                                </div>
                            </div>
                        )}

                        {/* Stats Summary */}
                        <div className="bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 px-6 py-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap gap-x-8 gap-y-3">
                                <div>
                                    <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Records</p>
                                    <p className="text-lg font-bold text-zinc-700 dark:text-zinc-300">{rows.length} <span className="text-xs font-medium text-zinc-400 ml-1">items</span></p>
                                </div>
                                <div className="hidden w-px h-8 bg-zinc-200 mt-2 lg:block" />
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Student</p>
                                    <p className="text-lg font-bold text-zinc-700 dark:text-zinc-300 truncate max-w-[200px]">{studentId || "—"}</p>
                                </div>
                                {discountRows.length > 0 && (
                                    <>
                                        <div className="hidden w-px h-8 bg-zinc-200 mt-2 lg:block" />
                                        <div>
                                            <p className="text-[10px] font-bold text-violet-400 uppercase tracking-widest mb-1">Discounts</p>
                                            <p className="text-lg font-bold text-violet-600">- PKR {Math.round(discountRows.reduce((s, d) => s + parseFloat(d.amount || "0"), 0)).toLocaleString()}</p>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="sm:text-right">
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Total Annual Charges</p>
                                <div className="flex items-baseline gap-2 sm:justify-end">
                                    <span className="text-zinc-300 font-mono text-sm">PKR</span>
                                    <span className="text-2xl font-black text-zinc-900 dark:text-zinc-100 tracking-tight tabular-nums">
                                        {Math.round(grandTotal).toLocaleString()}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </Panel>

            {/* Caution Fee Refund — class_id 14 (O-3) students carry a REFUNDABLE/ADJUSTABLE
                CAUTION FEE from admission that only surfaces here, since it lives under an old
                academic_year and won't show in the current schedule fetch. */}
            {cautionFeeHistory.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-warn-tint px-4 py-3" role="status">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-warn" aria-hidden />
                    <p className="min-w-[200px] flex-1 text-[13px] text-ink">
                        <span className="font-semibold">
                            Refundable caution fee: Rs {fmtRs(parseFloat(cautionFeeHistory[0].amount_paid || cautionFeeHistory[0].amount || "0"))}
                        </span>
                        <span className="text-ink-2">
                            {" "}
                            paid {cautionFeeHistory[0].fee_date ? new Date(cautionFeeHistory[0].fee_date).toLocaleDateString() : "at admission"} (AY {cautionFeeHistory[0].academic_year}).
                            Clear every other due except the last month, then refund it against that month.
                        </span>
                    </p>
                    {access.can("discount.manage") && (
                        <Button size="sm" onClick={handleAddCautionRefund} disabled={isAddingCautionRefund}>
                            {isAddingCautionRefund && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                            Add caution fee refund
                        </Button>
                    )}
                </div>
            )}

            {/* Discounts and installment plans, side by side. Merged installment
                heads already show in the grid, so only plans with a standalone
                head are listed here. */}
            {(discountRows.length > 0 || plansWithStandalone.length > 0) && (
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                    {discountRows.length > 0 && (
                        <Panel className="overflow-hidden">
                            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                                <h2 className="text-[15px] font-semibold text-ink">Discounts</h2>
                                <span className="text-[13px] font-semibold tabular-nums text-ink">− Rs {fmtRs(discountTotal)}</span>
                            </div>
                            <ul>
                                {discountRows.map((dr) => (
                                    <li key={dr.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-medium text-ink">{dr.title}</span>
                                            <span className="block text-[12px] tabular-nums text-ink-3">
                                                {monthNameOf(dr.target_month) || "—"}
                                                {dr.fee_date ? ` · ${dr.fee_date}` : ""}
                                            </span>
                                        </span>
                                        <span className="text-[13px] tabular-nums text-ink">− {Math.round(parseFloat(dr.amount)).toLocaleString()}</span>
                                        {access.can("discount.manage") && (
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteDiscount(dr.id)}
                                                disabled={isDeletingDiscountId === dr.id}
                                                title="Remove this discount"
                                                aria-label={`Remove ${dr.title}`}
                                                className="rounded-lg p-1 text-ink-3 transition-colors duration-100 hover:bg-bad-tint hover:text-bad disabled:cursor-not-allowed disabled:opacity-40"
                                            >
                                                {isDeletingDiscountId === dr.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    )}

                    {plansWithStandalone.length > 0 && (
                        <Panel className="overflow-hidden">
                            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                                <h2 className="text-[15px] font-semibold text-ink">Installment plans</h2>
                                <span className="text-[12px] tabular-nums text-ink-3">
                                    {plansWithStandalone.length} plan{plansWithStandalone.length === 1 ? "" : "s"} · {selectedYear}
                                </span>
                            </div>
                            {plansWithStandalone.map((plan) => {
                                const standaloneHeads = plan.heads.filter((h) => !h.is_merged);
                                const paidCount = standaloneHeads.filter((h) => h.status === "PAID" || h.status === "PARTIALLY_PAID").length;
                                const issuedCount = standaloneHeads.filter((h) => h.status === "ISSUED").length;
                                const pendingCount = standaloneHeads.filter((h) => h.status === "NOT_ISSUED").length;
                                const waivedCount = standaloneHeads.filter((h) => h.status === "WAIVED").length;
                                // Deleting the plan operates on every head (merged ones included), so the
                                // disable check must consider the whole plan, not just the standalone rows shown here.
                                const anyPaidInPlan = plan.heads.some((h) => h.status === "PAID" || h.status === "PARTIALLY_PAID");
                                const isDeleting = isDeletingPlanId === plan.id;
                                const counts = [
                                    paidCount > 0 && `${paidCount} paid`,
                                    issuedCount > 0 && `${issuedCount} issued`,
                                    pendingCount > 0 && `${pendingCount} pending`,
                                    waivedCount > 0 && `${waivedCount} waived`,
                                ]
                                    .filter(Boolean)
                                    .join(" · ");
                                return (
                                    <section key={plan.id} className="border-b border-line px-4 py-3 last:border-0">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-[13px] font-semibold text-ink">{plan.fee_type_desc}</p>
                                                <p className="text-[12px] tabular-nums text-ink-3">
                                                    {standaloneHeads.length} heads · Rs {fmtRs(plan.total_amount)} total{counts ? ` · ${counts}` : ""}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-1">
                                                {access.can("installment.manage") && (
                                                    <Button size="sm" variant="ghost" onClick={() => handleOpenEditPlan(plan)}>
                                                        <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                                                    </Button>
                                                )}
                                                {access.can("installment.manage") && (
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => handleDeletePlan(plan.id)}
                                                        disabled={isDeleting || anyPaidInPlan}
                                                        title={anyPaidInPlan ? "Cannot delete: some heads are already paid" : "Delete entire plan"}
                                                    >
                                                        {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
                                                        Delete plan
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                            {standaloneHeads.map((head) => {
                                                const st = HEAD_STATUS[head.status] ?? { label: head.status, tone: "muted" as Tone };
                                                return (
                                                    <div key={head.id} className="rounded-lg bg-sunken px-3 py-2.5">
                                                        <p className="text-[12px] tabular-nums text-ink-3">
                                                            {monthNameOf(head.target_month) || "—"}
                                                            {head.fee_date ? ` · ${String(head.fee_date).slice(0, 10)}` : ""}
                                                        </p>
                                                        <p className="text-[15px] font-bold tabular-nums text-ink">{Math.round(head.amount).toLocaleString()}</p>
                                                        <Status tone={st.tone}>{st.label}</Status>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                );
                            })}
                        </Panel>
                    )}
                </div>
            )}

            {/* Rare and risky: kept out of the way */}
            {studentId && (canResetAllHeads || canTransferHeads) && (
                <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                    {canTransferHeads && (
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowTransferModal(true)}
                            title="Danger zone: move fee heads into a different academic year (for students who changed term systems)"
                        >
                            <Repeat className="h-3.5 w-3.5" aria-hidden /> Transfer heads to another year
                        </Button>
                    )}
                    {canResetAllHeads && (
                        <Button variant="ghost" size="sm" onClick={() => setShowResetModal(true)} title="Danger zone: reset all fee heads">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Reset all heads
                        </Button>
                    )}
                </div>
            )}

            {/* ── Sheets ── */}

            {/* Add Discount */}
            {showDiscountModal && access.can("discount.manage") && (
                <Modal
                    title="Add discount"
                    subtitle={`Saved as soon as you add it · ${selectedYear}`}
                    icon={Minus}
                    onClose={() => setShowDiscountModal(false)}
                    footer={
                        <>
                            <Button onClick={() => setShowDiscountModal(false)}>Done</Button>
                            <Button variant="primary" onClick={handleAddDiscount} disabled={isSavingDiscount}>
                                {isSavingDiscount ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                                Add discount
                            </Button>
                        </>
                    }
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <FieldLabel htmlFor="disc-preset">Discount preset</FieldLabel>
                            <Select
                                id="disc-preset"
                                value={discountForm.discount_type_id}
                                onChange={(v) => setDiscountForm((f) => ({ ...f, discount_type_id: v === "" ? "" : Number(v), custom_title: "" }))}
                            >
                                <option value="">Custom, no preset</option>
                                {discountPresets.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.title}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        {discountForm.discount_type_id === "" && (
                            <div className="sm:col-span-2">
                                <FieldLabel htmlFor="disc-title">Custom title</FieldLabel>
                                <input
                                    id="disc-title"
                                    type="text"
                                    placeholder="e.g. STAFF SIBLING DISCOUNT"
                                    value={discountForm.custom_title}
                                    onChange={(e) => setDiscountForm((f) => ({ ...f, custom_title: e.target.value.toUpperCase() }))}
                                    className={cx(inputCls, "uppercase")}
                                />
                            </div>
                        )}
                        <div>
                            <FieldLabel htmlFor="disc-amount">Amount (Rs)</FieldLabel>
                            <input
                                id="disc-amount"
                                type="number"
                                min="0"
                                placeholder="0"
                                value={discountForm.amount}
                                onChange={(e) => setDiscountForm((f) => ({ ...f, amount: e.target.value }))}
                                className={cx(inputCls, "tabular-nums")}
                            />
                        </div>
                        <div>
                            <FieldLabel htmlFor="disc-month">Month</FieldLabel>
                            <Select id="disc-month" value={discountForm.target_month} onChange={(v) => setDiscountForm((f) => ({ ...f, target_month: Number(v) }))}>
                                {MONTH_ORDER.map((m) => (
                                    <option key={m} value={MONTH_TO_NUM[m]}>
                                        {m}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div className="sm:col-span-2">
                            <FieldLabel htmlFor="disc-date">Fee date (optional)</FieldLabel>
                            <input
                                id="disc-date"
                                type="date"
                                value={discountForm.fee_date}
                                onChange={(e) => setDiscountForm((f) => ({ ...f, fee_date: e.target.value }))}
                                className={cx(inputCls, "tabular-nums sm:max-w-[240px]")}
                            />
                        </div>
                    </div>
                </Modal>
            )}

            {/* Universal Scholarship — sets one percentage on every existing MTF row */}
            {showScholarshipModal && access.can("scholarship.manage") && (
                <Modal
                    title="Set scholarship"
                    subtitle={`Unissued MTF months · ${selectedYear}`}
                    icon={GraduationCap}
                    onClose={() => setShowScholarshipModal(false)}
                    footer={
                        <>
                            <Button onClick={() => setShowScholarshipModal(false)}>Cancel</Button>
                            <Button variant="primary" onClick={handleApplyScholarship} disabled={isSavingScholarship}>
                                {isSavingScholarship ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <GraduationCap className="h-4 w-4" aria-hidden />}
                                Apply to all MTF
                            </Button>
                        </>
                    }
                >
                    <div className="space-y-4">
                        <p
                            className="text-[13px] text-ink-2"
                            title="A one-time bulk update. Fee heads added later in the year won't inherit it automatically; run this again if needed."
                        >
                            Saves this percentage now on every MTF month in {selectedYear} that isn&apos;t issued yet.
                        </p>
                        {scholarshipLockedRows.length > 0 && (
                            <Banner tone="warn" icon={AlertTriangle}>
                                <span className="font-semibold text-ink">
                                    {scholarshipOpenCount} month(s) will change. {scholarshipLockedRows.length} already issued, paid or waived month(s) won&apos;t:
                                </span>{" "}
                                {scholarshipLockedRows
                                    .map((r) => `${MONTHS.find((m) => MONTH_TO_NUM[m] === r.target_month)?.slice(0, 3) ?? r.target_month} (${(r.status ?? "").toLowerCase().replace("_", " ")})`)
                                    .join(", ")}
                                . To include one, cancel its voucher first.
                            </Banner>
                        )}
                        <div>
                            <FieldLabel htmlFor="sch-preset">Scholarship preset</FieldLabel>
                            <Select
                                id="sch-preset"
                                value={scholarshipForm.scholarship_type_id}
                                onChange={(v) => setScholarshipForm((f) => ({ ...f, scholarship_type_id: v === "" ? "" : Number(v), custom_title: "" }))}
                            >
                                <option value="">Custom, no preset</option>
                                {scholarshipPresets.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.title}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        {scholarshipForm.scholarship_type_id === "" && (
                            <div>
                                <FieldLabel htmlFor="sch-title">Custom title</FieldLabel>
                                <input
                                    id="sch-title"
                                    type="text"
                                    placeholder="e.g. MERIT SCHOLARSHIP"
                                    value={scholarshipForm.custom_title}
                                    onChange={(e) => setScholarshipForm((f) => ({ ...f, custom_title: e.target.value.toUpperCase() }))}
                                    className={cx(inputCls, "uppercase")}
                                />
                            </div>
                        )}
                        <div>
                            <FieldLabel htmlFor="sch-pct">Scholarship (%)</FieldLabel>
                            <div className="relative sm:max-w-[200px]">
                                <input
                                    id="sch-pct"
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.01"
                                    placeholder="0"
                                    value={scholarshipForm.scholarship_percentage}
                                    onChange={(e) => setScholarshipForm((f) => ({ ...f, scholarship_percentage: e.target.value }))}
                                    className={cx(inputCls, "pr-8 tabular-nums")}
                                />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">%</span>
                            </div>
                        </div>
                    </div>
                </Modal>
            )}

            {/* Bulk Operations Drawer */}
            <BulkOperationsDrawer
                isOpen={showBulkDrawer && access.can("bulk_ops.view")}
                onClose={() => setShowBulkDrawer(false)}
            />

            {/* Finance Audit Drawer */}
            <FinanceAuditDrawer
                isOpen={showAuditDrawer && access.can("audit.view")}
                onClose={() => setShowAuditDrawer(false)}
                studentId={studentId ? (Number(studentId.match(/\d+$/)?.[0]) || null) : null}
                studentName={searchQuery.split(/\s\(/)[0] || ""}
            />

            {/* Edit Installment Plan */}
            {editingPlan && access.can("installment.manage") && (
                <Modal
                    title="Edit installment plan"
                    subtitle={`${editingPlan.fee_type_desc} · Rs ${fmtRs(editingPlan.total_amount)}`}
                    icon={Pencil}
                    width={640}
                    onClose={() => setEditingPlan(null)}
                    footer={
                        <>
                            <Button onClick={() => setEditingPlan(null)}>Cancel</Button>
                            <Button variant="primary" onClick={handleSavePlanEdit} disabled={isSavingPlan}>
                                {isSavingPlan && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                                Save changes
                            </Button>
                        </>
                    }
                >
                    <p className="mb-3 text-[13px] text-ink-3">Only pending heads can be edited.</p>
                    <ul className="divide-y divide-line rounded-xl border border-line">
                        {editPlanHeads.map((head, idx) => {
                            const monthName = monthNameOf(head.target_month) || `Month ${head.target_month}`;
                            const isEditable = head.status === "NOT_ISSUED";
                            const st = HEAD_STATUS[head.status] ?? { label: head.status, tone: "muted" as Tone };
                            return (
                                <li key={head.id} className="px-4 py-3">
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-3 text-[13px]">
                                            <span className="font-semibold text-ink">
                                                #{idx + 1} · {monthName}
                                            </span>
                                            {isEditable ? <Status tone="info">Editable</Status> : <Status tone={st.tone}>{st.label}</Status>}
                                        </span>
                                        {isEditable && (
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteHead(head.id)}
                                                disabled={isDeletingHeadId === head.id}
                                                title="Remove this installment head"
                                                aria-label={`Remove the ${monthName} installment head`}
                                                className="rounded-lg p-1 text-ink-3 transition-colors duration-100 hover:bg-bad-tint hover:text-bad disabled:cursor-not-allowed disabled:opacity-40"
                                            >
                                                {isDeletingHeadId === head.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div>
                                            <FieldLabel htmlFor={`plan-head-${head.id}-date`}>Fee date</FieldLabel>
                                            <input
                                                id={`plan-head-${head.id}-date`}
                                                type="date"
                                                value={head.fee_date}
                                                disabled={!isEditable}
                                                title={!isEditable ? "Only pending heads can be edited" : undefined}
                                                onChange={(e) => setEditPlanHeads((prev) => prev.map((h, i) => (i === idx ? { ...h, fee_date: e.target.value } : h)))}
                                                className={cx(inputCls, "tabular-nums")}
                                            />
                                        </div>
                                        <div>
                                            <FieldLabel htmlFor={`plan-head-${head.id}-amount`}>Amount (Rs)</FieldLabel>
                                            <input
                                                id={`plan-head-${head.id}-amount`}
                                                type="number"
                                                value={head.amount}
                                                disabled={!isEditable}
                                                title={!isEditable ? "Only pending heads can be edited" : undefined}
                                                onChange={(e) => setEditPlanHeads((prev) => prev.map((h, i) => (i === idx ? { ...h, amount: e.target.value } : h)))}
                                                className={cx(inputCls, "tabular-nums")}
                                            />
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </Modal>
            )}

            {/* Transfer Fee Heads to Another Year */}
            <TransferHeadsModal
                open={showTransferModal && canTransferHeads}
                onClose={() => setShowTransferModal(false)}
                onTransferred={() => {
                    if (selectedClassId !== "") {
                        fetchFeeSchedule(Number(selectedClassId), selectedCampusId, studentId, selectedYear);
                    }
                }}
                candidates={rows
                    .filter(r => r.dbId != null)
                    .map(r => ({
                        dbId: r.dbId as number,
                        feeDescription: r.feeDescription,
                        target_month: r.target_month,
                        amount: r.amount,
                        status: r.status,
                    }))}
                studentName={searchQuery.split(/\s\(/)[0] || "Student"}
                grNumber={null}
                currentAcademicYear={selectedYear}
                currentClassTermStartMonth={selectedClass?.term_start_month ?? 8}
            />

            {/* Bulk Update Tuition */}
            {showTuitionModal && canEditSchedule && (
                <Modal
                    title="Update tuition"
                    subtitle="Every MTF row that isn't issued, paid or waived"
                    icon={Pencil}
                    width={440}
                    onClose={() => setShowTuitionModal(false)}
                    footer={
                        <>
                            <Button onClick={() => setShowTuitionModal(false)}>Cancel</Button>
                            <Button variant="primary" onClick={handleBulkUpdateTuition} disabled={!tuitionAmount} title={!tuitionAmount ? "Enter an amount" : undefined}>
                                Apply changes
                            </Button>
                        </>
                    }
                >
                    <FieldLabel htmlFor="tuition-amount">New monthly tuition (Rs)</FieldLabel>
                    <input
                        id="tuition-amount"
                        type="number"
                        min="0"
                        placeholder="0"
                        value={tuitionAmount}
                        onChange={(e) => setTuitionAmount(e.target.value)}
                        className={cx(inputCls, "tabular-nums")}
                        autoFocus
                    />
                    <p className="mt-1.5 text-[12px] text-ink-3">Changes the grid; save the schedule to keep it.</p>
                </Modal>
            )}

            {/* Reset All Heads confirmation */}
            {showResetModal && canResetAllHeads && (
                <Modal
                    title="Reset all fee heads?"
                    subtitle="Destructive. This cannot be undone."
                    icon={AlertTriangle}
                    onClose={() => {
                        if (!isResetting) setShowResetModal(false);
                    }}
                    footer={
                        <>
                            <Button onClick={() => setShowResetModal(false)} disabled={isResetting}>
                                Cancel
                            </Button>
                            <Button variant="danger" onClick={handleResetAllHeads} disabled={isResetting}>
                                {isResetting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                                Reset everything
                            </Button>
                        </>
                    }
                >
                    <p className="text-[14px] text-ink-2">
                        For <span className="font-semibold text-ink">{searchQuery.split(/\s\(/)[0] || `Student CC ${studentId}`}</span>, this permanently:
                    </p>
                    <ul className="mt-3 space-y-2">
                        {[
                            { label: "Deletes all deposits", detail: "Payment records and deposit allocations are erased" },
                            { label: "Deletes all vouchers", detail: "Voucher heads and arrear surcharge records are removed" },
                            { label: "Resets every fee head to Not issued", detail: "Clears issue date, due date, validity date and amount paid on every row" },
                        ].map((item) => (
                            <li key={item.label} className="flex items-start gap-2.5 text-[13px]">
                                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-bad" aria-hidden />
                                <span>
                                    <span className="font-semibold text-ink">{item.label}.</span> <span className="text-ink-2">{item.detail}.</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-3 text-[13px] text-ink-3">The fee schedule rows stay; only payment and voucher history is erased.</p>
                </Modal>
            )}

            {/* Installment plan wizard */}
            <InstallmentModal
                isOpen={isInstallmentModalOpen && access.can("installment.manage")}
                onClose={() => setIsInstallmentModalOpen(false)}
                onSuccess={() => { refreshStudentFeeData(); }}
                studentId={Number(studentId)}
                studentName={searchQuery.split(/\s\(/)[0] || "Student"}
                existingFees={rows}
                academicYear={selectedYear}
            />
        </div>
    );
}

export default function StudentwiseFeePage() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center gap-2 py-24 text-[13px] text-ink-3">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
                </div>
            }
        >
            <StudentwiseFeeEditor />
        </Suspense>
    );
}
