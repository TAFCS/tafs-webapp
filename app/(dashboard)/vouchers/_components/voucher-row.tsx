"use client";

// One voucher in the Vouchers table, with its row actions and the sheets they
// open: download, the PAID receipt, the itemized receipt, split, regenerate
// (the student's latest voucher) or refresh the PDF (an older one), delete.
import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { Bell, Download, Loader2, Lock, Receipt, RefreshCw, Split, Stamp, Trash2, type LucideIcon } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { buildVoucherFilename } from "@/lib/voucher-filename";
import { useVouchersAccess } from "@/hooks/use-vouchers-access";
import type { VoucherItem } from "@/store/slices/vouchersSlice";
import { Button, Checkbox, FieldLabel, IconButton, Modal, Segmented, Status, cx, num, rowCls, td, type Tone } from "@/components/ui";
// "Unreleased" = held / pending-release voucher (released_to_parent_at == null).
// Same badge is used on /fee-challan, /studentwise-fees and /vouchers/deposit.
import { isVoucherHeld, RevisedBadge, UnreleasedBadge } from "@/features/vouchers/components/held-voucher";
// Rule B / TAFSD-550: Regenerate on the latest voucher reissues it with the
// /fee-challan settings, through the same shared VoucherSettingsPanel.
import RegenerateVoucherModal from "@/features/vouchers/components/RegenerateVoucherModal";
import { PartiallyPaidModal } from "./partially-paid-modal";
import { apiErrorMessage, downloadPdfBlob, formatAmount, formatDate, getVoucherGrossTotal, getVoucherMonths } from "./voucher-utils";

const STATUS_LOOK: Record<string, { label: string; tone: Tone }> = {
    PAID: { label: "Paid", tone: "ok" },
    PARTIALLY_PAID: { label: "Partially paid", tone: "info" },
    OVERDUE: { label: "Overdue", tone: "bad" },
    VOID: { label: "Void", tone: "muted" },
    EXPIRED: { label: "Expired", tone: "warn" },
    WAIVED: { label: "Waived", tone: "muted" },
};
const UNPAID_LOOK = { label: "Unpaid", tone: "warn" as Tone };

export function VoucherStatus({ status }: { status: string | null }) {
    const look = (status && STATUS_LOOK[status]) || UNPAID_LOOK;
    return <Status tone={look.tone}>{status === "VOID" ? <span className="line-through">{look.label}</span> : look.label}</Status>;
}

/**
 * A row action: the kit's round icon button, with a spinner while it works.
 * IconButton's own hover classes sort after hover:bg-bad-tint / hover:text-bad,
 * so the destructive hover needs "!" to win.
 */
function RowAction({ icon, label, busy, danger, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; busy?: boolean; danger?: boolean }) {
    return (
        <IconButton
            icon={busy ? Loader2 : icon}
            label={label}
            {...rest}
            className={cx(
                "disabled:hover:bg-transparent disabled:hover:text-ink-2",
                busy && "[&>svg]:animate-spin",
                danger && "hover:bg-bad-tint! hover:text-bad!",
                className,
            )}
        />
    );
}

