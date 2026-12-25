"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Button, inputCls, Modal, Panel, rowCls, Select, td, th } from "@/components/ui";
import { MarkInput } from "./MarkInput";
import { markHistory, markStatus, validMark, type MarkRow, type Roster } from "@/lib/checker-marks";
import { examErrMsg, examRunsService } from "@/lib/exam-runs.service";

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
    const [filter, setFilter] = useState("");
    const [correct, setCorrect] = useState<MarkRow>();
    const counts = new Map<string, number>();
    for (const row of students) {
        const status = markStatus(row);
        counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    const conflicts = counts.get("Needs review") ?? 0;
    const selected = counts.has(filter) ? filter : "";
    const rows = students.filter(r => !selected || markStatus(r) === selected);
    const cell = td + " max-sm:block max-sm:h-auto max-sm:border-0 max-sm:px-0";
    return <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm" role="status">
                <p className="font-semibold">{students.length} students · {counts.get("Final") ?? 0} final · {counts.get("Submitted") ?? 0} awaiting approval</p>
                <p className="mt-1 text-ink-2">Only final marks appear in results. Expand History to see earlier entries.</p>
            </div>
            <Select aria-label="Filter marks by status" value={selected} onChange={setFilter}>
                <option value="">All statuses ({students.length})</option>
                {[...counts].map(([label, count]) => <option key={label} value={label}>{label} ({count})</option>)}
            </Select>
        </div>
        {!!conflicts && <p className="text-sm font-medium text-warn">
            {conflicts} {conflicts === 1 ? "mark needs" : "marks need"} review. Open History to see the conflicting entries.
        </p>}
        {!rows.length ? <p className="text-sm">No eligible students.</p> :
            <Panel className="overflow-x-auto">
                <table className="w-full max-sm:block">
                    <thead className="max-sm:sr-only"><tr>{["Student", "Campus / section", `Mark / ${roster.paper!.max}`, "Status", "History"].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody className="max-sm:block">{rows.map(r => {
                        const history = markHistory(r);
                        const status = markStatus(r);
                        return <tr key={r.cc} className={rowCls + " max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-2 max-sm:border-b max-sm:border-line max-sm:p-3"}>
                            <td className={cell + " max-sm:break-words max-sm:font-semibold"}>{r.name}<p className="text-xs text-ink-2">C.C. # {r.cc} · G.R. # {r.gr || "—"}</p></td>
                            <td className={cell + " max-sm:col-start-1 max-sm:row-start-2"}>{[r.campus, r.section].filter(Boolean).join(" / ")}</td>
                            <td className={cell + " font-semibold tabular-nums max-sm:text-right"}>{r.mark || "—"}<span className="sm:hidden"> / {roster.paper!.max}</span></td>
                            <td className={cell + " max-sm:text-right"}>
                                <span className={status === "Needs review" ? "font-semibold text-warn" : ""}>{status}</span>
                                {r.finalized && r.canCorrect !== false && <Button className="ml-2" size="sm" onClick={() => setCorrect(r)}>Correct mark</Button>}
                            </td>
                            <td className={cell + " max-sm:col-span-2"}>{!!history.length && <details>
                                <summary className="cursor-pointer text-sm">History ({history.length})</summary>
                                {history.map((m, i) => <div key={i} className="max-w-80 whitespace-normal break-words py-1 text-xs">
                                    <strong>{m.mark}</strong> · {m.label} · Rev {m.revision}{m.archived && " · Previous assignment"}
                                    <p className="text-ink-2">{m.actor} · {new Date(m.recordedAt).toLocaleString()}</p>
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
