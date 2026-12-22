"use client";

import { useEffect, useState } from "react";
import { Users, Loader2, Save } from "lucide-react";
import toast from "react-hot-toast";
import {
    SIBLING_TIER_LABELS,
    getSiblingDiscountPercentages,
    updateSiblingDiscountPercentages,
    type SiblingDiscountPercentages,
    type SiblingDiscountTier,
} from "@/lib/sibling-discount.service";

const TIERS: SiblingDiscountTier[] = ["second", "third", "fourthPlus"];

type Draft = Record<SiblingDiscountTier, string>;

const toDraft = (p: SiblingDiscountPercentages): Draft => ({
    second: p.second == null ? "" : String(p.second),
    third: p.third == null ? "" : String(p.third),
    fourthPlus: p.fourthPlus == null ? "" : String(p.fourthPlus),
});

/** "" is "not set yet"; otherwise a number from 0 to 100, or an error. */
function parseDraft(value: string): { ok: true; pct: number | null } | { ok: false } {
    const t = value.trim();
    if (t === "") return { ok: true, pct: null };
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false };
    const n = Number(t);
    if (n < 0 || n > 100) return { ok: false };
    return { ok: true, pct: n };
}

/**
 * TAFSD-757: the sibling discount % of MTF for the 2nd, 3rd and 4th+ child.
 * Any box may stay blank until the school decides it; a blank box shows staff
 * "not set yet" at admission. Only shown at admission, never deducted.
 */
export function SiblingDiscountSettingsCard({ canEdit }: { canEdit: boolean }) {
    const [saved, setSaved] = useState<SiblingDiscountPercentages | null>(null);
    const [draft, setDraft] = useState<Draft>({ second: "", third: "", fourthPlus: "" });
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        getSiblingDiscountPercentages()
            .then((p) => { setSaved(p); setDraft(toDraft(p)); })
            .catch(() => setLoadFailed(true))
            .finally(() => setLoading(false));
    }, []);

    const parsed = TIERS.map((tier) => ({ tier, result: parseDraft(draft[tier]) }));
    const invalid = parsed.filter((p) => !p.result.ok).map((p) => p.tier);
    const dirty = saved != null && TIERS.some((tier) => draft[tier].trim() !== toDraft(saved)[tier]);

    const save = async () => {
        if (!canEdit || invalid.length > 0 || !saved) return;
        const updates: Partial<SiblingDiscountPercentages> = {};
        for (const { tier, result } of parsed) {
            if (result.ok && result.pct !== saved[tier]) updates[tier] = result.pct;
        }
        setSaving(true);
        try {
            const next = await updateSiblingDiscountPercentages(updates);
            setSaved(next);
            setDraft(toDraft(next));
            toast.success("Sibling discount saved");
        } catch {
            toast.error("Couldn't save the sibling discount");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm p-5 mb-6">
            <div className="flex items-start gap-3 mb-4">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
                    <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                    <h2 className="text-base font-semibold text-gray-900 dark:text-white">Sibling discount</h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        The % of MTF shown at admission when a brother or sister is already studying here.
                        Child number is admission order. Shown only: nothing is taken off a fee.
                        Leave a box blank until it is decided; staff then see &quot;not set yet&quot;.
                    </p>
                </div>
            </div>

            {loading ? (
                <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
            ) : loadFailed ? (
                <p className="text-sm text-red-600">Couldn&apos;t load the sibling discount.</p>
            ) : (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {TIERS.map((tier) => {
                            const isInvalid = invalid.includes(tier);
                            const id = `sibling-pct-${tier}`;
                            return (
                                <div key={tier}>
                                    <label htmlFor={id} className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                                        {SIBLING_TIER_LABELS[tier]} (% of MTF)
                                    </label>
                                    <div className="relative">
                                        <input
                                            id={id}
                                            type="text"
                                            inputMode="decimal"
                                            value={draft[tier]}
                                            onChange={(e) => setDraft((d) => ({ ...d, [tier]: e.target.value }))}
                                            disabled={!canEdit || saving}
                                            placeholder="Not set yet"
                                            className={`w-full pl-3 pr-8 py-2 rounded-lg border text-sm bg-white dark:bg-gray-950 disabled:opacity-60 ${
                                                isInvalid ? "border-red-400 focus:ring-red-200" : "border-gray-300 dark:border-gray-700"
                                            }`}
                                        />
                                        <span className="absolute right-3 top-2 text-sm text-gray-400">%</span>
                                    </div>
                                    {isInvalid && <p className="text-[11px] text-red-600 mt-1">A number from 0 to 100, or blank.</p>}
                                </div>
                            );
                        })}
                    </div>
                    {canEdit && (
                        <div className="flex justify-end mt-4">
                            <button
                                onClick={save}
                                disabled={!dirty || invalid.length > 0 || saving}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
                            >
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                Save
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
