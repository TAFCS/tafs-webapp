"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BellRing, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Modal } from "@/components/ui";
import { NoticeEditor } from "@/components/notice-editor";
import { changedNotice, noticeProblem, type NoticeText } from "@/lib/app-notice";
import { errorMessage, loadDefaulterNotice, sendDefaulterNotice, type DefaulterNotice, type LastNotified } from "./defaulter-notice";

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * TAFSD-384: shows the notice "Notify through app" will post to this student's
 * family (the Notification Templates copy with the report's own figures), lets
 * the words be changed for this send (TAFSD-854), then sends it.
 */
export function NotifyDefaulterDialog({
  cc,
  studentName,
  asOfDate,
  onClose,
  onSent,
}: {
  cc: number;
  studentName: string;
  asOfDate: string;
  onClose: () => void;
  onSent: (last: LastNotified) => void;
}) {
  const [preview, setPreview] = useState<DefaulterNotice | null>(null);
  const [text, setText] = useState<NoticeText | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadDefaulterNotice(cc, asOfDate)
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        setText(data.template);
      })
      .catch((err) => { if (!cancelled) setLoadError(errorMessage(err, "Could not load the notice preview.")); });
    return () => { cancelled = true; };
  }, [cc, asOfDate]);

  const send = async () => {
    if (!preview || !text) return;
    setSending(true);
    try {
      const sent = await sendDefaulterNotice(cc, asOfDate, changedNotice(text, preview.template));
      toast.success(`Notice sent to ${studentName}'s family.`);
      onSent({ ...sent, count: preview.previous.length + 1 });
    } catch (err) {
      toast.error(errorMessage(err, "Failed to send the notice."));
      setSending(false);
    }
  };

  const alreadySent = (preview?.previous.length ?? 0) > 0;
  const close = () => { if (!sending) onClose(); };

  return (
    <Modal
      title={`Notify ${studentName}'s family`}
      subtitle={`Posts this notice on their notice board in the parent app, with a push notification. Figures as of ${asOfDate}.`}
      icon={BellRing}
      onClose={close}
      closeOnBackdrop={false}
      footer={
        <>
          <Button onClick={close} disabled={sending}>Cancel</Button>
          <Button
            variant="primary"
            onClick={send}
            disabled={sending || !preview || !text || preview.disabled || noticeProblem(text, preview.vars) !== null}
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
            {alreadySent ? "Send again" : "Send notice"}
          </Button>
        </>
      }
    >
      {loadError ? (
        <p className="flex items-start gap-2 text-sm text-bad">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {loadError}
        </p>
      ) : !preview || !text ? (
        <div className="flex items-center justify-center py-10 text-sm text-ink-3">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Preparing the notice…
        </div>
      ) : (
        <div className="space-y-4">
          <NoticeEditor text={text} saved={preview.template} vars={preview.vars} canEdit={preview.can_edit} onChange={setText} disabled={sending} />

          {preview.disabled && (
            <p className="rounded-xl bg-warn-tint p-3 text-sm text-warn">
              Fee defaulter notices are switched off on Notification Templates. Turn them on there to send.
            </p>
          )}

          {alreadySent && (
            <div className="space-y-1 rounded-xl bg-warn-tint p-3 text-sm text-warn">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" /> Already notified {preview.previous.length === 5 ? "5+" : preview.previous.length} time(s)
              </p>
              {preview.previous.slice(0, 3).map((p) => (
                <p key={p.sent_at} className="text-xs">
                  {formatWhen(p.sent_at)}{p.sent_by_name ? ` by ${p.sent_by_name}` : ""} · {`Rs. ${Math.round(p.arrears_outstanding).toLocaleString()}`} owed then
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
