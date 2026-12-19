"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Drawer, Field, IconButton, Modal, Segmented, StatusPill, Tabs, cx, inputBox, inputCls } from "@/components/ui";
import {
    admissionErrMsg,
    admissionTestsService,
    type ClassSetup,
    type ResultMode,
    type Setup,
    type SubjectHit,
} from "@/lib/admission-tests.service";
import { SubjectSearch } from "./subject-search";

type SubjectDraft = { subject_id: number; name: string; code: string | null; max_marks: string; syllabus_text: string };
type Draft = {
    result_mode: ResultMode;
    pass_mark: string;
    disciplines: string[];
    subjects: SubjectDraft[];
    /** A discipline's own subjects; absent: it uses the class's. */
    own: Record<string, SubjectDraft[]>;
};

const CLASS_TAB = "__class__";

const toSubjects = (s: Setup | null | undefined): SubjectDraft[] =>
    (s?.subjects ?? []).map((x) => ({
        subject_id: x.subject_id,
        name: x.name,
        code: x.code,
        max_marks: String(x.max_marks),
        syllabus_text: x.syllabus_text ?? "",
    }));

function toDraft(c: ClassSetup): Draft {
    return {
        result_mode: c.setup?.result_mode ?? "MARKS",
        pass_mark: c.setup?.pass_mark != null ? String(c.setup.pass_mark) : "",
        disciplines: c.setup?.disciplines ?? [],
        subjects: toSubjects(c.setup),
        own: Object.fromEntries(c.discipline_setups.map((d) => [d.discipline as string, toSubjects(d)])),
    };
}

const marksOk = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) > 0;

/** What is wrong with a list of subjects, or null. */
function subjectsProblem(list: SubjectDraft[], where: string): string | null {
    const bad = list.find((s) => !marksOk(s.max_marks));
    if (bad) return `${where}: max marks for ${bad.name} must be a number above 0.`;
    return null;
}

const toBody = (list: SubjectDraft[]) =>
    list.map((s, i) => ({ subject_id: s.subject_id, max_marks: Number(s.max_marks), syllabus_text: s.syllabus_text.trim() || null, sort: i }));

/**
 * One class's admission test: result mode, pass mark, disciplines, and the
 * subjects with max marks and a typed syllabus. A discipline can have its own
 * subjects; otherwise it sits the class's.
 */
