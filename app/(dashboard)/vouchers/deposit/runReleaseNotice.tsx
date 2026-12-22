"use client";

import toast from "react-hot-toast";
import { voucherRunsService } from "@/lib/voucher-runs.service";

/**
 * TAFSD-729: after a deposit, say whether it released a held student's voucher
 * from a voucher Run, and offer it for printing. The backend issues it in the
 * background as soon as the deposit commits; this waits for it (up to ~30s).
 * Silent when the deposit released nothing.
 */
export async function announceRunRelease(depositId: number | null | undefined) {
    if (!depositId) return;
    let outcome = null as Awaited<ReturnType<typeof voucherRunsService.depositOutcome>>;
    for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, i === 0 ? 800 : 1000));
        try {
            outcome = await voucherRunsService.depositOutcome(depositId);
        } catch {
            return; // a hint only; the deposit is done
        }
        if (!outcome) {
            if (i >= 3) return; // released nothing
            continue;
        }
        if (outcome.status === "ISSUED" && (outcome.pdf_url || i >= 20)) break;
        if (outcome.status === "NOT_ISSUED") break;
    }
    if (!outcome) return;

    const months = outcome.months.join(" + ");
    if (outcome.status === "ISSUED" && outcome.voucher_id) {
        const url = outcome.pdf_url;
        toast.success(
            (t) => (
                <span className="text-sm">
                    Dues cleared: the held <b>{months}</b> voucher #{outcome!.voucher_id} has been issued.
                    {url ? (
                        <button
                            className="ml-2 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white"
                            onClick={() => {
                                window.open(url, "_blank");
                                toast.dismiss(t.id);
                            }}
                        >
                            Print
                        </button>
                    ) : (
                        " Print it from Vouchers."
                    )}
                </span>
            ),
            { duration: 20000 },
        );
    } else if (outcome.status === "ISSUING") {
        toast(`Dues cleared: the held ${months} voucher is being issued. It will appear in Vouchers shortly.`, { icon: "⏳", duration: 10000 });
    } else {
        toast.error(`Dues cleared, but the held ${months} voucher could not be issued yet${outcome.last_error ? `: ${outcome.last_error}` : ""}. It is retried every 15 minutes.`, { duration: 12000 });
    }
}
