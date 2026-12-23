"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Button, inputCls, Modal, Panel, rowCls, td, th } from "@/components/ui";
import { MarkInput } from "./MarkInput";
import { validMark, type MarkRow, type Roster } from "@/lib/checker-marks";
import { examErrMsg, examRunsService } from "@/lib/exam-runs.service";

export function RevealSetting({ id, enabled, onChange }: { id: number; enabled: boolean; onChange: (value: boolean) => void }) {
    const [saving, setSaving] = useState(false);
    async function change() {
        setSaving(true);
        try {
            const result = await examRunsService.setReveal(id, !enabled);
            onChange(result.enabled);
            toast.success(result.enabled ? "Reveal enabled for this exam." : "Reveal disabled for this exam.");
        } catch (err) {
            toast.error(examErrMsg(err, "Could not update checker visibility."));
        } finally { setSaving(false); }
    }
    return <Panel className="flex items-center justify-between gap-4 p-4 text-sm">
        <div>
            <p className="font-semibold">Allow checker to reveal maker marks</p>
            <p className="mt-1 text-ink-2" id="reveal-help">Applies to every paper in this exam. After a section is submitted, the checker can reveal one mark at a time. Each reveal is logged. Differences are always shown after comparison.</p>
        </div>
        <button role="switch" type="button" aria-checked={enabled} aria-label="Allow checker to reveal maker marks"
            aria-describedby="reveal-help" disabled={saving} onClick={change}
            className="inline-flex shrink-0 items-center gap-2 font-medium disabled:opacity-50">
            {enabled ? "On" : "Off"}
            <span className={"inline-flex w-11 rounded-full p-1 " + (enabled ? "justify-end bg-emerald-700" : "justify-start bg-slate-500")}>
                <span className="size-4 rounded-full bg-white" />
            </span>
        </button>
    </Panel>;
}

type ReviewProps = { id: number; roster: Roster; refresh: () => void };

export function DecideMark({ id, roster, row, refresh, close }: ReviewProps & { row: MarkRow; close: () => void }) {
    const [mark, setMark] = useState("");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const admin = roster.role === "admin";
    const paper = roster.paper!;
    const ready = validMark(mark, paper.max) && (!admin || (!!reason.trim() && String(mark === "AB" ? mark : Number(mark)) !== row.mark));
    async function save() {
        if (!ready || saving) return;
        setSaving(true);
        try {
            await examRunsService.saveMarks(id, roster.role, {
                nodeId: paper.id, max: paper.max, finalize: true, assignmentRevision: roster.assignmentRevision,
                ...(admin ? { reason: reason.trim() } : { resolve: true }),
                rows: [{ cc: row.cc, revision: row.revision, mark }],
            });
            toast.success(admin ? "Correction recorded." : "Difference resolved.");
            close();
            refresh();
        } catch (err) {
            toast.error(examErrMsg(err, "Could not update the mark."));
        } finally { setSaving(false); }
    }
    return <Modal title={admin ? "Correct final mark" : "Resolve difference"} subtitle={`${row.name} · C.C. # ${row.cc} · ${paper.name}`}
        onClose={() => { if (!saving) close(); }} footer={<>
            <Button disabled={saving} onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={!ready || saving} onClick={save}>{admin ? "Save correction" : "Confirm final mark"}</Button>
        </>}>
        <div className="space-y-4 p-4 text-sm">
            {admin ? <p>Current mark <strong>{row.mark} / {paper.max}</strong>. This correction will appear in results. The previous entry stays in history.</p>
                : <div className="space-y-2"><p>Recheck the paper. Choose an entry or enter the correct mark below.</p>
                    <div className="flex flex-wrap gap-2">
                        <Button disabled={saving} onClick={() => setMark(row.difference!)}>Use maker · {row.difference}</Button>
                        <Button disabled={saving} onClick={() => setMark(row.mark)}>Use checker · {row.mark}</Button>
                    </div>
                </div>}
            <div><p className="mb-1 font-medium">Final mark / {paper.max}</p>
                <MarkInput value={mark} label={row.name} max={paper.max} disabled={saving} required={false} onChange={setMark} />
            </div>
            {admin && <label className="block">Reason for correction
                <input className={inputCls} maxLength={300} value={reason} disabled={saving} onChange={e => setReason(e.target.value)} />
            </label>}
        </div>
    </Modal>;
}

export function AdminMarks({ id, roster, students, refresh }: ReviewProps & { students: MarkRow[] }) {
    const [tab, setTab] = useState<"Maker" | "Checker" | "Final marks">("Maker");
    const [correct, setCorrect] = useState<MarkRow>();
    const maker = tab === "Maker";
    const finals = tab === "Final marks";
    const rows = students.filter(r => !finals || r.finalized);
    return <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
            {(["Maker", "Checker", "Final marks"] as const).map(name =>
                <Button key={name} variant={name === tab ? "primary" : "secondary"} aria-pressed={name === tab} onClick={() => setTab(name)}>{name}</Button>)}
        </div>
        {!rows.length ? <p className="text-sm">{finals ? "No final marks for this selection." : "No eligible students."}</p> :
            <Panel className="overflow-x-auto">
                <table className="w-full">
                    <thead><tr>{["Student", "Campus / section", `${tab} / ${roster.paper!.max}`, "Status", "History"].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody>{rows.map(r => {
                        const history = (maker ? r.makerHistory : r.history)?.filter(m => finals ? m.finalized : !m.reason) ?? [];
                        const entry = history[0];
                        const value = maker ? r.makerMark : finals ? r.mark : entry?.mark;
                        return <tr key={r.cc} className={rowCls}>
                            <td className={td}>{r.name}<p className="text-xs text-ink-2">C.C. # {r.cc} · G.R. # {r.gr || "—"}</p></td>
                            <td className={td}>{[r.campus, r.section].filter(Boolean).join(" / ")}</td>
                            <td className={td + " font-semibold tabular-nums"}>{value || "—"}</td>
                            <td className={td}>{finals ? <Button size="sm" onClick={() => setCorrect(r)}>Correct mark</Button>
                                : !value ? "Blank" : maker ? r.submitted ? "Submitted" : "Draft"
                                : r.pending ? "Difference" : entry?.finalized ? "Finalized" : "Draft"}</td>
                            <td className={td}>{!!history.length && <details>
                                <summary className="cursor-pointer">{history.length} {history.length === 1 ? "entry" : "entries"}</summary>
                                {history.map(m => <div key={m.revision} className="max-w-80 whitespace-normal break-words py-1 text-xs">
                                    <strong>{m.mark}</strong> · {m.actor} · {new Date(m.recordedAt).toLocaleString()}
                                    {m.reason && <p>{m.reason}</p>}
                                </div>)}
                            </details>}</td>
                        </tr>;
                    })}</tbody>
                </table>
            </Panel>}
        {correct && <DecideMark id={id} roster={roster} row={correct} refresh={refresh} close={() => setCorrect(undefined)} />}
    </div>;
}
