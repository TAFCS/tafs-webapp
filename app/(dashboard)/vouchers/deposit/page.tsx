"use client";

import { voucherDateError } from "@/lib/voucher-date-order";
import { useState, useEffect, useRef, Fragment, Suspense } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import {
    Search, Loader2, AlertCircle, FileText,
    RefreshCw, CheckCircle2, Clock, XCircle, Receipt,
    Hash, SlidersHorizontal, ShieldAlert,
    ChevronLeft, ChevronRight, Wallet, UserCircle, UserSearch, Ban, X,
    Stamp, Split, Calendar, Hourglass, Undo2
} from "lucide-react";
import api from "@/lib/api";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { buildVoucherFilename } from "@/lib/voucher-filename";
import { MANUAL_PAYMENT_METHODS } from "@/lib/payment-methods";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import { useReceiveDepositAccess } from "@/hooks/use-receive-deposit-access";
import { fetchSections } from "@/store/slices/sectionsSlice";
import { fetchVouchers, fetchVouchersByStudent, VoucherItem, clearVouchers } from "@/store/slices/vouchersSlice";
import toast from "react-hot-toast";
import { bankAccountsService, type BankAccount } from "@/lib/bank-accounts.service";
// SHARED voucher-issuance settings form — the SAME component /fee-challan uses.
// Any setting added here / on /fee-challan must be threaded through BOTH the
// create-voucher and split-partially-paid backends. See the banner in
// VoucherSettingsPanel.tsx.
import { PayImmediateDatesNote } from "@/features/vouchers/components/PayImmediateDatesNote";
import VoucherSettingsPanel, {
    defaultVoucherSettings,
    type VoucherSettings,
} from "@/features/vouchers/components/VoucherSettingsPanel";
// "Unreleased" = held / pending-release voucher (released_to_parent_at == null).
import { isVoucherHeld, RevisedBadge, UnreleasedBadge } from "@/features/vouchers/components/held-voucher";
import { compareArrearGroups, type ArrearGroupOrderKey } from "@/features/vouchers/arrear-group-order";
import { ExamAutoReleaseLine, announceAutoRelease } from "./ExamAutoReleaseLine";
import { announceRunRelease } from "./runReleaseNotice";
import { useNoticeCheck } from "@/components/notice-check";
import { previewVoucherNotice } from "@/lib/notice-previews";



// ─── Dev flags ───────────────────────────────────────────────────────────────
// Set to false before going to production.
const DEV_ALLOW_VOID_DEPOSITS = false;
// Kill switch: set to true to re-enable discount rows in the voucher UI.
const DEV_SHOW_DISCOUNTS = true;

// ─── Constants ──────────────────────────────────────────────────────────────

// TAFSD-618: multi-select (webapp Rule 1). Nothing picked means all statuses.
const STATUS_OPTIONS = [
    { value: "UNPAID", label: "Unpaid", icon: Clock, color: "text-amber-500" },
    { value: "PARTIALLY_PAID", label: "Partially Paid", icon: FileText, color: "text-blue-500" },
    { value: "PAID", label: "Paid", icon: CheckCircle2, color: "text-emerald-500" },
    { value: "OVERDUE", label: "Overdue", icon: XCircle, color: "text-rose-500" },
    { value: "VOID", label: "Void", icon: Ban, color: "text-zinc-400" },
    { value: "EXPIRED", label: "Expired", icon: Hourglass, color: "text-orange-400" },
    { value: "WAIVED", label: "Waived", icon: Ban, color: "text-teal-500" },
];

const PAGE_SIZE_OPTIONS = [20, 50, 100];

const MONTH_NAMES = [
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Fetch a stored voucher PDF and hand it to the browser as a download, falling
 * back to opening it in a tab when the blob fetch is blocked. One copy shared by
 * the split flow (PAID receipt + balance challan) and the waive flow (WAIVED
 * challan) so the download behaviour can't drift between them.
 */
async function downloadPdf(url: string, filename: string) {
    try {
        const res = await fetch(url);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
    } catch {
        window.open(url, "_blank");
    }
}

function formatDate(dateStr: string | null | undefined) {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-PK", {
        day: "2-digit", month: "short", year: "numeric",
    });
}