export function ClassSetupDrawer({ classId, canEdit, onClose, onSaved }: { classId: number; canEdit: boolean; onClose: () => void; onSaved: () => void }) {
    const [loaded, setLoaded] = useState<ClassSetup | null>(null);
    const [failed, setFailed] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [tab, setTab] = useState<string>(CLASS_TAB);
    const [newDiscipline, setNewDiscipline] = useState("");
    const [saving, setSaving] = useState(false);
    const [confirmRemove, setConfirmRemove] = useState(false);

    const load = useCallback(async () => {
        try {
            const c = await admissionTestsService.getClass(classId);
            setLoaded(c);
            setDraft(toDraft(c));
            setFailed(false);
        } catch (err) {
            setFailed(true);
            toast.error(admissionErrMsg(err, "Couldn't load this class's test"));
        }
    }, [classId]);

    useEffect(() => {
        void load();
    }, [load]);

    const dirty = useMemo(() => !!loaded && !!draft && JSON.stringify(toDraft(loaded)) !== JSON.stringify(draft), [loaded, draft]);
    const ro = !canEdit;
    const roTitle = ro ? "Needs “Edit test settings”" : undefined;

    const close = () => {
        if (dirty && !confirm("Discard the changes to this class's test?")) return;
        onClose();
    };

    if (!draft || !loaded) {
        return (
            <Drawer title="Admission test" onClose={onClose} closeOnBackdrop={false}>
                {failed ? (
                    <div className="space-y-3">
                        <p className="text-[13px] text-ink-2">Couldn&apos;t load this class&apos;s test.</p>
                        <Button onClick={() => void load()}>Try again</Button>
                    </div>
                ) : (
                    <div className="space-y-3" aria-label="Loading">
                        {[0, 1, 2].map((i) => (
                            <div key={i} className="h-16 rounded-xl bg-sunken" />
                        ))}
                    </div>
                )}
            </Drawer>
        );
    }

    // The tab still being shown may name a discipline just removed from the list.
    const activeTab = tab !== CLASS_TAB && !draft.disciplines.includes(tab) ? CLASS_TAB : tab;
    const editingOwn = activeTab !== CLASS_TAB ? draft.own[activeTab] : undefined;
    const list: SubjectDraft[] | undefined = activeTab === CLASS_TAB ? draft.subjects : editingOwn;

    const setList = (next: SubjectDraft[]) =>
        setDraft((d) => (!d ? d : activeTab === CLASS_TAB ? { ...d, subjects: next } : { ...d, own: { ...d.own, [activeTab]: next } }));

    const addSubject = (s: SubjectHit) => {
        if (!list) return;
        setList([...list, { subject_id: s.id, name: s.name, code: s.code, max_marks: "100", syllabus_text: "" }]);
    };
    const move = (i: number, by: -1 | 1) => {
        if (!list) return;
        const j = i + by;
        if (j < 0 || j >= list.length) return;
        const next = [...list];
        [next[i], next[j]] = [next[j], next[i]];
        setList(next);
    };
    const patchSubject = (i: number, patch: Partial<SubjectDraft>) => list && setList(list.map((s, k) => (k === i ? { ...s, ...patch } : s)));

    const addDiscipline = () => {
        const name = newDiscipline.trim().replace(/\s+/g, " ");
        if (!name) return;
        if (draft.disciplines.some((d) => d.toLowerCase() === name.toLowerCase())) {
            toast.error(`${name} is already a discipline of this class.`);
            return;
        }
        setDraft({ ...draft, disciplines: [...draft.disciplines, name] });
        setNewDiscipline("");
    };
    const removeDiscipline = (name: string) => {
        const own = { ...draft.own };
        delete own[name];
        setDraft({ ...draft, disciplines: draft.disciplines.filter((d) => d !== name), own });
    };

    const save = async () => {
        const problems = [
            draft.subjects.length === 0 ? "Add at least one subject to the class's test." : null,
            subjectsProblem(draft.subjects, loaded.class_code),
            ...draft.disciplines.filter((d) => draft.own[d]).map((d) => (draft.own[d].length === 0 ? `${d}: add a subject, or let it use the class's subjects.` : subjectsProblem(draft.own[d], d))),
            draft.result_mode === "MARKS" && draft.pass_mark.trim() && !(/^\d+(\.\d{1,2})?$/.test(draft.pass_mark.trim()) && Number(draft.pass_mark) <= 100)
                ? "The pass mark is a percent from 0 to 100, or blank for none."
                : null,
        ].filter(Boolean) as string[];
        if (problems.length) {
            toast.error(problems[0]);
            return;
        }
        const passMark = draft.result_mode === "MARKS" && draft.pass_mark.trim() ? Number(draft.pass_mark) : null;
        setSaving(true);
        try {
            let after = await admissionTestsService.saveSetup(classId, {
                discipline: null,
                result_mode: draft.result_mode,
                pass_mark: passMark,
                disciplines: draft.disciplines,
                subjects: toBody(draft.subjects),
            });
            // Disciplines with their own subjects: sent every time, so their result mode and pass mark follow the class's.
            for (const d of draft.disciplines) {
                if (draft.own[d]) {
                    after = await admissionTestsService.saveSetup(classId, { discipline: d, result_mode: draft.result_mode, pass_mark: passMark, subjects: toBody(draft.own[d]) });
                } else if (after.discipline_setups.some((s) => s.discipline === d)) {
                    after = await admissionTestsService.removeSetup(classId, d);
                }
            }
            setLoaded(after);
            setDraft(toDraft(after));
            toast.success(`Saved ${after.class_code}'s admission test`);
            onSaved();
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save the test"));
            // Part may have saved: show what the server holds now.
            void load();
            onSaved();
        } finally {
            setSaving(false);
        }
    };

    const removeAll = async () => {
        setSaving(true);
        try {
            const after = await admissionTestsService.removeSetup(classId);
            setLoaded(after);
            setDraft(toDraft(after));
            setConfirmRemove(false);
            toast.success(`Removed ${after.class_code}'s admission test`);
            onSaved();
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't remove the test"));
        } finally {
            setSaving(false);
        }
    };

    const total = (list ?? []).reduce((t, s) => t + (marksOk(s.max_marks) ? Number(s.max_marks) : 0), 0);
    const taken = new Set((list ?? []).map((s) => s.subject_id));
    const tabs = [
        { id: CLASS_TAB, label: "Class", count: draft.subjects.length },
        ...draft.disciplines.map((d) => ({ id: d, label: d, count: draft.own[d]?.length })),
    ];

    return (
        <Drawer
            title={`${loaded.class_code} admission test`}
            subtitle={[loaded.segment?.name, loaded.is_set_up ? "Set up" : "Not set up yet"].filter(Boolean).join(" · ")}
            onClose={close}
            width={640}
            closeOnBackdrop={false}
            footer={
                <>
                    {canEdit && loaded.setup && (
                        <Button variant="ghost" className="mr-auto" onClick={() => setConfirmRemove(true)} disabled={saving}>
                            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove this test
                        </Button>
                    )}
                    <Button onClick={close}>{dirty ? "Cancel" : "Close"}</Button>
                    {canEdit && (
                        <Button variant="primary" onClick={() => void save()} disabled={saving || !dirty} title={!dirty ? "Nothing changed yet" : undefined}>
                            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Save test
                        </Button>
                    )}
                </>
            }
        >
            <div className="space-y-6">
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <p className="mb-1.5 text-[12px] font-medium text-ink-2">Result</p>
                        <Segmented
                            label="Result mode"
                            value={draft.result_mode}
                            disabled={ro}
                            onChange={(v) => setDraft({ ...draft, result_mode: v })}
                            options={[
                                { value: "MARKS", label: "Marks" },
                                { value: "PASS_FAIL", label: "Pass or fail only" },
                            ]}
                        />
                    </div>
                    {draft.result_mode === "MARKS" ? (
                        <Field label="Pass mark (% of total)" hint="Blank: no suggestion. A person always decides." htmlFor="at-pass-mark">
                            <input
                                id="at-pass-mark"
                                inputMode="decimal"
                                value={draft.pass_mark}
                                disabled={ro}
                                title={roTitle}
                                onChange={(e) => setDraft({ ...draft, pass_mark: e.target.value })}
                                placeholder="e.g. 50"
                                className={inputCls}
                            />
                        </Field>
                    ) : (
                        <p className="self-end text-[12px] text-ink-3">No marks are entered; staff click Pass or Fail.</p>
                    )}
                </section>

                <section>
                    <p className="mb-1.5 text-[12px] font-medium text-ink-2">Disciplines</p>
                    <div className="flex flex-wrap items-center gap-2">
                        {draft.disciplines.length === 0 && <span className="text-[13px] text-ink-3">None. Every child sits the class&apos;s subjects.</span>}
                        {draft.disciplines.map((d) => (
                            <span key={d} className="inline-flex h-7 items-center gap-1 rounded-full bg-fill pl-3 pr-1 text-[12px] font-medium text-ink">
                                {d}
                                {canEdit && (
                                    <button
                                        type="button"
                                        onClick={() => removeDiscipline(d)}
                                        aria-label={`Remove ${d}`}
                                        title={draft.own[d] ? `Remove ${d} and its own subjects` : `Remove ${d}`}
                                        className="flex h-5 w-5 items-center justify-center rounded-full text-ink-3 hover:bg-fill-2 hover:text-ink"
                                    >
                                        <X className="h-3 w-3" aria-hidden />
                                    </button>
                                )}
                            </span>
                        ))}
                    </div>
                    {canEdit && (
                        <div className="mt-3 flex items-end gap-2">
                            <div className="w-full sm:w-64">
                                <Field label="New discipline" htmlFor="at-new-discipline">
                                    <input
                                        id="at-new-discipline"
                                        value={newDiscipline}
                                        maxLength={50}
                                        onChange={(e) => setNewDiscipline(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                addDiscipline();
                                            }
                                        }}
                                        placeholder="e.g. Pre-Engineering"
                                        className={inputCls}
                                    />
                                </Field>
                            </div>
                            <Button onClick={addDiscipline} disabled={!newDiscipline.trim()} title={!newDiscipline.trim() ? "Type a discipline first" : undefined}>
                                <Plus className="h-3.5 w-3.5" aria-hidden /> Add
                            </Button>
                        </div>
                    )}
                </section>

                <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15px] font-semibold text-ink">Subjects and syllabus</h3>
                        {list && list.length > 0 && <span className="text-[13px] tabular-nums text-ink-2">Total {total} marks</span>}
                    </div>
                    {draft.disciplines.length > 0 && <Tabs tabs={tabs} value={activeTab} onChange={setTab} />}

                    {activeTab !== CLASS_TAB && !editingOwn ? (
                        <div className="rounded-xl border border-line px-4 py-4">
                            <p className="text-[13px] text-ink-2">{activeTab} sits the class&apos;s subjects and syllabus.</p>
                            {canEdit && (
                                <Button
                                    className="mt-3"
                                    onClick={() => setDraft({ ...draft, own: { ...draft.own, [activeTab]: draft.subjects.map((s) => ({ ...s })) } })}
                                >
                                    Give {activeTab} its own subjects
                                </Button>
                            )}
                        </div>
                    ) : (
                        <>
                            {activeTab !== CLASS_TAB && (
                                <StatusPill
                                    onClose={
                                        canEdit
                                            ? () => {
                                                  const own = { ...draft.own };
                                                  delete own[activeTab];
                                                  setDraft({ ...draft, own });
                                              }
                                            : undefined
                                    }
                                    title={canEdit ? `Use the class's subjects for ${activeTab} instead` : undefined}
                                >
                                    {activeTab} has its own subjects
                                </StatusPill>
                            )}
                            {list && list.length === 0 && (
                                <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-3">
                                    No subjects yet. {canEdit ? "Search the catalogue below to add one." : ""}
                                </p>
                            )}
                            {list && list.length > 0 && (
                                <ol className="divide-y divide-line rounded-xl border border-line">
                                    {list.map((s, i) => (
                                        <li key={s.subject_id} className="space-y-3 px-4 py-3.5">
                                            <div className="flex flex-wrap items-end gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-[14px] font-medium text-ink">{s.name}</p>
                                                    {s.code && <p className="text-[12px] text-ink-3">{s.code}</p>}
                                                </div>
                                                <div className="w-28">
                                                    <Field label="Max marks" htmlFor={`at-max-${activeTab}-${s.subject_id}`}>
                                                        <input
                                                            id={`at-max-${activeTab}-${s.subject_id}`}
                                                            inputMode="decimal"
                                                            value={s.max_marks}
                                                            disabled={ro}
                                                            title={roTitle}
                                                            onChange={(e) => patchSubject(i, { max_marks: e.target.value })}
                                                            className={cx(inputBox, "h-9 w-full px-3 text-right tabular-nums", !marksOk(s.max_marks) && "border-bad")}
                                                        />
                                                    </Field>
                                                </div>
                                                {canEdit && (
                                                    <div className="flex items-center gap-1 pb-0.5">
                                                        <IconButton icon={ArrowUp} label={`Move ${s.name} up`} onClick={() => move(i, -1)} disabled={i === 0} />
                                                        <IconButton icon={ArrowDown} label={`Move ${s.name} down`} onClick={() => move(i, 1)} disabled={i === list.length - 1} />
                                                        <IconButton icon={Trash2} label={`Remove ${s.name}`} onClick={() => setList(list.filter((_, k) => k !== i))} />
                                                    </div>
                                                )}
                                            </div>
                                            <Field label={`Syllabus for ${s.name}`} htmlFor={`at-syl-${activeTab}-${s.subject_id}`} hint={s.syllabus_text.trim() ? undefined : "Not typed yet. It prints on the test slip."}>
                                                <textarea
                                                    id={`at-syl-${activeTab}-${s.subject_id}`}
                                                    value={s.syllabus_text}
                                                    disabled={ro}
                                                    title={roTitle}
                                                    rows={3}
                                                    onChange={(e) => patchSubject(i, { syllabus_text: e.target.value })}
                                                    placeholder="Chapters, topics and skills the child is tested on"
                                                    className={cx(inputBox, "block w-full resize-y px-3 py-2 leading-5")}
                                                />
                                            </Field>
                                        </li>
                                    ))}
                                </ol>
                            )}
                            {canEdit && list && <SubjectSearch taken={taken} onPick={addSubject} />}
                        </>
                    )}
                </section>
            </div>

            {confirmRemove && (
                <Modal
                    title={`Remove ${loaded.class_code}'s admission test?`}
                    onClose={() => setConfirmRemove(false)}
                    footer={
                        <>
                            <Button onClick={() => setConfirmRemove(false)}>Keep it</Button>
                            <Button variant="danger" onClick={() => void removeAll()} disabled={saving}>
                                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Remove test
                            </Button>
                        </>
                    }
                >
                    <p className="text-[13px] text-ink-2">
                        Its subjects, syllabus and disciplines are deleted, and {loaded.class_code} shows as not set up. Tests already booked keep the setup they were booked with.
                    </p>
                </Modal>
            )}
        </Drawer>
    );
}
