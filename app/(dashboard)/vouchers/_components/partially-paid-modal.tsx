"use client";

// Split a partially paid voucher: the deposited heads stay on a PAID receipt,
// the balance moves to a new voucher issued with the /fee-challan settings.
import { useEffect, useState } from "react";
import { Loader2, Split } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { bankAccountsService, type BankAccount } from "@/lib/bank-accounts.service";
import { useAppSelector } from "@/store/hooks";
import type { VoucherItem } from "@/store/slices/vouchersSlice";
import { Button, Modal, Tag, cx, num, td, th } from "@/components/ui";
// SHARED voucher-issuance settings form — the SAME component /fee-challan uses.
// Any setting added here / on /fee-challan must be threaded through BOTH the
// create-voucher and split-partially-paid backends. See the banner in
// VoucherSettingsPanel.tsx.
import VoucherSettingsPanel, {
    defaultVoucherSettings,
    type VoucherSettings,
} from "@/features/vouchers/components/VoucherSettingsPanel";
import { MONTH_NAMES, apiErrorMessage, downloadPdfBlob, formatAmount } from "./voucher-utils";

/** A flat warn-tinted tag; the kit's Tag has no warn tone. */
const warnTag = "inline-flex h-5 items-center whitespace-nowrap rounded-md bg-warn-tint px-1.5 text-[11px] font-medium text-warn";

