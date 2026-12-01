"use client";

/**
 * TAFSD-639: the voucher rule. A voucher for month M may carry last month's
 * unpaid fees, but a student who still owes fees from M-2 or earlier waits
 * until that is cleared. Single issuance (POST /v1/vouchers) answers
 * 409 { code: "OLD_ARREARS", data } for such a student; this asks the issuer
 * whether to issue anyway, and the caller resends with allow_old_arrears.
 */

import { useCallback, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

export interface OldArrearsInfo {
    old_arrears_amount: number;
    oldest_unpaid_fee_date: string | null;
    old_arrears_months: number;
    old_month_label: string;
    month_label: string;
}

/** The old-arrears details from a POST /v1/vouchers error, or null for any other error. */
export function oldArrearsFromError(e: unknown): OldArrearsInfo | null {
    const res = (e as { response?: { status?: number; data?: { code?: string; data?: OldArrearsInfo } } })?.response;
    if (res?.status !== 409 || res.data?.code !== "OLD_ARREARS" || !res.data.data) return null;
    return res.data.data;
}

/** Thrown when the issuer chooses not to issue; callers stop without an error toast. */
export class OldArrearsDeclined extends Error {
    constructor() {
        super("Not issued: the student still owes old arrears.");
        this.name = "OldArrearsDeclined";
    }
}

const rs = (n: number) => `Rs ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/**
 * `confirm(info)` opens the dialog and resolves true to issue anyway, false to
 * stop. Render `dialog` once in the page.
 */
export function useOldArrearsConfirm(): { confirm: (info: OldArrearsInfo) => Promise<boolean>; dialog: ReactNode } {
    const [info, setInfo] = useState<OldArrearsInfo | null>(null);
    const resolver = useRef<((ok: boolean) => void) | null>(null);

    const confirm = useCallback((next: OldArrearsInfo) => {
        setInfo(next);
        return new Promise<boolean>((resolve) => {
            resolver.current = resolve;
        });
    }, []);

    const close = (ok: boolean) => {
        resolver.current?.(ok);
        resolver.current = null;
        setInfo(null);
    };

    const dialog = info ? (
        <div
            className="fixed inset-0 z-[210] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
            onClick={() => close(false)}
        >
            <div
                role="alertdialog"
                aria-labelledby="old-arrears-title"
                className="w-full max-w-md bg-white dark:bg-zinc-950 rounded-[24px] shadow-2xl border border-zinc-200 dark:border-zinc-800 p-6"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex gap-3">
                    <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-3">
                        <h2 id="old-arrears-title" className="text-[15px] font-black text-zinc-900 dark:text-zinc-100">
                            Old arrears unpaid
                        </h2>
                        <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                            This student still owes <span className="font-black text-rose-600">{rs(info.old_arrears_amount)}</span>{" "}
                            from {info.old_month_label} and earlier
                            {info.oldest_unpaid_fee_date ? <> (oldest unpaid fee date {info.oldest_unpaid_fee_date})</> : null}.
                        </p>
                        <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                            Under the voucher rule, the {info.month_label} voucher waits until that is cleared. Last
                            month&apos;s fees can be carried, older ones cannot. Issue it anyway only by arrangement
                            with the parent.
                        </p>
                    </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                    <button
                        type="button"
                        autoFocus
                        onClick={() => close(false)}
                        className="h-10 px-5 rounded-xl text-[11px] font-black uppercase tracking-widest bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                    >
                        Don&apos;t issue
                    </button>
                    <button
                        type="button"
                        onClick={() => close(true)}
                        className="h-10 px-5 rounded-xl text-[11px] font-black uppercase tracking-widest bg-amber-600 text-white hover:bg-amber-700 transition-colors"
                    >
                        Issue anyway
                    </button>
                </div>
            </div>
        </div>
    ) : null;

    return { confirm, dialog };
}
