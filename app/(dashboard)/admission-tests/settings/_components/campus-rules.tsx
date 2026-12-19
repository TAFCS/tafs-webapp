"use client";

import { useMemo, useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Block, Button, Field, Tag, cx, inputBox, inputCls } from "@/components/ui";
import { admissionErrMsg, admissionTestsService, type CampusRule } from "@/lib/admission-tests.service";

type Draft = { min_gap_days: string; test_time: string; venue: string; max_per_saturday: string; instructions_text: string };

const toDraft = (r: CampusRule): Draft => ({
    min_gap_days: String(r.min_gap_days),
    test_time: r.test_time,
    venue: r.venue ?? "",
    max_per_saturday: r.max_per_saturday != null ? String(r.max_per_saturday) : "",
    instructions_text: r.instructions_text ?? "",
});

const whole = (v: string) => /^\d+$/.test(v.trim());

/** One campus's test-day rules: gap, time, venue, cap and instructions. */
function CampusRuleBlock({ rule, canEdit, onSaved }: { rule: CampusRule; canEdit: boolean; onSaved: (r: CampusRule) => void }) {
    const [draft, setDraft] = useState<Draft>(() => toDraft(rule));
    const [saving, setSaving] = useState(false);
    const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(toDraft(rule)), [draft, rule]);
    const ro = !canEdit;
    const roTitle = ro ? "Needs “Edit test settings”" : undefined;
    const id = (f: string) => `at-campus-${rule.campus_id}-${f}`;

    const problem =
        !whole(draft.min_gap_days) || Number(draft.min_gap_days) > 60
            ? "The gap is a whole number of days, 0 to 60."
            : !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(draft.test_time)
              ? "Pick a test time."
              : draft.max_per_saturday.trim() && (!whole(draft.max_per_saturday) || Number(draft.max_per_saturday) < 1)
                ? "The cap is a whole number above 0, or blank for no cap."
                : null;

    const save = async () => {
        if (problem) {
            toast.error(problem);
            return;
        }
        setSaving(true);
        try {
            const saved = await admissionTestsService.saveCampusRule(rule.campus_id, {
                min_gap_days: Number(draft.min_gap_days),
                test_time: draft.test_time,
                venue: draft.venue.trim() || null,
                max_per_saturday: draft.max_per_saturday.trim() ? Number(draft.max_per_saturday) : null,
                instructions_text: draft.instructions_text.trim() || null,
            });
            setDraft(toDraft(saved));
            onSaved(saved);
            toast.success(`Saved the test-day rules for ${saved.campus_name}`);
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save the rules"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Block
            icon={Building2}
            title={rule.campus_name}
            aside={rule.is_default ? <Tag title="Nothing saved for this campus yet">Defaults</Tag> : undefined}
        >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Gap after the visit (days)" hint="The test is the first Saturday after this." htmlFor={id("gap")}>
                    <input id={id("gap")} inputMode="numeric" value={draft.min_gap_days} disabled={ro} title={roTitle} onChange={(e) => setDraft({ ...draft, min_gap_days: e.target.value })} className={cx(inputCls, "tabular-nums")} />
                </Field>
                <Field label="Test time" htmlFor={id("time")}>
                    <input id={id("time")} type="time" value={draft.test_time} disabled={ro} title={roTitle} onChange={(e) => setDraft({ ...draft, test_time: e.target.value })} className={cx(inputCls, "tabular-nums")} />
                </Field>
                <Field label="Cap per Saturday (children)" hint="Blank: no cap." htmlFor={id("cap")}>
                    <input id={id("cap")} inputMode="numeric" value={draft.max_per_saturday} disabled={ro} title={roTitle} onChange={(e) => setDraft({ ...draft, max_per_saturday: e.target.value })} placeholder="No cap" className={cx(inputCls, "tabular-nums")} />
                </Field>
                <div className="sm:col-span-3">
                    <Field label="Venue" hint={`Blank: the campus address${rule.address ? ` (${rule.address})` : ", which is not set in Campuses"}.`} htmlFor={id("venue")}>
                        <input id={id("venue")} value={draft.venue} maxLength={500} disabled={ro} title={roTitle} onChange={(e) => setDraft({ ...draft, venue: e.target.value })} placeholder={rule.address ?? "Campus address"} className={inputCls} />
                    </Field>
                </div>
                <div className="sm:col-span-3">
                    <Field label="Instructions on the test slip" htmlFor={id("instructions")}>
                        <textarea
                            id={id("instructions")}
                            value={draft.instructions_text}
                            maxLength={5000}
                            rows={3}
                            disabled={ro}
                            title={roTitle}
                            onChange={(e) => setDraft({ ...draft, instructions_text: e.target.value })}
                            placeholder="e.g. Arrive 15 minutes early with a pencil, eraser and this slip."
                            className={cx(inputBox, "block w-full resize-y px-3 py-2 leading-5")}
                        />
                    </Field>
                </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[12px] text-ink-3">{rule.updated_by ? `Last saved by ${rule.updated_by}` : "Saving keeps these as the campus's own rules."}</p>
                {canEdit && (
                    <div className="flex gap-2">
                        {dirty && (
                            <Button variant="ghost" onClick={() => setDraft(toDraft(rule))} disabled={saving}>
                                Discard
                            </Button>
                        )}
                        <Button onClick={() => void save()} disabled={saving || (!dirty && !rule.is_default)} title={!dirty && !rule.is_default ? "Nothing changed yet" : undefined}>
                            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Save rules
                        </Button>
                    </div>
                )}
            </div>
        </Block>
    );
}

export function CampusRules({ rules, canEdit, onSaved }: { rules: CampusRule[]; canEdit: boolean; onSaved: (r: CampusRule) => void }) {
    if (rules.length === 0) {
        return <p className="rounded-xl border border-line px-4 py-6 text-[13px] text-ink-3">No campus in your scope.</p>;
    }
    return (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {rules.map((r) => (
                <CampusRuleBlock key={r.campus_id} rule={r} canEdit={canEdit} onSaved={onSaved} />
            ))}
        </div>
    );
}
