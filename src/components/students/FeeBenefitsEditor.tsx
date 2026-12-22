"use client";

import { Switch, cx, inputCls } from "@/components/ui";
import {
    benefitOf,
    heldCategories,
    useStudentCategories,
    type BenefitsState,
    type BenefitState,
    type CategoryTone,
    type StudentCategory,
} from "@/lib/student-benefits";

// Full class strings so Tailwind keeps them.
const TONE: Record<CategoryTone, { on: string; box: string; text: string; field: string; chip: string; dot: string }> = {
    amber: { on: "bg-amber-500", box: "border-amber-100 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20", text: "text-amber-800 dark:text-amber-300", field: "border-amber-200 focus:ring-amber-200", chip: "bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900/40", dot: "bg-amber-500" },
    orange: { on: "bg-orange-500", box: "border-orange-100 bg-orange-50/40 dark:border-orange-900/40 dark:bg-orange-950/20", text: "text-orange-800 dark:text-orange-300", field: "border-orange-200 focus:ring-orange-200", chip: "bg-orange-50 text-orange-700 border-orange-100 dark:bg-orange-950/30 dark:text-orange-300 dark:border-orange-900/40", dot: "bg-orange-500" },
    emerald: { on: "bg-emerald-500", box: "border-emerald-100 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20", text: "text-emerald-800 dark:text-emerald-300", field: "border-emerald-200 focus:ring-emerald-200", chip: "bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/40", dot: "bg-emerald-500" },
    sky: { on: "bg-sky-500", box: "border-sky-100 bg-sky-50/40 dark:border-sky-900/40 dark:bg-sky-950/20", text: "text-sky-800 dark:text-sky-300", field: "border-sky-200 focus:ring-sky-200", chip: "bg-sky-50 text-sky-700 border-sky-100 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-900/40", dot: "bg-sky-500" },
    violet: { on: "bg-violet-500", box: "border-violet-100 bg-violet-50/40 dark:border-violet-900/40 dark:bg-violet-950/20", text: "text-violet-800 dark:text-violet-300", field: "border-violet-200 focus:ring-violet-200", chip: "bg-violet-50 text-violet-700 border-violet-100 dark:bg-violet-950/30 dark:text-violet-300 dark:border-violet-900/40", dot: "bg-violet-500" },
    rose: { on: "bg-rose-500", box: "border-rose-100 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20", text: "text-rose-800 dark:text-rose-300", field: "border-rose-200 focus:ring-rose-200", chip: "bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-900/40", dot: "bg-rose-500" },
    teal: { on: "bg-teal-500", box: "border-teal-100 bg-teal-50/40 dark:border-teal-900/40 dark:bg-teal-950/20", text: "text-teal-800 dark:text-teal-300", field: "border-teal-200 focus:ring-teal-200", chip: "bg-teal-50 text-teal-700 border-teal-100 dark:bg-teal-950/30 dark:text-teal-300 dark:border-teal-900/40", dot: "bg-teal-500" },
    slate: { on: "bg-slate-500", box: "border-slate-100 bg-slate-50/40 dark:border-slate-900/40 dark:bg-slate-950/20", text: "text-slate-800 dark:text-slate-300", field: "border-slate-200 focus:ring-slate-200", chip: "bg-slate-50 text-slate-700 border-slate-100 dark:bg-slate-950/30 dark:text-slate-300 dark:border-slate-900/40", dot: "bg-slate-500" },
};

const toneOf = (b: Pick<StudentCategory, "tone">) => TONE[b.tone] ?? TONE.slate;
export const benefitChipClass = (b: Pick<StudentCategory, "tone">) => toneOf(b).chip;
export const categoryDotClass = (b: Pick<StudentCategory, "tone">) => toneOf(b).dot;

/**
 * TAFSD-455/475: switch each special category on or off, with its reason, end
 * date and (optional) reminder date. Turning one off clears its details. The
 * categories come from School Setup; a retired one shows only while held.
 */
export function FeeBenefitsEditor({
    value,
    onChange,
}: {
    value: BenefitsState;
    onChange: (next: BenefitsState) => void;
}) {
    const { categories, loading } = useStudentCategories();
    const set = (b: StudentCategory, patch: Partial<BenefitState>) =>
        onChange({ ...value, [b.key]: { ...benefitOf(value, b.key), ...patch } });
    const held = heldCategories(value, categories);
    const shown = [
        ...categories.filter((c) => c.is_active || value[c.key]?.on),
        ...held.filter((h) => !categories.some((c) => c.key === h.key)),
    ];

    if (loading && !shown.length) return <p className="text-[12px] text-ink-3">Loading special categories…</p>;

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {shown.length === 0 && <p className="text-[12px] text-ink-3">No special categories are set up. Add them in School Setup → Special Categories.</p>}
                {shown.map((b) => {
                    const on = benefitOf(value, b.key).on;
                    return (
                        <label key={b.key} className="flex cursor-pointer items-center gap-2.5" title={b.description ?? undefined}>
                            <Switch label={b.label} checked={on} onChange={() => set(b, on ? { on: false, reason: "", until: "", remind_from: "" } : { on: true })} />
                            <span className="text-[13px] font-medium text-ink">
                                {b.label}
                                {!b.is_active && <span className="ml-1 font-normal text-ink-3">(retired)</span>}
                            </span>
                        </label>
                    );
                })}
            </div>

            {held.map((b) => {
                const v = benefitOf(value, b.key);
                return (
                    <div key={b.key} className="space-y-3 rounded-xl border border-line bg-sunken p-3">
                        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                            <span className={cx("h-2 w-2 shrink-0 rounded-full", toneOf(b).dot)} aria-hidden />
                            {b.label}
                            {b.description && <span className="truncate font-normal text-ink-3">· {b.description}</span>}
                        </p>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            <label className="block text-[12px] font-medium text-ink-2">
                                Why <span className="font-normal text-ink-3">(required)</span>
                                <input type="text" value={v.reason} onChange={(e) => set(b, { reason: e.target.value })} placeholder={`Reason for ${b.label}`} className={cx(inputCls, "mt-1.5")} />
                            </label>
                            <label className="block text-[12px] font-medium text-ink-2">
                                Till when <span className="font-normal text-ink-3">(required)</span>
                                <input type="date" value={v.until} onChange={(e) => set(b, { until: e.target.value })} className={cx(inputCls, "mt-1.5 tabular-nums")} />
                            </label>
                            <label className="block text-[12px] font-medium text-ink-2" title="Empty: 14 days before it ends">
                                Remind from <span className="font-normal text-ink-3">(optional)</span>
                                <input type="date" value={v.remind_from} max={v.until || undefined} onChange={(e) => set(b, { remind_from: e.target.value })} className={cx(inputCls, "mt-1.5 tabular-nums")} />
                            </label>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
