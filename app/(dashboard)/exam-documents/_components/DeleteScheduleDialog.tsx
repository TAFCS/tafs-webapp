"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { examDocumentsService } from "@/lib/exam-documents.service";
import { errMsg } from "./format";

const CONFIRM_WORD = "DELETE";

/** Tooltip for a Delete the person can't use: documents are issued and they lack the grant. */
export const deleteBlockedReason = (issued: number) =>
    `Can't delete: ${issued} document${issued === 1 ? " has" : "s have"} been issued from this schedule. Deleting them needs the "Delete a schedule with issued documents" permission.`;

/**
 * TAFSD-656: delete a schedule that documents have been issued from. Shows what
 * goes with it, fetched fresh when the dialog opens, and needs DELETE typed.
 * The backend refuses if the count changed in between, and the dialog reloads it.
 */
export function DeleteScheduleDialog({
    schedule,
    onClose,
    onDeleted,
}: {
    schedule: { id: number; title: string; campus_name: string; academic_year: string; status: string };
    onClose: () => void;
    onDeleted: () => void;
}) {
    const [preview, setPreview] = useState<{ documents_issued: number; documents_released: number } | null>(null);
    const [typed, setTyped] = useState("");
    const [saving, setSaving] = useState(false);
    // Parents pass onClose inline; a ref keeps the preview from refetching on their re-renders.
    const closeRef = useRef(onClose);
    useEffect(() => {
        closeRef.current = onClose;
    });

    // Bumped to fetch the counts again after a refused delete.
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let live = true;
        examDocumentsService
            .deletePreview(schedule.id)
            .then((p) => {
                if (live) setPreview(p);
            })
            .catch((err) => {
                if (!live) return;
                toast.error(errMsg(err, "Could not check what this schedule has issued"));
                closeRef.current();
            });
        return () => {
            live = false;
        };
    }, [schedule.id, reloadKey]);

    const remove = async () => {
        if (!preview) return;
        setSaving(true);
        try {
            const out = await examDocumentsService.deleteScheduleWithDocuments(schedule.id, preview.documents_issued);
            toast.success(
                `Schedule deleted with ${out.documents_deleted} document${out.documents_deleted === 1 ? "" : "s"}${
                    out.documents_released ? `, ${out.documents_released} taken out of parents' apps` : ""
                }`,
            );
            onDeleted();
        } catch (err) {
            const status = (err as { response?: { status?: number } })?.response?.status;
            toast.error(errMsg(err, "Could not delete the schedule"));
            setSaving(false);
            // The count changed since the dialog opened: show the new one and ask again.
            if (status === 409) {
                setTyped("");
                setPreview(null);
                setReloadKey((k) => k + 1);
            }
        }
    };

    const issued = preview?.documents_issued ?? 0;
    const released = preview?.documents_released ?? 0;
    const ready = preview !== null && typed.trim().toUpperCase() === CONFIRM_WORD && !saving;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={saving ? undefined : onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-schedule-title"
                className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p id="delete-schedule-title" className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                            <Trash2 className="h-5 w-5 text-red-600" /> Delete &ldquo;{schedule.title}&rdquo;
                        </p>
                        <p className="text-sm text-zinc-500 mt-1">
                            {schedule.status === "DRAFT" ? "Draft" : "Published"} · {schedule.campus_name} · {schedule.academic_year}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} disabled={saving} className="text-zinc-400 hover:text-zinc-700" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {!preview ? (
                    <div className="flex justify-center py-6 text-zinc-400">
                        <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                ) : (
                    <>
                        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm space-y-2">
                            <p className="flex items-start gap-2 font-semibold text-red-700 dark:text-red-400">
                                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> This also deletes everything issued from it. It cannot be undone.
                            </p>
                            <ul className="grid gap-1 pl-6 text-zinc-700 dark:text-zinc-300">
                                <li>
                                    <strong className="tabular-nums">{issued}</strong> admit card{issued === 1 ? "" : "s"} and statement{issued === 1 ? "" : "s"} of entry
                                </li>
                                <li>
                                    {released > 0 ? (
                                        <>
                                            <strong className="tabular-nums">{released}</strong> of them leave parents&apos; apps. Parents aren&apos;t notified.
                                        </>
                                    ) : (
                                        "None of them are in parents' apps."
                                    )}
                                </li>
                            </ul>
                        </div>

                        <div>
                            <label htmlFor="delete-schedule-confirm" className="block text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400 mb-1.5 ml-1">
                                Type {CONFIRM_WORD} to confirm
                            </label>
                            <input
                                id="delete-schedule-confirm"
                                value={typed}
                                onChange={(e) => setTyped(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" && ready) void remove();
                                }}
                                autoComplete="off"
                                autoFocus
                                placeholder={CONFIRM_WORD}
                                className="w-full h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-sm outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                        </div>
                    </>
                )}

                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} disabled={saving} className="h-10 px-4 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800 disabled:opacity-60">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={remove}
                        disabled={!ready}
                        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete schedule and {issued} document{issued === 1 ? "" : "s"}
                    </button>
                </div>
            </div>
        </div>
    );
}
