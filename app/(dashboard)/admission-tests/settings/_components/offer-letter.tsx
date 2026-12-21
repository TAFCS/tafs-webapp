"use client";

import { useEffect, useState } from "react";
import { FileCheck2, FileText, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Block, Button, EmptyState, Field, Switch, cx, inputBox, inputCls } from "@/components/ui";
import { admissionErrMsg, admissionTestsService, openPdf, type OfferLetterSettings as Settings, type OfferLetterSettingsView } from "@/lib/admission-tests.service";

type Draft = Omit<Settings, "validity_days"> & { validity_days: string };

const toDraft = (s: Settings): Draft => ({ ...s, validity_days: String(s.validity_days) });
const fromDraft = (d: Draft): Settings => ({ ...d, validity_days: Number(d.validity_days) });
const same = (a: Draft, b: Draft) => (Object.keys(a) as (keyof Draft)[]).every((k) => a[k] === b[k]);

const textArea = cx(inputBox, "block w-full resize-y px-3 py-2 leading-5");

/**
 * TAFSD-752: the offer letter's wording, signatory and validity. A sample
 * opens from what is typed, saved or not, so the school can check it first.
 */
export function OfferLetterSettings({ canEdit }: { canEdit: boolean }) {
    const [view, setView] = useState<OfferLetterSettingsView | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [opening, setOpening] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!canEdit) return;
        let live = true;
        admissionTestsService
            .offerSettings()
            .then((v) => {
                if (!live) return;
                setView(v);
                setDraft(toDraft(v.settings));
                setFailed(false);
            })
            .catch((err) => {
                if (!live) return;
                setFailed(true);
                toast.error(admissionErrMsg(err, "Couldn't load the offer letter settings"));
            });
        return () => {
            live = false;
        };
    }, [canEdit, reload]);

    if (!canEdit) {
        return (
            <EmptyState icon={FileCheck2} title="The offer letter's wording needs “Edit test settings”.">
                Ask an administrator to grant it in People &amp; Access.
            </EmptyState>
        );
    }
    if (failed && !view) {
        return (
            <Block title="Offer letter">
                <p className="text-[13px] text-ink-2">Couldn&apos;t load the offer letter settings.</p>
                <Button className="mt-3" onClick={() => setReload((r) => r + 1)}>
                    Try again
                </Button>
            </Block>
        );
    }
    if (!view || !draft) return <div className="h-96 rounded-xl bg-sunken" aria-label="Loading" />;

    const saved = toDraft(view.settings);
    const dirty = !same(draft, saved);
    const isDefault = same(draft, toDraft(view.defaults));
    const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });

    const save = async () => {
        setSaving(true);
        try {
            const v = await admissionTestsService.saveOfferSettings(fromDraft(draft));
            setView(v);
            setDraft(toDraft(v.settings));
            toast.success("Saved the offer letter. The next letter printed uses it.");
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save the offer letter"));
        } finally {
            setSaving(false);
        }
    };

    const sample = async () => {
        setOpening(true);
        try {
            await openPdf(() => admissionTestsService.offerSample(fromDraft(draft)), "offer-letter-sample.pdf");
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't open the sample"));
        } finally {
            setOpening(false);
        }
    };

    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <Block icon={FileText} title="What the letter says">
                <div className="space-y-4">
                    <Field label="Opening paragraph" hint="After “Dear …,”." htmlFor="offer-body">
                        <textarea id="offer-body" rows={4} maxLength={1500} value={draft.body_text} onChange={(e) => set("body_text", e.target.value)} className={textArea} />
                    </Field>
                    <Field label="Next steps" hint="One step per line; each is numbered on the letter." htmlFor="offer-steps">
                        <textarea id="offer-steps" rows={4} maxLength={1500} value={draft.next_steps_text} onChange={(e) => set("next_steps_text", e.target.value)} className={textArea} />
                    </Field>
                    <Field label="Closing paragraph" hint="Printed under the deadline." htmlFor="offer-closing">
                        <textarea id="offer-closing" rows={3} maxLength={1500} value={draft.closing_text} onChange={(e) => set("closing_text", e.target.value)} className={textArea} />
                    </Field>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <Field label="Valid for (days)" hint="Counted from the first print." htmlFor="offer-days">
                            <input id="offer-days" inputMode="numeric" value={draft.validity_days} onChange={(e) => set("validity_days", e.target.value)} className={cx(inputCls, "tabular-nums")} />
                        </Field>
                        <Field label="Signatory name" hint="Blank: the line is signed by hand." htmlFor="offer-sign-name">
                            <input id="offer-sign-name" maxLength={100} value={draft.signatory_name} onChange={(e) => set("signatory_name", e.target.value)} className={inputCls} />
                        </Field>
                        <Field label="Signatory title" htmlFor="offer-sign-title">
                            <input id="offer-sign-title" maxLength={100} value={draft.signatory_title} onChange={(e) => set("signatory_title", e.target.value)} className={inputCls} />
                        </Field>
                    </div>
                    <div className="flex items-center gap-3">
                        <Switch checked={draft.show_marks} onChange={(v) => set("show_marks", v)} label="Show the marks on the letter" />
                        <span className="text-[13px] text-ink">Show the marks on the letter</span>
                        <span className="text-[12px] text-ink-3">Off: the letter says Passed, without marks.</span>
                    </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[12px] text-ink-3">{view.updated_by ? `Last saved by ${view.updated_by}` : "Not saved yet: letters use this default wording."}</p>
                    <div className="flex flex-wrap gap-2">
                        {!isDefault && (
                            <Button variant="ghost" onClick={() => setDraft(toDraft(view.defaults))} disabled={saving}>
                                Use the default wording
                            </Button>
                        )}
                        {dirty && (
                            <Button variant="ghost" onClick={() => setDraft(saved)} disabled={saving}>
                                Discard
                            </Button>
                        )}
                        <Button onClick={() => void sample()} disabled={opening}>
                            {opening ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <FileCheck2 className="h-3.5 w-3.5" aria-hidden />}
                            Open a sample
                        </Button>
                        <Button variant="primary" onClick={() => void save()} disabled={saving || !dirty} title={dirty ? undefined : "Nothing changed yet"}>
                            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Save offer letter
                        </Button>
                    </div>
                </div>
            </Block>

            <Block title="Placeholders">
                <p className="text-[12px] text-ink-2">Type these into the wording; each letter fills them in.</p>
                <dl className="mt-3 divide-y divide-line">
                    {Object.entries(view.placeholders).map(([k, label]) => (
                        <div key={k} className="py-2">
                            <dt className="font-mono text-[12px] text-ink">{`{${k}}`}</dt>
                            <dd className="text-[12px] text-ink-3">{label}</dd>
                        </div>
                    ))}
                </dl>
            </Block>
        </div>
    );
}