function getStatusConfig(status: string | null) {
    switch (status) {
        case "PAID":
            return { label: "Paid", classes: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800" };
        case "PARTIALLY_PAID":
            return { label: "Partially Paid", classes: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800" };
        case "OVERDUE":
            return { label: "Overdue", classes: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/20 dark:text-rose-400 dark:border-rose-800" };
        case "VOID":
            return { label: "Void", classes: "bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-800/40 dark:text-zinc-500 dark:border-zinc-700" };
        case "EXPIRED":
            return { label: "Expired", classes: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/20 dark:text-orange-400 dark:border-orange-800" };
        case "WAIVED":
            return { label: "Waived", classes: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/20 dark:text-teal-400 dark:border-teal-800" };
        default:
            return { label: "Unpaid", classes: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800" };
    }
}

// ─── Deposit Modal ───────────────────────────────────────────────────────────

interface DepositModalProps {
    voucher: VoucherItem;
    onClose: () => void;
    onSuccess: () => void;
}

function DepositModal({ voucher, onClose, onSuccess }: DepositModalProps) {
    const access = useReceiveDepositAccess();
    // Guard: do not allow deposit on a VOID voucher (bypassed in dev mode). EXPIRED
    // vouchers are allowed through — the form below shows a "fill at own risk" warning instead.
    if (!DEV_ALLOW_VOID_DEPOSITS && voucher.status === "VOID") {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-sm animate-in fade-in duration-200">
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                    <div className="px-8 py-6 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-900/50">
                        <div className="flex items-center gap-4">
                            <div className="h-12 w-12 bg-zinc-200/60 dark:bg-zinc-800 rounded-2xl flex items-center justify-center">
                                <Ban className="h-6 w-6 text-zinc-500" />
                            </div>
                            <div>
                                <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">Voucher Voided</h2>
                                <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Voucher #{voucher.id} • {voucher.students.full_name}</p>
                            </div>
                        </div>
                        <button onClick={onClose} className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-xl transition-colors">
                            <X className="h-5 w-5 text-zinc-400" />
                        </button>
                    </div>
                    <div className="p-8 space-y-4">
                        <div className="flex items-start gap-4 p-5 bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/40 rounded-2xl">
                            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                                <p className="text-sm font-black text-amber-800 dark:text-amber-300">This voucher has been superseded</p>
                                <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                                    The unpaid fee heads from this voucher have been rolled into a newer voucher. Please locate that voucher and record the deposit against it to avoid double-payment.
                                </p>
                            </div>
                        </div>
                    </div>
                    <div className="px-8 py-6 border-t border-zinc-100 dark:border-zinc-900 bg-zinc-50/50 dark:bg-zinc-900/50 flex justify-end">
                        <button onClick={onClose} className="px-6 py-2.5 text-sm font-bold text-zinc-500 hover:text-zinc-700 transition-colors">
                            Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const isExpired = voucher.status === "EXPIRED";
    const [amount, setAmount] = useState<string>("");
    const [isSaving, setIsSaving] = useState(false);
    const [fillingMode, setFillingMode] = useState<"auto" | "manual">("auto");
    const [manualDistributions, setManualDistributions] = useState<Record<number, string>>({});
    const [manualLateFee, setManualLateFee] = useState<string>("0");
    const [surchargeDistributions, setSurchargeDistributions] = useState<Record<number, string>>({});
    const [paymentMethod, setPaymentMethod] = useState<string>("cash");
    const [referenceNumber, setReferenceNumber] = useState<string>("");
    // TAFSD-421: family credit. The backend decides everything; these only drive the form.
    const [familyCredit, setFamilyCredit] = useState<{ can_hold_credit: boolean; balance: number } | null>(null);
    const [payFromCredit, setPayFromCredit] = useState(false);
    // TAFSD-630: "Don't release yet": a statement of entry / admit card this payment clears is issued and printed here.
    const [holdExamDocs, setHoldExamDocs] = useState(false);
    const [keepExcess, setKeepExcess] = useState(false);

    // Order comes from the backend: group by fee type, groups by priority,
    // heads within a group by target month (see normalizeVoucher / voucher-head-order.util.ts).
    const allHeads = voucher.voucher_heads || [];

    // Discount heads have is_discount=true and net_amount<0 — separate them so they
    // are displayed as deductions and never included in deposit distribution.
    const isDiscountHead = (h: typeof allHeads[0]) => h.student_fees?.is_discount === true || Number(h.net_amount ?? 0) < 0;
    const heads = allHeads.filter(h => !isDiscountHead(h));
    const discountHeads = allHeads.filter(h => isDiscountHead(h));

    // ── Waivers ──────────────────────────────────────────────────────────────
    // Three shapes reach this modal and they are NOT the same thing:
    //
    //   WHOLLY WAIVED (voucher.status === 'WAIVED') — either the voucher was
    //     issued and then written off (POST /v1/vouchers/:id/waive), or every
    //     head was already WAIVED when it was generated (issueAsWaived). The two
    //     routes are deliberately identical in the result: the heads read
    //     NORMALLY at their full amounts and a WAIVED stamp says the whole
    //     challan is written off. Nothing here is collectable, so the modal
    //     opens read-only — recordDeposit rejects a WAIVED voucher regardless.
    //
    //   PARTIALLY WAIVED — some heads written off, the rest still payable. No
    //     stamp, because most of the voucher IS payable. The written-off heads
    //     are struck through, excluded from the total, and take no distribution.
    //
    //   Neither — an ordinary voucher, untouched by any of this.
    //
    // Both halves of the test matter: waiveVoucher sets voucher_heads.waived,
    // while a head billed onto a later voucher after a loose-head waiver carries
    // it on student_fees.status.
    const isWaivedHead = (h: typeof allHeads[0]) =>
        h.waived === true || h.student_fees?.status === "WAIVED";
    const wholeVoucherWaived = voucher.status === "WAIVED";
    // Struck-out rows exist only on a mixed voucher. On a wholly-waived one every
    // head would qualify, and striking out the entire table under a WAIVED stamp
    // is noise — the stamp already carries the message.
    const isStruckOut = (h: typeof allHeads[0]) => !wholeVoucherWaived && isWaivedHead(h);
    // What the voucher actually asks for. Drives the Total row so it agrees with
    // the challan, which builds total_payable without the waived heads.
    const payableHeads = heads.filter(h => !isStruckOut(h));

    // Arrear surcharges from the voucher
    const arrearSurcharges = (voucher.voucher_arrear_surcharges || []).filter(s => !s.waived);
    const waivedSurcharges = (voucher.voucher_arrear_surcharges || []).filter(s => s.waived);
    const getSurchargeBalance = (s: typeof arrearSurcharges[0]) =>
        Math.max(Number(s.amount) - Number(s.amount_paid ?? 0), 0);
    const totalArrearSurchargeBalance = arrearSurcharges.reduce((sum, s) => sum + getSurchargeBalance(s), 0);

    const MONTH_LABELS = ["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const getSurchargeLabel = (s: typeof arrearSurcharges[0]) => {
        const m = s.arrear_month;
        return MONTH_LABELS[m] || String(m);
    };

    const voucherFeeDate = voucher.fee_date ? new Date(voucher.fee_date) : null;
    const isArrearHead = (h: typeof heads[0]) => {
        if (!voucherFeeDate || !h.student_fees?.fee_date) return false;
        return new Date(h.student_fees.fee_date) < voucherFeeDate;
    };
    const arrearHeads = heads.filter(h => isArrearHead(h));
    const currentHeads = heads.filter(h => !isArrearHead(h));
    const arrearCount = arrearHeads.length;

    // Month label for the current-month divider header. target_month wins, then
    // the raw month, then the voucher's own fee_date.
    const currentMonthNum =
        currentHeads[0]?.student_fees?.target_month ??
        currentHeads[0]?.student_fees?.month ??
        voucher.month ??
        (voucher.fee_date ? new Date(voucher.fee_date).getUTCMonth() + 1 : 0);
    const currentYearLabel = voucher.fee_date ? String(new Date(voucher.fee_date).getUTCFullYear()) : "";
    const currentMonthLabel = currentMonthNum
        ? `${MONTH_NAMES[currentMonthNum] || currentMonthNum}${currentYearLabel ? " " + currentYearLabel : ""}`
        : "Current";

    // Pair each arrear head with the surcharge for its own TARGET MONTH, so the
    // table reads ARREAR HEAD → its surcharge, ARREAR HEAD → its surcharge,
    // ... rather than all arrear heads followed by all surcharges in bulk.
    // The group key is (academic year, target month) — the same key the backend
    // groups on when it raises one surcharge per distinct arrear month (see
    // distinctGroups in VouchersService). Keying on fee_date instead would split
    // a single arrear month across buckets whenever its heads were billed on
    // different dates, leaving all but one of them under a surcharge-less header.
    const dateKey = (d?: string | null) => d ? new Date(d).toISOString().split("T")[0] : null;
    const monthKey = (year?: string | null, month?: number | null) => `${year ?? ""}_${month ?? ""}`;
    const headMonthKey = (h: typeof arrearHeads[0]) => {
        const sf = h.student_fees;
        const d = sf?.fee_date ? new Date(sf.fee_date) : null;
        return monthKey(
            sf?.academic_year ?? (d ? String(d.getUTCFullYear()) : null),
            sf?.target_month ?? sf?.month ?? (d ? d.getUTCMonth() + 1 : null),
        );
    };
    // dateKey is no longer the identity — it is kept as the first fee_date seen in
    // the group, purely as the fallback the month/year header label reads from.
    const arrearGroups: { key: string; dateKey: string | null; heads: typeof arrearHeads; surcharges: typeof arrearSurcharges }[] = [];
    const groupFor = (key: string, date: string | null) => {
        let group = arrearGroups.find(g => g.key === key);
        if (!group) { group = { key, dateKey: date, heads: [], surcharges: [] }; arrearGroups.push(group); }
        return group;
    };
    arrearHeads.forEach(h => groupFor(headMonthKey(h), dateKey(h.student_fees?.fee_date)).heads.push(h));
    arrearSurcharges.forEach(s => groupFor(monthKey(s.arrear_year, s.arrear_month), dateKey(s.arrear_fee_date)).surcharges.push(s));
    // Heads arrive in fee-type order, so arrival order is not month order —
    // sort the months: fee_date, then target month, then id (TAFSD-279).
    // Auto-fill walks arrearGroups too, so it fills in the order shown.
    const groupOrderKey = (g: typeof arrearGroups[0]): ArrearGroupOrderKey => {
        const dates = [
            ...g.heads.map(h => dateKey(h.student_fees?.fee_date)),
            ...g.surcharges.map(s => dateKey(s.arrear_fee_date)),
        ].filter((d): d is string => !!d).sort();
        const sf = g.heads[0]?.student_fees;
        const s = g.surcharges[0];
        const ids = g.heads.map(h => h.student_fees?.id).filter((id): id is number => id != null);
        return {
            feeDate: dates[0] ?? null,
            month: sf?.target_month ?? sf?.month ?? s?.arrear_month ?? null,
            academicYear: sf?.academic_year ?? s?.arrear_year ?? null,
            termStartMonth: sf?.term_start_month ?? null,
            minFeeId: ids.length ? Math.min(...ids) : null,
        };
    };
    arrearGroups.sort((a, b) => compareArrearGroups(groupOrderKey(a), groupOrderKey(b)));

    const sfNetAmt = (h: typeof heads[0]) => Number(h.student_fees?.amount ?? h.net_amount ?? 0);
    // Balance must be derived from student_fees.amount - amount_paid, not the
    // cached voucher_heads.balance column — the backend validates distributions
    // against student_fees fresh in the transaction, and the two can drift
    // (e.g. after a manual fee correction), rejecting a "Pay Full" submission
    // that was computed from the stale cached balance.
    // A written-off head is never collectable. student_fees still holds the full
    // charge with amount_paid = 0, so without this it would report its whole
    // amount as due: it would land in totalBalance, auto-fill would pour money
    // into it, and manual entry would accept up to the full charge.
    // Only a struck-out (mixed-voucher) head reports zero. On a WHOLLY waived
    // voucher the heads keep their real balances so the table reads exactly like
    // an ordinary one — full amounts, real total — and the stamp plus the
    // read-only footer are the only things saying none of it is collectable.
    const sfBalance = (h: typeof heads[0]) => isStruckOut(h)
        ? 0
        : h.student_fees
            ? Math.max(sfNetAmt(h) - Number(h.student_fees.amount_paid ?? 0), 0)
            : Number(h.balance ?? 0);
    // Derived from sfBalance, so a struck-out head needs its own zero: with a
    // balance forced to 0 the subtraction would otherwise report the entire
    // written-off charge as money already collected.
    const sfDeposited = (h: typeof heads[0]) => isStruckOut(h)
        ? 0
        : Math.max(sfNetAmt(h) - sfBalance(h), 0);

    // Any of this voucher's discount capacity not yet applied (see
    // VouchersService.applyDiscountCreditInTx) — subtracted here so the fallback
    // total (used only when voucher.total_balance is absent) agrees with the
    // primary, backend-computed one instead of asking for the gross amount.
    const totalDiscountUnapplied = Number(voucher.total_discount_unapplied ?? 0);
    const totalBalance = Math.max(heads.reduce((sum, h) => sum + sfBalance(h), 0) - totalDiscountUnapplied, 0);
    const totalSurcharge = (voucher.late_fee_charge) ? Math.max(Number(voucher.total_payable_after_due ?? 0) - Number(voucher.total_payable_before_due ?? 0), 0) : 0;
    const remainingSurcharge = Math.max(totalSurcharge - Number(voucher.late_fee_deposited ?? 0), 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(voucher.due_date);
    dueDate.setHours(0, 0, 0, 0);
    const isOverdue = today > dueDate;
    const actualLateFee = isOverdue ? remainingSurcharge : 0;
    const finalTotal = Math.round(Number(voucher.total_balance) || (totalBalance + actualLateFee + totalArrearSurchargeBalance));

    const surchargeDistTotal = Object.values(surchargeDistributions).reduce((s, v) => s + (Number(v) || 0), 0);
    const enteredDistribution = Object.values(manualDistributions).reduce((sum, val) => sum + (Number(val) || 0), 0)
        + (Number(manualLateFee) || 0)
        + surchargeDistTotal;

    // TAFSD-421: what's left once the voucher is cleared. Only an excess if staff
    // confirm it below; auto-fill used to drop this leftover without a word.
    const creditBalance = familyCredit?.balance ?? 0;
    const canRecordExcess = access.can("record_excess") && familyCredit?.can_hold_credit === true;
    const canPayFromCredit = access.can("pay_from_credit") && creditBalance > 0;
    const creditPayable = Math.min(creditBalance, finalTotal);
    const excessAmount = payFromCredit ? 0 : Math.max((Number(amount) || 0) - finalTotal, 0);

    const distributedTotal = fillingMode === "auto"
        ? (Number(amount) || 0) - excessAmount
        : enteredDistribution;

    const remainingPool = (Number(amount) || 0) - distributedTotal - excessAmount;

    useEffect(() => {
        let cancelled = false;
        api.get(`/v1/vouchers/${voucher.id}/family-credit`)
            .then(({ data }) => { if (!cancelled) setFamilyCredit(data?.data ?? null); })
            .catch(() => { /* No access or a failed read: offer nothing rather than a false zero. */ });
        return () => { cancelled = true; };
    }, [voucher.id]);

    const handleAutoFill = () => {
        const depositAmt = Number(amount) || 0;
        let remaining = depositAmt;
        const dist: Record<number, string> = {};
        const sDist: Record<number, string> = {};
        // Fill in the SAME order the rows are displayed: for each arrear month,
        // its late surcharge FIRST (red, above), then that month's arrear heads
        // (amber). Surcharges are all-or-nothing — never partially paid — so only
        // fill one if the remaining pool can cover it completely; otherwise skip
        // it and let the leftover money flow to the heads below.
        arrearGroups.forEach(group => {
            group.surcharges.forEach(s => {
                const sBal = getSurchargeBalance(s);
                if (sBal > 0 && remaining >= sBal) {
                    sDist[s.id] = sBal.toString();
                    remaining -= sBal;
                } else {
                    sDist[s.id] = "0";
                }
            });
            group.heads.forEach(h => {
                const hBal = sfBalance(h);
                const toFill = Math.min(remaining, hBal);
                dist[h.id] = toFill.toString();
                remaining -= toFill;
            });
        });
        // Current month: the current-month Late Payment Surcharge FIRST (only
        // charged when the voucher is overdue), then the current-month fee heads.
        // All-or-nothing, exactly like the arrear surcharges above — take it only
        // if the remaining pool covers it whole, otherwise skip it and let the
        // money flow down to the heads.
        const lateToFill = actualLateFee > 0 && remaining >= actualLateFee ? actualLateFee : 0;
        remaining -= lateToFill;
        setManualLateFee(lateToFill.toString());
        currentHeads.forEach(h => {
            const hBal = sfBalance(h);
            const toFill = Math.min(remaining, hBal);
            dist[h.id] = toFill.toString();
            remaining -= toFill;
        });
        setManualDistributions(dist);
        setSurchargeDistributions(sDist);
    };

    useEffect(() => {
        if (fillingMode === "auto") {
            handleAutoFill();
        } else {
            const clearedDistributions: Record<number, string> = {};
            heads.forEach(h => clearedDistributions[h.id] = "0");
            setManualDistributions(clearedDistributions);
            const clearedSurcharges: Record<number, string> = {};
            arrearSurcharges.forEach(s => clearedSurcharges[s.id] = "0");
            setSurchargeDistributions(clearedSurcharges);
            setManualLateFee("0");
        }
    }, [amount, fillingMode]);

    const handleSave = async () => {
        if (!amount || Number(amount) <= 0) { toast.error("Please enter a valid deposit amount."); return; }
        if (distributedTotal > finalTotal) { toast.error("Distribution exceeds voucher balance."); return; }
        if (remainingPool !== 0) { toast.error("Total distribution must match deposit amount."); return; }
        if (excessAmount > 0 && !keepExcess) { toast.error("Confirm the excess before recording this deposit."); return; }
        const surchargeAllocations = arrearSurcharges
            .filter(s => Number(surchargeDistributions[s.id] || 0) > 0)
            .map(s => ({ surcharge_id: s.id, amount: Number(surchargeDistributions[s.id]) }));
        setIsSaving(true);
        try {
            const res = await api.post(`/v1/vouchers/${voucher.id}/deposit`, {
                amount: Number(amount),
                distributions: manualDistributions,
                late_fee: Number(manualLateFee),
                surcharge_allocations: surchargeAllocations.length > 0 ? surchargeAllocations : undefined,
                ...(payFromCredit
                    ? { pay_from_credit: true }
                    : {
                        payment_method: paymentMethod || undefined,
                        reference_number: referenceNumber.trim() || undefined,
                    }),
                ...(excessAmount > 0 ? { excess_amount: Number(amount) - enteredDistribution } : {}),
                ...(holdExamDocs ? { hold_exam_documents: true } : {}),
            });
            toast.success(payFromCredit ? "Paid from family credit" : excessAmount > 0 ? "Deposit recorded, excess kept as family credit" : "Deposit recorded successfully");
            void announceAutoRelease(res.data?.exam_documents, holdExamDocs);
            void announceRunRelease(res.data?.deposit_id);
            onSuccess();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to record deposit");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] shadow-2xl w-full max-w-5xl overflow-hidden animate-in zoom-in-95 duration-200">
                {/* Modal Header */}
                <div className="px-8 py-6 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-900/50">
                    <div className="flex items-center gap-4">
                        <div className={`h-12 w-12 rounded-2xl flex items-center justify-center ${wholeVoucherWaived ? "bg-teal-500/10" : "bg-emerald-500/10"}`}>
                            {wholeVoucherWaived
                                ? <Stamp className="h-6 w-6 text-teal-600" />
                                : <Wallet className="h-6 w-6 text-emerald-600" />}
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">{wholeVoucherWaived ? "Waived Voucher" : "Record Deposit"}</h2>
                            <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Voucher #{voucher.id} • {voucher.students.full_name}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {wholeVoucherWaived && (
                            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-500/10 text-teal-600 text-[10px] font-black uppercase tracking-[0.2em] rounded-lg border border-teal-500/30">
                                <Stamp className="h-3 w-3" />
                                Waived
                            </span>
                        )}
                        {arrearCount > 0 && (
                            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 text-amber-600 text-[10px] font-black uppercase tracking-widest rounded-lg border border-amber-500/20">
                                <AlertCircle className="h-3 w-3" />
                                {arrearCount} arrear head{arrearCount !== 1 ? "s" : ""}
                            </span>
                        )}
                        <button onClick={onClose} className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-xl transition-colors">
                            <X className="h-5 w-5 text-zinc-400" />
                        </button>
                    </div>
                </div>

                <div className="p-8 space-y-8 max-h-[75vh] overflow-y-auto">
                    {wholeVoucherWaived && (
                        <div className="flex items-start gap-4 p-5 bg-teal-50 dark:bg-teal-900/15 border border-teal-200 dark:border-teal-800/40 rounded-2xl">
                            <Stamp className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                                <p className="text-sm font-black text-teal-800 dark:text-teal-300">This voucher has been written off</p>
                                <p className="text-xs text-teal-700 dark:text-teal-400 leading-relaxed">
                                    Every fee head on it is waived, so the challan carries a WAIVED stamp and
                                    nothing on it is collectable. The heads below are shown at their original
                                    amounts for the record. Un-waive the voucher from the list to restore them.
                                    {voucher.waive_reason ? ` Reason: ${voucher.waive_reason}` : ""}
                                </p>
                            </div>
                        </div>
                    )}
                    {isExpired && (
                        <div className="flex items-start gap-4 p-5 bg-orange-50 dark:bg-orange-900/15 border border-orange-200 dark:border-orange-800/40 rounded-2xl">
                            <Hourglass className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                                <p className="text-sm font-black text-orange-800 dark:text-orange-300">This voucher has expired</p>
                                <p className="text-xs text-orange-700 dark:text-orange-400 leading-relaxed">
                                    Its validity date has passed. You may still record a deposit against it, but fill at your own risk.
                                </p>
                            </div>
                        </div>
                    )}
                    {/* The deposit form itself — everything from the amount box down to the
                        distribution-mode toggle. A wholly waived voucher has nothing to
                        collect, so the modal becomes a read-only record of the write-off. */}
                    {!wholeVoucherWaived && (<>
                    {/* Amount Input */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between ml-1">
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.2em]">Deposit Amount (PKR)</label>
                            <div className="flex items-center gap-2">
                            {canPayFromCredit && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const next = !payFromCredit;
                                        setPayFromCredit(next);
                                        setKeepExcess(false);
                                        setAmount(next ? creditPayable.toString() : "");
                                    }}
                                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors ${
                                        payFromCredit ? "bg-indigo-600 text-white" : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20"
                                    }`}
                                >
                                    <Wallet className="h-3 w-3" />
                                    Pay from credit (Rs. {creditBalance.toLocaleString()})
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => { setPayFromCredit(false); setKeepExcess(false); setAmount(finalTotal.toString()); }}
                                className="flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-600 text-[10px] font-black uppercase tracking-widest rounded-lg border border-emerald-500/20 hover:bg-emerald-500/20 transition-all active:scale-95"
                            >
                                <Wallet className="h-3 w-3" />
                                Pay Full (Rs. {finalTotal.toLocaleString()})
                            </button>
                            </div>
                        </div>
                        <div className="relative">
                            <input
                                autoFocus
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                placeholder="Enter amount..."
                                value={amount}
                                onChange={e => {
                                    const val = e.target.value.replace(/[^0-9]/g, '');
                                    if (val === "") { setAmount(""); return; }
                                    const num = Number(val);
                                    setKeepExcess(false);
                                    if (payFromCredit && num > creditPayable) {
                                        setAmount(creditPayable.toString());
                                        toast.error(`Family credit can cover up to Rs. ${creditPayable.toLocaleString()} here.`);
                                    } else if (num > finalTotal && !payFromCredit && canRecordExcess) {
                                        // An excess clears the whole voucher, so there is nothing to distribute by hand.
                                        setFillingMode("auto");
                                        setAmount(val);
                                    } else if (num > finalTotal) {
                                        setAmount(finalTotal.toString());
                                        toast.error(`Amount cannot exceed the total balance of Rs. ${finalTotal.toLocaleString()}`);
                                    } else { setAmount(val); }
                                }}
                                className="w-full h-16 px-6 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[20px] text-2xl font-black text-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-500/5 focus:border-emerald-500/30 transition-all placeholder:text-zinc-300"
                            />
                            <div className="absolute right-6 top-1/2 -translate-y-1/2 flex flex-col items-end">
                                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Total Balance</span>
                                <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Rs. {finalTotal.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>

                    {/* TAFSD-421: family credit */}
                    {payFromCredit && (
                        <div className="p-4 bg-indigo-500/5 border border-indigo-500/20 rounded-[20px] text-[12px] leading-snug text-zinc-700 dark:text-zinc-300">
                            <span className="font-black text-zinc-900 dark:text-zinc-100">Paying from family credit.</span>{" "}
                            No new cash is recorded. Rs. {creditBalance.toLocaleString()} is available, and this uses Rs. {(Number(amount) || 0).toLocaleString()}.
                        </div>
                    )}
                    {excessAmount > 0 && (
                        <label className="flex items-start gap-3 p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-[20px] cursor-pointer">
                            <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                                checked={keepExcess}
                                onChange={(e) => setKeepExcess(e.target.checked)}
                            />
                            <span className="text-[12px] leading-snug text-zinc-700 dark:text-zinc-300">
                                <span className="font-black text-zinc-900 dark:text-zinc-100">
                                    Excess: Rs. {excessAmount.toLocaleString()}. Record as family credit.
                                </span>{" "}
                                This clears the voucher, and the rest stays with the family for a later voucher.
                            </span>
                        </label>
                    )}
                    {!payFromCredit && !canPayFromCredit && creditBalance > 0 && (
                        <p className="text-[12px] text-zinc-500 ml-1">This family has Rs. {creditBalance.toLocaleString()} of credit.</p>
                    )}

                    {/* Payment Details */}
                    {!payFromCredit && (
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.2em] ml-1">Payment Method</label>
                            <select
                                value={paymentMethod}
                                onChange={e => setPaymentMethod(e.target.value)}
                                className="w-full h-11 px-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[14px] text-sm font-bold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500/30 transition-all"
                            >
                                {MANUAL_PAYMENT_METHODS.map(m => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.2em] ml-1">Reference No. <span className="normal-case font-medium">(optional)</span></label>
                            <input
                                type="text"
                                placeholder="Slip / cheque / TXN no."
                                value={referenceNumber}
                                onChange={e => setReferenceNumber(e.target.value)}
                                className="w-full h-11 px-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[14px] text-sm font-bold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500/30 transition-all placeholder:text-zinc-300"
                            />
                        </div>
                    </div>
                    )}

                    {/* Filling Mode Toggle */}
                    {Number(amount) > 0 && Number(amount) !== finalTotal && excessAmount === 0 && (
                        <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-top-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">Distribution Mode</span>
                                <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
                                    <button onClick={() => setFillingMode("auto")} className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${fillingMode === "auto" ? "bg-white dark:bg-zinc-950 text-primary shadow-sm" : "text-zinc-400"}`}>Auto Fill</button>
                                    <button onClick={() => setFillingMode("manual")} className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${fillingMode === "manual" ? "bg-white dark:bg-zinc-950 text-primary shadow-sm" : "text-zinc-400"}`}>Manual</button>
                                </div>
                            </div>
                            {fillingMode === "manual" && (
                                <div className="p-4 bg-primary/5 border border-primary/10 rounded-[20px] flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="h-8 w-8 bg-primary/20 rounded-lg flex items-center justify-center">
                                            <SlidersHorizontal className="h-4 w-4 text-primary" />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-primary uppercase tracking-widest">Manual Adjustment Pool</p>
                                            <p className="text-xs font-bold text-zinc-600">Distribute across heads manually.</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Remaining</p>
                                        <p className={`text-sm font-black ${remainingPool === 0 ? "text-emerald-500" : remainingPool < 0 ? "text-rose-500" : "text-primary"}`}>
                                            Rs. {Math.round(remainingPool).toLocaleString()}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    </>)}

                    {/* Full Heads Breakdown Table */}
                    <div className="space-y-2">
                        {/* Column Headers */}
                        <div className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 px-4 pb-2 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em]">Fee Head</span>
                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em] text-right">Net Amt</span>
                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em] text-right">Deposited</span>
                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em] text-right">Balance</span>
                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em] text-right">{wholeVoucherWaived ? "Status" : "To Deposit"}</span>
                        </div>

                        {/* Per arrear month: a divider header, then that month's late
                            surcharge (red) ABOVE its arrear fee heads (amber). */}
                        {arrearGroups.map(group => {
                        const grpSurcharge = group.surcharges[0];
                        const grpHead = group.heads[0];
                        const grpMonthNum =
                            grpSurcharge?.arrear_month ??
                            grpHead?.student_fees?.target_month ??
                            grpHead?.student_fees?.month ??
                            (group.dateKey ? new Date(group.dateKey).getUTCMonth() + 1 : 0);
                        const grpYear =
                            grpSurcharge?.arrear_year ??
                            (group.dateKey ? String(new Date(group.dateKey).getUTCFullYear()) : "");
                        const grpLabel = grpMonthNum
                            ? `${MONTH_NAMES[grpMonthNum] || grpMonthNum}${grpYear ? " " + grpYear : ""}`
                            : "Arrear";
                        return (
                        <Fragment key={`arrear-group-${group.key}`}>
                        <div className="pt-3 pb-1 px-1">
                            <span className="flex items-center gap-2 text-[10px] font-black text-amber-500 uppercase tracking-[0.18em]">
                                <AlertCircle className="h-3.5 w-3.5" />
                                {grpLabel} — Arrear
                            </span>
                        </div>
                        {group.surcharges.map(s => {
                            const sBal = getSurchargeBalance(s);
                            const sPaid = Number(s.amount_paid ?? 0);
                            const sTotal = Number(s.amount);
                            const sDistVal = Number(surchargeDistributions[s.id] || 0);
                            return (
                                <div
                                    key={s.id}
                                    className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 bg-rose-50/30 dark:bg-rose-900/10 border border-rose-100/60 dark:border-rose-900/30 rounded-2xl"
                                >
                                    <div>
                                        <p className="text-[12px] font-black text-rose-600">
                                            Late Surcharge — {getSurchargeLabel(s)}
                                        </p>
                                        <span className="inline-flex items-center px-1.5 py-0.5 bg-rose-100 dark:bg-rose-900/30 text-rose-600 text-[9px] font-black uppercase tracking-widest rounded-md mt-0.5">
                                            Arrear Penalty
                                        </span>
                                    </div>
                                    <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 tabular-nums text-right">{Math.round(sTotal).toLocaleString()}</span>
                                    <span className="text-[11px] font-bold text-zinc-500 tabular-nums text-right">{Math.round(sPaid).toLocaleString()}</span>
                                    <span className={`text-[11px] font-black tabular-nums text-right ${sBal === 0 ? "text-emerald-600" : "text-rose-600"}`}>{Math.round(sBal).toLocaleString()}</span>
                                    <div className="flex justify-end">
                                        {fillingMode === "manual" ? (
                                            sBal > 0 ? (
                                                // Surcharges can only be paid in full, never partially — a
                                                // checkbox is the whole UI, there's no amount to type.
                                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={sDistVal >= sBal}
                                                        onChange={e => {
                                                            setSurchargeDistributions({
                                                                ...surchargeDistributions,
                                                                [s.id]: e.target.checked ? sBal.toString() : "0",
                                                            });
                                                        }}
                                                        className="h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-400 dark:bg-zinc-950"
                                                    />
                                                    <span className="text-[11px] font-black text-rose-600 tabular-nums">Pay full (Rs. {Math.round(sBal).toLocaleString()})</span>
                                                </label>
                                            ) : (
                                                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Paid</span>
                                            )
                                        ) : (
                                            <span className="text-[12px] font-black text-rose-600 tabular-nums">Rs. {Math.round(sDistVal).toLocaleString()}</span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        {group.heads.map(h => {
                            const struck = isStruckOut(h);
                            const hSfBal = sfBalance(h);
                            const hSfNet = sfNetAmt(h);
                            const hSfDep = sfDeposited(h);
                            return (
                                <div
                                    key={h.id}
                                    className={`grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 border rounded-2xl transition-all ${struck
                                        ? "bg-zinc-50 dark:bg-zinc-900/40 border-zinc-100 dark:border-zinc-800 opacity-60"
                                        : "bg-amber-50/30 dark:bg-amber-900/5 border-amber-100 dark:border-amber-900/20 hover:border-amber-200 dark:hover:border-amber-800/40"}`}
                                >
                                    <div>
                                        <p className={`text-[12px] font-black truncate ${struck ? "line-through text-zinc-400" : "text-zinc-900 dark:text-zinc-100"}`}>
                                            {h.description_prefix
                                                ? `${h.description_prefix}${h.student_fees?.fee_types?.description || "Fee Head"}`
                                                : h.student_fees?.fee_types?.description || "Fee Head"}
                                        </p>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            {struck && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Waived
                                                </span>
                                            )}
                                            <span className="inline-flex items-center px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest rounded-md bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">
                                                Arrear
                                            </span>
                                            {(h.student_fees?.target_month || h.student_fees?.month) && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    {MONTH_NAMES[h.student_fees.target_month || h.student_fees.month!] || h.student_fees.target_month || h.student_fees.month}
                                                </span>
                                            )}
                                            {h.is_installment && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Installment
                                                </span>
                                            )}
                                            {h.has_installment_merged && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Merged Installment
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    {/* Net Amount from student_fees */}
                                    <span className={`text-[11px] font-bold tabular-nums text-right ${struck ? "line-through text-zinc-400" : "text-zinc-600 dark:text-zinc-400"}`}>{Math.round(hSfNet).toLocaleString()}</span>
                                    {/* Deposited from student_fees.amount_paid */}
                                    <span className="text-[11px] font-bold text-zinc-500 tabular-nums text-right">{Math.round(hSfDep).toLocaleString()}</span>
                                    {/* Balance = student_fees.amount - student_fees.amount_paid */}
                                    <span className={`text-[11px] font-black tabular-nums text-right ${struck ? "text-zinc-400" : hSfBal === 0 ? "text-emerald-600" : "text-zinc-900 dark:text-zinc-100"}`}>
                                        {Math.round(hSfBal).toLocaleString()}
                                    </span>
                                    <div className="flex justify-end">
                                        {struck || wholeVoucherWaived ? (
                                            <span className="text-[10px] font-black text-teal-600 uppercase tracking-widest">Written Off</span>
                                        ) : fillingMode === "manual" ? (
                                            <input type="text" inputMode="numeric" pattern="[0-9]*" value={manualDistributions[h.id] || ""}
                                                onChange={e => {
                                                    const v = e.target.value.replace(/[^0-9]/g,'');
                                                    setManualDistributions({ ...manualDistributions, [h.id]: v === "" || Number(v) <= hSfBal ? v : hSfBal.toString() });
                                                }}
                                                className="w-24 h-8 px-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs font-bold text-right focus:outline-none focus:border-primary transition-all font-mono" />
                                        ) : (
                                            <span className="text-[12px] font-black text-zinc-900 dark:text-zinc-100 tabular-nums">Rs. {Math.round(Number(manualDistributions[h.id] || 0)).toLocaleString()}</span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        </Fragment>
                        );
                        })}

                        {/* Current-month section: a divider, then (when the voucher is
                            overdue) the current-month Late Payment Surcharge ABOVE the
                            current-month fee heads. */}
                        {(currentHeads.length > 0 || actualLateFee > 0) && (
                            <div className="pt-3 pb-1 px-1">
                                <span className="flex items-center gap-2 text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em]">
                                    <Calendar className="h-3.5 w-3.5" />
                                    {currentMonthLabel} — Current
                                </span>
                            </div>
                        )}
                        {actualLateFee > 0 && (
                            <div className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 bg-rose-50/30 dark:bg-rose-900/10 border border-rose-100/50 dark:border-rose-900/30 rounded-2xl">
                                <div>
                                    <p className="text-[12px] font-black text-rose-600">Late Payment Surcharge</p>
                                    <span className="inline-flex items-center px-1.5 py-0.5 bg-rose-100 dark:bg-rose-900/30 text-rose-600 text-[9px] font-black uppercase tracking-widest rounded-md mt-0.5">System • Priority 0 • Current Month</span>
                                </div>
                                <span className="text-[11px] font-bold text-zinc-400 tabular-nums text-right">—</span>
                                <span className="text-[11px] font-bold text-zinc-500 tabular-nums text-right">{Math.round(Number(voucher.late_fee_deposited ?? 0)).toLocaleString()}</span>
                                <span className="text-[11px] font-black text-rose-600 tabular-nums text-right">{Math.round(actualLateFee).toLocaleString()}</span>
                                <div className="flex justify-end">
                                    {fillingMode === "manual" ? (
                                        // All-or-nothing, like the per-arrear-month surcharges
                                        // above — never partially paid, so a checkbox is the whole
                                        // UI and there is no amount to type.
                                        <label className="flex items-center gap-2 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={Number(manualLateFee || 0) >= actualLateFee}
                                                onChange={e => setManualLateFee(e.target.checked ? actualLateFee.toString() : "0")}
                                                className="h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-400 dark:bg-zinc-950"
                                            />
                                            <span className="text-[11px] font-black text-rose-600 tabular-nums">Pay full (Rs. {Math.round(actualLateFee).toLocaleString()})</span>
                                        </label>
                                    ) : (
                                        <span className="text-[12px] font-black text-rose-600 tabular-nums">Rs. {Math.round(Number(manualLateFee || 0)).toLocaleString()}</span>
                                    )}
                                </div>
                            </div>
                        )}
                        {/* Current month fee head rows */}
                        {currentHeads.map(h => {
                            const arrear = false;
                            const struck = isStruckOut(h);
                            const hSfBal = sfBalance(h);
                            const hSfNet = sfNetAmt(h);
                            const hSfDep = sfDeposited(h);
                            return (
                                <div
                                    key={h.id}
                                    className={`grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 border rounded-2xl transition-all bg-zinc-50 dark:bg-zinc-900 border-zinc-100 dark:border-zinc-800 ${struck ? "opacity-60" : "hover:border-zinc-200 dark:hover:border-zinc-700"}`}
                                >
                                    <div>
                                        <p className={`text-[12px] font-black truncate ${struck ? "line-through text-zinc-400" : "text-zinc-900 dark:text-zinc-100"}`}>
                                            {h.description_prefix
                                                ? `${h.description_prefix}${h.student_fees?.fee_types?.description || "Fee Head"}`
                                                : h.student_fees?.fee_types?.description || "Fee Head"}
                                        </p>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            {struck && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Waived
                                                </span>
                                            )}
                                            <span className="inline-flex items-center px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                                                Current
                                            </span>
                                            {(h.student_fees?.target_month || h.student_fees?.month) && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    {MONTH_NAMES[h.student_fees.target_month || h.student_fees.month!] || h.student_fees.target_month || h.student_fees.month}
                                                </span>
                                            )}
                                            {h.is_installment && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Installment
                                                </span>
                                            )}
                                            {h.has_installment_merged && (
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 text-[9px] font-black uppercase tracking-widest rounded-md">
                                                    Merged Installment
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span className={`text-[11px] font-bold tabular-nums text-right ${struck ? "line-through text-zinc-400" : "text-zinc-600 dark:text-zinc-400"}`}>{Math.round(hSfNet).toLocaleString()}</span>
                                    <span className="text-[11px] font-bold text-zinc-500 tabular-nums text-right">{Math.round(hSfDep).toLocaleString()}</span>
                                    <span className={`text-[11px] font-black tabular-nums text-right ${struck ? "text-zinc-400" : hSfBal === 0 ? "text-emerald-600" : "text-zinc-900 dark:text-zinc-100"}`}>
                                        {Math.round(hSfBal).toLocaleString()}
                                    </span>
                                    <div className="flex justify-end">
                                        {struck || wholeVoucherWaived ? (
                                            <span className="text-[10px] font-black text-teal-600 uppercase tracking-widest">Written Off</span>
                                        ) : fillingMode === "manual" ? (
                                            <input type="text" inputMode="numeric" pattern="[0-9]*" value={manualDistributions[h.id] || ""}
                                                onChange={e => {
                                                    const v = e.target.value.replace(/[^0-9]/g,'');
                                                    setManualDistributions({ ...manualDistributions, [h.id]: v === "" || Number(v) <= hSfBal ? v : hSfBal.toString() });
                                                }}
                                                className="w-24 h-8 px-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs font-bold text-right focus:outline-none focus:border-primary transition-all font-mono" />
                                        ) : (
                                            <span className="text-[12px] font-black text-zinc-900 dark:text-zinc-100 tabular-nums">Rs. {Math.round(Number(manualDistributions[h.id] || 0)).toLocaleString()}</span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}

                        {/* (The current-month Late Payment Surcharge row now renders
                            ABOVE the current-month fee heads — see the block above.) */}

                        {/* ── Discount Heads Section ────────────────────────── */}
                        {DEV_SHOW_DISCOUNTS && discountHeads.length > 0 && (
                            <>
                                <div className="pt-3 pb-1 px-1">
                                    <span className="flex items-center gap-2 text-[10px] font-black text-violet-500 uppercase tracking-[0.18em]">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Discounts Applied
                                    </span>
                                </div>
                                {discountHeads.map(h => {
                                    const discountAmt = Math.abs(Number(h.net_amount ?? 0));
                                    const label = h.student_fees?.discount_presets?.title ?? 'Discount';
                                    return (
                                        <div
                                            key={h.id}
                                            className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 bg-violet-50/30 dark:bg-violet-900/10 border border-violet-100/60 dark:border-violet-900/30 rounded-2xl"
                                        >
                                            <div>
                                                <p className="text-[12px] font-black text-violet-600">{label}</p>
                                                <span className="inline-flex items-center px-1.5 py-0.5 bg-violet-100 dark:bg-violet-900/30 text-violet-600 text-[9px] font-black uppercase tracking-widest rounded-md mt-0.5">
                                                    Discount
                                                </span>
                                            </div>
                                            <span className="text-[11px] font-bold text-violet-600 tabular-nums text-right">- {Math.round(discountAmt).toLocaleString()}</span>
                                            <span className="text-[11px] font-bold text-zinc-400 tabular-nums text-right">—</span>
                                            <span className="text-[11px] font-black text-emerald-600 tabular-nums text-right">0</span>
                                            <div className="flex justify-end">
                                                <span className="text-[10px] font-black text-violet-500 uppercase tracking-widest">Applied</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </>
                        )}

                        {/* ── Waived Surcharges — display only ─────────────── */}
                        {waivedSurcharges.length > 0 && (
                            <>
                                <div className="pt-3 pb-1 px-1">
                                    <span className="flex items-center gap-2 text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em]">
                                        <ShieldAlert className="h-3.5 w-3.5" />
                                        Waived Surcharges
                                    </span>
                                </div>
                                {waivedSurcharges.map(s => (
                                    <div key={s.id} className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 py-3 bg-zinc-50 dark:bg-zinc-900/40 border border-zinc-100 dark:border-zinc-800 rounded-2xl opacity-60">
                                        <div>
                                            <p className="text-[12px] font-black text-zinc-500">Late Surcharge — {getSurchargeLabel(s)}</p>
                                            <span className="inline-flex items-center px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 text-[9px] font-black uppercase tracking-widest rounded-md mt-0.5">
                                                Waived{s.waived_by ? ` by ${s.waived_by}` : ""}
                                            </span>
                                        </div>
                                        <span className="text-[11px] font-bold text-zinc-400 tabular-nums text-right">{Math.round(Number(s.amount)).toLocaleString()}</span>
                                        <span className="text-[11px] font-bold text-zinc-400 tabular-nums text-right">—</span>
                                        <span className="text-[11px] font-black text-emerald-500 tabular-nums text-right">0</span>
                                        <div className="flex justify-end">
                                            <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Waived</span>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}

                        {/* Summary totals row */}
                        <div className="grid grid-cols-[1fr_120px_120px_120px_130px] gap-x-4 items-center px-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                            <span className="text-[11px] font-black text-zinc-500 uppercase tracking-widest">Total</span>
                            <span className="text-[11px] font-black text-zinc-700 dark:text-zinc-300 tabular-nums text-right">{Math.round(payableHeads.reduce((s,f) => s+sfNetAmt(f),0) + arrearSurcharges.reduce((s,x) => s+Number(x.amount),0) + (actualLateFee > 0 ? actualLateFee + Number(voucher.late_fee_deposited ?? 0) : 0)).toLocaleString()}</span>
                            <span className="text-[11px] font-black text-zinc-700 dark:text-zinc-300 tabular-nums text-right">{Math.round(payableHeads.reduce((s,f) => s+sfDeposited(f),0) + arrearSurcharges.reduce((s,x) => s+Number(x.amount_paid??0),0) + (actualLateFee > 0 ? Number(voucher.late_fee_deposited ?? 0) : 0)).toLocaleString()}</span>
                            <span className="text-[11px] font-black text-emerald-600 tabular-nums text-right">{Math.round(totalBalance + totalArrearSurchargeBalance + actualLateFee).toLocaleString()}</span>
                            <span />
                        </div>

                    </div>
                </div>

                {/* Modal Footer */}
                <div className="px-8 py-6 border-t border-zinc-100 dark:border-zinc-900 bg-zinc-50/50 dark:bg-zinc-900/50 flex items-center justify-end gap-3">
                    {!wholeVoucherWaived && access.can("record") && (
                        <div className="mr-auto min-w-0">
                            <ExamAutoReleaseLine
                                studentId={voucher.student_id}
                                voucherId={voucher.id}
                                distributions={manualDistributions}
                                surchargeAmount={arrearSurcharges.reduce((sum, x) => sum + (Number(surchargeDistributions[x.id]) || 0), 0)}
                                hold={holdExamDocs}
                                onHoldChange={setHoldExamDocs}
                            />
                        </div>
                    )}
                    <button onClick={onClose} className="px-6 py-2.5 text-sm font-bold text-zinc-500 hover:text-zinc-700 transition-colors">
                        {wholeVoucherWaived ? "Close" : "Cancel"}
                    </button>
                    {/* No Record Deposit on a written-off voucher — recordDeposit rejects
                        a WAIVED voucher server-side, so offering the button would only
                        ever produce an error toast. */}
                    {!wholeVoucherWaived && access.can("record") && (
                        <button
                            onClick={handleSave}
                            disabled={isSaving || (fillingMode === "manual" && remainingPool !== 0) || (excessAmount > 0 && !keepExcess)}
                            className="flex items-center gap-2 px-8 py-3 bg-emerald-600 text-white text-sm font-bold rounded-xl hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition-all active:scale-95 disabled:opacity-50"
                        >
                            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                            Record Deposit
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Partially Paid Modal ────────────────────────────────────────────────────

function PartiallyPaidModal({
    voucher,
    onClose,
    onSuccess,
}: {
    voucher: VoucherItem;
    onClose: () => void;
    onSuccess: () => void;
}) {
    const heads = voucher.voucher_heads || [];
    const paidHeads = heads.filter(h => Number(h.amount_deposited) > 0);
    const unpaidHeads = heads.filter(h => Number(h.balance) > 0);
    const user = useAppSelector(s => (s as any).auth?.user);

    // Voucher-issuance settings for the balance voucher — rendered by the SAME
    // shared component /fee-challan uses (VoucherSettingsPanel).
    const [settings, setSettings] = useState<VoucherSettings>(() =>
        defaultVoucherSettings({
            bankAccountId: (voucher as any).bank_account_id ?? null,
            applyLateFee: (voucher as any).late_fee_charge ?? true,
        }),
    );
    const [banks, setBanks] = useState<BankAccount[]>([]);
    // Split-only: where the balance head's fee_date lands (no /fee-challan analogue).
    const [useNearestFutureFeeDate, setUseNearestFutureFeeDate] = useState(false);
    const [balanceFeeDate, setBalanceFeeDate] = useState("");
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        bankAccountsService.getAll().then(setBanks).catch(() => setBanks([]));
    }, []);

    const paidTotal = paidHeads.reduce((s, h) => s + Number(h.amount_deposited), 0);
    const unpaidTotal = unpaidHeads.reduce((s, h) => s + Number(h.balance), 0);

    const issuesBalance = settings.balanceDisposition !== "DO_NOT_ISSUE";

    // PAY IMMEDIATELY prefill: ask the backend — the same rule the split applies —
    // whether the balance voucher will be PAY IMMEDIATELY for this issue date, and
    // if so fill in the default due/validity date and lock the fields, unless the
    // admin opts to use their own dates (sent as pay_immediately_custom_dates).
    const [payImmediateDue, setPayImmediateDue] = useState<string | null>(null);
    const [payImmediateCustom, setPayImmediateCustom] = useState(false);
    useEffect(() => {
        if (!issuesBalance || !settings.issueDate) {
            setPayImmediateDue(null);
            return;
        }
        let cancelled = false;
        api.get(`/v1/vouchers/${voucher.id}/split-preview`, { params: { issue_date: settings.issueDate } })
            .then(({ data }) => {
                if (cancelled) return;
                const due: string | null = data?.data?.pay_immediately ? data.data.due_date : null;
                setPayImmediateDue(due);
                if (due && !payImmediateCustom) setSettings((s) => ({ ...s, dueDate: due, validityDate: due }));
            })
            .catch(() => {
                if (!cancelled) setPayImmediateDue(null);
            });
        return () => {
            cancelled = true;
        };
    }, [voucher.id, settings.issueDate, issuesBalance, payImmediateCustom]);

    const { checkNotice, noticeDialog } = useNoticeCheck();
    const handleConfirm = async () => {
        const dateError = issuesBalance && voucherDateError(settings);
        if (dateError) return toast.error(dateError);
        if (issuesBalance && !settings.dueDate) {
            toast.error("Please enter the due date for the new balance voucher.");
            return;
        }

        const notice = settings.balanceDisposition === "ISSUE_AND_NOTIFY" && settings.sendNotification && !settings.holdForRelease
            ? await checkNotice({
                  subtitle: "Splitting issues the balance voucher and sends this to the family in the parent app.",
                  confirmLabel: "Split and send",
                  load: () =>
                      previewVoucherNotice({
                          voucher_id: voucher.id,
                          purpose: "BALANCE",
                          issue_date: settings.issueDate,
                          due_date: settings.dueDate,
                          pay_immediately_custom_dates: !!payImmediateDue && payImmediateCustom,
                      }),
              })
            : {};
        if (!notice) return;

        setSubmitting(true);
        const loadingToast = toast.loading("Splitting voucher…");
        try {
            // KEEP IN SYNC with /fee-challan's FormData and with
            // split-partially-paid.dto.ts / create-voucher.dto.ts.
            const { data: splitRes } = await api.post(`/v1/vouchers/${voucher.id}/split-partially-paid`, {
                issue_date: settings.issueDate,
                due_date: settings.dueDate || settings.issueDate,
                ...(settings.validityDate ? { validity_date: settings.validityDate } : {}),
                ...(useNearestFutureFeeDate
                    ? { use_nearest_future_fee_date: true }
                    : (balanceFeeDate ? { balance_fee_date: balanceFeeDate } : {})),
                balance_disposition: settings.balanceDisposition,
                ...(settings.bankAccountId ? { bank_account_id: settings.bankAccountId } : {}),
                late_fee_charge: settings.applyLateFee,
                late_fee_amount: settings.lateFeeAmount,
                reprint_fee_charge: settings.applyReprintFee,
                reprint_fee_amount: settings.reprintFeeAmount,
                waive_surcharge: settings.waiveSurcharge,
                waived_by: user?.fullName || user?.username || "Administrator",
                send_notification: settings.sendNotification,
                requires_release: settings.holdForRelease,
                ...(payImmediateDue && payImmediateCustom ? { pay_immediately_custom_dates: true } : {}),
                ...(settings.markRevised ? { is_revised: true } : {}),
                ...notice,
            });

            toast.dismiss(loadingToast);
            toast.success(
                splitRes.data?.unpaid_voucher_id
                    ? `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, Balance #${splitRes.data?.unpaid_voucher_id}`
                    : `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, balance left un-issued`,
            );

            // Download both the PAID receipt and the new UNPAID balance voucher
            // (downloadPdf is the shared module-level helper).
            // Prefer the server's filenames: each child voucher is keyed off its
            // OWN fee_date, which for the balance child is frequently not this
            // voucher's, so rebuilding from `voucher.fee_date` below produces a
            // name that disagrees with the stored object.
            if (splitRes.data?.paid_pdf_url) {
                await downloadPdf(splitRes.data.paid_pdf_url, splitRes.data?.paid_pdf_filename ?? buildVoucherFilename({
                    grNumber: voucher.students?.gr_number,
                    cc: voucher.students?.cc,
                    feeDate: voucher.fee_date,
                    voucherId: splitRes.data?.paid_voucher_id,
                    suffix: "paid",
                }));
            }

            if (splitRes.data?.unpaid_pdf_url) {
                await downloadPdf(splitRes.data.unpaid_pdf_url, splitRes.data?.unpaid_pdf_filename ?? buildVoucherFilename({
                    grNumber: voucher.students?.gr_number,
                    cc: voucher.students?.cc,
                    feeDate: voucher.fee_date,
                    voucherId: splitRes.data?.unpaid_voucher_id,
                    suffix: "unpaid",
                }));
            }

            onSuccess();
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err?.response?.data?.message || 'Failed to process partial payment split.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-zinc-950 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-3">
                        <span className="p-2 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                            <Split className="h-5 w-5 text-blue-500" />
                        </span>
                        <div>
                            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                                Partially Paid Voucher — VCH-{voucher.id}
                            </h2>
                            <p className="text-xs text-zinc-400">
                                {voucher.students?.full_name} · C.C. # {voucher.students?.cc}
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} disabled={submitting} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50">
                        <X className="h-4 w-4 text-zinc-400" />
                    </button>
                </div>

                <div className="px-6 py-5 space-y-5">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4">
                            <p className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest mb-1">Already Deposited</p>
                            <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 font-mono">{Math.round(paidTotal).toLocaleString()}</p>
                            <p className="text-[10px] text-emerald-600/70 mt-1">{paidHeads.length} head{paidHeads.length !== 1 ? "s" : ""}</p>
                        </div>
                        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
                            <p className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest mb-1">Outstanding Balance</p>
                            <p className="text-xl font-black text-amber-700 dark:text-amber-300 font-mono">{Math.round(unpaidTotal).toLocaleString()}</p>
                            <p className="text-[10px] text-amber-600/70 mt-1">{unpaidHeads.length} head{unpaidHeads.length !== 1 ? "s" : ""} → new unpaid voucher</p>
                        </div>
                    </div>

                    <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                        <table className="w-full text-xs">
                            <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                                <tr>
                                    {["Fee Head", "Net Amount", "Deposited", "Balance", "Goes to"].map(h => (
                                        <th key={h} className="px-4 py-2.5 text-left text-[10px] font-black text-zinc-400 uppercase tracking-widest whitespace-nowrap">{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {heads.map(h => {
                                    const dep = Number(h.amount_deposited);
                                    const bal = Number(h.balance);
                                    const net = Number(h.net_amount);
                                    const inPaid = dep > 0;
                                    const inUnpaid = bal > 0;
                                    const goesTo = inPaid && inUnpaid ? "Both" : inPaid ? "Paid PDF" : "New Unpaid";
                                    const goesToColor = goesTo === "Both" ? "text-purple-600 dark:text-purple-400" : goesTo === "Paid PDF" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400";
                                    return (
                                        <tr key={h.id} className="border-b border-zinc-100 dark:border-zinc-800/60">
                                            <td className="px-4 py-2.5 font-medium text-zinc-700 dark:text-zinc-300 flex flex-col gap-0.5">
                                                <span>
                                                    {h.description_prefix ? `${h.description_prefix}` : ''}
                                                    {h.student_fees?.fee_types?.description || `Head #${h.id}`}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {h.student_fees?.fee_date && (
                                                        <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md ${
                                                            new Date(h.student_fees.fee_date) < new Date(voucher.fee_date || 0)
                                                                ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                                                                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400"
                                                        }`}>
                                                            {new Date(h.student_fees.fee_date) < new Date(voucher.fee_date || 0) ? "Arrear" : "Current"}
                                                        </span>
                                                    )}
                                                    {(h.student_fees?.target_month || h.student_fees?.month) && (
                                                        <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-md">
                                                            {MONTH_NAMES[h.student_fees.target_month || h.student_fees.month!] || h.student_fees.target_month || h.student_fees.month}
                                                        </span>
                                                    )}
                                                    {h.is_installment && (
                                                        <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-md">
                                                            Installment
                                                        </span>
                                                    )}
                                                    {h.has_installment_merged && (
                                                        <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 bg-violet-50 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400 rounded-md">
                                                            Merged Installment
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-2.5 font-mono text-zinc-600 dark:text-zinc-400">{Math.round(net).toLocaleString()}</td>
                                            <td className="px-4 py-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">{Math.round(dep).toLocaleString()}</td>
                                            <td className="px-4 py-2.5 font-mono font-bold text-amber-600 dark:text-amber-400">{Math.round(bal).toLocaleString()}</td>
                                            <td className={`px-4 py-2.5 text-[10px] font-black uppercase tracking-wider ${goesToColor}`}>{goesTo}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Balance-voucher settings — SHARED with /fee-challan via
                        VoucherSettingsPanel. Do not fork this; add new knobs to
                        the shared component (and both backends). The balance-head
                        fee-date control below is split-only and passed as a child. */}
                    {unpaidHeads.length > 0 && (
                        <div className="bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                            <VoucherSettingsPanel
                                value={settings}
                                onChange={setSettings}
                                banks={banks}
                                variant="compact"
                                showReprintFee
                                showBalanceDisposition
                                disabled={submitting}
                                lockDates={!!payImmediateDue && !payImmediateCustom}
                                datesNote={payImmediateDue && (
                                    <PayImmediateDatesNote
                                        defaultDate={payImmediateDue}
                                        custom={payImmediateCustom}
                                        disabled={submitting}
                                        subject="the balance voucher"
                                        onCustomChange={(custom) => {
                                            setPayImmediateCustom(custom);
                                            if (!custom) setSettings((s) => ({ ...s, dueDate: payImmediateDue, validityDate: payImmediateDue }));
                                        }}
                                    />
                                )}
                            >
                            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
                                <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                                    <Calendar className="h-3.5 w-3.5 text-primary" />
                                    Balance Head Fee Date
                                </p>
                                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={useNearestFutureFeeDate}
                                        onChange={e => setUseNearestFutureFeeDate(e.target.checked)}
                                        className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 text-primary focus:ring-primary/30"
                                    />
                                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                                        Roll the balance onto the nearest future fee_date already on the student&apos;s schedule
                                        <br />
                                        <span className="text-[11px] text-zinc-400">
                                            This is applicable when a parent is depositing an arrear fee and we need to deposit Rs. 1000 in the late payment surcharge and send the remaining Rs. 1000 to the next voucher as a balance payment.
                                        </span>
                                    </span>
                                </label>
                                <div className="flex flex-col gap-1 max-w-[200px]">
                                    <label htmlFor="pp-balance-fee-date" className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                                        Override Fee Date
                                    </label>
                                    <input
                                        id="pp-balance-fee-date"
                                        type="date"
                                        value={balanceFeeDate}
                                        disabled={useNearestFutureFeeDate}
                                        onChange={e => setBalanceFeeDate(e.target.value)}
                                        className="h-10 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/10 focus:border-primary/40 transition-all text-zinc-700 dark:text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed"
                                    />
                                    <p className="text-[10px] text-zinc-400">
                                        Leave blank to keep the balance head&apos;s current fee_date unchanged (default).
                                    </p>
                                </div>
                            </div>
                            </VoucherSettingsPanel>
                        </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                        <p className="text-[11px] text-zinc-400 max-w-xs">
                            {issuesBalance
                                ? "This voids the original voucher and replaces it with a PAID receipt plus a new balance voucher (settings above). Both PDFs download."
                                : "This voids the original voucher and replaces it with a PAID receipt; the outstanding balance is left un-issued for a later voucher run."}
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={onClose}
                                disabled={submitting}
                                className="px-4 py-2 text-sm font-semibold border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={submitting || unpaidHeads.length === 0}
                                className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white text-sm font-bold rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Split className="h-4 w-4" />}
                                {submitting ? "Processing…" : "Confirm & Create"}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        {noticeDialog}
        </>
    );
}

// ─── Voucher Row ─────────────────────────────────────────────────────────────

function VoucherRow({ voucher, index, sections, onDeposit, onRefresh }: { voucher: VoucherItem; index: number; sections: any[]; onDeposit: (v: VoucherItem) => void; onRefresh: () => void }) {
    const access = useReceiveDepositAccess();
    const status = getStatusConfig(voucher.status);
    const isVoid = voucher.status === "VOID";
    const isExpired = voucher.status === "EXPIRED";
    const isPaid = voucher.status === "PAID";
    const isPartiallyPaid = voucher.status === "PARTIALLY_PAID";
    const isWaived = voucher.status === "WAIVED";
    const [isDownloading, setIsDownloading] = useState(false);
    const [showPartialModal, setShowPartialModal] = useState(false);
    const [isWaiving, setIsWaiving] = useState(false);

    const handleWaive = async () => {
        const reason = window.prompt(
            isPartiallyPaid
                ? "This writes off what is still owed on the voucher. Payments already recorded are kept.\nReason (optional):"
                : "This writes off everything owed on the voucher.\nReason (optional):",
        );
        if (reason === null) return;
        setIsWaiving(true);
        const loadingToast = toast.loading("Waiving voucher and generating WAIVED challan…");
        try {
            const { data: res } = await api.post(`/v1/vouchers/${voucher.id}/waive`, { reason: reason || undefined });
            toast.dismiss(loadingToast);

            // The server mints the WAIVED-stamped challan on the spot — the same
            // write-once artifact a fully-paid voucher gets as its PAID receipt —
            // and hands back its frozen URL + filename. Download it immediately so
            // staff have the write-off record without a second click.
            if (res?.waived_pdf_url) {
                await downloadPdf(
                    res.waived_pdf_url,
                    res.waived_pdf_filename ?? buildVoucherFilename({
                        grNumber: voucher.students?.gr_number,
                        cc: voucher.students?.cc,
                        feeDate: voucher.fee_date,
                        voucherId: voucher.id,
                        suffix: "waived",
                    }),
                );
                toast.success("Voucher waived — WAIVED challan downloaded.");
            } else {
                // Rendering failed server-side; the waiver itself still stands.
                toast.success("Voucher waived — fee heads written off.");
            }
            onRefresh();
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err.response?.data?.message || "Failed to waive the voucher.");
        } finally {
            setIsWaiving(false);
        }
    };

    const handleUnwaive = async () => {
        setIsWaiving(true);
        try {
            await api.post(`/v1/vouchers/${voucher.id}/unwaive`, {});
            // The frozen WAIVED challan is discarded server-side, mirroring a
            // payment reversal discarding the PAID receipt. Re-waiving mints a
            // fresh one; the previously downloaded copy is no longer canonical.
            toast.success("Waiver reversed — fee heads restored.");
            onRefresh();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to reverse the waiver.");
        } finally {
            setIsWaiving(false);
        }
    };

    // Re-download the frozen WAIVED challan. Exactly the PAID-PDF contract:
    // generate-pdf serves the write-once artifact if it exists (waived_pdf_url)
    // and mints it on this call if waiveVoucher's on-the-spot render had failed.
    const handleWaivedDownload = async () => {
        setIsDownloading(true);
        const isFrozen = Boolean((voucher as any).waived_pdf_url);
        const loadingToast = toast.loading(isFrozen ? "Fetching saved challan…" : "Generating WAIVED PDF…");
        try {
            const { data: pdfRes } = await api.post(`/v1/vouchers/${voucher.id}/generate-pdf`, {
                regenerate: false,
            });
            const pdfUrl = pdfRes.data?.pdf_url;
            if (!pdfUrl) throw new Error("No PDF URL returned from server.");

            // Same frozen-filename rule as the PAID receipt: the server's name
            // wins, because rebuilding it locally uses the student's CURRENT
            // gr_number, which drifts if the GR is corrected after issuance.
            await downloadPdf(pdfUrl, pdfRes.data?.filename ?? buildVoucherFilename({
                grNumber: voucher.students?.gr_number,
                cc: voucher.students?.cc,
                feeDate: voucher.fee_date,
                voucherId: voucher.id,
                suffix: "waived",
            }));

            toast.dismiss(loadingToast);
            toast.success("WAIVED challan downloaded.");
        } catch {
            toast.dismiss(loadingToast);
            toast.error("Failed to generate the WAIVED PDF.");
        } finally {
            setIsDownloading(false);
        }
    };

    const handlePaidDownload = async () => {
        setIsDownloading(true);
        const isFrozen = Boolean(voucher.paid_pdf_url);
        const loadingToast = toast.loading(isFrozen ? "Fetching saved receipt…" : "Generating PAID PDF…");
        try {
            const { data: pdfRes } = await api.post(`/v1/vouchers/${voucher.id}/generate-pdf`, {
                paid_stamp: true,
                regenerate: false,
            });
            const pdfUrl = pdfRes.data?.pdf_url;
            if (!pdfUrl) throw new Error("No PDF URL returned from server.");

            // The server freezes the paid receipt's filename at first generation.
            // Prefer it — rebuilding locally would use the student's CURRENT
            // gr_number, which drifts if the GR is corrected after issuance.
            const filename = pdfRes.data?.filename ?? buildVoucherFilename({
                grNumber: voucher.students?.gr_number,
                cc: voucher.students?.cc,
                feeDate: voucher.fee_date,
                voucherId: voucher.id,
                suffix: "paid",
            });

            try {
                const res = await fetch(pdfUrl);
                const blob = await res.blob();
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = blobUrl;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(blobUrl);
            } catch {
                window.open(pdfUrl, "_blank");
            }

            toast.dismiss(loadingToast);
            toast.success("PAID voucher downloaded.");
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error("Failed to generate paid PDF.");
        } finally {
            setIsDownloading(false);
        }
    };

    // SPECIAL ADMIN WORKFLOW — see VouchersService.generateMainColumnReceipt()
    // (tafs-backend) for full context. Only offered for a PAID voucher that
    // resulted from splitting a partially-paid voucher; the backend re-checks
    // eligibility (every head must already be an old/arrear head) and 400s
    // with a specific reason otherwise, which we surface via toast below.
    const [isDownloadingReceipt, setIsDownloadingReceipt] = useState(false);
    const handleMainColumnReceiptDownload = async () => {
        setIsDownloadingReceipt(true);
        const loadingToast = toast.loading("Generating itemized receipt…");
        try {
            const { data: pdfRes } = await api.post(`/v1/vouchers/${voucher.id}/generate-main-column-receipt`);
            const pdfUrl = pdfRes.data?.pdf_url;
            if (!pdfUrl) throw new Error("No PDF URL returned from server.");

            const filename = buildVoucherFilename({
                grNumber: voucher.students?.gr_number,
                cc: voucher.students?.cc,
                feeDate: voucher.fee_date,
                voucherId: voucher.id,
                suffix: "main-receipt",
            });

            try {
                const res = await fetch(pdfUrl);
                const blob = await res.blob();
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = blobUrl;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(blobUrl);
            } catch {
                window.open(pdfUrl, "_blank");
            }

            toast.dismiss(loadingToast);
            toast.success("Itemized receipt downloaded.");
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err.response?.data?.message || "Failed to generate itemized receipt.");
        } finally {
            setIsDownloadingReceipt(false);
        }
    };

    // ── Fee Date: from first head's student_fee (they share the same date) ───────
    const feeDate = voucher.voucher_heads?.find(h => h.student_fees?.fee_date)?.student_fees?.fee_date
        ?? voucher.fee_date ?? null;

    // ── Amount Payable: sum of voucher_heads.balance (authoritative, already ───
    //    normalised by backend against student_fees).
    //    Discount heads have net_amount<0 and balance=0 — use net_amount so they
    //    reduce the display totals rather than inflate them.
    const heads = voucher.voucher_heads || [];
    const sfTotalNet = heads.reduce((s, h) => s + Number(h.net_amount ?? h.student_fees?.amount ?? 0), 0);
    const sfTotalDeposited = heads.reduce((s, h) => {
        const netAmt = Number(h.net_amount ?? 0);
        if (netAmt < 0) return s; // discount head: no deposit
        return s + Math.max(Number(h.student_fees?.amount ?? netAmt) - Number(h.balance ?? 0), 0);
    }, 0);
    const sfTotalBalance = heads.reduce((s, h) => s + Number(h.balance ?? 0), 0);

    const totalBalanceValue = voucher.total_balance !== undefined ? Number(voucher.total_balance) : sfTotalBalance;

    return (
        <>
        <tr className={`group border-b border-zinc-100 dark:border-zinc-800/60 transition-colors ${
            (isVoid || isExpired) ? "opacity-60 bg-zinc-50/50 dark:bg-zinc-900/20" : "hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
        }`}>
            <td className="px-5 py-3.5 text-center">
                <span className="text-[11px] font-mono text-zinc-400">{voucher.id}</span>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate max-w-[180px]">
                        {voucher.students?.full_name || "—"}
                    </span>
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black tracking-wider bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 px-2 py-0.5 rounded-md">
                            C.C. # {voucher.students?.cc}
                        </span>
                        {voucher.students?.gr_number && (
                            <span className="text-[10px] font-semibold text-zinc-400">
                                G.R. # {voucher.students.gr_number}
                            </span>
                        )}
                        {voucher.classes?.description && (
                            <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2 py-0.5 rounded-md">
                                {voucher.classes.description}
                                {voucher.sections?.description ? ` - ${voucher.sections.description}` : ""}
                            </span>
                        )}
                    </div>
                </div>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-zinc-700 dark:text-zinc-300 font-medium">
                    {voucher.campuses?.campus_name || "—"}
                </span>
            </td>
            <td className="px-5 py-3.5 text-center">
                <div className="flex flex-col items-center">
                    <span className="text-[12px] font-mono text-zinc-700 dark:text-zinc-300">
                        {formatDate(feeDate)}
                    </span>
                    <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-tighter leading-none">
                        {voucher.academic_year || "—"}
                    </span>
                </div>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-zinc-600 dark:text-zinc-400 font-mono">
                    {formatDate(voucher.issue_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-zinc-600 dark:text-zinc-400 font-mono">
                    {formatDate(voucher.due_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-zinc-600 dark:text-zinc-400 font-mono">
                    {formatDate(voucher.validity_date || voucher.due_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center px-2.5 py-1 text-[10px] font-black uppercase tracking-widest rounded-full border ${status.classes}`}>
                        {status.label}
                    </span>
                    {isVoucherHeld(voucher) && <UnreleasedBadge />}
                    {voucher.is_revised === true && <RevisedBadge />}
                </div>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-col gap-0.5">
                    <span className={`text-[13px] font-black tabular-nums ${
                        isVoid ? "text-zinc-400" : "text-zinc-900 dark:text-zinc-100"
                    }`}>
                        Rs. {Math.round(totalBalanceValue).toLocaleString()}
                    </span>
                    {!isVoid && Number(voucher.total_deposited || sfTotalDeposited) > 0 && (
                        <span className="text-[9px] font-bold text-emerald-500 uppercase tracking-tight leading-none">
                            Paid: Rs. {Math.round(Number(voucher.total_deposited || sfTotalDeposited)).toLocaleString()}
                        </span>
                    )}
                    {!isVoid && sfTotalBalance > 0 && Number(voucher.total_deposited || sfTotalDeposited) > 0 && (
                        <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-tight leading-none">
                            Total: Rs. {Math.round(totalBalanceValue + Number(voucher.total_deposited || sfTotalDeposited)).toLocaleString()}
                        </span>
                    )}
                </div>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex items-center gap-2">
                    {isVoid ? (
                        DEV_ALLOW_VOID_DEPOSITS ? (
                            <button
                                onClick={() => onDeposit(voucher)}
                                className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 text-amber-600 text-[10px] font-black uppercase tracking-widest rounded-lg border border-amber-500/20 hover:bg-amber-500/20 transition-all active:scale-95"
                                title="[DEV] Depositing against a voided voucher"
                            >
                                <Wallet className="h-3.5 w-3.5" />
                                Deposit (Void)
                            </button>
                        ) : (
                            <button
                                className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800/60 text-zinc-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-not-allowed"
                                title="This voucher has been superseded. Its unpaid heads are included in a newer voucher."
                                disabled
                            >
                                <Ban className="h-3.5 w-3.5" />
                                Voided
                            </button>
                        )
                    ) : isWaived ? (
                        <>
                        {/* Read-only: the modal shows the written-off heads at their
                            original amounts under a WAIVED stamp, with no deposit form.
                            Same modal, gated on voucher.status inside. */}
                        <button
                            onClick={() => onDeposit(voucher)}
                            title="View the written-off fee heads"
                            className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
                        >
                            <Receipt className="h-3.5 w-3.5" />
                            View
                        </button>
                        <button
                            onClick={handleWaivedDownload}
                            disabled={isDownloading || !access.can("print")}
                            title="Download the WAIVED-stamped challan"
                            className="flex items-center gap-2 px-3 py-1.5 bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-teal-200 dark:border-teal-800/50 hover:bg-teal-100 dark:hover:bg-teal-900/40 transition-colors disabled:opacity-50"
                        >
                            {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Stamp className="h-3.5 w-3.5" />}
                            {isDownloading ? "…" : "WAIVED PDF"}
                        </button>
                        <button
                            onClick={handleUnwaive}
                            disabled={isWaiving || !access.can("waive")}
                            title={voucher.waive_reason ? `Waived: ${voucher.waive_reason}` : "Reverse the waiver and restore the fee heads"}
                            className="flex items-center gap-2 px-3 py-1.5 bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-teal-200 dark:border-teal-800/50 hover:bg-teal-100 dark:hover:bg-teal-900/40 transition-colors disabled:opacity-50"
                        >
                            {isWaiving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                            {isWaiving ? "…" : "Un-waive"}
                        </button>
                        </>
                    ) : isPaid ? (
                        <>
                        <button
                            onClick={handlePaidDownload}
                            disabled={isDownloading || !access.can("print")}
                            title="Download PAID-stamped PDF"
                            className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors disabled:opacity-50"
                        >
                            {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Stamp className="h-3.5 w-3.5" />}
                            {isDownloading ? "…" : "PAID PDF"}
                        </button>
                        {/* SPECIAL ADMIN WORKFLOW: only for a PAID voucher produced by a split — see generateMainColumnReceipt() on the backend. */}
                        {voucher.split_parent_id != null && (
                            <button
                                onClick={handleMainColumnReceiptDownload}
                                disabled={isDownloadingReceipt || !access.can("main_receipt")}
                                title="Download a receipt with the old (arrear) heads shown as normal line items instead of consolidated Arrears"
                                className="flex items-center gap-2 px-3 py-1.5 bg-violet-50 dark:bg-violet-900/20 text-violet-600 dark:text-violet-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-violet-200 dark:border-violet-800/50 hover:bg-violet-100 dark:hover:bg-violet-900/40 transition-colors disabled:opacity-50"
                            >
                                {isDownloadingReceipt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Receipt className="h-3.5 w-3.5" />}
                                {isDownloadingReceipt ? "…" : "Itemized Receipt"}
                            </button>
                        )}
                        </>
                    ) : (
                        <>
                            {isPartiallyPaid && access.can("split") && (
                                <button
                                    onClick={() => setShowPartialModal(true)}
                                    title="Split into paid + new unpaid voucher"
                                    className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[10px] font-black uppercase tracking-widest rounded-lg border border-blue-200 dark:border-blue-800/50 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
                                >
                                    <Split className="h-3.5 w-3.5" />
                                    Split
                                </button>
                            )}
                            <button
                                onClick={handleWaive}
                                disabled={isWaiving || !access.can("waive")}
                                title={isPartiallyPaid ? "Waive what is still owed — payments already recorded are kept" : "Waive this voucher — write off every fee head"}
                                className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg border transition-all active:scale-95 bg-amber-500/10 text-amber-600 border-amber-500/20 hover:bg-amber-500/20 disabled:opacity-50"
                            >
                                {isWaiving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                                Waive
                            </button>
                            <button
                                onClick={() => onDeposit(voucher)}
                                disabled={!access.can("record")}
                                title={access.can("record") ? undefined : "You do not have permission to record deposits"}
                                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-600 text-[10px] font-black uppercase tracking-widest rounded-lg border border-emerald-500/20 hover:bg-emerald-500/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <Wallet className="h-3.5 w-3.5" />
                                Deposit
                            </button>
                        </>
                    )}
                </div>
            </td>
        </tr>
        {showPartialModal && createPortal(
            <PartiallyPaidModal
                voucher={voucher}
                onClose={() => setShowPartialModal(false)}
                onSuccess={() => {
                    setShowPartialModal(false);
                    onRefresh();
                }}
            />,
            document.body
        )}
        </>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

// useSearchParams needs a Suspense boundary for the static build.
export default function VoucherDepositPage() {
    return (
        <Suspense fallback={null}>
            <VoucherDepositContent />
        </Suspense>
    );
}

const VALID_STATUSES = new Set(STATUS_OPTIONS.map(o => o.value));

/** ?status=UNPAID,OVERDUE -> ["UNPAID", "OVERDUE"]; unknown values dropped. */
function parseStatusParam(raw: string | null): string[] {
    if (!raw) return [];
    return [...new Set(raw.split(",").map(v => v.trim().toUpperCase()))].filter(v => VALID_STATUSES.has(v));
}

function VoucherDepositContent() {
    const dispatch = useAppDispatch();
    const user = useAppSelector(s => s.auth.user);

    // Redux data
    const vouchers = useAppSelector(s => s.vouchers.items);
    const vouchersLoading = useAppSelector(s => s.vouchers.isLoading);
    const vouchersError = useAppSelector(s => s.vouchers.error);
    const sections = useAppSelector(s => s.sections.items);

    // Search state
    const [searchMode, setSearchMode] = useState<"student" | "voucher">("student");
    const [searchQuery, setSearchQuery] = useState("");
    const [voucherIdInput, setVoucherIdInput] = useState("");
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<SimpleStudentSearchResult[]>([]);
    const [showSearchDropdown, setShowSearchDropdown] = useState(false);
    const searchDropdownRef = useRef<HTMLDivElement>(null);

    // Filter state. TAFSD-618: an array, round-tripped through ?status=.
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const statusFilter = parseStatusParam(searchParams.get("status"));
    const setStatusFilter = (next: string[]) => {
        const params = new URLSearchParams(searchParams.toString());
        if (next.length) params.set("status", next.join(","));
        else params.delete("status");
        const q = params.toString();
        router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    };
    const toggleStatus = (value: string) =>
        setStatusFilter(statusFilter.includes(value) ? statusFilter.filter(v => v !== value) : [...statusFilter, value]);
    const [activeStudent, setActiveStudent] = useState<{ cc: number; full_name: string | null } | null>(null);
    const [activeVoucherId, setActiveVoucherId] = useState<number | null>(null);

    // Modal state
    const [selectedVoucher, setSelectedVoucher] = useState<VoucherItem | null>(null);

    // Table state
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);

    // Initial load
    useEffect(() => {
        if (sections.length === 0) dispatch(fetchSections());

        const h = (e: MouseEvent) => {
            if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
                setShowSearchDropdown(false);
            }
        };
        document.addEventListener("mousedown", h);
        return () => document.removeEventListener("mousedown", h);
    }, [dispatch]);

    // Simple search effect
    useEffect(() => {
        if (searchMode !== "student" || !searchQuery.trim()) {
            setSearchResults([]);
            setShowSearchDropdown(false);
            return;
        }

        const timer = setTimeout(async () => {
            setIsSearching(true);
            try {
                setSearchResults(await studentsService.searchSimple({ q: searchQuery.trim() }));
                setShowSearchDropdown(true);
            } catch (err) {
                console.error("Search failed:", err);
            } finally {
                setIsSearching(false);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [searchQuery, searchMode]);

    const handleSelectStudent = (student: { cc: number; full_name: string | null }) => {
        setActiveStudent(student);
        setActiveVoucherId(null);
        setSearchQuery("");
        setShowSearchDropdown(false);
        setPage(1);
        dispatch(fetchVouchersByStudent(student.cc));
    };

    const handleVoucherSearch = (e: React.FormEvent) => {
        e.preventDefault();
        if (!voucherIdInput.trim()) return;

        const vid = parseInt(voucherIdInput);
        if (isNaN(vid)) {
            toast.error("Invalid Voucher ID");
            return;
        }

        setActiveVoucherId(vid);
        setActiveStudent(null);
        setPage(1);
        dispatch(fetchVouchers({ id: vid }));
    };

    const handleClearSearch = () => {
        setActiveStudent(null);
        setActiveVoucherId(null);
        setVoucherIdInput("");
        dispatch(clearVouchers());
    };

    const handleRefresh = () => {
        if (activeStudent) {
            dispatch(fetchVouchersByStudent(activeStudent.cc));
            toast.success("Vouchers refreshed");
        } else if (activeVoucherId) {
            dispatch(fetchVouchers({ id: activeVoucherId }));
            toast.success("Voucher refreshed");
        }
    };

    // Filter logic locally for status. Newest voucher (highest id) first.
    const filteredVouchers = (statusFilter.length
        ? vouchers.filter(v => statusFilter.includes(v.status ?? ""))
        : [...vouchers]
    ).sort((a, b) => Number(b.id) - Number(a.id));

    const totalPages = Math.ceil(filteredVouchers.length / pageSize);
    const paginatedVouchers = filteredVouchers.slice((page - 1) * pageSize, page * pageSize);

    return (
        <div className="space-y-6 pb-20">
            {/* ── Header ───────────────────────────────────────────────────── */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-3">
                        <span className="p-2.5 bg-emerald-500/10 rounded-[20px]">
                            <Wallet className="h-7 w-7 text-emerald-600" />
                        </span>
                        Pay Vouchers
                    </h1>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1.5 text-sm font-medium">
                        Search student or voucher code, manage distributions, and record deposits.
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    {/* Status Filter Integrated in Header */}
                    <div className="flex bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-1 rounded-xl shadow-sm">
                        <button
                            onClick={() => { setStatusFilter([]); setPage(1); }}
                            aria-pressed={statusFilter.length === 0}
                            className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all
                                ${statusFilter.length === 0
                                    ? "bg-primary text-white shadow-md shadow-primary/20"
                                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600"
                                }`}
                        >
                            All Statuses
                        </button>
                        {STATUS_OPTIONS.map(opt => (
                            <button
                                key={opt.value}
                                onClick={() => { toggleStatus(opt.value); setPage(1); }}
                                aria-pressed={statusFilter.includes(opt.value)}
                                className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all
                                    ${statusFilter.includes(opt.value)
                                        ? "bg-primary text-white shadow-md shadow-primary/20"
                                        : "hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600"
                                    }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>

                    <button
                        onClick={handleRefresh}
                        disabled={vouchersLoading || (!activeStudent && !activeVoucherId)}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-400 hover:text-primary transition-all disabled:opacity-50"
                    >
                        <RefreshCw className={`h-5 w-5 ${vouchersLoading ? "animate-spin" : ""}`} />
                    </button>
                </div>
            </div>

            {/* ── Simple Search Area ───────────────────────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-12">
                    <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-sm">
                        <div className="max-w-3xl mx-auto space-y-6">
                            {/* Search Mode Toggle */}
                            <div className="flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-[14px] w-fit mx-auto border border-zinc-200 dark:border-zinc-800">
                                <button
                                    onClick={() => { setSearchMode("student"); handleClearSearch(); }}
                                    className={`px-6 py-2 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all ${searchMode === "student" ? "bg-white dark:bg-zinc-950 text-primary shadow-sm" : "text-zinc-400"}`}
                                >
                                    Search Student
                                </button>
                                <button
                                    onClick={() => { setSearchMode("voucher"); handleClearSearch(); }}
                                    className={`px-6 py-2 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all ${searchMode === "voucher" ? "bg-white dark:bg-zinc-950 text-primary shadow-sm" : "text-zinc-400"}`}
                                >
                                    Voucher Code
                                </button>
                            </div>

                            {searchMode === "student" ? (
                                <div className="relative" ref={searchDropdownRef}>
                                    <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Student Search</label>
                                    <div className="relative">
                                        <Search className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
                                        <input
                                            type="text"
                                            placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full h-16 pl-14 pr-14 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[24px] text-lg font-bold focus:outline-none focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                        />
                                        {isSearching && (
                                            <div className="absolute right-5 top-1/2 -translate-y-1/2">
                                                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                            </div>
                                        )}
                                        {searchQuery && !isSearching && (
                                            <button onClick={() => setSearchQuery("")} className="absolute right-5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600">
                                                <X className="h-5 w-5" />
                                            </button>
                                        )}
                                    </div>

                                    {showSearchDropdown && searchResults.length > 0 && (
                                        <div className="absolute top-full left-0 right-0 mt-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[28px] shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200">
                                            <div className="max-h-[400px] overflow-y-auto p-2">
                                                {searchResults.map((res) => (
                                                    <button
                                                        key={res.cc}
                                                        onClick={() => handleSelectStudent(res)}
                                                        className="w-full px-6 py-4 flex items-center gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all border-b border-zinc-50 dark:border-zinc-900 last:border-0 text-left group rounded-2xl"
                                                    >
                                                        <div className="h-12 w-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 group-hover:text-primary group-hover:bg-primary/10 transition-colors">
                                                            <UserCircle className="h-7 w-7" />
                                                        </div>
                                                        <div>
                                                            <p className="text-base font-black text-zinc-900 dark:text-zinc-100">{res.full_name}</p>
                                                            <div className="flex items-center gap-3 mt-1">
                                                                <span className="text-[10px] font-black text-primary uppercase tracking-wider bg-primary/5 px-2 py-0.5 rounded-md">C.C. # {res.cc}</span>
                                                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">G.R. # {res.gr_number}</span>
                                                            </div>
                                                            <StudentMatchReason matchedOn={res.matched_on} className="mt-1" />
                                                        </div>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <form onSubmit={handleVoucherSearch} className="relative">
                                    <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 mb-2 block">Quick Voucher ID</label>
                                    <div className="relative">
                                        <Hash className="absolute left-5 top-1/2 -translate-y-1/2 h-5 w-5 text-zinc-400" />
                                        <input
                                            type="number"
                                            placeholder="Enter exact Voucher ID (e.g. 1042)"
                                            value={voucherIdInput}
                                            onChange={(e) => setVoucherIdInput(e.target.value)}
                                            className="w-full h-16 pl-14 pr-14 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[24px] text-lg font-bold focus:outline-none focus:ring-4 focus:ring-primary/5 focus:border-primary transition-all"
                                        />
                                        <button
                                            type="submit"
                                            className="absolute right-3 top-1/2 -translate-y-1/2 px-5 py-2.5 bg-zinc-900 dark:bg-primary text-white text-[10px] font-black uppercase tracking-widest rounded-xl hover:scale-105 transition-all active:scale-95"
                                        >
                                            Lookup
                                        </button>
                                    </div>
                                </form>
                            )}

                            {activeStudent && (
                                <div className="flex items-center justify-between p-6 bg-emerald-500/5 border border-emerald-500/20 rounded-[24px] animate-in slide-in-from-bottom-2">
                                    <div className="flex items-center gap-5">
                                        <div className="h-14 w-14 bg-white dark:bg-zinc-900 rounded-2xl border border-emerald-100 dark:border-emerald-900/40 flex items-center justify-center text-emerald-600 shadow-sm">
                                            <UserSearch className="h-7 w-7" />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-emerald-600 uppercase tracking-[0.2em]">Active Selection</p>
                                            <h3 className="text-xl font-black text-zinc-900 dark:text-zinc-100">{activeStudent.full_name}</h3>
                                            <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mt-0.5">Student ID: C.C. # {activeStudent.cc}</p>
                                        </div>
                                    </div>
                                    <button onClick={handleClearSearch} className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 text-rose-600 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-rose-500/20 transition-all">
                                        <X className="h-4 w-4" /> Reset
                                    </button>
                                </div>
                            )}

                            {activeVoucherId && (
                                <div className="flex items-center justify-between p-6 bg-primary/5 border border-primary/20 rounded-[24px] animate-in slide-in-from-bottom-2">
                                    <div className="flex items-center gap-5">
                                        <div className="h-14 w-14 bg-white dark:bg-zinc-900 rounded-2xl border border-primary/10 flex items-center justify-center text-primary shadow-sm">
                                            <Hash className="h-7 w-7" />
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">Active Lookup</p>
                                            <h3 className="text-xl font-black text-zinc-900 dark:text-zinc-100">Voucher #{activeVoucherId}</h3>
                                            <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mt-0.5">Direct ID search results</p>
                                        </div>
                                    </div>
                                    <button onClick={handleClearSearch} className="flex items-center gap-2 px-4 py-2 bg-rose-500/10 text-rose-600 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-rose-500/20 transition-all">
                                        <X className="h-4 w-4" /> Reset
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Error Banner ─────────────────────────────────────────────── */}
            {vouchersError && (
                <div className="flex items-center gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-xl p-4 text-sm">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <span className="font-medium">{vouchersError}</span>
                </div>
            )}

            {/* ── Table ────────────────────────────────────────────────────── */}
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] shadow-sm overflow-hidden">
                <div className="px-8 py-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/30">
                    <div className="flex items-center gap-4">
                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-300">
                            {vouchersLoading ? "Searching…" : `${filteredVouchers.length.toLocaleString()} voucher${filteredVouchers.length !== 1 ? "s" : ""}`}
                        </span>
                        {statusFilter.length > 0 && (
                            <>
                                {statusFilter.map(s => (
                                    <span key={s} className="text-[10px] font-black bg-primary text-white px-3 py-1 rounded-full uppercase tracking-widest shadow-lg shadow-primary/20">
                                        {STATUS_OPTIONS.find(o => o.value === s)?.label ?? s}
                                    </span>
                                ))}
                                <button
                                    onClick={() => { setStatusFilter([]); setPage(1); }}
                                    className="text-[10px] font-black uppercase tracking-widest text-zinc-400 hover:text-primary"
                                >
                                    Clear
                                </button>
                            </>
                        )}
                    </div>

                    <div className="flex items-center gap-3">
                        <label className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em]">Limit</label>
                        <select
                            value={pageSize}
                            onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
                            className="h-9 px-3 text-xs font-black bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary/5 transition-all cursor-pointer"
                        >
                            {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                    </div>
                </div>

                {vouchersLoading ? (
                    <div className="flex flex-col items-center justify-center py-40 gap-5">
                        <div className="relative">
                            <Loader2 className="h-14 w-14 animate-spin text-primary" />
                            <Wallet className="h-6 w-6 text-primary/30 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                        </div>
                        <p className="text-[11px] font-black text-zinc-400 uppercase tracking-[0.25em] animate-pulse">Retrieving Ledgers…</p>
                    </div>
                ) : filteredVouchers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-40 gap-6 text-center">
                        <div className="p-10 bg-zinc-50 dark:bg-zinc-900 rounded-full border border-zinc-200 dark:border-zinc-800 shadow-inner">
                            <Receipt className="h-12 w-12 text-zinc-200 dark:text-zinc-700" />
                        </div>
                        <div className="space-y-2">
                            <p className="font-black text-xl text-zinc-900 dark:text-zinc-100">Zero Vouchers Found</p>
                            <p className="text-sm text-zinc-400 font-medium">
                                {activeStudent ? "This student doesn't have any matching vouchers." : "Start by searching for a student C.C. # or Name above."}
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="overflow-auto">
                        <table className="w-full border-collapse">
                            <thead className="sticky top-0 z-10 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-xl border-b border-zinc-200 dark:border-zinc-800">
                                <tr>
                                    {["ID", "Student", "Campus", "Fee Date", "Issue Date", "Due Date", "Validity", "Status", "Amount Payable", "Actions"].map(h => (
                                        <th key={h} className="px-6 py-5 text-left text-[10px] font-black text-zinc-400 uppercase tracking-[0.2em] whitespace-nowrap">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                                {paginatedVouchers.map((v, i) => (
                                    <VoucherRow
                                        key={v.id}
                                        voucher={v}
                                        index={(page - 1) * pageSize + i}
                                        sections={sections}
                                        onDeposit={(v) => setSelectedVoucher(v)}
                                        onRefresh={handleRefresh}
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination */}
                {!vouchersLoading && totalPages > 1 && (
                    <div className="px-8 py-6 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/30">
                        <p className="text-xs text-zinc-400 font-bold uppercase tracking-wider">
                            Ledger Page {page} <span className="mx-2 text-zinc-200">/</span> {totalPages}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900 disabled:opacity-40 transition-all shadow-sm"
                            >
                                <ChevronLeft className="h-5 w-5 text-zinc-600" />
                            </button>
                            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                let p: number;
                                if (totalPages <= 5) { p = i + 1; }
                                else if (page <= 3) { p = i + 1; }
                                else if (page >= totalPages - 2) { p = totalPages - 4 + i; }
                                else { p = page - 2 + i; }
                                return (
                                    <button
                                        key={p}
                                        onClick={() => setPage(p)}
                                        className={`w-10 h-10 rounded-xl text-xs font-black transition-all shadow-sm
                                            ${p === page ? "bg-primary text-white scale-110 shadow-lg shadow-primary/20" : "border border-zinc-200 dark:border-zinc-800 text-zinc-500 bg-white hover:bg-zinc-50"}`}
                                    >
                                        {p}
                                    </button>
                                );
                            })}
                            <button
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900 disabled:opacity-40 transition-all shadow-sm"
                            >
                                <ChevronRight className="h-5 w-5 text-zinc-600" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Deposit Modal */}
            {selectedVoucher && (
                <DepositModal
                    voucher={selectedVoucher}
                    onClose={() => setSelectedVoucher(null)}
                    onSuccess={() => {
                        setSelectedVoucher(null);
                        handleRefresh();
                    }}
                />
            )}
        </div>
    );
}
