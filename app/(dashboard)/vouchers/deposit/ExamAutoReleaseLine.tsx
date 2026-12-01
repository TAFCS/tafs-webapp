"use client";

import { useEffect, useState } from "react";
import { FileCheck2, Info } from "lucide-react";
import toast from "react-hot-toast";
import {
    autoReleaseService,
    downloadBlob,
    type AutoReleasePreview,
    type AutoReleaseResult,
    type ExamDocType,
} from "@/lib/exam-documents.service";

const NOUN: Record<ExamDocType, string> = { STATEMENT_OF_ENTRY: "statement of entry", ADMIT_CARD: "admit card" };
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const titleCase = (t: string) => t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const longDate = (iso: string) =>
    new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * TAFSD-630: the line on Receive Deposit that says, before Save, what this payment
 * does for the student's statement of entry / admit card, with "Don't release yet".
 * Shows nothing when no exam schedule auto-releases for the student.
 */
export function ExamAutoReleaseLine({
    studentId,
    voucherId,
    distributions,
    surchargeAmount,
    disabled = false,
    hold,
    onHoldChange,
}: {
    studentId: number;
    voucherId: number;
    distributions: Record<number, string>;
    surchargeAmount: number;
    /** Hide the line. Paying from family credit still counts: it clears dues like cash. */
    disabled?: boolean;
    hold: boolean;
    onHoldChange: (v: boolean) => void;
}) {
    const [previews, setPreviews] = useState<AutoReleasePreview[]>([]);
    const key = JSON.stringify(distributions) + surchargeAmount;

    useEffect(() => {
        if (disabled) {
            setPreviews([]);
            return;
        }
        const ctl = new AbortController();
        const t = setTimeout(async () => {
            try {
                const dist = Object.fromEntries(Object.entries(distributions).map(([k, v]) => [k, Number(v) || 0]));
                setPreviews(await autoReleaseService.preview({ student_id: studentId, voucher_id: voucherId, distributions: dist, surcharge_amount: surchargeAmount }, ctl.signal));
            } catch {
                // The line is a hint; the deposit works without it.
            }
        }, 350);
        return () => {
            clearTimeout(t);
            ctl.abort();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [studentId, voucherId, key, disabled]);

    if (!previews.length) return null;
    const anyClears = previews.some((p) => p.clears);

    return (
        <div className="space-y-1.5 text-left">
            {previews.map((p) => (
                <div
                    key={p.schedule_id}
                    className={`flex items-start gap-2 text-xs ${p.clears ? "text-emerald-700 dark:text-emerald-400" : "text-zinc-500"}`}
                >
                    {p.clears ? <FileCheck2 className="h-4 w-4 shrink-0 mt-px" /> : <Info className="h-4 w-4 shrink-0 mt-px" />}
                    <span>
                        {p.clears ? (
                            <>
                                Clears <b>{titleCase(p.schedule_title)}</b>: the {NOUN[p.doc_type]} will be issued
                                {hold ? " and printed here, not sent to the parent app." : " and sent to the parent app."}
                            </>
                        ) : (
                            <>
                                <b>{titleCase(p.schedule_title)}</b>: still owes {rs(p.owed_after)} through {longDate(p.fee_date)} after this
                                payment{p.not_billed > 0 ? ` (${rs(p.not_billed)} never put on a voucher)` : ""}, so the {NOUN[p.doc_type]} is not
                                issued yet.
                            </>
                        )}
                    </span>
                </div>
            ))}
            {anyClears && (
                <label className="flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
                    <input type="checkbox" checked={hold} onChange={(e) => onHoldChange(e.target.checked)} className="h-4 w-4 rounded" />
                    Don&apos;t release yet (issue it and print it here)
                </label>
            )}
        </div>
    );
}

/**
 * After Save: say what the payment did, and open any document held at the counter
 * so it can be printed.
 */
export async function announceAutoRelease(results: AutoReleaseResult[] | undefined, held = false) {
    for (const r of results ?? []) {
        const doc = `${titleCase(NOUN[r.doc_type])}${r.serial ? ` #${r.serial}` : ""}`;
        if (r.outcome === "RELEASED") toast.success(`${doc} issued and sent to the parent app`, { duration: 6000 });
        else if (r.outcome === "NO_FAMILY") toast(`${doc} issued. No parent account is linked, so it was not sent.`, { icon: "ℹ️", duration: 6000 });
        else if (r.outcome === "FAILED")
            toast.error(
                held
                    ? `${doc} could not be issued yet. It will be issued within 15 minutes and not sent to the app. Print it from Exam Documents.`
                    : `${doc}: ${r.reason ?? "could not be issued"}. It will be tried again within 15 minutes.`,
                { duration: 10000 },
            );
        else if (r.outcome === "HELD" && r.document_id) {
            toast.success(`${doc} issued, not sent to the app. Opening it to print.`, { duration: 6000 });
            try {
                const { blob, filename } = await autoReleaseService.heldPdf(r.document_id);
                const url = URL.createObjectURL(blob);
                const w = window.open(url, "_blank");
                if (!w) downloadBlob(blob, filename);
                setTimeout(() => URL.revokeObjectURL(url), 60_000);
            } catch {
                toast.error(`${doc} was issued but its PDF could not be opened. Print it from Exam Documents.`);
            }
        }
    }
}
