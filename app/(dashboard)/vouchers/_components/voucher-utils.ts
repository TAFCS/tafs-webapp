// Helpers shared by the Vouchers page, its rows and its modals.
import type { VoucherItem } from "@/store/slices/vouchersSlice";

/** The server's message for a failed request, else `fallback`. */
export function apiErrorMessage(err: unknown, fallback: string): string {
    const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (typeof msg === "string" && msg) return msg;
    if (Array.isArray(msg) && msg.length) return String(msg[0]);
    return fallback;
}

/** Fetch a PDF and save it under `filename`; open it in a tab if that fails. */
export async function downloadPdfBlob(url: string, filename: string) {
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

export const MONTH_NAMES = [
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

export function formatDate(dateStr: string | null | undefined) {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-PK", {
        day: "2-digit", month: "short", year: "numeric",
    });
}

export const formatAmount = (n: number) => Math.round(n).toLocaleString();

export function getVoucherMonths(voucher: VoucherItem): string {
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
export function getVoucherGrossTotal(voucher: VoucherItem): number {
    if (voucher.sf_gross_total != null) return Number(voucher.sf_gross_total);
    return (voucher.voucher_heads || []).reduce((sum, h) => {
        const isDiscount = h.student_fees ? h.student_fees.is_discount === true : Number(h.net_amount) < 0;
        return isDiscount ? sum : sum + Number(h.net_amount) + Number(h.discount_amount || 0);
    }, 0);
}
