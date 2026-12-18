"use client";

import { Users, Info, Loader2 } from "lucide-react";
import {
    SIBLING_TIER_LABELS,
    ordinal,
    type SiblingDiscount,
} from "@/lib/sibling-discount.service";

/**
 * TAFSD-757: which child this is in the family and the sibling discount that
 * applies to MTF. Information only: nothing here adds a discount or changes a
 * fee. Used on Registration (once the family is found) and Studentwise Fees.
 */
export function SiblingDiscountNotice({
    discount,
    loading = false,
    mtfMonthly,
    hideWhenFirstChild = false,
    isNewStudent = false,
}: {
    discount: SiblingDiscount | null;
    loading?: boolean;
    /** The student's MTF a month, to show what the % comes to. Omit where MTF isn't set yet. */
    mtfMonthly?: number | null;
    /** Render nothing for a family's first child. */
    hideWhenFirstChild?: boolean;
    /** Registration: the student isn't saved yet, so say "will be". */
    isNewStudent?: boolean;
}) {
    if (loading) {
        return (
            <div className="flex items-center gap-2 rounded-xl border border-line px-4 py-3 text-[13px] text-ink-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-3" aria-hidden /> Checking siblings already studying…
            </div>
        );
    }
    if (!discount) return null;

    const n = discount.child_number;
    if (n <= 1) {
        if (hideWhenFirstChild) return null;
        return (
            <div className="flex items-start gap-2 rounded-xl border border-line px-4 py-3 text-[13px] text-ink-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
                <span>
                    No brother or sister of this child is studying here, so {isNewStudent ? "this will be" : "this is"} the
                    family&apos;s 1st child. No sibling discount.
                </span>
            </div>
        );
    }

    const tierLabel = discount.tier ? SIBLING_TIER_LABELS[discount.tier] : `${ordinal(n)} child`;
    const pct = discount.discount_percentage;
    const fmt = (v: number) => v.toLocaleString("en-PK", { maximumFractionDigits: 0 });
    const mtfDiscount = pct != null && mtfMonthly != null && mtfMonthly > 0
        ? Math.round((mtfMonthly * pct) / 100)
        : null;

    return (
        <div className="space-y-1.5 rounded-xl bg-brand-tint px-4 py-3 text-[13px]">
            <div className="flex items-start gap-2">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                <div className="min-w-0">
                    <p className="font-semibold text-ink">
                        {isNewStudent ? "This will be" : "This is"} the family&apos;s {ordinal(n)} child
                    </p>
                    <p className="mt-0.5 text-ink-2">
                        Already studying:{" "}
                        {discount.siblings.map((s, i) => (
                            <span key={s.cc}>
                                {i > 0 && ", "}
                                {s.full_name} (CC {s.cc}{s.class_name ? `, ${s.class_name}` : ""}{s.campus_name ? `, ${s.campus_name}` : ""})
                            </span>
                        ))}
                    </p>
                </div>
            </div>

            {pct != null ? (
                <p className="ml-6 text-ink">
                    <span className="font-semibold">Sibling discount ({tierLabel}): {pct}% of MTF</span>
                    {mtfDiscount != null && (
                        <span className="tabular-nums"> · MTF Rs {fmt(mtfMonthly!)} a month, so Rs {fmt(mtfDiscount)} a month off</span>
                    )}
                    {mtfMonthly != null && mtfDiscount == null && mtfMonthly <= 0 && (
                        <> · MTF isn&apos;t set yet</>
                    )}
                </p>
            ) : (
                <p className="ml-6 text-warn">
                    The sibling discount for the {tierLabel} hasn&apos;t been set yet. A Discount Presets editor can enter it there.
                </p>
            )}

            <p className="ml-6 flex items-start gap-1 text-[12px] text-ink-3">
                <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                Shown only. Nothing is taken off the fee; add a discount on Student Overrides if it is given.
            </p>
        </div>
    );
}
