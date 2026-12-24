"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Field, Modal, Panel, Select, Tag, cx, inputBox, inputCls, num, td, th, thNum } from "@/components/ui";
import { admissionErrMsg, admissionTestsService, shortDate, type Application, type RosterRow } from "@/lib/admission-tests.service";
import { ApplicationStatusWord } from "../../_components/application-status";

type ClassOption = { id: number; code: string };

/** The roster row as the server now has it, after a change made from the screen. */
const merge = (row: RosterRow, a: Application): RosterRow => ({
    ...row,
    status: a.status,
    subjects: a.marks,
    score: a.score,
    offered_class: a.offered_class ? { id: a.offered_class.id, code: a.offered_class.code } : null,
    result_note: a.result_note,
});

/** Enter moves to the next marks box on the page: along the row, then down. */
function nextCell(from: HTMLInputElement) {
    const cells = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-marks-cell]:not(:disabled)"));
    const i = cells.indexOf(from);
    cells[i + 1]?.focus();
    cells[i + 1]?.select();
}

/** The record without one key. */
function without<T>(rec: Record<number, T>, key: number): Record<number, T> {
    const next = { ...rec };
    delete next[key];
    return next;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

/** One class (and discipline) on the day: its subjects are the columns. */
export function RosterGroup({
    title,
    rows,
    classes,
    canOverride,
    onRow,
    onGone,
}: {
    title: string;
    rows: RosterRow[];
    classes: ClassOption[];
    canOverride: boolean;
    onRow: (r: RosterRow) => void;
    onGone: (id: number) => void;
}) {
    // Every row in a group shares the class's test; a booking made before the setup changed may differ, so take the widest list.
    const subjects = rows.reduce((best, r) => (r.subjects.length > best.length ? r.subjects : best), rows[0].subjects);
    const marksMode = rows.some((r) => r.result_mode === "MARKS");
    const passMark = rows[0].pass_mark;
    return (
        <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-4 py-3">
                <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
                <span className="text-[12px] text-ink-3">
                    {rows.length} {rows.length === 1 ? "child" : "children"}
                    {marksMode ? (passMark != null ? ` · pass mark ${passMark}%` : " · no pass mark set") : " · pass or fail only"}
                </span>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse [&>tbody>tr:last-child>td]:border-b-0">
                    <thead>
                        <tr>
                            <th className={th}>Child</th>
                            {marksMode &&
                                subjects.map((s) => (
                                    <th key={s.subject_id} className={thNum}>
                                        {s.name}
                                        <span className="ml-1 font-normal text-ink-3">/{fmt(s.max_marks)}</span>
                                    </th>
                                ))}
                            {marksMode && <th className={thNum}>Total</th>}
                            <th className={th}>Result</th>
                            <th className={th}>
                                <span className="sr-only">Actions</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <RowView key={r.id} row={r} columns={subjects} marksMode={marksMode} classes={classes} canOverride={canOverride} onRow={onRow} onGone={onGone} />
                        ))}
                    </tbody>
                </table>
            </div>
        </Panel>
    );
}

