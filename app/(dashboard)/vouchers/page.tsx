"use client";

import { voucherDateError } from "@/lib/voucher-date-order";
import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
    Search, Loader2, AlertCircle, FileText, ChevronDown, X,
    RefreshCw, Filter, CheckCircle2, Clock, XCircle, Receipt,
    Building2, GraduationCap, Users, UserCheck, Hash, CreditCard, SlidersHorizontal,
    ChevronLeft, ChevronRight, Download, Calendar, Stamp, Split, Trash2, AlertTriangle, Hourglass,
    School, CalendarRange, Bell, Lock, BadgeMinus
} from "lucide-react";
import api from "@/lib/api";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { buildVoucherFilename } from "@/lib/voucher-filename";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import { fetchClasses } from "@/store/slices/classesSlice";
import { fetchCampuses } from "@/store/slices/campusesSlice";
import { fetchSections } from "@/store/slices/sectionsSlice";
import { fetchVouchers, VoucherFilters, VoucherItem } from "@/store/slices/vouchersSlice";
import { useVouchersAccess } from "@/hooks/use-vouchers-access";
import toast from "react-hot-toast";
import { Button, PageHeader, StatCard, cx } from "@/components/ui";
import { FilterDropdown, type FilterDropdownOption } from "@/components/filters/FilterDropdown";
import { bankAccountsService, type BankAccount } from "@/lib/bank-accounts.service";
// SHARED voucher-issuance settings form — the SAME component /fee-challan uses.
// Any setting added here / on /fee-challan must be threaded through BOTH the
// create-voucher and split-partially-paid backends. See the banner in
// VoucherSettingsPanel.tsx.
import VoucherSettingsPanel, {
    defaultVoucherSettings,
    type VoucherSettings,
} from "@/features/vouchers/components/VoucherSettingsPanel";
// "Unreleased" = held / pending-release voucher (released_to_parent_at == null).
// Same badge is used on /fee-challan, /studentwise-fees and /vouchers/deposit.
import { isVoucherHeld, RevisedBadge, UnreleasedBadge } from "@/features/vouchers/components/held-voucher";
// Rule B / TAFSD-550: Regenerate on the latest voucher reissues it with the
// /fee-challan settings, through the same shared VoucherSettingsPanel.
import RegenerateVoucherModal from "@/features/vouchers/components/RegenerateVoucherModal";
import { useNoticeCheck, type NoticeChange } from "@/components/notice-check";
import { previewVoucherNotice } from "@/lib/notice-previews";

/** The server's message for a failed request, else `fallback`. */
function apiErrorMessage(err: unknown, fallback: string): string {
    const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (typeof msg === "string" && msg) return msg;
    if (Array.isArray(msg) && msg.length) return String(msg[0]);
    return fallback;
}


/** Newest-first "YYYY-YYYY" labels; the actual Apr-Mar vs Aug-Jul window for a
 *  given year is resolved server-side per graduated_from_class's term system. */
function generateGraduationYears(): string[] {
    const y = new Date().getFullYear();
    return Array.from({ length: 10 }, (_, i) => `${y - 8 + i}-${y - 7 + i}`).reverse();
}

// ─── Constants ──────────────────────────────────────────────────────────────

/**
 * TAFSD-851: as on the payroll run table, the checkbox and Student cells stay
 * pinned while the table scrolls sideways, and from `xl` so do the Actions.
 * A pinned cell needs its own opaque background, or the columns sliding under
 * it show through.
 */
const PIN_SELECT = "w-14 min-w-14 max-w-14 px-0 text-center sm:sticky sm:left-0";
const PIN_STUDENT = "sticky left-0 border-r border-line sm:left-14";
const PIN_ACTIONS = "xl:sticky xl:right-0 xl:border-l xl:border-line";
const HEAD_CELL = "sticky top-0 border-b border-line bg-sunken py-3.5";

const STATUS_OPTIONS = [
    { value: "", label: "All Statuses", icon: Filter, color: "text-ink-3" },
    { value: "UNPAID", label: "Unpaid", icon: Clock, color: "text-warn" },
    { value: "PARTIALLY_PAID", label: "Partially Paid", icon: FileText, color: "text-brand" },
    { value: "PAID", label: "Paid", icon: CheckCircle2, color: "text-ok" },
    { value: "OVERDUE", label: "Overdue", icon: XCircle, color: "text-bad" },
    { value: "VOID", label: "Void", icon: XCircle, color: "text-ink-3" },
    { value: "EXPIRED", label: "Expired", icon: Hourglass, color: "text-highlight-ink" },
    { value: "WAIVED", label: "Waived", icon: BadgeMinus, color: "text-brand" },
];

// The student's own status, not the voucher's. A LEFT or EXPELLED student keeps
// the class_id they held on the way out, so a class filter alone still returns
// them — this is what separates them from the students actually sitting there.
const STUDENT_STATUS_OPTIONS: FilterDropdownOption<string>[] = [
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft Admission" },
    { id: "QUICK_ADMISSION", label: "Quick Admission" },
    { id: "LEFT", label: "Left" },
    { id: "EXPELLED", label: "Expelled" },
    { id: "GRADUATED", label: "Graduated" },
];

// Sentinel "fetch all" limit — larger than any realistic voucher count, so the
// backend (which has no max cap) returns every matching row in one page.
/** Soft cap for "All" — a million-row fetch freezes the tab on prod latency. */
const ALL_PAGE_SIZE = 2000;
const PAGE_SIZE_OPTIONS = [20, 50, 100, 250, 500, 1000, ALL_PAGE_SIZE];

const MONTH_NAMES = [
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(dateStr: string | null | undefined) {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-PK", {
        day: "2-digit", month: "short", year: "numeric",
    });
}

function getVoucherMonths(voucher: VoucherItem): string {
    // TAFSD-668: the backend's label is in academic order (Aug 2026 – Jul 2027)
    // and matches the challan. Sorting month numbers here read a whole-year
    // voucher as "January … December".
    if (voucher.months_label) return voucher.months_label;
    const months = new Set<number>();
    (voucher.voucher_heads || []).forEach(h => {
        const m = h.student_fees?.target_month ?? h.student_fees?.month;
        if (m) months.add(m);
    });
    if (months.size === 0 && voucher.month) months.add(voucher.month);
    if (months.size === 0) return "—";
    return Array.from(months)
        .sort((a, b) => a - b)
        .map(m => MONTH_NAMES[m] || m)
        .join(", ");
}

/**
 * The ORIGINAL (before discount) column. The backend sends sf_gross_total for
 * live vouchers only; for PAID / VOID / WAIVED ones it is rebuilt from the
 * heads. A discount is its own head with a negative net_amount, so it must be
 * left out here, or the "original" comes out net of the discount (TAFSD-668:
 * #14176 read 232,943 instead of 272,599).
 */
function getVoucherGrossTotal(voucher: VoucherItem): number {
    if (voucher.sf_gross_total != null) return Number(voucher.sf_gross_total);
    return (voucher.voucher_heads || []).reduce((sum, h) => {
        const isDiscount = h.student_fees ? h.student_fees.is_discount === true : Number(h.net_amount) < 0;
        return isDiscount ? sum : sum + Number(h.net_amount) + Number(h.discount_amount || 0);
    }, 0);
}

function getStatusConfig(status: string | null) {
    switch (status) {
        case "PAID":
            return { label: "Paid", classes: "bg-ok-tint text-ok border-ok-tint" };
        case "PARTIALLY_PAID":
            return { label: "Partially Paid", classes: "bg-brand-tint text-brand border-brand-tint" };
        case "OVERDUE":
            return { label: "Overdue", classes: "bg-bad-tint text-bad border-bad-tint" };
        case "VOID":
            return { label: "Void", classes: "bg-sunken text-ink-3 border-line line-through" };
        case "EXPIRED":
            return { label: "Expired", classes: "bg-highlight-tint text-highlight-ink border-highlight-tint" };
        case "WAIVED":
            return { label: "Waived", classes: "bg-brand-tint text-brand border-brand-tint" };
        default:
            return { label: "Unpaid", classes: "bg-warn-tint text-warn border-warn-tint" };
    }
}

// ─── Partially Paid Modal ────────────────────────────────────────────────────

