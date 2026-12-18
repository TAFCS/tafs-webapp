"use client";

/**
 * PAY IMMEDIATELY notice for a voucher-settings date block (TAFSD-174).
 *
 * The backend decides whether a voucher is PAY IMMEDIATELY and, by default,
 * forces due = valid till = issue date + 4 days (Monday if that's a Sunday).
 * This shows that default and lets the issuer keep their own dates instead;
 * the caller sends `pay_immediately_custom_dates: true` when `custom` is on.
 * The watermark applies either way.
 */
import { AlertCircle } from "lucide-react";

export function PayImmediateDatesNote({
    defaultDate,
    custom,
    onCustomChange,
    disabled,
    subject = "this voucher",
}: {
    defaultDate: string;
    custom: boolean;
    onCustomChange: (custom: boolean) => void;
    disabled?: boolean;
    subject?: string;
}) {
    return (
        <div className="flex items-start gap-2.5 rounded-lg bg-bad-tint px-3 py-2.5 text-[12px] leading-[18px] text-ink-2" role="status">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" aria-hidden />
            <div className="min-w-0 space-y-1.5">
                <p title="This student hasn't paid their last two vouchers. The PAY IMMEDIATELY watermark is printed either way.">
                    <span className="font-semibold text-bad">Pay immediately.</span>{" "}
                    {custom ? (
                        <>Using your own due and valid-till dates (default {defaultDate}).</>
                    ) : (
                        <>
                            By default {subject} is due and expires on <span className="tabular-nums">{defaultDate}</span>: issue date + 4 days, Monday if that&apos;s a Sunday.
                        </>
                    )}
                </p>
                <label className="flex cursor-pointer select-none items-center gap-2 text-ink">
                    <input
                        type="checkbox"
                        className="h-3.5 w-3.5 cursor-pointer accent-[var(--color-bad)] disabled:cursor-not-allowed"
                        checked={custom}
                        disabled={disabled}
                        onChange={(e) => onCustomChange(e.target.checked)}
                    />
                    Use my own due and valid-till dates
                </label>
            </div>
        </div>
    );
}
