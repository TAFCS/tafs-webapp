"use client";

import { useState } from "react";
import { Loader2, Zap } from "lucide-react";
import toast from "react-hot-toast";
import { examDocumentsService, type ExamSchedule } from "@/lib/exam-documents.service";
import { errMsg } from "./format";

const MESSAGE_MAX = 300;

/**
 * TAFSD-630: "Auto-release when dues are cleared". When on, a counter payment (cash or
 * family credit) or a UBL / Meezan payment that clears a student through their fee date issues their
 * document and releases it to the parent app with this message. It starts only
 * once someone has released a document from this schedule by hand. Only holders
 * of the release grant see the switch; everyone else sees whether it is on.
 */
export function AutoReleaseCard({
    schedule,
    canRelease,
    onChanged,
}: {
    schedule: ExamSchedule;
    canRelease: boolean;
    onChanged: (s: ExamSchedule) => void;
}) {
    const [message, setMessage] = useState(schedule.auto_release_message ?? "");
    const [busy, setBusy] = useState(false);
    const dirty = (schedule.auto_release_message ?? "") !== message.trim();

    const save = async (enabled: boolean) => {
        setBusy(true);
        try {
            const s = await examDocumentsService.setAutoRelease(schedule.id, enabled, message.trim() || null);
            onChanged(s);
            setMessage(s.auto_release_message ?? "");
            toast.success(
                enabled === schedule.auto_release
                    ? "Message saved"
                    : enabled
                      ? "Auto-release is on. It starts once a document has been released by hand."
                      : "Auto-release is off",
            );
        } catch (err) {
            toast.error(errMsg(err, "Could not change auto-release"));
        } finally {
            setBusy(false);
        }
    };

    if (!canRelease) {
        if (!schedule.auto_release) return null;
        return (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Zap className="h-4 w-4 shrink-0" /> Auto-release is on: a payment that clears a student issues and releases their document.
            </div>
        );
    }

    return (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                        <Zap className={`h-4 w-4 ${schedule.auto_release ? "text-emerald-500" : "text-zinc-400"}`} />
                        Auto-release when dues are cleared
                    </div>
                    <p className="text-xs text-zinc-500 mt-1 max-w-2xl">
                        A payment at the counter (cash or family credit) or at UBL / Meezan that clears a student through their fee date issues their{" "}
                        document and sends it to the parent app. It starts after the first document is released by hand, and that
                        first release also sends everyone already cleared. A class stops the day after its last paper. Waivers and
                        fee-date changes never trigger it.
                    </p>
                </div>
                <button
                    type="button"
                    role="switch"
                    aria-checked={schedule.auto_release}
                    disabled={busy}
                    onClick={() => save(!schedule.auto_release)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                        schedule.auto_release ? "bg-emerald-600" : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                    title={schedule.auto_release ? "Turn auto-release off" : "Turn auto-release on"}
                >
                    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${schedule.auto_release ? "translate-x-6" : "translate-x-1"}`} />
                </button>
            </div>
            <div>
                <label htmlFor="auto-release-message" className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Auto-release message <span className="font-normal text-zinc-400">(optional, sent with every automatic release)</span>
                </label>
                <textarea
                    id="auto-release-message"
                    value={message}
                    maxLength={MESSAGE_MAX}
                    rows={2}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="e.g. Bring this on the first day of the assessments."
                    className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-transparent px-3 py-2 text-sm"
                />
                <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>
                        {message.length}/{MESSAGE_MAX}
                    </span>
                    {dirty && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => save(schedule.auto_release)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-60"
                        >
                            {busy && <Loader2 className="h-3 w-3 animate-spin" />} Save message
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