export function VoucherRow({
    voucher,
    onRefresh,
    isSelected,
    onToggleSelect,
    canDelete,
    onPickStudent,
}: {
    voucher: VoucherItem;
    onRefresh: () => void;
    isSelected: boolean;
    onToggleSelect: () => void;
    canDelete: boolean;
    /** Narrow the page to this voucher's student. */
    onPickStudent: () => void;
}) {
    const access = useVouchersAccess();
    const [isDownloading, setIsDownloading] = useState(false);
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [localPdfUrl, setLocalPdfUrl] = useState<string | null | undefined>(voucher.pdf_url);
    const [showPartialModal, setShowPartialModal] = useState(false);
    const [showRegenerateModal, setShowRegenerateModal] = useState(false);
    const [regenNotify, setRegenNotify] = useState(true);
    const [regenHold, setRegenHold] = useState(false);
    const [regenRevised, setRegenRevised] = useState(false);
    const [showReissueModal, setShowReissueModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);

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

    const handleUnpaidDownload = async (
        regenerate = false,
        opts?: { send_notification?: boolean; requires_release?: boolean; is_revised?: boolean },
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

    const confirmRegenerate = async () => {
        setShowRegenerateModal(false);
        await handleUnpaidDownload(true, {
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
        } catch (err) {
            console.error(err);
            toast.dismiss(loadingToast);
            toast.error(apiErrorMessage(err, "Failed to generate itemized receipt."));
        } finally {
            setIsDownloadingReceipt(false);
        }
    };

    const handleDelete = async () => {
        setShowDeleteModal(false);
        const loadingToast = toast.loading("Deleting voucher...");
        try {
            await api.delete(`/v1/vouchers/${voucher.id}`);
            toast.dismiss(loadingToast);
            toast.success("Voucher deleted successfully.");
            onRefresh();
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error(apiErrorMessage(err, "Failed to delete voucher."));
            console.error(err);
        }
    };

    const isPaid = voucher.status === "PAID";
    const isPartiallyPaid = voucher.status === "PARTIALLY_PAID";
    const isWaived = voucher.status === "WAIVED";
    const deletableStatus = voucher.status === "UNPAID" || voucher.status === "OVERDUE" || voucher.status === "VOID" || voucher.status === "EXPIRED";

    // Where the student sits today, as opposed to voucher.classes / voucher.sections,
    // which are the placement frozen onto the voucher when it was generated.
    const currentClass = voucher.students?.classes?.description ?? null;
    const currentSection = voucher.students?.sections?.description ?? null;

    const dateCell = cx(td, "whitespace-nowrap tabular-nums text-ink-2");

    return (
        <>
            <tr className={isSelected ? "bg-brand-tint shadow-[inset_2px_0_0_var(--color-brand)]" : rowCls}>
                <td className={cx(td, "w-10")}>
                    <Checkbox checked={isSelected} onChange={onToggleSelect} label={`Select voucher ${voucher.id}`} />
                </td>
                <td className={cx(td, "tabular-nums text-ink-3")}>
                    <span className="text-[12px]">{voucher.id}</span>
                </td>
                <td className={cx(td, "py-2")}>
                    {voucher.students?.cc ? (
                        <button type="button" onClick={onPickStudent} title="Show only this student's vouchers" className="block max-w-[200px] truncate text-left font-medium text-ink hover:text-brand">
                            {voucher.students?.full_name || "—"}
                        </button>
                    ) : (
                        <span className="block max-w-[200px] truncate font-medium text-ink">{voucher.students?.full_name || "—"}</span>
                    )}
                    <span className="block whitespace-nowrap text-[12px] tabular-nums text-ink-3">
                        CC-{voucher.students?.cc}
                        {voucher.students?.gr_number && ` · GR ${voucher.students.gr_number}`}
                    </span>
                </td>
                <td className={cx(td, "whitespace-nowrap text-ink-2")}>{voucher.campuses?.campus_name || "—"}</td>
                <td className={cx(td, "py-2 text-ink-2")}>
                    <span className="block whitespace-nowrap">{voucher.classes?.description || "—"}</span>
                    {/* The voucher's class is frozen at generation; if the student
                        has since been promoted, name where they sit today so the
                        row can't be misread as a current-class statement. */}
                    {currentClass && currentClass !== voucher.classes?.description && (
                        <span className="block whitespace-nowrap text-[12px] text-warn" title="Student's current class">
                            now {currentClass}
                        </span>
                    )}
                </td>
                <td className={cx(td, "py-2 text-ink-2")}>
                    <span className="block">{voucher.sections?.description || <span className="text-ink-3">—</span>}</span>
                    {currentSection && currentSection !== voucher.sections?.description && (
                        <span className="block whitespace-nowrap text-[12px] text-warn" title="Student's current section">
                            now {currentSection}
                        </span>
                    )}
                </td>
                <td className={cx(td, "whitespace-nowrap")}>{getVoucherMonths(voucher)}</td>
                <td className={dateCell}>{formatDate(voucher.fee_date)}</td>
                <td className={dateCell}>{formatDate(voucher.issue_date)}</td>
                <td className={dateCell}>{formatDate(voucher.due_date)}</td>
                <td className={dateCell}>{formatDate(voucher.validity_date || voucher.due_date)}</td>
                <td className={cx(td, num, "text-ink-3")} title="Before discount">
                    {formatAmount(getVoucherGrossTotal(voucher))}
                </td>
                <td className={cx(td, num, "font-medium")}>{formatAmount(Number(voucher.sf_net_total ?? voucher.total_payable_before_due ?? 0))}</td>
                <td className={td}>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <VoucherStatus status={voucher.status} />
                        {isVoucherHeld(voucher) && <UnreleasedBadge />}
                        {voucher.is_revised === true && <RevisedBadge />}
                    </div>
                </td>
                <td className={cx(td, "text-ink-2")}>
                    <span className="block max-w-[140px] truncate text-[12px]" title={voucher.bank_accounts?.bank_name || undefined}>
                        {voucher.bank_accounts?.bank_name || "—"}
                    </span>
                </td>
                <td className={cx(td, "whitespace-nowrap")}>
                    <div className="flex items-center gap-0.5">
                        {isPaid ? (
                            <>
                                {access.canDownloadPdf && (
                                    <RowAction
                                        icon={Stamp}
                                        label="Download the PAID receipt"
                                        title={voucher.paid_pdf_url ? "Download the saved PAID receipt (generated once, never re-rendered)" : "Generate and download the PAID-stamped PDF"}
                                        onClick={handlePaidDownload}
                                        disabled={isDownloading}
                                        busy={isDownloading}
                                    />
                                )}
                                {/* SPECIAL ADMIN WORKFLOW: only for a PAID voucher produced by a split — see generateMainColumnReceipt() on the backend. */}
                                {access.canItemizedReceipt && voucher.split_parent_id != null && (
                                    <RowAction
                                        icon={Receipt}
                                        label="Download the itemized receipt"
                                        title="Itemized receipt: the old (arrear) heads as normal line items instead of consolidated Arrears"
                                        onClick={handleMainColumnReceiptDownload}
                                        disabled={isDownloadingReceipt}
                                        busy={isDownloadingReceipt}
                                    />
                                )}
                            </>
                        ) : isWaived ? (
                            // A waived challan is a frozen artifact: download only, never re-rendered.
                            access.canDownloadPdf && (
                                <RowAction
                                    icon={Download}
                                    label="Download the saved WAIVED challan"
                                    onClick={() => handleUnpaidDownload(false)}
                                    disabled={isDownloading}
                                    busy={isDownloading}
                                />
                            )
                        ) : isPartiallyPaid ? (
                            access.canSplit && (
                                <Button size="sm" onClick={() => setShowPartialModal(true)} title="View breakdown and create new unpaid voucher">
                                    <Split className="h-3.5 w-3.5" aria-hidden />
                                    Split
                                </Button>
                            )
                        ) : (
                            <>
                                {access.canDownloadPdf && (
                                    <RowAction
                                        icon={Download}
                                        label="Download the PDF"
                                        title={localPdfUrl ? "Download the stored PDF" : "Generate and download the PDF"}
                                        onClick={() => handleUnpaidDownload(false)}
                                        disabled={isDownloading}
                                        busy={isDownloading && !isRegenerating}
                                    />
                                )}
                                {access.canRegeneratePdf && (canReissue || localPdfUrl) && (
                                    <RowAction
                                        icon={RefreshCw}
                                        label={canReissue ? "Regenerate" : "Refresh PDF"}
                                        title={canReissue
                                            ? "Regenerate: reissue with new dates, bank, late fee, surcharge and notification settings"
                                            : "Refresh PDF: re-render the stored PDF (only the student's latest voucher can be reissued)"}
                                        onClick={canReissue ? () => setShowReissueModal(true) : openRegenerateModal}
                                        disabled={isDownloading}
                                        busy={isRegenerating}
                                    />
                                )}
                            </>
                        )}

                        {access.can("delete") && deletableStatus && (
                            canDelete ? (
                                <RowAction
                                    icon={Trash2}
                                    label="Delete voucher and reset heads"
                                    danger
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowDeleteModal(true);
                                    }}
                                />
                            ) : (
                                <RowAction icon={Trash2} label="Delete voucher" title="Only the most recent voucher for this student can be deleted. Delete newer vouchers first." disabled />
                            )
                        )}
                    </div>
                </td>
            </tr>

            {showDeleteModal && (
                <Modal
                    title={`Delete voucher #${voucher.id}?`}
                    icon={Trash2}
                    width={440}
                    onClose={() => setShowDeleteModal(false)}
                    footer={
                        <>
                            <Button onClick={() => setShowDeleteModal(false)}>Cancel</Button>
                            <Button variant="danger" onClick={handleDelete}>
                                <Trash2 className="h-4 w-4" aria-hidden />
                                Delete voucher
                            </Button>
                        </>
                    }
                >
                    <p className="text-[14px] text-ink-2">
                        Its fee heads go back to <span className="font-medium text-ink">Not issued</span>. This can&apos;t be undone.
                    </p>
                </Modal>
            )}

            {showRegenerateModal && (
                <Modal
                    title="Refresh PDF?"
                    subtitle={<span title="Only the student's latest voucher can be regenerated with new settings.">Re-renders the stored PDF for #{voucher.id} without reissuing it.</span>}
                    icon={RefreshCw}
                    width={480}
                    onClose={() => setShowRegenerateModal(false)}
                    footer={
                        <>
                            <Button onClick={() => setShowRegenerateModal(false)} disabled={isDownloading}>
                                Cancel
                            </Button>
                            <Button variant="primary" onClick={confirmRegenerate} disabled={isDownloading}>
                                {isRegenerating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
                                Refresh PDF
                            </Button>
                        </>
                    }
                >
                    <div className="space-y-4">
                        <div>
                            <FieldLabel icon={Lock}>Visibility</FieldLabel>
                            <Segmented
                                label="Visibility"
                                value={regenHold ? "hold" : "release"}
                                onChange={(v) => {
                                    if (v === "hold") {
                                        setRegenHold(true);
                                        setRegenNotify(false);
                                    } else {
                                        setRegenHold(false);
                                    }
                                }}
                                options={[
                                    { value: "release", label: "Release now" },
                                    { value: "hold", label: "Hold" },
                                ]}
                            />
                            <p className="mt-1 text-[12px] text-ink-3">
                                {regenHold ? "Parents cannot see this voucher until it is released." : "Visible to parents immediately after regeneration."}
                            </p>
                        </div>
                        <div>
                            <FieldLabel icon={Bell}>Parent notification</FieldLabel>
                            <Segmented
                                label="Parent notification"
                                disabled={regenHold}
                                value={regenNotify ? "now" : "off"}
                                onChange={(v) => setRegenNotify(v === "now")}
                                options={[
                                    { value: "now", label: "Notify now" },
                                    { value: "off", label: "Don't notify" },
                                ]}
                            />
                            <p className="mt-1 text-[12px] text-ink-3">
                                {regenHold
                                    ? "Held vouchers stay silent until an admin releases them."
                                    : regenNotify
                                        ? "Parents get an app notification when this PDF is regenerated."
                                        : "No instant notification. Scheduled due/overdue reminders still run."}
                            </p>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink" title="Prints a diagonal REVISED stamp on this voucher and every reprint, to show it replaces an earlier one.">
                            <Checkbox checked={regenRevised} onChange={setRegenRevised} label="Mark as revised" />
                            Mark as revised
                        </label>
                    </div>
                </Modal>
            )}

            {showReissueModal && (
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
                />
            )}

            {showPartialModal && (
                <PartiallyPaidModal
                    voucher={voucher}
                    onClose={() => setShowPartialModal(false)}
                    onSuccess={() => {
                        setShowPartialModal(false);
                        onRefresh();
                    }}
                />
            )}
        </>
    );
}
