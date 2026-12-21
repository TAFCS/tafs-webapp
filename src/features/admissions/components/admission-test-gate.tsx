"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button, Field, Modal, cx, inputBox, inputCls } from "@/components/ui";
import { useDebounce } from "@/hooks/use-debounce";
import { admissionErrMsg, admissionTestsService, shortDate, TEST_SKIP_REASONS, type PassedChild, type TestSkipCode } from "@/lib/admission-tests.service";

export type GateChoice = { kind: "link"; child: PassedChild } | { kind: "skip"; code: TestSkipCode; note: string };

/**
 * TAFSD-753: a new child (or a Quick Admission being completed) with no passed
 * admission test linked. Staff link the test the child passed, or say why there
 * is none. Never blocks registration: every reason is accepted.
 */
export function AdmissionTestGate({
    classId,
    classLabel,
    childName,
    onClose,
    onChoose,
}: {
    /** The class this form registers into, to flag a test offered for another. */
    classId: number | null;
    classLabel: string;
    childName: string;
    onClose: () => void;
    onChoose: (choice: GateChoice) => void;
}) {
    const [q, setQ] = useState(childName.trim());
    const term = useDebounce(q.trim(), 300);
    const [found, setFound] = useState<{ term: string; rows: PassedChild[] } | null>(null);
    const [failedFor, setFailedFor] = useState<{ term: string; message: string } | null>(null);
    const [code, setCode] = useState<TestSkipCode | null>(null);
    const [note, setNote] = useState("");

    useEffect(() => {
        if (!term) return;
        let live = true;
        admissionTestsService
            .searchPassedChildren(term)
            .then((rows) => live && setFound({ term, rows }))
            .catch((err) => live && setFailedFor({ term, message: admissionErrMsg(err, "Couldn't search the admission tests") }));
        return () => {
            live = false;
        };
    }, [term]);

    const rows = found?.term === term ? found.rows : null;
    const failed = failedFor?.term === term ? failedFor.message : null;
    const searching = !!term && !rows && !failed;
    const typing = q.trim() !== term;
    const canSkip = !!code && (code !== "OTHER" || note.trim().length > 0);

    return (
        <Modal
            icon={ClipboardCheck}
            title="No passed admission test on file"
            subtitle={`Link the test ${childName.trim() || "this child"} passed, or say why there is none. Either way the registration goes ahead.`}
            onClose={onClose}
            closeOnBackdrop={false}
            width={600}
            footer={
                <>
                    <Button onClick={onClose}>Back to the form</Button>
                    <Button variant="primary" disabled={!canSkip} title={canSkip ? undefined : "Pick a reason, or link a test above"} onClick={() => code && onChoose({ kind: "skip", code, note: note.trim() })}>
                        Register without a test
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                <section>
                    <h3 className="text-[13px] font-semibold text-ink">Link the passed test</h3>
                    <Field label="Search passed children" hint="AT number, child's or parent's name, or phone." htmlFor="gate-search">
                        <input id="gate-search" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} autoFocus />
                    </Field>
                    <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line" aria-live="polite">
                        {!term ? (
                            <p className="px-3 py-3 text-[12px] text-ink-3">Type to search children who passed and are not registered yet.</p>
                        ) : failed ? (
                            <p className="px-3 py-3 text-[12px] text-bad">{failed}</p>
                        ) : searching || typing ? (
                            <p className="px-3 py-3 text-[12px] text-ink-3">Searching…</p>
                        ) : rows && rows.length === 0 ? (
                            <p className="px-3 py-3 text-[12px] text-ink-3">No passed child matches “{term}”.</p>
                        ) : (
                            <ul className="divide-y divide-line">
                                {rows?.map((r) => {
                                    const otherClass = classId != null && r.offered_class_id != null && r.offered_class_id !== classId;
                                    return (
                                        <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                            <div className="min-w-0">
                                                <div className="truncate text-[13px] font-medium text-ink">{r.full_name}</div>
                                                <div className="text-[12px] text-ink-3">
                                                    {r.app_no} · offered {r.offered_class ?? "—"} · {r.campus}
                                                    {r.test_date ? ` · ${shortDate(r.test_date)}` : ""}
                                                    {r.parent_name ? ` · ${r.parent_name}` : ""}
                                                </div>
                                                {otherClass && (
                                                    <div className="text-[12px] text-warn">
                                                        Offered {r.offered_class}; this form is for {classLabel}. Change the class on the form first.
                                                    </div>
                                                )}
                                            </div>
                                            <Button size="sm" disabled={otherClass} onClick={() => onChoose({ kind: "link", child: r })}>
                                                Link
                                            </Button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </section>

                <section>
                    <h3 className="text-[13px] font-semibold text-ink">Or: why there is no test</h3>
                    <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Reason">
                        {TEST_SKIP_REASONS.map((r) => (
                            <button
                                key={r.code}
                                type="button"
                                role="radio"
                                aria-checked={code === r.code}
                                onClick={() => setCode(r.code)}
                                className={cx(
                                    "h-8 rounded-full border px-3 text-[13px] transition-colors",
                                    code === r.code ? "border-brand bg-brand-tint text-brand" : "border-line text-ink-2 hover:bg-fill",
                                )}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                    {code === "OTHER" && (
                        <div className="mt-3">
                            <Field label="Why" htmlFor="gate-note">
                                <textarea id="gate-note" rows={2} maxLength={250} value={note} onChange={(e) => setNote(e.target.value)} className={cx(inputBox, "block w-full resize-y px-3 py-2 leading-5")} />
                            </Field>
                        </div>
                    )}
                </section>
            </div>
        </Modal>
    );
}
