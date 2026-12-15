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
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-xs text-zinc-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking siblings already studying…
            </div>
        );
    }
    if (!discount) return null;

    const n = discount.child_number;
    if (n <= 1) {
        if (hideWhenFirstChild) return null;
        return (
            <div className="flex items-start gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-xs text-zinc-600 dark:text-zinc-400">
                <Users className="h-4 w-4 mt-0.5 flex-shrink-0 text-zinc-400" />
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
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 px-4 py-3 text-sm space-y-2">
            <div className="flex items-start gap-2">
                <Users className="h-4 w-4 mt-0.5 flex-shrink-0 text-indigo-600" />
                <div>
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                        {isNewStudent ? "This will be" : "This is"} the family&apos;s {ordinal(n)} child
                    </p>
                    <p className="text-xs text-indigo-800/80 dark:text-indigo-300/80 mt-0.5">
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
                <div className="ml-6 text-xs text-indigo-900 dark:text-indigo-200">
                    <p>
                        <span className="font-semibold">Sibling discount ({tierLabel}): {pct}% of MTF</span>
                        {mtfDiscount != null && (
                            <> · MTF Rs {fmt(mtfMonthly!)} a month, so Rs {fmt(mtfDiscount)} a month off</>
                        )}
                        {mtfMonthly != null && mtfDiscount == null && mtfMonthly <= 0 && (
                            <> · MTF isn&apos;t set yet</>
                        )}
                    </p>
                </div>
            ) : (
                <p className="ml-6 text-xs text-amber-800 dark:text-amber-300">
                    The sibling discount for the {tierLabel} hasn&apos;t been set yet. A Discount Presets editor can enter it there.
                </p>
            )}

            <p className="ml-6 flex items-start gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
                Shown only. Nothing is taken off the fee; add a discount on Studentwise Fees if it is given.
            </p>
        </div>
    );
}
