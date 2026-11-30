"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, ScanSearch } from "lucide-react";
import {
    examDocumentsService,
    NOTICE_KIND_LABELS,
    type BackNoticePreview as Preview,
    type BackNoticePreviewRequest,
    type NoticeKind,
} from "@/lib/exam-documents.service";

/**
 * TAFSD-631: the live preview of the back of a schedule's statements of entry. The backend renders
 * the back page for each notice sheet the draft's classes print (Junior, Senior, O / A Level) with
 * the code that prints them, and checks it holds on one sheet. It also hands back the standard
 * notice as text, which the editor fills in when an admin starts editing.
 */

const DEBOUNCE_MS = 700;

export type BackNoticeVerdict = { blocking: string | null };

function pdfUrl(base64: string): string {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

const TONE = {
    ok: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
    bad: "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
};

export function BackNoticePreview({
    request,
    onPreview,
    onVerdict,
}: {
    /** Null until the draft has a campus and at least one class with a statement of entry. */
    request: BackNoticePreviewRequest | null;
    /** Each result, so the editor can offer the standard text to edit from. */
    onPreview: (p: Preview | null) => void;
    onVerdict: (v: BackNoticeVerdict) => void;
}) {
    const [kind, setKind] = useState<NoticeKind | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [urls, setUrls] = useState<Partial<Record<NoticeKind, string>>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const key = useMemo(() => (request ? JSON.stringify(request) : null), [request]);
    const urlsRef = useRef<string[]>([]);

    useEffect(() => {
        if (!key) {
            setPreview(null);
            onPreview(null);
            return;
        }
        const ctrl = new AbortController();
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const p = await examDocumentsService.previewBackNotice(JSON.parse(key), ctrl.signal);
                if (ctrl.signal.aborted) return;
                urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
                const next: Partial<Record<NoticeKind, string>> = {};
                for (const k of p.kinds) next[k.kind] = pdfUrl(k.pdf_base64);
                urlsRef.current = Object.values(next) as string[];
                setUrls(next);
                setPreview(p);
                onPreview(p);
                setError(null);
            } catch (err) {
                if (ctrl.signal.aborted) return;
                const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
                setError(typeof m === "string" ? m : "Could not lay out the back page");
            } finally {
                if (!ctrl.signal.aborted) setLoading(false);
            }
        }, DEBOUNCE_MS);
        return () => {
            clearTimeout(timer);
            ctrl.abort();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

    // Only a result for the rules now on screen may block saving.
    const current = preview && request && preview.custom === request.back_notice_items.length > 0;
    const spills = current ? preview.kinds.filter((k) => !k.fits) : [];
    useEffect(() => {
        if (!spills.length) return onVerdict({ blocking: null });
        onVerdict({
            blocking: `The back page does not fit on one sheet for ${spills.flatMap((k) => k.class_names).join(", ")}. Shorten the rules.`,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [spills.length, preview]);

    if (!request) {
        return (
            <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 p-6 text-sm text-zinc-500 flex items-center gap-2">
                <ScanSearch className="h-4 w-4" /> Choose the campus and tick a class with a statement of entry to see its back page.
            </div>
        );
    }

    const shown = preview?.kinds.find((k) => k.kind === kind) ?? preview?.kinds[0] ?? null;
    const url = shown ? urls[shown.kind] : null;

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 ml-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em]">Back page, as it prints</span>
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />}
                {url && (
                    <a href={url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                        Open full size <ExternalLink className="h-3 w-3" />
                    </a>
                )}
            </div>

            {preview && preview.kinds.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                    {preview.kinds.map((k) => (
                        <button
                            key={k.kind}
                            type="button"
                            onClick={() => setKind(k.kind)}
                            title={k.class_names.join(", ")}
                            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-semibold border ${
                                k.kind === shown?.kind ? "border-primary text-primary bg-primary/5" : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
                            }`}
                        >
                            <span className={`h-2 w-2 rounded-full ${k.fits ? "bg-emerald-500" : "bg-red-500"}`} />
                            {NOTICE_KIND_LABELS[k.kind]}
                        </button>
                    ))}
                </div>
            )}

            {shown && (
                <div className={`rounded-xl border px-3 py-2 text-xs flex gap-2 ${shown.fits ? TONE.ok : TONE.bad}`}>
                    {shown.fits ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
                    <span>
                        <b>{shown.class_names.join(", ")}:</b>{" "}
                        {!shown.fits
                            ? "Too long: the back page spills onto a second sheet even at the smallest size. Shorten the rules."
                            : preview?.custom
                              ? "This schedule's own rules fit on one sheet."
                              : "The standard Notice to Candidates prints."}
                    </span>
                </div>
            )}
            {error && <div className={`rounded-xl border px-3 py-2 text-xs ${TONE.bad}`}>{error}</div>}

            <div className="relative rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 overflow-hidden" style={{ aspectRatio: "595 / 842" }}>
                {url ? (
                    <iframe key={url} src={`${url}#toolbar=0&navpanes=0&view=FitH`} title="Back page preview" className="absolute inset-0 h-full w-full bg-white" />
                ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Laying out the back page…
                    </div>
                )}
            </div>
        </div>
    );
}