export function PartiallyPaidModal({
    voucher,
    onClose,
    onSuccess,
}: {
    voucher: VoucherItem;
    onClose: () => void;
    onSuccess: (newVoucherId: number | null) => void;
}) {
    const user = useAppSelector((s) => s.auth.user);
    const heads = voucher.voucher_heads || [];
    const paidHeads = heads.filter((h) => Number(h.amount_deposited) > 0);
    const unpaidHeads = heads.filter((h) => Number(h.balance) > 0);

    // Voucher-issuance settings for the balance voucher — rendered by the SAME
    // shared component /fee-challan uses (VoucherSettingsPanel). Seed the bank /
    // late-fee flags from the voucher being split so "no change" reproduces the
    // parent's setup.
    const [settings, setSettings] = useState<VoucherSettings>(() =>
        defaultVoucherSettings({
            bankAccountId: voucher.bank_account_id ?? null,
            applyLateFee: voucher.late_fee_charge ?? true,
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

    const handleConfirm = async () => {
        if (issuesBalance && !settings.dueDate) {
            toast.error("Please enter the due date for the new balance voucher.");
            return;
        }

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
            });

            toast.dismiss(loadingToast);
            toast.success(
                splitRes.data?.unpaid_voucher_id
                    ? `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, Balance #${splitRes.data?.unpaid_voucher_id}`
                    : `Voucher split — Paid #${splitRes.data?.paid_voucher_id}, balance left un-issued`,
            );

            // Download both the PAID receipt and the new UNPAID balance voucher.
            const feeDateStr = voucher.fee_date ? String(voucher.fee_date).slice(0, 10) : "unknown";
            const grOrCc = voucher.students?.gr_number || `CC${voucher.students?.cc || voucher.id}`;

            if (splitRes.data?.paid_pdf_url) {
                await downloadPdfBlob(splitRes.data.paid_pdf_url, `${feeDateStr}-${grOrCc}-${splitRes.data?.paid_voucher_id}-paid.pdf`);
            }

            if (splitRes.data?.unpaid_pdf_url) {
                await downloadPdfBlob(splitRes.data.unpaid_pdf_url, `${feeDateStr}-${grOrCc}-${splitRes.data?.unpaid_voucher_id}-unpaid.pdf`);
            }

            onSuccess(splitRes.data?.unpaid_voucher_id ?? null);
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error(apiErrorMessage(err, "Failed to process partial payment split."));
            console.error(err);
        } finally {
            setSubmitting(false);
        }
    };

    const consequence = issuesBalance
        ? "The original voucher is marked VOID and replaced by a PAID receipt plus a new balance voucher (settings above)."
        : "The original voucher is marked VOID and replaced by a PAID receipt; the outstanding balance is left un-issued.";

    return (
        <Modal
            closeOnBackdrop={false}
            title={`Partially paid voucher — VCH-${voucher.id}`}
            subtitle={`${voucher.students?.full_name ?? "—"} · CC-${voucher.students?.cc}`}
            icon={Split}
            width={720}
            onClose={() => {
                if (!submitting) onClose();
            }}
            footer={
                <>
                    <p className="mr-auto max-w-[340px] self-center text-[12px] leading-4 text-ink-3" title={consequence}>
                        {issuesBalance ? "The original is voided: a PAID receipt plus a balance voucher." : "The original is voided: a PAID receipt, balance un-issued."}
                    </p>
                    <Button onClick={onClose} disabled={submitting}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        onClick={handleConfirm}
                        disabled={submitting || unpaidHeads.length === 0}
                        title={unpaidHeads.length === 0 ? "No head has a balance left to move" : undefined}
                    >
                        {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Split className="h-4 w-4" aria-hidden />}
                        {submitting ? "Processing…" : "Confirm and create"}
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-ok-tint px-4 py-3">
                        <p className="text-[12px] font-medium text-ink-2">Already deposited</p>
                        <p className="mt-1 text-[20px] font-semibold leading-7 tabular-nums text-ok">{formatAmount(paidTotal)}</p>
                        <p className="text-[12px] text-ink-3">
                            {paidHeads.length} head{paidHeads.length !== 1 ? "s" : ""}
                        </p>
                    </div>
                    <div className="rounded-xl bg-warn-tint px-4 py-3">
                        <p className="text-[12px] font-medium text-ink-2">Outstanding balance</p>
                        <p className="mt-1 text-[20px] font-semibold leading-7 tabular-nums text-warn">{formatAmount(unpaidTotal)}</p>
                        <p className="text-[12px] text-ink-3">
                            {unpaidHeads.length} head{unpaidHeads.length !== 1 ? "s" : ""} → new unpaid voucher
                        </p>
                    </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[560px]">
                        <thead>
                            <tr>
                                <th className={th}>Fee head</th>
                                <th className={cx(th, num)}>Net amount</th>
                                <th className={cx(th, num)}>Deposited</th>
                                <th className={cx(th, num)}>Balance</th>
                                <th className={th}>Goes to</th>
                            </tr>
                        </thead>
                        <tbody>
                            {heads.map((h) => {
                                const dep = Number(h.amount_deposited);
                                const bal = Number(h.balance);
                                const net = Number(h.net_amount);
                                const inPaid = dep > 0;
                                const inUnpaid = bal > 0;
                                const goesTo = inPaid && inUnpaid ? "Both" : inPaid ? "Paid PDF" : "New unpaid";
                                const month = h.student_fees?.target_month || h.student_fees?.month;
                                const isArrear = h.student_fees?.fee_date ? new Date(h.student_fees.fee_date) < new Date(voucher.fee_date || 0) : null;
                                return (
                                    <tr key={h.id} className="last:[&>td]:border-0">
                                        <td className={cx(td, "py-2")}>
                                            <span className="block text-ink">
                                                {h.description_prefix ? `${h.description_prefix}` : ""}
                                                {h.student_fees?.fee_types?.description || `Head #${h.id}`}
                                            </span>
                                            <span className="mt-1 flex flex-wrap items-center gap-1">
                                                {isArrear != null && (isArrear ? <span className={warnTag}>Arrear</span> : <Tag>Current</Tag>)}
                                                {month && <Tag tone="brand">{MONTH_NAMES[month] || month}</Tag>}
                                                {h.is_installment && <Tag>Installment</Tag>}
                                                {h.has_installment_merged && <Tag>Merged installment</Tag>}
                                            </span>
                                        </td>
                                        <td className={cx(td, num, "text-ink-2")}>{formatAmount(net)}</td>
                                        <td className={cx(td, num, "font-medium text-ok")}>{formatAmount(dep)}</td>
                                        <td className={cx(td, num, "font-medium text-warn")}>{formatAmount(bal)}</td>
                                        <td className={cx(td, "whitespace-nowrap", goesTo === "Paid PDF" ? "text-ok" : goesTo === "New unpaid" ? "text-warn" : "text-ink-2")}>
                                            <span className="text-[12px]">{goesTo}</span>
                                        </td>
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
                    <div className="rounded-xl border border-line p-4">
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
            </div>
        </Modal>
    );
}
