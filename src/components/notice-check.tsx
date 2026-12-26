"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BellRing, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { NoticeEditor } from "@/components/notice-editor";
import { changedNotice, noticeProblem, type NoticeText } from "@/lib/app-notice";
import type { NoticePreview } from "@/lib/notice-previews";

export type NoticeChange = { notice_title?: string; notice_body?: string };

type Ask = {
  /** The message for the nth student (from 0), or null when nobody gets one. */
  load: (index: number) => Promise<NoticePreview | null>;
  /** How many the changed words go to; more than one can be looked through. */
  total?: number;
  subtitle?: string;
  confirmLabel: string;
};

/**
 * TAFSD-870: "check the message" before anything that sends one to families.
 *
 *   const { checkNotice, noticeDialog } = useNoticeCheck();
 *   const notice = await checkNotice({ load, confirmLabel: "Issue and send" });
 *   if (!notice) return;             // they went back
 *   await issue({ ...dto, ...notice }); // empty unless the words were changed
 *
 * Resolves straight away when nothing would be sent. A preview that can't load
 * never blocks the work: they can carry on with the usual wording. Render
 * `noticeDialog` outside any <form> or click-to-close overlay.
 */
export function useNoticeCheck(): { checkNotice: (ask: Ask) => Promise<NoticeChange | null>; noticeDialog: ReactNode } {
  const [open, setOpen] = useState<{ id: number; ask: Ask; resolve: (result: NoticeChange | null) => void } | null>(null);
  const nextId = useRef(0);

  const checkNotice = useCallback(
    (ask: Ask) =>
      new Promise<NoticeChange | null>((resolve) => {
        setOpen({
          id: ++nextId.current,
          ask,
          resolve: (result) => {
            setOpen(null);
            resolve(result);
          },
        });
      }),
    [],
  );

  return { checkNotice, noticeDialog: open && <NoticeCheckDialog key={open.id} ask={open.ask} onDone={open.resolve} /> };
}

function NoticeCheckDialog({ ask, onDone }: { ask: Ask; onDone: (result: NoticeChange | null) => void }) {
  const total = Math.max(1, ask.total ?? 1);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Record<number, NoticePreview | "failed">>({});
  // Null until the words are changed, so each student keeps their usual wording.
  const [edited, setEdited] = useState<NoticeText | null>(null);
  const current = loaded[index];
  const preview = current && current !== "failed" ? current : null;

  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (current) return;
    let stale = false;
    ask.load(index).then(
      (p) => {
        if (stale) return;
        if (!p || p.disabled || (total === 1 && p.skip_reason)) doneRef.current({});
        else setLoaded((all) => ({ ...all, [index]: p }));
      },
      () => !stale && setLoaded((all) => ({ ...all, [index]: "failed" })),
    );
    return () => {
      stale = true;
    };
  }, [ask, index, current, total]);

  // Esc goes back from this step only, not from the window underneath as well.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      doneRef.current(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const back = () => onDone(null);
  const saved = preview && { title: preview.title, body: preview.body };
  const text = edited ?? saved;
  const blocked = !current || (!!edited && !!preview && noticeProblem(edited, preview.vars) !== null);

  return (
    <Modal
      title="Check the message to families"
      subtitle={ask.subtitle}
      icon={BellRing}
      onClose={back}
      closeOnBackdrop={false}
      footer={
        <>
          <Button onClick={back}>Back</Button>
          <Button variant="primary" disabled={blocked} onClick={() => onDone(edited ? changedNotice(edited, { title: "", body: "" }) : {})}>
            {ask.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {total > 1 && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] text-ink-2">{index + 1} of {total.toLocaleString()}</p>
            <div className="flex gap-1.5">
              <Button size="sm" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
              </Button>
              <Button size="sm" disabled={index >= total - 1} onClick={() => setIndex(index + 1)}>
                Next <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        )}
        {!current ? (
          <p role="status" className="flex items-center gap-2 py-6 text-[13px] text-ink-2">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading the message…
          </p>
        ) : !preview || !text || !saved ? (
          <div role="alert" className="space-y-2 text-[13px] text-ink-2">
            <p>The preview couldn&apos;t load. You can carry on: families get {edited ? "the words you wrote" : "the usual wording"}.</p>
            <Button size="sm" onClick={() => setLoaded((all) => Object.fromEntries(Object.entries(all).filter(([i]) => Number(i) !== index)))}>Try again</Button>
          </div>
        ) : preview.skip_reason ? (
          <p className="rounded-xl border border-line bg-sunken p-4 text-[13px] text-ink-2">
            {preview.vars.student_name ? `${preview.vars.student_name}: ` : ""}{preview.skip_reason}
          </p>
        ) : (
          <>
            <NoticeEditor
              text={text}
              saved={saved}
              vars={preview.vars}
              canEdit={preview.can_edit}
              onChange={(next) => setEdited(next.title === saved.title && next.body === saved.body ? null : next)}
            />
            {preview.note && <p className="text-[13px] text-ink-2">{preview.note}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