function RowView({
    row,
    columns,
    marksMode,
    classes,
    canOverride,
    onRow,
    onGone,
}: {
    row: RosterRow;
    columns: RosterRow["subjects"];
    marksMode: boolean;
    classes: ClassOption[];
    canOverride: boolean;
    onRow: (r: RosterRow) => void;
    onGone: (id: number) => void;
}) {
    /** What is typed and not saved yet, per subject. */
    const [draft, setDraft] = useState<Record<number, string>>({});
    const [bad, setBad] = useState<Record<number, boolean>>({});
    const [busy, setBusy] = useState(false);
    const [offered, setOffered] = useState<number | null>(null);
    const [note, setNote] = useState("");
    /** Set once a locked row is opened for a change: the reason goes with every change. */
    const [overrideReason, setOverrideReason] = useState<string | null>(null);
    const [asking, setAsking] = useState<null | "unlock" | "PASSED" | "FAILED" | "absent" | "rebook">(null);

    const locked = (row.status === "PASSED" || row.status === "FAILED") && overrideReason == null;
    const editable = (row.status === "BOOKED" || row.status === "PASSED" || row.status === "FAILED") && !locked;
    const offeredId = offered ?? row.offered_class?.id ?? row.class.id;
    const offeredOther = offeredId !== row.class.id;
    const reason = overrideReason ?? undefined;
    const typedCount = row.subjects.filter((s) => s.marks != null).length;

    const run = async (fn: () => Promise<Application>, done?: (a: Application) => void) => {
        setBusy(true);
        try {
            const a = await fn();
            onRow(merge(row, a));
            done?.(a);
            return a;
        } catch (err) {
            toast.error(admissionErrMsg(err, "Couldn't save"));
            return null;
        } finally {
            setBusy(false);
        }
    };

    const saveMark = async (subjectId: number) => {
        const raw = draft[subjectId];
        if (raw === undefined) return;
        const current = row.subjects.find((s) => s.subject_id === subjectId);
        const value = raw.trim() === "" ? null : Number(raw);
        if (value !== null && (!Number.isFinite(value) || value < 0 || (current && value > current.max_marks))) {
            setBad((b) => ({ ...b, [subjectId]: true }));
            toast.error(`${current?.name ?? "Marks"}: 0 to ${current?.max_marks ?? ""}`);
            return;
        }
        if (value === (current?.marks ?? null)) {
            setDraft((d) => without(d, subjectId));
            return;
        }
        const ok = await run(() => admissionTestsService.saveMarks(row.id, [{ subject_id: subjectId, marks: value }], reason));
        if (ok) {
            setDraft((d) => without(d, subjectId));
            setBad((d) => without(d, subjectId));
        } else setBad((b) => ({ ...b, [subjectId]: true }));
    };

    /** Pass and Fail ask first: one click must not record a result. */
    const ask = (result: "PASSED" | "FAILED") => {
        const missing = row.result_mode === "MARKS" ? (row.score?.missing ?? []) : [];
        if (missing.length) {
            toast.error(`Enter every mark first. Missing: ${missing.join(", ")}`);
            return;
        }
        if (result === "PASSED" && offeredOther && !note.trim()) {
            toast.error(`Say why ${classes.find((c) => c.id === offeredId)?.code ?? "another class"} is offered`);
            return;
        }
        setAsking(result);
    };

    const decide = (result: "PASSED" | "FAILED") =>
        void run(
            () =>
                admissionTestsService.recordResult(row.id, {
                    result,
                    offered_class_id: result === "PASSED" ? offeredId : null,
                    note: result === "PASSED" && offeredOther ? note.trim() : null,
                    reason,
                }),
            () => {
                setAsking(null);
                setOverrideReason(null);
                setOffered(null);
                setNote("");
            },
        );

    const suggestion = row.score?.suggestion;
    return (
        <tr className={cx("align-top", row.status === "CLOSED" || row.status === "REGISTERED" ? "opacity-60" : "")}>
            <td className={cx(td, "h-auto min-w-[190px] py-2.5")}>
                <div className="font-medium text-ink">{row.full_name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
                    <span className="whitespace-nowrap tabular-nums">{row.app_no}</span>
                    {row.is_retake && <Tag>Retake</Tag>}
                    <span>{row.campus.name}</span>
                </div>
            </td>
            {marksMode &&
                columns.map((c) => {
                    const s = row.subjects.find((x) => x.subject_id === c.subject_id);
                    const value = draft[c.subject_id] ?? (s?.marks != null ? fmt(s.marks) : "");
                    return (
                        <td key={c.subject_id} className={cx(td, "h-auto py-2.5", num)}>
                            {s ? (
                                <input
                                    data-marks-cell
                                    inputMode="decimal"
                                    aria-label={`${c.name} marks for ${row.full_name}, out of ${fmt(c.max_marks)}`}
                                    value={value}
                                    // Not locked while a save is in flight: Enter has already moved the cursor along the row.
                                    disabled={!editable}
                                    onChange={(e) => {
                                        setDraft((d) => ({ ...d, [c.subject_id]: e.target.value }));
                                        setBad((d) => without(d, c.subject_id));
                                    }}
                                    onBlur={() => void saveMark(c.subject_id)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            nextCell(e.currentTarget);
                                        }
                                    }}
                                    className={cx(inputBox, "h-8 w-[72px] px-2 text-right tabular-nums disabled:bg-sunken disabled:text-ink-2", bad[c.subject_id] && "border-bad")}
                                />
                            ) : (
                                <span className="text-ink-3">—</span>
                            )}
                        </td>
                    );
                })}
            {marksMode && (
                <td className={cx(td, "h-auto py-2.5", num)}>
                    {row.score && row.result_mode === "MARKS" && typedCount > 0 ? (
                        <>
                            <div className="font-medium tabular-nums">
                                {fmt(row.score.obtained)}/{fmt(row.score.max)}
                            </div>
                            {row.score.percent != null && <div className="text-[12px] text-ink-3">{row.score.percent}%</div>}
                        </>
                    ) : (
                        <span className="text-ink-3">—</span>
                    )}
                </td>
            )}
            <td className={cx(td, "h-auto min-w-[150px] py-2.5")}>
                <ApplicationStatusWord status={row.status} />
                {row.status === "PASSED" && row.offered_class && (
                    <div className="mt-0.5 text-[12px] text-ink-2">
                        Offered {row.offered_class.code}
                        {row.offered_class.id !== row.class.id && row.result_note ? ` · ${row.result_note}` : ""}
                    </div>
                )}
                {editable && suggestion && (
                    <div className={cx("mt-0.5 text-[12px]", suggestion === "PASSED" ? "text-ok" : "text-bad")}>Pass mark suggests {suggestion === "PASSED" ? "pass" : "fail"}</div>
                )}
                {editable && row.score && row.score.missing.length > 0 && typedCount > 0 && <div className="mt-0.5 text-[12px] text-ink-3">{row.score.missing.length} to enter</div>}
                {overrideReason != null && <div className="mt-0.5 text-[12px] text-warn">Changing a recorded result</div>}
            </td>
            <td className={cx(td, "h-auto py-2.5")}>
                {editable ? (
                    <div className="flex min-w-[240px] flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" variant={suggestion === "PASSED" ? "primary" : "secondary"} disabled={busy} onClick={() => ask("PASSED")}>
                                Pass
                            </Button>
                            <Button size="sm" variant={suggestion === "FAILED" ? "primary" : "secondary"} disabled={busy} onClick={() => ask("FAILED")}>
                                Fail
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking("absent")}>
                                Absent
                            </Button>
                            {overrideReason != null && (
                                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOverrideReason(null)}>
                                    Done
                                </Button>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <label htmlFor={`offered-${row.id}`} className="text-[12px] text-ink-2">
                                Offered class if passed
                            </label>
                            <div className="w-[110px]">
                                <Select id={`offered-${row.id}`} value={offeredId} onChange={(v) => setOffered(Number(v))}>
                                    {classes.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.code}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        </div>
                        {offeredOther && (
                            <div>
                                <label htmlFor={`offered-note-${row.id}`} className="mb-1 block text-[12px] text-ink-2">
                                    Why {classes.find((c) => c.id === offeredId)?.code} instead of {row.class.code}
                                </label>
                                <input id={`offered-note-${row.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={cx(inputBox, "h-8 w-full px-2")} />
                            </div>
                        )}
                    </div>
                ) : locked ? (
                    canOverride ? (
                        <Button size="sm" variant="ghost" onClick={() => setAsking("unlock")}>
                            <Lock className="h-3.5 w-3.5" aria-hidden />
                            Change result
                        </Button>
                    ) : (
                        <span className="inline-flex items-center gap-1 text-[12px] text-ink-3">
                            <Lock className="h-3.5 w-3.5" aria-hidden />
                            Recorded
                        </span>
                    )
                ) : row.status === "ABSENT" ? (
                    <Button size="sm" disabled={busy} onClick={() => setAsking("rebook")}>
                        Rebook
                    </Button>
                ) : null}

                {asking === "unlock" && (
                    <ReasonDialog
                        title={`Change ${row.full_name}'s result`}
                        subtitle={`${row.app_no} is recorded as ${row.status === "PASSED" ? "passed" : "failed"}. Say why it is being changed; the reason goes in the activity log.`}
                        confirm="Open for changes"
                        onClose={() => setAsking(null)}
                        onConfirm={(r) => {
                            setOverrideReason(r);
                            setAsking(null);
                        }}
                    />
                )}
                {(asking === "PASSED" || asking === "FAILED") && (
                    <Modal
                        title={`${asking === "PASSED" ? "Pass" : "Fail"} ${row.full_name}?`}
                        subtitle={`${row.app_no} · applied for ${row.class.code}`}
                        onClose={() => setAsking(null)}
                        footer={
                            <>
                                <Button onClick={() => setAsking(null)}>Cancel</Button>
                                <Button variant="primary" disabled={busy} onClick={() => decide(asking)}>
                                    {asking === "PASSED" ? "Record pass" : "Record fail"}
                                </Button>
                            </>
                        }
                    >
                        <div className="space-y-2 text-[13px] text-ink-2">
                            {row.result_mode === "MARKS" && row.score && (
                                <p>
                                    Total{" "}
                                    <span className="font-medium tabular-nums text-ink">
                                        {fmt(row.score.obtained)}/{fmt(row.score.max)}
                                        {row.score.percent != null ? ` (${row.score.percent}%)` : ""}
                                    </span>
                                </p>
                            )}
                            {asking === "PASSED" && (
                                <p>
                                    Offered class <span className="font-medium text-ink">{classes.find((c) => c.id === offeredId)?.code ?? row.class.code}</span>
                                    {offeredOther ? ` · ${note.trim()}` : ""}
                                </p>
                            )}
                            {suggestion && suggestion !== asking && <p className="text-warn">The pass mark suggests {suggestion === "PASSED" ? "pass" : "fail"}.</p>}
                            <p>Once recorded, changing it needs “Change a recorded result” and a reason.</p>
                        </div>
                    </Modal>
                )}
                {asking === "absent" && (
                    <Modal
                        title={`Mark ${row.full_name} absent?`}
                        subtitle={typedCount ? `The ${typedCount} mark${typedCount === 1 ? "" : "s"} typed for ${row.app_no} will be cleared.` : `${row.app_no} · applied for ${row.class.code}`}
                        onClose={() => setAsking(null)}
                        footer={
                            <>
                                <Button onClick={() => setAsking(null)}>Cancel</Button>
                                <Button
                                    variant={typedCount ? "danger" : "primary"}
                                    disabled={busy}
                                    onClick={() => void run(() => admissionTestsService.markAbsent(row.id, reason), () => {
                                        setAsking(null);
                                        setOverrideReason(null);
                                        setDraft({});
                                    })}
                                >
                                    Mark absent
                                </Button>
                            </>
                        }
                    >
                        <p className="text-[13px] text-ink-2">They can be rebooked for another Saturday afterwards.</p>
                    </Modal>
                )}
                {asking === "rebook" && (
                    <RebookDialog
                        row={row}
                        busy={busy}
                        onClose={() => setAsking(null)}
                        onRebook={(d) =>
                            void run(() => admissionTestsService.rebook(row.id, d || undefined), (a) => {
                                setAsking(null);
                                toast.success(`${row.full_name} rebooked for ${shortDate(a.test_date)}. Reprint the slip from the application.`);
                                onGone(row.id);
                            })
                        }
                    />
                )}
            </td>
        </tr>
    );
}

function ReasonDialog({ title, subtitle, confirm, onClose, onConfirm }: { title: string; subtitle: string; confirm: string; onClose: () => void; onConfirm: (reason: string) => void }) {
    const [reason, setReason] = useState("");
    return (
        <Modal
            title={title}
            subtitle={subtitle}
            onClose={onClose}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>
                        {confirm}
                    </Button>
                </>
            }
        >
            <Field label="Reason" htmlFor="override-reason">
                <input id="override-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
            </Field>
        </Modal>
    );
}

function RebookDialog({ row, busy, onClose, onRebook }: { row: RosterRow; busy: boolean; onClose: () => void; onRebook: (date: string) => void }) {
    const [date, setDate] = useState("");
    return (
        <Modal
            title={`Rebook ${row.full_name}`}
            subtitle={`${row.app_no} was absent. Leave the date blank for the next open Saturday at ${row.campus.name}.`}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={busy} onClick={() => onRebook(date)}>
                        Rebook
                    </Button>
                </>
            }
        >
            <Field label="New test date" htmlFor="rebook-date" hint="Blank: the next Saturday that is not a holiday or full.">
                <input id="rebook-date" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
        </Modal>
    );
}