function PartiallyPaidModal({
    voucher,
    sections,
    user,
    onClose,
    onSuccess,
}: {
    voucher: VoucherItem;
    sections: any[];
    user: any;
    onClose: () => void;
    onSuccess: (newVoucherId: number | null) => void;
}) {
    const heads = voucher.voucher_heads || [];
    const paidHeads = heads.filter(h => Number(h.amount_deposited) > 0);
    const unpaidHeads = heads.filter(h => Number(h.balance) > 0);

    // Voucher-issuance settings for the balance voucher — rendered by the SAME
    // shared component /fee-challan uses (VoucherSettingsPanel). Seed the bank /
    // late-fee flags from the voucher being split so "no change" reproduces the
    // parent's setup.
    const [settings, setSettings] = useState<VoucherSettings>(() =>
        defaultVoucherSettings({
            bankAccountId: (voucher as any).bank_account_id ?? null,
            applyLateFee: (voucher as any).late_fee_charge ?? true,
        }),
    );
    const [banks, setBanks] = useState<BankAccount[]>([]);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        bankAccountsService.getAll().then(setBanks).catch(() => setBanks([]));
    }, []);

    const paidTotal = paidHeads.reduce((s, h) => s + Number(h.amount_deposited), 0);
    const unpaidTotal = unpaidHeads.reduce((s, h) => s + Number(h.balance), 0);

    const issuesBalance = settings.balanceDisposition !== "DO_NOT_ISSUE";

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
                ...(settings.markRevised ? { is_revised: true } : {}),
                ...notice,
            });

            toast.dismiss(loadingToast);
            toast.success(
                splitRes.data?.unpaid_voucher_id
                    ? `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, Balance #${splitRes.data?.unpaid_voucher_id}`
                    : `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, balance left un-issued`,
            );

            // Download both the PAID receipt and the new UNPAID balance voucher.
            const feeDateStr = voucher.fee_date ? String(voucher.fee_date).slice(0, 10) : "unknown";
            const grOrCc = (voucher as any).students?.gr_number || `CC${(voucher as any).students?.cc || voucher.id}`;
            const downloadPdf = async (url: string, filename: string) => {
                try {
                    const res = await fetch(url);
                    const blob = await res.blob();
                    const blobUrl = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = blobUrl;
                    link.download = filename;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(blobUrl);
                } catch {
                    window.open(url, '_blank');
                }
            };

            if (splitRes.data?.paid_pdf_url) {
                await downloadPdf(splitRes.data.paid_pdf_url, `${feeDateStr}-${grOrCc}-${splitRes.data?.paid_voucher_id}-paid.pdf`);
            }

            if (splitRes.data?.unpaid_pdf_url) {
                await downloadPdf(splitRes.data.unpaid_pdf_url, `${feeDateStr}-${grOrCc}-${splitRes.data?.unpaid_voucher_id}-unpaid.pdf`);
            }

            onSuccess(splitRes.data?.unpaid_voucher_id ?? null);
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err?.response?.data?.message || 'Failed to process partial payment split.');
            console.error(err);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
            <div className="bg-canvas rounded-xl border border-line w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-line">
                    <div className="flex items-center gap-3">
                        <span className="p-2 bg-brand-tint rounded-xl">
                            <Split className="h-5 w-5 text-brand" />
                        </span>
                        <div>
                            <h2 className="text-base font-semibold text-ink">
                                Partially Paid Voucher — VCH-{voucher.id}
                            </h2>
                            <p className="text-xs text-ink-3">
                                {voucher.students?.full_name} · C.C. # {voucher.students?.cc}
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} disabled={submitting} className="p-2 rounded-lg hover:bg-fill transition-colors disabled:opacity-50">
                        <X className="h-4 w-4 text-ink-3" />
                    </button>
                </div>

                <div className="px-6 py-5 space-y-5">
                    {/* Summary */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-ok-tint border border-ok-tint rounded-xl p-4">
                            <p className="text-[12px] font-semibold text-ok mb-1">Already Deposited</p>
                            <p className="text-xl font-semibold text-ok font-mono">
                                {Math.round(paidTotal).toLocaleString()}
                            </p>
                            <p className="text-[12px] text-ok mt-1">{paidHeads.length} head{paidHeads.length !== 1 ? "s" : ""}</p>
                        </div>
                        <div className="bg-warn-tint border border-warn-tint rounded-xl p-4">
                            <p className="text-[12px] font-semibold text-warn mb-1">Outstanding Balance</p>
                            <p className="text-xl font-semibold text-warn font-mono">
                                {Math.round(unpaidTotal).toLocaleString()}
                            </p>
                            <p className="text-[12px] text-warn mt-1">{unpaidHeads.length} head{unpaidHeads.length !== 1 ? "s" : ""} → new unpaid voucher</p>
                        </div>
                    </div>

                    {/* Breakdown table */}
                    <div className="border border-line rounded-xl overflow-hidden">
                        <table className="w-full text-xs">
                            <thead className="bg-sunken border-b border-line">
                                <tr>
                                    {["Fee Head", "Net Amount", "Deposited", "Balance", "Goes to"].map(h => (
                                        <th key={h} className="px-4 py-2.5 text-left text-[12px] font-semibold text-ink-3 whitespace-nowrap">{h}</th>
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
                                    const goesToColor = goesTo === "Both" ? "text-brand" : goesTo === "Paid PDF" ? "text-ok" : "text-warn";
                                    return (
                                        <tr key={h.id} className="border-b border-line">
                                            <td className="px-4 py-2.5 font-medium text-ink-2 flex flex-col gap-0.5">
                                                <span>
                                                    {h.description_prefix ? `${h.description_prefix}` : ''}
                                                    {h.student_fees?.fee_types?.description || `Head #${h.id}`}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {h.student_fees?.fee_date && (
                                                        <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${
                                                            new Date(h.student_fees.fee_date) < new Date(voucher.fee_date || 0)
                                                                ? "bg-warn-tint text-warn"
                                                                : "bg-fill text-ink-3"
                                                        }`}>
                                                            {new Date(h.student_fees.fee_date) < new Date(voucher.fee_date || 0) ? "Arrear" : "Current"}
                                                        </span>
                                                    )}
                                                    {(h.student_fees?.target_month || h.student_fees?.month) && (
                                                        <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-brand-tint text-brand rounded-md">
                                                            {MONTH_NAMES[h.student_fees.target_month || h.student_fees.month!] || h.student_fees.target_month || h.student_fees.month}
                                                        </span>
                                                    )}
                                                    {h.is_installment && (
                                                        <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-brand-tint text-brand rounded-md">
                                                            Installment
                                                        </span>
                                                    )}
                                                    {h.has_installment_merged && (
                                                        <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-brand-tint text-brand rounded-md">
                                                            Merged Installment
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-2.5 font-mono text-ink-2">{Math.round(net).toLocaleString()}</td>
                                            <td className="px-4 py-2.5 font-mono font-semibold text-ok">{Math.round(dep).toLocaleString()}</td>
                                            <td className="px-4 py-2.5 font-mono font-semibold text-warn">{Math.round(bal).toLocaleString()}</td>
                                            <td className={`px-4 py-2.5 text-[12px] font-semibold ${goesToColor}`}>{goesTo}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Balance-voucher settings — SHARED with /fee-challan via
                        VoucherSettingsPanel. Do not fork this; add new knobs to
                        the shared component (and both backends). */}
                    {unpaidHeads.length > 0 && (
                        <div className="bg-sunken border border-line rounded-xl p-4">
                            <VoucherSettingsPanel
                                value={settings}
                                onChange={setSettings}
                                banks={banks}
                                variant="compact"
                                showReprintFee
                                showBalanceDisposition
                                disabled={submitting}
                            />
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center justify-between pt-1">
                        <p className="text-[11px] text-ink-3 max-w-xs">
                            The original voucher is marked VOID and replaced by a PAID receipt
                            {issuesBalance ? " plus a new balance voucher (settings above)." : "; the outstanding balance is left un-issued."}
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={onClose}
                                disabled={submitting}
                                className="px-4 py-2 text-sm font-semibold border border-line rounded-xl hover:bg-sunken transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={submitting || unpaidHeads.length === 0}
                                className="flex items-center gap-2 px-5 py-2 bg-brand text-white text-sm font-semibold rounded-xl hover:bg-[#1f4e81] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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

function VoucherRow({
    voucher,
    index,
    sections,
    onRefresh,
    isSelected,
    onToggleSelect,
    canDelete
}: {
    voucher: VoucherItem;
    index: number;
    sections: any[];
    onRefresh: () => void;
    isSelected: boolean;
    onToggleSelect: () => void;
    canDelete: boolean;
}) {
    const access = useVouchersAccess();
    const status = getStatusConfig(voucher.status);
    const [isDownloading, setIsDownloading] = useState(false);
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [localPdfUrl, setLocalPdfUrl] = useState<string | null | undefined>(voucher.pdf_url);
    const [showPartialModal, setShowPartialModal] = useState(false);
    const [showRegenerateModal, setShowRegenerateModal] = useState(false);
    const [regenNotify, setRegenNotify] = useState(true);
    const [regenHold, setRegenHold] = useState(false);
    const [regenRevised, setRegenRevised] = useState(false);
    const [showReissueModal, setShowReissueModal] = useState(false);
    const user = useAppSelector(s => s.auth.user);

    // Rule B: the student's latest live voucher is reissued with every
    // single-issuance setting. Anything else (an older voucher) can only have
    // its PDF re-rendered. The backend re-checks "latest".
    const canReissue =
        voucher.is_latest_for_student === true &&
        ["UNPAID", "OVERDUE", "EXPIRED"].includes(voucher.status ?? "UNPAID");

    useEffect(() => {
        setLocalPdfUrl(voucher.pdf_url);
    }, [voucher.pdf_url]);

    const buildFilename = (suffix?: string) =>
        buildVoucherFilename({
            grNumber: voucher.students?.gr_number,
            cc: voucher.students?.cc,
            feeDate: voucher.fee_date,
            voucherId: voucher.id,
            suffix,
        });

    const downloadPdfBlob = async (url: string, filename: string) => {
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
    };

    const handleUnpaidDownload = async (
        regenerate = false,
        opts?: { send_notification?: boolean; requires_release?: boolean; is_revised?: boolean; notice?: NoticeChange },
    ) => {
        setIsDownloading(true);
        if (regenerate) setIsRegenerating(true);
        const loadingToast = toast.loading(
            regenerate ? "Refreshing PDF…" : localPdfUrl ? "Downloading…" : "Generating PDF…",
        );
        try {
            const { data: pdfRes } = await api.post(`/v1/vouchers/${voucher.id}/generate-pdf`, {
                regenerate: regenerate === true,
                ...(regenerate
                    ? {
                        send_notification: opts?.send_notification === true,
                        requires_release: opts?.requires_release === true,
                        is_revised: opts?.is_revised === true,
                        ...opts?.notice,
                    }
                    : {}),
            });
            const pdfUrl = pdfRes.data?.pdf_url;
            if (!pdfUrl) throw new Error("No PDF URL returned from server.");

            if (pdfRes.data?.pdf_url) setLocalPdfUrl(pdfRes.data.pdf_url);

            await downloadPdfBlob(pdfUrl, pdfRes.data?.filename ?? buildFilename());

            toast.dismiss(loadingToast);
            toast.success(regenerate ? "PDF refreshed." : "Voucher downloaded.");
            if (regenerate) onRefresh();
        } catch (err) {
            console.error(err);
            toast.dismiss(loadingToast);
            toast.error(apiErrorMessage(err, regenerate ? "Failed to regenerate PDF." : "Failed to generate PDF."));
        } finally {
            setIsDownloading(false);
            setIsRegenerating(false);
        }
    };

    const openRegenerateModal = () => {
        const currentlyHeld = voucher.released_to_parent_at == null;
        setRegenHold(currentlyHeld);
        setRegenNotify(!currentlyHeld);
        setRegenRevised(voucher.is_revised === true);
        setShowRegenerateModal(true);
    };

    const { checkNotice, noticeDialog } = useNoticeCheck();
    const confirmRegenerate = async () => {
        setShowRegenerateModal(false);
        const notice = regenNotify && !regenHold
            ? await checkNotice({
                  subtitle: "Regenerating the PDF sends this to the family in the parent app.",
                  confirmLabel: "Regenerate and send",
                  load: () => previewVoucherNotice({ voucher_id: voucher.id }),
              })
            : {};
        if (!notice) {
            setShowRegenerateModal(true);
            return;
        }
        await handleUnpaidDownload(true, {
            notice,
            send_notification: regenHold ? false : regenNotify,
            requires_release: regenHold,
            is_revised: regenRevised,
        });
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
            await downloadPdfBlob(pdfUrl, pdfRes.data?.filename ?? buildFilename("paid"));

            toast.dismiss(loadingToast);
            toast.success("PAID voucher downloaded.");
        } catch (err) {
            console.error(err);
            toast.dismiss(loadingToast);
            toast.error(apiErrorMessage(err, "Failed to generate paid PDF."));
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

            await downloadPdfBlob(pdfUrl, buildFilename("main-receipt"));

            toast.dismiss(loadingToast);
            toast.success("Itemized receipt downloaded.");
        } catch (err: any) {
            console.error(err);
            toast.dismiss(loadingToast);
            toast.error(err.response?.data?.message || "Failed to generate itemized receipt.");
        } finally {
            setIsDownloadingReceipt(false);
        }
    };

    const handleDelete = async () => {
        if (!window.confirm(`Are you sure you want to PERMANENTLY delete Voucher #${voucher.id}? This will reset the associated fee heads to 'Not Issued'.`)) {
            return;
        }

        const loadingToast = toast.loading("Deleting voucher...");
        try {
            await api.delete(`/v1/vouchers/${voucher.id}`);
            toast.dismiss(loadingToast);
            toast.success("Voucher deleted successfully.");
            onRefresh();
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err.response?.data?.message || "Failed to delete voucher.");
            console.error(err);
        }
    };

    const isPaid = voucher.status === "PAID";
    const isPartiallyPaid = voucher.status === "PARTIALLY_PAID";
    const isWaived = voucher.status === "WAIVED";

    // Where the student sits today, as opposed to voucher.classes / voucher.sections,
    // which are the placement frozen onto the voucher when it was generated.
    const currentClass = voucher.students?.classes?.description ?? null;
    const currentSection = voucher.students?.sections?.description ?? null;
    const pinnedBg = isSelected ? "bg-brand-tint" : "bg-canvas group-hover:bg-sunken";

    return (
        <>
        <tr className={`group transition-colors ${isSelected ? "bg-brand-tint" : "hover:bg-sunken"}`}>
            <td className={cx("z-10 py-3.5", PIN_SELECT, pinnedBg)}>
                <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={onToggleSelect}
                    className="h-4 w-4 rounded border-line-strong text-brand focus:ring-brand/20 cursor-pointer"
                />
            </td>
            <td className="px-5 py-3.5 text-center">
                <span className="text-[11px] font-mono text-ink-3">{voucher.id}</span>
            </td>
            <td className={cx("z-10 px-3 py-3.5 sm:px-5", PIN_STUDENT, pinnedBg)}>
                <div className="flex w-[116px] flex-col gap-0.5 sm:w-auto">
                    <span className="text-sm font-semibold text-ink truncate max-w-[180px]" title={voucher.students?.full_name || undefined}>
                        {voucher.students?.full_name || "—"}
                    </span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-nowrap sm:whitespace-nowrap">
                        <span className="text-[12px] font-semibold bg-fill text-ink-3 px-2 py-0.5 rounded-md">
                            C.C. # {voucher.students?.cc}
                        </span>
                        {voucher.students?.gr_number && (
                            <span className="text-[12px] font-semibold text-ink-3">
                                G.R. # {voucher.students.gr_number}
                            </span>
                        )}
                    </div>
                </div>
            </td>
            <td className="px-5 py-3.5">
                <span className="whitespace-nowrap text-sm text-ink-2 font-medium">
                    {voucher.campuses?.campus_name || "—"}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-col gap-0.5">
                    <span className="whitespace-nowrap text-sm text-ink-2 font-medium">
                        {voucher.classes?.description || "—"}
                    </span>
                    {/* The voucher's class is frozen at generation; if the student
                        has since been promoted, name where they sit today so the
                        row can't be misread as a current-class statement. */}
                    {currentClass && currentClass !== voucher.classes?.description && (
                        <span className="whitespace-nowrap text-[12px] font-semibold text-warn" title="Student's current class">
                            now {currentClass}
                        </span>
                    )}
                </div>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-col gap-0.5">
                    <span className="text-sm text-ink-3">
                        {voucher.sections?.description || <span className="text-line-strong">—</span>}
                    </span>
                    {currentSection && currentSection !== voucher.sections?.description && (
                        <span className="text-[12px] font-semibold text-warn" title="Student's current section">
                            now {currentSection}
                        </span>
                    )}
                </div>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-xs font-semibold text-ink-2 whitespace-nowrap">
                    {getVoucherMonths(voucher)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="whitespace-nowrap text-sm text-ink-2 font-mono">
                    {formatDate(voucher.fee_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="whitespace-nowrap text-sm text-ink-2 font-mono">
                    {formatDate(voucher.issue_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="whitespace-nowrap text-sm text-ink-2 font-mono">
                    {formatDate(voucher.due_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="whitespace-nowrap text-sm text-ink-2 font-mono">
                    {formatDate(voucher.validity_date || voucher.due_date)}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-ink-3 font-mono line-through decoration-bad/40">
                    {Math.round(getVoucherGrossTotal(voucher)).toLocaleString()}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-sm text-ok font-semibold font-mono">
                    {Math.round(Number(voucher.sf_net_total ?? voucher.total_payable_before_due ?? 0)).toLocaleString()}
                </span>
            </td>
            <td className="px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center px-2.5 py-1 text-[12px] font-semibold rounded-full border ${status.classes}`}>
                        {status.label}
                    </span>
                    {isVoucherHeld(voucher) && <UnreleasedBadge />}
                    {voucher.is_revised === true && <RevisedBadge />}
                </div>
            </td>
            <td className="px-5 py-3.5">
                <span className="text-xs text-ink-3 truncate max-w-[140px] block">
                    {voucher.bank_accounts?.bank_name || "—"}
                </span>
            </td>
            <td className={cx("z-10 whitespace-nowrap px-5 py-3.5", PIN_ACTIONS, pinnedBg)}>
                <div className="flex items-center gap-2">
                    {/* Download / PDF button */}
                    {isPaid ? (
                        <>
                        {access.canDownloadPdf && (
                        <button
                            onClick={handlePaidDownload}
                            disabled={isDownloading}
                            title={voucher.paid_pdf_url
                                ? "Download the saved PAID receipt (generated once, never re-rendered)"
                                : "Generate and download the PAID-stamped PDF"}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-ok-tint text-ok text-[12px] font-semibold rounded-lg border border-ok-tint hover:bg-ok-tint transition-colors disabled:opacity-50"
                        >
                            {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Stamp className="h-3.5 w-3.5" />}
                            {isDownloading ? "…" : "PAID PDF"}
                        </button>
                        )}
                        {/* SPECIAL ADMIN WORKFLOW: only for a PAID voucher produced by a split — see generateMainColumnReceipt() on the backend. */}
                        {access.canItemizedReceipt && voucher.split_parent_id != null && (
                            <button
                                onClick={handleMainColumnReceiptDownload}
                                disabled={isDownloadingReceipt}
                                title="Download a receipt with the old (arrear) heads shown as normal line items instead of consolidated Arrears"
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-tint text-brand text-[12px] font-semibold rounded-lg border border-brand-tint hover:bg-brand-tint transition-colors disabled:opacity-50"
                            >
                                {isDownloadingReceipt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Receipt className="h-3.5 w-3.5" />}
                                {isDownloadingReceipt ? "…" : "Itemized Receipt"}
                            </button>
                        )}
                        </>
                    ) : isWaived ? (
                        // A waived challan is a frozen artifact: download only, never re-rendered.
                        access.canDownloadPdf && (
                        <button
                            onClick={() => handleUnpaidDownload(false)}
                            disabled={isDownloading}
                            title="Download the saved WAIVED challan"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-tint text-brand text-[12px] font-semibold rounded-lg border border-brand-tint hover:bg-brand-tint transition-colors disabled:opacity-50"
                        >
                            {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            {isDownloading ? "…" : "Waived PDF"}
                        </button>
                        )
                    ) : isPartiallyPaid ? (
                        access.canSplit && (
                        <button
                            onClick={() => setShowPartialModal(true)}
                            title="View breakdown and create new unpaid voucher"
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-tint text-brand text-[12px] font-semibold rounded-lg border border-brand-tint hover:bg-brand-tint transition-colors"
                        >
                            <Split className="h-3.5 w-3.5" />
                            Split
                        </button>
                        )
                    ) : (
                        <>
                        {access.canDownloadPdf && (
                        <button
                            onClick={() => handleUnpaidDownload(false)}
                            disabled={isDownloading}
                            title={localPdfUrl ? "Download the stored PDF" : "Generate and download the PDF"}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-ok-tint text-ok text-[12px] font-semibold rounded-lg border border-ok-tint hover:bg-ok-tint transition-colors disabled:opacity-50"
                        >
                            {isDownloading && !isRegenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            {isDownloading && !isRegenerating ? "…" : "Download"}
                        </button>
                        )}
                        {access.canRegeneratePdf && (canReissue || localPdfUrl) && (
                            <button
                                onClick={canReissue ? () => setShowReissueModal(true) : openRegenerateModal}
                                disabled={isDownloading}
                                title={canReissue
                                    ? "Reissue this voucher with new dates, bank, late fee, surcharge and notification settings"
                                    : "Re-render and replace the stored PDF (only the student's latest voucher can be reissued)"}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-canvas text-ink-2 text-[12px] font-semibold rounded-lg border border-line hover:bg-sunken transition-colors disabled:opacity-50"
                            >
                                {isRegenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                                {isRegenerating ? "…" : canReissue ? "Regenerate" : "Refresh PDF"}
                            </button>
                        )}
                        </>
                    )}

                    {access.can("delete") && (voucher.status === "UNPAID" || voucher.status === "OVERDUE" || voucher.status === "VOID" || voucher.status === "EXPIRED") && (
                        canDelete ? (
                            <button
                                onClick={(e) => { e.stopPropagation(); handleDelete(); }}
                                title="Delete Voucher & Reset Heads"
                                className="p-1.5 text-ink-3 hover:text-bad hover:bg-bad-tint rounded-lg transition-colors"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        ) : (
                            <button
                                disabled
                                title="Only the most recent voucher for this student can be deleted. Delete newer vouchers first."
                                className="p-1.5 text-line-strong rounded-lg cursor-not-allowed"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        )
                    )}
                </div>
            </td>
        </tr>
        {showRegenerateModal && createPortal(
            <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 p-4">
                <div className="bg-canvas rounded-xl max-w-md w-full p-6">
                    <div className="w-12 h-12 bg-fill rounded-full flex items-center justify-center mb-4 text-ink-2">
                        <RefreshCw className="h-6 w-6" />
                    </div>
                    <h2 className="text-xl font-semibold text-ink mb-1">Refresh PDF?</h2>
                    <p className="text-sm text-ink-2 mb-5">
                        This re-renders the stored PDF for voucher #{voucher.id} without reissuing it. Only the student&apos;s latest
                        voucher can be regenerated with new settings. Choose whether parents should see it and whether to notify them.
                    </p>

                    <div className="space-y-5">
                        <div>
                            <div className="flex items-center gap-2 mb-2">
                                <Lock className="h-3.5 w-3.5 text-warn" />
                                <span className="text-[12px] font-semibold text-ink-3">Visibility</span>
                            </div>
                            <div className="flex items-center gap-2 bg-fill p-1.5 rounded-xl border border-line">
                                <button
                                    type="button"
                                    onClick={() => setRegenHold(false)}
                                    className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition-all ${!regenHold ? "bg-canvas text-ok" : "text-ink-3"}`}
                                >
                                    Release now
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setRegenHold(true); setRegenNotify(false); }}
                                    className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition-all ${regenHold ? "bg-canvas text-warn" : "text-ink-3"}`}
                                >
                                    Hold
                                </button>
                            </div>
                            <p className="text-[11px] text-ink-3 mt-1.5">
                                {regenHold
                                    ? "Parents cannot see this voucher until it is released."
                                    : "Visible to parents immediately after regeneration."}
                            </p>
                        </div>

                        <div className={regenHold ? "opacity-40 pointer-events-none" : ""}>
                            <div className="flex items-center gap-2 mb-2">
                                <Bell className="h-3.5 w-3.5 text-brand" />
                                <span className="text-[12px] font-semibold text-ink-3">Parent notification</span>
                            </div>
                            <div className="flex items-center gap-2 bg-fill p-1.5 rounded-xl border border-line">
                                <button
                                    type="button"
                                    onClick={() => setRegenNotify(true)}
                                    className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition-all ${regenNotify ? "bg-canvas text-brand" : "text-ink-3"}`}
                                >
                                    Notify now
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRegenNotify(false)}
                                    className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition-all ${!regenNotify ? "bg-canvas text-ink-3" : "text-ink-3"}`}
                                >
                                    Don&apos;t notify
                                </button>
                            </div>
                            <p className="text-[11px] text-ink-3 mt-1.5">
                                {regenHold
                                    ? "Held vouchers stay silent until an admin releases them."
                                    : regenNotify
                                        ? "Parents get an app notification when this PDF is regenerated."
                                        : "No instant notification. Scheduled due/overdue reminders still run."}
                            </p>
                        </div>
                    </div>

                    <label className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-fill p-3 cursor-pointer">
                        <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                            checked={regenRevised}
                            onChange={(e) => setRegenRevised(e.target.checked)}
                        />
                        <span className="text-[12px] leading-snug text-ink-2">
                            <span className="font-semibold text-ink">Mark as REVISED.</span>{" "}
                            Prints a diagonal REVISED stamp on this voucher and every reprint, to show it replaces an earlier one.
                        </span>
                    </label>

                    <div className="flex gap-3 justify-end mt-6">
                        <button
                            type="button"
                            onClick={() => setShowRegenerateModal(false)}
                            disabled={isDownloading}
                            className="px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-fill rounded-xl transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={confirmRegenerate}
                            disabled={isDownloading}
                            className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-brand-ink hover:bg-brand-ink rounded-xl transition-colors disabled:opacity-50"
                        >
                            {isRegenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                            Refresh PDF
                        </button>
                    </div>
                </div>
            </div>,
            document.body
        )}
        {showReissueModal && createPortal(
            <RegenerateVoucherModal
                voucher={voucher}
                periodLabel={getVoucherMonths(voucher)}
                onClose={() => setShowReissueModal(false)}
                onDone={async (result) => {
                    setShowReissueModal(false);
                    if (result.pdf_url) {
                        await downloadPdfBlob(
                            result.pdf_url,
                            result.filename ?? buildVoucherFilename({
                                grNumber: voucher.students?.gr_number,
                                cc: voucher.students?.cc,
                                feeDate: voucher.fee_date,
                                voucherId: result.voucher.id,
                            }),
                        );
                    }
                    onRefresh();
                }}
            />,
            document.body
        )}
        {showPartialModal && createPortal(
            <PartiallyPaidModal
                voucher={voucher}
                sections={sections}
                user={user}
                onClose={() => setShowPartialModal(false)}
                onSuccess={(_newId) => {
                    setShowPartialModal(false);
                    onRefresh();
                }}
            />,
            document.body
        )}
            {noticeDialog}
        </>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function VouchersPage() {
    const access = useVouchersAccess();
    const dispatch = useAppDispatch();

    // Redux data
    const vouchers = useAppSelector(s => s.vouchers.items);
    const vouchersLoading = useAppSelector(s => s.vouchers.isLoading);
    const vouchersError = useAppSelector(s => s.vouchers.error);
    const pagination = useAppSelector(s => s.vouchers.pagination);
    const campuses = useAppSelector(s => s.campuses.items);
    const campusesLoading = useAppSelector(s => s.campuses.isLoading);
    const classes = useAppSelector(s => s.classes.items);
    const classesLoading = useAppSelector(s => s.classes.isLoading);
    const sections = useAppSelector(s => s.sections.items);
    const sectionsLoading = useAppSelector(s => s.sections.isLoading);

    // Filter state
    const [campusIds, setCampusIds] = useState<number[]>([]);
    const [classIds, setClassIds] = useState<number[]>([]);
    const [sectionIds, setSectionIds] = useState<number[]>([]);
    
    // Simple search states
    const [searchQuery, setSearchQuery] = useState("");
    const [searchResults, setSearchResults] = useState<SimpleStudentSearchResult[]>([]);
    const [showSearchDropdown, setShowSearchDropdown] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const searchDropdownRef = useRef<HTMLDivElement>(null);
    const [selectedCc, setSelectedCc] = useState("");
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [singleFeeDate, setSingleFeeDate] = useState(false);
    const [multipleFeeHeads, setMultipleFeeHeads] = useState(false);
    // Campus/class/section exist twice: frozen on the voucher at generation time,
    // and live on the student. "current" answers "show me this year's SR3
    // vouchers" (and matches how bulk generation picks students); "as_issued"
    // answers "who was billed under SR3 at the time".
    const [classScope, setClassScope] = useState<"current" | "as_issued">("current");
    const [studentStatuses, setStudentStatuses] = useState<string[]>([]);
    const [graduatedFromClassIds, setGraduatedFromClassIds] = useState<number[]>([]);
    const [graduatedYearRange, setGraduatedYearRange] = useState("");
    const [activeFiltersApplied, setActiveFiltersApplied] = useState<VoucherFilters>({});

    // Table state
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [showFilters, setShowFilters] = useState(true);
    const [showExtendedFilters, setShowExtendedFilters] = useState(false);
    const [selectedVoucherIds, setSelectedVoucherIds] = useState<number[]>([]);
    const [isExporting, setIsExporting] = useState(false);
    const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
    const [isBulkDeleting, setIsBulkDeleting] = useState(false);

    // Load reference data
    useEffect(() => {
        if (campuses.length === 0) dispatch(fetchCampuses());
        if (classes.length === 0) dispatch(fetchClasses());
        if (sections.length === 0) dispatch(fetchSections());
    }, [dispatch]);

    useEffect(() => {
        const h = (e: MouseEvent) => {
            if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
                setShowSearchDropdown(false);
            }
        };
        document.addEventListener("mousedown", h);
        return () => document.removeEventListener("mousedown", h);
    }, []);

    useEffect(() => {
        if (!searchQuery.trim()) {
            setSearchResults([]);
            setShowSearchDropdown(false);
            if (selectedCc) setSelectedCc("");
            return;
        }
        
        // Don't search again if it's already selected
        if (searchQuery.includes("C.C. #")) return;

        setIsSearching(true);
        const timer = setTimeout(async () => {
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
    }, [searchQuery]);

    const handleSelectStudent = (s: SimpleStudentSearchResult) => {
        setSearchQuery(`${s.full_name ?? ""} (C.C. # ${s.cc})`);
        setSelectedCc(s.cc.toString());
        setShowSearchDropdown(false);
    };

    // Fetch vouchers on page/filter change
    useEffect(() => {
        dispatch(fetchVouchers({ 
            ...activeFiltersApplied, 
            page, 
            limit: pageSize 
        }));
    }, [dispatch, page, pageSize, activeFiltersApplied]);

    const buildFilters = useCallback((): VoucherFilters => {
        const f: VoucherFilters = {};
        if (campusIds.length > 0) f.campus_id = campusIds.join(",");
        if (classIds.length > 0) f.class_id = classIds.join(",");
        if (sectionIds.length > 0) f.section_id = sectionIds.join(",");
        if (classScope === "as_issued" && (campusIds.length || classIds.length || sectionIds.length)) {
            f.class_scope = "as_issued";
        }
        if (studentStatuses.length > 0) f.student_status = studentStatuses.join(",");
        if (graduatedFromClassIds.length > 0) f.graduated_from_class_id = graduatedFromClassIds.join(",");
        if (graduatedYearRange) f.graduated_year_range = graduatedYearRange;
        if (statusFilter.length > 0) f.status = statusFilter.join(",");
        if (dateFrom) f.date_from = dateFrom;
        if (dateTo) f.date_to = dateTo;

        const ccNum = parseInt(selectedCc);
        if (!isNaN(ccNum) && ccNum > 0) f.cc = ccNum;

        return f;
    }, [campusIds, classIds, sectionIds, classScope, studentStatuses, graduatedFromClassIds, graduatedYearRange, statusFilter, selectedCc, dateFrom, dateTo]);

    const handleApplyFilters = useCallback(() => {
        const filters = buildFilters();
        if (singleFeeDate) filters.single_fee_date = true;
        if (multipleFeeHeads) filters.multiple_fee_heads = true;
        setActiveFiltersApplied(filters);
        setPage(1);
    }, [buildFilters, singleFeeDate, multipleFeeHeads]);

    const handleClearFilters = () => {
        setCampusIds([]);
        setClassIds([]);
        setSectionIds([]);
        setSearchQuery("");
        setSelectedCc("");
        setStatusFilter([]);
        setDateFrom("");
        setDateTo("");
        setSingleFeeDate(false);
        setMultipleFeeHeads(false);
        setClassScope("current");
        setStudentStatuses([]);
        setGraduatedFromClassIds([]);
        setGraduatedYearRange("");
        setActiveFiltersApplied({});
        setPage(1);
        dispatch(fetchVouchers({}));
    };

    const handleRefresh = () => {
        dispatch(fetchVouchers(activeFiltersApplied));
        setSelectedVoucherIds([]);
        toast.success("Vouchers refreshed");
    };

    const toggleSelectAll = () => {
        if (selectedVoucherIds.length === displayedVouchers.length) {
            setSelectedVoucherIds([]);
        } else {
            setSelectedVoucherIds(displayedVouchers.map(v => v.id));
        }
    };

    const toggleSelect = (id: number) => {
        setSelectedVoucherIds(prev =>
            prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id]
        );
    };

    const handleBatchExport = async (type: 'zip' | 'merge') => {
        if (selectedVoucherIds.length === 0) return;
        setIsExporting(true);
        const loadingToast = toast.loading(`Preparing ${type === 'zip' ? 'ZIP' : 'Merged PDF'}…`);
        try {
            const endpoint = type === 'zip' ? '/v1/vouchers/batch-export' : '/v1/vouchers/batch-merge';
            const { data: buffer } = await api.post(
                endpoint,
                { ids: selectedVoucherIds },
                {
                    responseType: 'blob',
                    timeout: 300_000,
                },
            );
            
            const url = window.URL.createObjectURL(new Blob([buffer]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', type === 'zip' ? 'vouchers_batch.zip' : 'vouchers_merged.pdf');
            document.body.appendChild(link);
            link.click();
            link.remove();
            
            toast.dismiss(loadingToast);
            toast.success("Export complete!");
        } catch (err: any) {
            toast.dismiss(loadingToast);
            const isTimeout = err?.code === 'ECONNABORTED' || err?.message?.includes('timeout');
            toast.error(
                (err as { response?: { status?: number } })?.response?.status === 403
                    ? "You don't have permission to download voucher PDFs."
                    : isTimeout
                    ? "Export timed out. Please try exporting fewer vouchers at a time."
                    : "Failed to export vouchers.",
            );
            console.error(err);
        } finally {
            setIsExporting(false);
        }
    };

    const handleBulkDelete = async () => {
        if (selectedVoucherIds.length === 0) return;

        // Only the topmost (most recent) voucher per student may ever be deleted —
        // mirrors the per-row restriction so the reactivation chain can't be broken
        // via bulk select. `is_latest_for_student` comes from the backend, so this
        // works correctly whether or not a single-student filter is applied.
        const deletableById = new Map(displayedVouchers.map(v => [v.id, v.is_latest_for_student === true]));
        const idsToDelete = selectedVoucherIds.filter(id => deletableById.get(id));
        const skippedForOrder = selectedVoucherIds.length - idsToDelete.length;
        if (idsToDelete.length === 0) {
            toast.error("Only the most recent voucher for each student can be deleted. Delete newer vouchers first.");
            setShowBulkDeleteModal(false);
            return;
        }
        if (skippedForOrder > 0) {
            toast(`${skippedForOrder} voucher(s) skipped — only the most recent voucher for each student can be deleted.`, { duration: 5000 });
        }

        setIsBulkDeleting(true);
        const loadingToast = toast.loading(`Deleting ${idsToDelete.length} vouchers…`);
        try {
            const { data } = await api.delete("/v1/vouchers/bulk", { data: { ids: idsToDelete, force: false } });
            toast.dismiss(loadingToast);
            if (data.data.skipped > 0) {
                toast.success(`${data.data.deleted} deleted, ${data.data.skipped} skipped (paid/partially paid).`, { duration: 5000 });
            } else {
                toast.success(`${data.data.deleted} vouchers deleted successfully.`);
            }
            setShowBulkDeleteModal(false);
            setSelectedVoucherIds([]);
            dispatch(fetchVouchers({ ...activeFiltersApplied, page, limit: pageSize }));
        } catch (err: any) {
            toast.dismiss(loadingToast);
            toast.error(err.response?.data?.message || "Failed to delete vouchers.");
            console.error(err);
        } finally {
            setIsBulkDeleting(false);
        }
    };

    // Pagination
    const paginatedVouchers = vouchers;
    const displayedVouchers = paginatedVouchers;

    // class_scope only changes how campus/class/section are matched, so it must
    // not inflate the "N active" badge the way a real filter would.
    const activeFilterCount =
        Object.keys(activeFiltersApplied).filter(k => k !== "class_scope").length +
        (singleFeeDate ? 1 : 0);

    // Stat cards
    const stats = {
        total: pagination.total,
        paid: pagination.paid || 0,
        unpaid: pagination.unpaid || 0,
        partiallyPaid: pagination.partially_paid || 0,
        overdue: pagination.overdue || 0,
        expired: pagination.expired || 0,
        waived: pagination.waived || 0,
        void: pagination.void || 0,
    };

    const campusOptions: FilterDropdownOption[] = campuses.map(c => ({ id: c.id, label: c.campus_name, sub: c.campus_code }));
    const classOptions: FilterDropdownOption[] = classes.map(c => ({ id: c.id, label: c.description, sub: c.class_code }));
    const sectionOptions: FilterDropdownOption[] = sections.map(s => ({ id: s.id, label: s.description }));
    const graduationYears = generateGraduationYears();

    return (
        <div className={cx("space-y-6", selectedVoucherIds.length > 0 ? "pb-44" : "pb-20")}>
            {/* The extra room while rows are selected lets the table, its sideways
                scrollbar and the pages scroll clear of the fixed selection bar. */}
            {/* ── Header ───────────────────────────────────────────────────── */}
            <PageHeader
                title="Vouchers"
                subtitle="Browse and filter fee vouchers across campuses and classes."
                actions={
                    <>
                        <Button id="btn-toggle-filters" variant={showFilters ? "ink" : "secondary"} onClick={() => setShowFilters(f => !f)} aria-pressed={showFilters}>
                            <SlidersHorizontal className="h-4 w-4" />
                            Filters
                            {activeFilterCount > 0 && (
                                <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-highlight px-1 text-[11px] font-semibold text-white tabular-nums">
                                    {activeFilterCount}
                                </span>
                            )}
                        </Button>
                        <Button id="btn-refresh-vouchers" onClick={handleRefresh} disabled={vouchersLoading}>
                            <RefreshCw className={`h-4 w-4 ${vouchersLoading ? "animate-spin" : ""}`} />
                            Refresh
                        </Button>
                    </>
                }
            />

            {/* ── Stat Cards ───────────────────────────────────────────────── */}
            {/* One card per status, so the status cards add up to Total (TAFSD-617). */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
                <StatCard label="Total" value={stats.total} tone="peach" loading={vouchersLoading} />
                <StatCard label="Paid" value={stats.paid} tone="green" loading={vouchersLoading} />
                <StatCard label="Unpaid" value={stats.unpaid} tone="blue" loading={vouchersLoading} />
                <StatCard label="Partially Paid" value={stats.partiallyPaid} loading={vouchersLoading} />
                <StatCard label="Overdue" value={stats.overdue} valueTone={stats.overdue > 0 ? "bad" : undefined} loading={vouchersLoading} />
                <StatCard label="Expired" value={stats.expired} loading={vouchersLoading} />
                <StatCard label="Waived" value={stats.waived} loading={vouchersLoading} />
                <StatCard label="Void" value={stats.void} loading={vouchersLoading} />
            </div>

            {/* ── Filter Panel ─────────────────────────────────────────────── */}
            {showFilters && (
                <div className="bg-canvas border border-line rounded-xl p-6 duration-200">
                    <div className="flex items-center justify-between mb-5">
                        <div className="flex items-center gap-2">
                            <Filter className="h-4 w-4 text-brand" />
                            <span className="text-sm font-semibold text-ink-2">Filter Vouchers</span>
                            {activeFilterCount > 0 && (
                                <span className="text-[12px] font-semibold bg-brand-tint text-brand px-2 py-0.5 rounded-full">
                                    {activeFilterCount} active
                                </span>
                            )}
                        </div>
                        {activeFilterCount > 0 && (
                            <button
                                id="btn-clear-filters"
                                onClick={handleClearFilters}
                                className="flex items-center gap-1.5 text-xs font-semibold text-ink-3 hover:text-bad transition-colors"
                            >
                                <X className="h-3.5 w-3.5" /> Clear all
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {/* Search Student */}
                        <div className="flex flex-col gap-1.5" ref={searchDropdownRef}>
                            <label className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                <Search className="h-3 w-3" /> Search Student
                            </label>
                            <div className="relative">
                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3" />
                                <input
                                    type="text"
                                    placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full h-11 pl-11 pr-10 bg-canvas border border-line rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-all placeholder:text-ink-3"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => { setSearchQuery(""); setSelectedCc(""); setShowSearchDropdown(false); }}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-line-strong hover:text-ink-3 transition-colors"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                )}
                                {isSearching && (
                                    <div className="absolute right-10 top-1/2 -translate-y-1/2 pointer-events-none">
                                        <Loader2 className="h-4 w-4 animate-spin text-brand" />
                                    </div>
                                )}
                            </div>

                            {showSearchDropdown && searchResults.length > 0 && (
                                <div className="absolute z-50 mt-16 w-full max-w-sm bg-canvas border border-line rounded-xl shadow-float overflow-hidden duration-200">
                                    <div className="max-h-64 overflow-y-auto p-2">
                                        {searchResults.map((s) => (
                                            <button
                                                key={s.cc}
                                                type="button"
                                                onClick={() => handleSelectStudent(s)}
                                                className="w-full flex items-center justify-between px-4 min-h-14 py-1.5 rounded-xl hover:bg-sunken transition-all border border-transparent hover:border-line group"
                                            >
                                                <div className="flex flex-col items-start text-left min-w-0">
                                                    <span className="text-[13px] font-semibold text-ink group-hover:text-brand transition-colors">{s.full_name}</span>
                                                    <span className="text-[12px] font-medium text-ink-3">G.R. # {s.gr_number || "N/A"}</span>
                                                    <StudentMatchReason matchedOn={s.matched_on} className="max-w-full" />
                                                </div>
                                                <span className="text-[11px] font-semibold bg-fill text-ink-2 px-3 py-1 rounded-full group-hover:bg-brand group-hover:text-white transition-all">{s.cc}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Status */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                <CheckCircle2 className="h-3 w-3" /> Status
                            </label>
                            <div className="flex gap-2 flex-wrap">
                                {STATUS_OPTIONS.map(opt => {
                                    const isSelected = opt.value === ""
                                        ? statusFilter.length === 0
                                        : statusFilter.includes(opt.value);
                                    return (
                                        <button
                                            key={opt.value}
                                            id={`status-filter-${opt.value || "all"}`}
                                            type="button"
                                            onClick={() => {
                                                if (opt.value === "") {
                                                    setStatusFilter([]);
                                                } else {
                                                    setStatusFilter(prev =>
                                                        prev.includes(opt.value)
                                                            ? prev.filter(v => v !== opt.value)
                                                            : [...prev, opt.value]
                                                    );
                                                }
                                            }}
                                            className={`flex items-center gap-1.5 px-3.5 py-2 h-11 rounded-xl text-xs font-semibold border transition-all
                                                ${isSelected
                                                    ? "bg-brand text-white border-brand"
                                                    : "bg-canvas border-line text-ink-3 hover:border-line-strong"
                                                }`}
                                        >
                                            <opt.icon className={`h-3.5 w-3.5 ${isSelected ? "text-white" : opt.color}`} />
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    <div className="mt-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <button
                            type="button"
                            onClick={() => setShowExtendedFilters(e => !e)}
                            className="flex items-center gap-1.5 text-xs font-semibold text-ink-3 hover:text-ink transition-colors"
                        >
                            <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${showExtendedFilters ? "" : ""}`} />
                            {showExtendedFilters ? "Hide Advanced Filters" : "Show Advanced Filters"}
                        </button>

                        <button
                            id="btn-apply-filters"
                            onClick={handleApplyFilters}
                            className="flex items-center gap-2 px-6 py-2.5 bg-brand text-white text-sm font-semibold rounded-xl transition-all"
                        >
                            <Filter className="h-4 w-4" />
                            Apply Filters
                        </button>
                    </div>

                    {showExtendedFilters && (
                        <div className="mt-5 pt-5 border-t border-line duration-200">
                            {/* Placement scope — governs Campus, Class and Section below.
                                A voucher freezes the student's campus/class/section at
                                generation time and never rewrites them, so after a
                                promotion the two readings genuinely differ. */}
                            <div className="mb-5 flex flex-col sm:flex-row sm:items-center gap-3">
                                <span className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                    <GraduationCap className="h-3 w-3" /> Match Campus / Class / Section By
                                </span>
                                <div className="inline-flex p-1 bg-fill rounded-xl">
                                    {([
                                        { value: "current", label: "Current placement", title: "Match the student's campus, class and section as they are today." },
                                        { value: "as_issued", label: "As issued", title: "Match the campus, class and section frozen on the voucher when it was generated." },
                                    ] as const).map(opt => (
                                        <button
                                            key={opt.value}
                                            id={`class-scope-${opt.value}`}
                                            type="button"
                                            title={opt.title}
                                            onClick={() => setClassScope(opt.value)}
                                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all
                                                ${classScope === opt.value
                                                    ? "bg-canvas text-brand"
                                                    : "text-ink-3 hover:text-ink-2"
                                                }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-[11px] text-ink-3">
                                    {classScope === "current"
                                        ? "Students in the selected class today — including their older vouchers."
                                        : "Vouchers billed under the selected class at the time they were generated."}
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                                {/* Campus */}
                                <FilterDropdown
                                    label="Campus"
                                    icon={Building2}
                                    value={campusIds}
                                    options={campusOptions}
                                    loading={campusesLoading}
                                    placeholder="All Campuses"
                                    onToggle={v => setCampusIds(prev => prev.includes(v) ? prev.filter(id => id !== v) : [...prev, v])}
                                    onClear={() => setCampusIds([])}
                                />

                                {/* Class */}
                                <FilterDropdown
                                    label="Class"
                                    icon={GraduationCap}
                                    value={classIds}
                                    options={classOptions}
                                    loading={classesLoading}
                                    placeholder="All Classes"
                                    onToggle={v => setClassIds(prev => prev.includes(v) ? prev.filter(id => id !== v) : [...prev, v])}
                                    onClear={() => setClassIds([])}
                                />

                                {/* Section */}
                                <FilterDropdown
                                    label="Section"
                                    icon={Users}
                                    value={sectionIds}
                                    options={sectionOptions}
                                    loading={sectionsLoading}
                                    placeholder="All Sections"
                                    onToggle={v => setSectionIds(prev => prev.includes(v) ? prev.filter(id => id !== v) : [...prev, v])}
                                    onClear={() => setSectionIds([])}
                                />

                                {/* Student Status */}
                                <FilterDropdown
                                    label="Student Status"
                                    icon={UserCheck}
                                    value={studentStatuses}
                                    options={STUDENT_STATUS_OPTIONS}
                                    placeholder="All Student Statuses"
                                    hint="The student's status today — separate from the voucher status above."
                                    onToggle={v => setStudentStatuses(prev => prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v])}
                                    onClear={() => setStudentStatuses([])}
                                />

                                {/* Graduated From */}
                                <FilterDropdown
                                    label="Graduated From"
                                    icon={School}
                                    value={graduatedFromClassIds}
                                    options={classOptions}
                                    loading={classesLoading}
                                    placeholder="Any Class"
                                    hint="Which class the student graduated from — independent of class_scope above."
                                    onToggle={v => setGraduatedFromClassIds(prev => prev.includes(v) ? prev.filter(id => id !== v) : [...prev, v])}
                                    onClear={() => setGraduatedFromClassIds([])}
                                />

                                {/* Graduation Year */}
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="filter-graduation-year" className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                        <CalendarRange className="h-3 w-3" /> Graduation Year
                                    </label>
                                    <select
                                        id="filter-graduation-year"
                                        value={graduatedYearRange}
                                        onChange={e => setGraduatedYearRange(e.target.value)}
                                        className="w-full h-11 px-4 bg-canvas border border-line rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-all text-ink-2"
                                    >
                                        <option value="">Any Year</option>
                                        {graduationYears.map(yr => <option key={yr} value={yr}>{yr}</option>)}
                                    </select>
                                </div>

                                {/* Date From */}
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="filter-date-from" className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                        <Calendar className="h-3 w-3" /> Fee Date From
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="filter-date-from"
                                            type="date"
                                            value={dateFrom}
                                            onChange={e => setDateFrom(e.target.value)}
                                            className="w-full h-11 px-4 pr-10 bg-canvas border border-line rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-all text-ink-2"
                                        />
                                        {dateFrom && (
                                            <button
                                                onClick={() => setDateFrom("")}
                                                className="absolute right-3 top-1/2 -translate-y-1/2 text-line-strong hover:text-ink-3 transition-colors"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Date To */}
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="filter-date-to" className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5 ml-1">
                                        <Calendar className="h-3 w-3" /> Fee Date To
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="filter-date-to"
                                            type="date"
                                            value={dateTo}
                                            onChange={e => setDateTo(e.target.value)}
                                            className="w-full h-11 px-4 pr-10 bg-canvas border border-line rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-all text-ink-2"
                                        />
                                        {dateTo && (
                                            <button
                                                onClick={() => setDateTo("")}
                                                className="absolute right-3 top-1/2 -translate-y-1/2 text-line-strong hover:text-ink-3 transition-colors"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Special Filters */}
                            <div className="mt-5 flex items-center gap-3">
                                <span className="text-[12px] font-semibold text-ink-3 flex items-center gap-1.5">
                                    <SlidersHorizontal className="h-3 w-3" /> Special
                                </span>
                                <button
                                    id="filter-single-fee-date"
                                    type="button"
                                    onClick={() => {
                                        setSingleFeeDate(!singleFeeDate);
                                        if (!singleFeeDate) setMultipleFeeHeads(false);
                                    }}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-all
                                        ${singleFeeDate
                                            ? "bg-brand text-white border-brand"
                                            : "bg-sunken border-line text-ink-3 hover:bg-fill"
                                        }`}
                                >
                                    Single Fee Date
                                </button>
                                <button
                                    id="filter-multiple-fee-heads"
                                    type="button"
                                    onClick={() => {
                                        setMultipleFeeHeads(!multipleFeeHeads);
                                        if (!multipleFeeHeads) setSingleFeeDate(false);
                                    }}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-all
                                        ${multipleFeeHeads
                                            ? "bg-brand text-white border-brand"
                                            : "bg-sunken border-line text-ink-3 hover:bg-fill"
                                        }`}
                                >
                                    Multiple Fee Dates
                                </button>
                            </div>
                        </div>
                    )}


                    {/* Apply Button */}
                </div>
            )}

            {/* ── Error Banner ─────────────────────────────────────────────── */}
            {vouchersError && (
                <div className="flex items-center gap-3 bg-bad-tint border border-bad-tint text-bad rounded-xl p-4 text-sm">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <span className="font-medium">{vouchersError}</span>
                </div>
            )}

            {/* ── Single Student Deletion Order Warning ───────────────────── */}
            {activeFiltersApplied.cc != null && (
                <div className="flex items-start gap-3 bg-warn-tint border border-warn-tint text-warn rounded-xl p-4 text-sm">
                    <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                    <div>
                        <p className="font-semibold">Single-student view — vouchers are sorted most recent first.</p>
                        <p className="mt-0.5 text-warn">
                            If you need to delete a voucher for this student, delete the <span className="font-semibold">topmost (most recent)</span> one first so the previous voucher can be reactivated.
                            Never delete from the middle of the list — that breaks the reactivation chain.
                        </p>
                    </div>
                </div>
            )}

            {/* ── Table ────────────────────────────────────────────────────── */}
            <div className="bg-canvas border border-line rounded-xl overflow-hidden">

                {/* Table header bar */}
                <div className="px-6 py-4 border-b border-line flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-ink-2">
                            {vouchersLoading ? "Loading…" : `${pagination.total.toLocaleString()} total voucher${pagination.total !== 1 ? "s" : ""}`}
                        </span>
                        {activeFilterCount > 0 && (
                            <span className="text-[12px] font-semibold bg-brand-tint text-brand px-2.5 py-0.5 rounded-full">
                                filtered
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-3">
                        <label className="text-[12px] font-semibold text-ink-3">Per page</label>
                        <select
                            id="select-page-size"
                            value={pageSize}
                            onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
                            className="h-8 px-3 text-xs font-semibold bg-sunken border border-line rounded-lg focus:outline-none focus:border-brand"
                        >
                            {PAGE_SIZE_OPTIONS.map(n => (
                                <option key={n} value={n}>{n === ALL_PAGE_SIZE ? "All" : n}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {vouchersLoading ? (
                    <div className="flex flex-col items-center justify-center py-40 gap-4">
                        <Loader2 className="h-10 w-10 animate-spin text-brand" />
                        <p className="text-[11px] font-semibold text-ink-3">Fetching Vouchers…</p>
                    </div>
                ) : vouchers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-40 gap-5 text-center">
                        <div className="p-7 bg-sunken rounded-full border border-line">
                            <Receipt className="h-10 w-10 text-line-strong" />
                        </div>
                        <div>
                            <p className="font-semibold text-ink">No vouchers found</p>
                            <p className="text-sm text-ink-3 mt-1">
                                {activeFilterCount > 0 ? "Try adjusting your filters." : "No vouchers have been generated yet."}
                            </p>
                        </div>
                        {activeFilterCount > 0 && (
                            <button
                                onClick={handleClearFilters}
                                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-brand border border-brand-tint bg-brand-tint rounded-xl hover:bg-brand-tint transition-colors"
                            >
                                <X className="h-4 w-4" /> Clear Filters
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="isolate max-h-[calc(100vh-8rem)] overflow-auto">
                        <table className="min-w-full border-separate border-spacing-0 [&>tbody>tr:not(:last-child)>td]:border-b [&>tbody>tr>td]:border-line">
                            <thead>
                                <tr>
                                    <th className={cx(HEAD_CELL, PIN_SELECT, "z-30")}>
                                        <input
                                            type="checkbox"
                                            checked={displayedVouchers.length > 0 && selectedVoucherIds.length === displayedVouchers.length}
                                            onChange={toggleSelectAll}
                                            className="h-4 w-4 rounded border-line-strong text-brand focus:ring-brand/20 cursor-pointer"
                                        />
                                    </th>
                                    {["ID", "Student", "Campus", "Class (At Issue)", "Section (At Issue)", "For the Month(s) Of", "Fee Date", "Issue Date", "Due Date", "Validity", "Original", "Net", "Status", "Bank", "Actions"].map(h => (
                                        <th
                                            key={h}
                                            className={cx(
                                                HEAD_CELL,
                                                "text-left text-[12px] font-semibold text-ink-3 whitespace-nowrap",
                                                h === "Student" ? cx(PIN_STUDENT, "z-30 px-3 sm:px-5") : "px-5",
                                                h === "Actions" ? cx(PIN_ACTIONS, "z-20 xl:z-30") : h !== "Student" && "z-20",
                                            )}
                                        >
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {displayedVouchers.map((v, i) => {
                                    const globalIndex = (page - 1) * pageSize + i;
                                    const canDelete = v.is_latest_for_student === true;
                                    return (
                                    <VoucherRow
                                        key={v.id}
                                        voucher={v}
                                        index={globalIndex}
                                        sections={sections}
                                        onRefresh={handleRefresh}
                                        isSelected={selectedVoucherIds.includes(v.id)}
                                        onToggleSelect={() => toggleSelect(v.id)}
                                        canDelete={canDelete}
                                    />
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination */}
                {!vouchersLoading && pagination.totalPages > 1 && (
                    <div className="px-6 py-4 border-t border-line flex items-center justify-between">
                        <p className="text-xs text-ink-3 font-medium">
                            Showing {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, pagination.total)} of {pagination.total}
                        </p>
                        <div className="flex items-center gap-1">
                            <button
                                id="btn-prev-page"
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-2 rounded-lg border border-line hover:bg-sunken disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                            >
                                <ChevronLeft className="h-4 w-4 text-ink-3" />
                            </button>
                            {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                                let p: number;
                                if (pagination.totalPages <= 5) { p = i + 1; }
                                else if (page <= 3) { p = i + 1; }
                                else if (page >= pagination.totalPages - 2) { p = pagination.totalPages - 4 + i; }
                                else { p = page - 2 + i; }
                                return (
                                    <button
                                        key={p} id={`btn-page-${p}`}
                                        onClick={() => setPage(p)}
                                        className={`w-8 h-8 rounded-lg text-xs font-semibold transition-all
                                            ${p === page ? "bg-brand text-white" : "border border-line text-ink-3 hover:bg-sunken"}`}
                                    >
                                        {p}
                                    </button>
                                );
                            })}
                            <button
                                id="btn-next-page"
                                onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
                                disabled={page === pagination.totalPages}
                                className="p-2 rounded-lg border border-line hover:bg-sunken disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                            >
                                <ChevronRight className="h-4 w-4 text-ink-3" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ── Batch Actions Bar ───────────────────────────────────────── */}
            {selectedVoucherIds.length > 0 && (
                <div className="fixed bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-6 px-8 py-5 bg-brand-ink rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.3)] z-[60] duration-500 min-w-[500px]">
                    <div className="flex items-center gap-4 pr-6 border-r border-white/10">
                        <div className="h-10 w-10 bg-brand-tint rounded-xl flex items-center justify-center text-brand">
                            <Receipt className="h-5 w-5" />
                        </div>
                        <div>
                            <p className="text-[12px] font-semibold text-ink-3 mb-0.5">Selection Active</p>
                            <p className="text-sm font-semibold text-white tracking-tight">
                                {selectedVoucherIds.length} Vouchers Selected
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-1 items-center gap-3">
                        {access.canBatchExport && (<>
                        <button
                            onClick={() => handleBatchExport('zip')}
                            disabled={isExporting || isBulkDeleting}
                            className="flex-1 h-12 flex items-center justify-center gap-2.5 px-6 bg-brand-ink hover:bg-brand-ink text-white rounded-xl text-xs font-semibold transition-all disabled:opacity-50"
                        >
                            <Download className="h-4 w-4" />
                            ZIP Export
                        </button>
                        <button
                            onClick={() => handleBatchExport('merge')}
                            disabled={isExporting || isBulkDeleting}
                            className="flex-1 h-12 flex items-center justify-center gap-2.5 px-6 bg-brand text-white rounded-xl text-xs font-semibold hover:bg-[#1f4e81] transition-all disabled:opacity-50"
                        >
                            <FileText className="h-4 w-4" />
                            Merged PDF
                        </button>
                        </>)}
                        {access.can("delete") && (
                            <button
                                onClick={() => setShowBulkDeleteModal(true)}
                                disabled={isExporting || isBulkDeleting}
                                className="h-12 flex items-center justify-center gap-2.5 px-6 bg-bad hover:bg-[#9a1e14] text-white rounded-xl text-xs font-semibold transition-all disabled:opacity-50"
                            >
                                <Trash2 className="h-4 w-4" />
                                Delete
                            </button>
                        )}
                    </div>

                    <button
                        onClick={() => setSelectedVoucherIds([])}
                        className="p-3 text-ink-3 hover:text-white transition-colors"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>
            )}

            {/* ── Bulk Delete Modal ───────────────────────────────────────── */}
            {showBulkDeleteModal && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 p-4">
                    <div className="bg-canvas rounded-xl max-w-md w-full p-6">
                        <div className="w-12 h-12 bg-bad-tint rounded-full flex items-center justify-center mb-4 text-bad">
                            <AlertTriangle className="h-6 w-6" />
                        </div>
                        <h2 className="text-xl font-semibold text-ink mb-2">Delete Vouchers?</h2>
                        <p className="text-sm text-ink-2 mb-1">
                            You've selected <span className="font-semibold text-ink">{selectedVoucherIds.length}</span> voucher{selectedVoucherIds.length !== 1 ? "s" : ""} for deletion.
                        </p>
                        <p className={`text-sm text-ink-3 ${activeFiltersApplied.cc != null ? "mb-1" : "mb-6"}`}>
                            Paid and partially paid vouchers will be skipped automatically. Deleted vouchers will have their fee heads reset to <code className="text-xs bg-fill px-1 py-0.5 rounded">NOT_ISSUED</code>.
                        </p>
                        {activeFiltersApplied.cc != null && (
                            <p className="text-sm text-warn mb-6">
                                Single-student view — only the most recent voucher for this student will actually be deleted; any others in your selection will be skipped.
                            </p>
                        )}
                        <div className="flex gap-3 justify-end">
                            <button
                                onClick={() => setShowBulkDeleteModal(false)}
                                disabled={isBulkDeleting}
                                className="px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-fill rounded-xl transition-colors disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleBulkDelete}
                                disabled={isBulkDeleting}
                                className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-bad hover:bg-[#9a1e14] rounded-xl transition-colors disabled:opacity-50"
                            >
                                {isBulkDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                {isBulkDeleting ? "Deleting…" : `Delete ${selectedVoucherIds.length} Vouchers`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
