"use client";

import { useEffect, useRef, useState } from "react";
import { fmtMarks, type RowChange, type RunRow } from "@/lib/exam-runs.service";
import { maximumChanges, type MaximumMode } from "@/lib/exam-maximum";

interface Props {
    subject: RunRow;
    parts: RunRow[];
    onSave: (rows: RowChange[]) => Promise<boolean>;
    onClose: () => void;
}

export function ExamMaximumDialog({ subject, parts, onSave, onClose }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const split = parts.some((part) => part.max_marks != null);
    const [mode, setMode] = useState<MaximumMode>(split ? "papers" : "total");
    const [values, setValues] = useState<Record<number, string>>(() => ({
        [subject.node_id]: fmtMarks(subject.total),
        ...Object.fromEntries(parts.map((part) => [part.node_id, fmtMarks(part.max_marks)])),
    }));
    const [saving, setSaving] = useState(false);
    const changes = maximumChanges(subject.node_id, parts, mode, values);
    useEffect(() => {
        const el = dialog.current!;
        el.showModal();
        return () => el.close();
    }, []);

    return (
        <dialog ref={dialog} aria-labelledby="maximum-title" onCancel={(e) => {
            e.preventDefault();
            if (!saving) onClose();
        }} className="m-auto max-h-[85dvh] w-[min(28rem,95vw)] overflow-y-auto rounded-2xl bg-white p-6 text-left text-zinc-900 shadow-xl backdrop:bg-black/40 dark:bg-zinc-900 dark:text-zinc-100">
            <form onSubmit={async (e) => {
                e.preventDefault();
                if (!changes || saving) return;
                setSaving(true);
                if (await onSave(changes)) onClose();
                else setSaving(false);
            }}>
                <h2 id="maximum-title" className="text-lg font-bold">{subject.name} · Max marks</h2>
                <p className="mt-1 text-sm text-zinc-500">Paper selections and dates stay the same.</p>
                <fieldset disabled={saving} className="mt-5 space-y-4">
                    <legend className="sr-only">How to set max marks</legend>
                    <div className="flex flex-wrap gap-5 text-sm font-semibold">
                        {(["total", "papers"] as const).map((key) => (
                            <label key={key} className="flex items-center gap-2">
                                <input type="radio" name="maximum-mode" checked={mode === key} onChange={() => setMode(key)} />
                                {key === "total" ? "Subject total only" : "By paper"}
                            </label>
                        ))}
                    </div>
                    {(mode === "total" ? [subject] : parts).map((row) => (
                        <label key={row.node_id} className="flex items-center justify-between gap-3 text-sm">
                            <span>{mode === "total" ? "Subject total" : row.name}
                                {row.counts_as != null && <span className="block text-xs text-zinc-500">Counts as {fmtMarks(row.counts_as)}</span>}
                            </span>
                            <input type="number" min="0.01" max="99999" step="0.01" required={mode === "papers"}
                                value={values[row.node_id]} onChange={(e) => setValues({ ...values, [row.node_id]: e.target.value })}
                                className="h-9 w-24 rounded-lg border border-zinc-300 px-2 text-right dark:border-zinc-600" />
                        </label>
                    ))}
                    {mode === "total" && split && (
                        <p className="text-sm text-amber-700 dark:text-amber-400">Saving removes individual paper marks and Counts as values.</p>
                    )}
                    {mode === "total" && <p className="text-xs text-zinc-500">Leave blank to clear max marks.</p>}
                    {mode === "papers" && <p className="text-sm font-semibold" aria-live="polite">
                        {changes ? "The subject total will update when you save." : "Enter max marks for every paper."}
                    </p>}
                    <div className="flex justify-end gap-2 pt-2 text-sm font-semibold">
                        <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2">Cancel</button>
                        <button type="submit" disabled={!changes} className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">
                            {saving ? "Saving…" : "Save marks"}
                        </button>
                    </div>
                </fieldset>
            </form>
        </dialog>
    );
}
