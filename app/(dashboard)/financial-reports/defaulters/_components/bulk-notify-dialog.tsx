"use client";

import { useEffect, useState } from "react";
import { AlertCircle, BellRing, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Send } from "lucide-react";
import toast from "react-hot-toast";
import { Button, IconButton, Modal } from "@/components/ui";
import { NoticeEditor } from "@/components/notice-editor";
import { changedNotice, noticeProblem, type NoticeText } from "@/lib/app-notice";
import { formatRs } from "../../_components/report-utils";
import { errorMessage, loadDefaulterNotice, sendDefaulterNotice, type DefaulterNotice, type LastNotified } from "./defaulter-notice";

export interface BulkNotifyStudent {
  cc: number;
  student_name: string;
  arrears_outstanding?: number;
  months_behind?: number;
  class_name?: string;
  section?: string;
}

const CONCURRENCY = 5;

export function BulkNotifyDefaultersDialog({
  students,
  asOfDate,
  onClose,
  onComplete,
}: {
  students: BulkNotifyStudent[];
  asOfDate: string;
  onClose: () => void;
  onComplete: (results: Record<number, LastNotified>) => void;
}) {
  const [phase, setPhase] = useState<"confirm" | "sending" | "done">("confirm");
  const [completedCount, setCompletedCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [failures, setFailures] = useState<Array<{ cc: number; name: string; error: string }>>([]);
  const [results, setResults] = useState<Record<number, LastNotified>>({});

  // TAFSD-854: the notice for one student at a time; the words are shared by all of them.
  const [at, setAt] = useState(0);
  const [notices, setNotices] = useState<Record<number, DefaulterNotice | string>>({});
  const [text, setText] = useState<NoticeText | null>(null);
  const shownCc = students[at].cc;
  const shown = notices[shownCc];

  useEffect(() => {
    if (shown !== undefined) return;
    let cancelled = false;
    loadDefaulterNotice(shownCc, asOfDate)
      .then((data) => {
        if (cancelled) return;
        setNotices((prev) => ({ ...prev, [shownCc]: data }));
        setText((prev) => prev ?? data.template);
      })
      .catch((err) => {
        if (!cancelled) setNotices((prev) => ({ ...prev, [shownCc]: errorMessage(err, "Could not load the notice preview.") }));
      });
    return () => { cancelled = true; };
  }, [shown, shownCc, asOfDate]);

  const anyNotice = Object.values(notices).find((n): n is DefaulterNotice => typeof n !== "string");
  const saved = anyNotice?.template;
  const cannotSend = !text || !anyNotice || anyNotice.disabled || noticeProblem(text, anyNotice.vars) !== null;

  const total = students.length;
  const totalArrears = students.reduce((acc, s) => acc + (s.arrears_outstanding ?? 0), 0);

  const startSending = async () => {
    if (!text || !saved) return;
    const changed = changedNotice(text, saved);
    setPhase("sending");
    setCompletedCount(0);
    setSuccessCount(0);
    setFailures([]);

    const localResults: Record<number, LastNotified> = {};
    const localFailures: Array<{ cc: number; name: string; error: string }> = [];
    let localSuccess = 0;
    let localCompleted = 0;

    let queueIndex = 0;

    const worker = async () => {
      while (queueIndex < students.length) {
        const item = students[queueIndex++];
        try {
          localResults[item.cc] = { ...(await sendDefaulterNotice(item.cc, asOfDate, changed)), count: 1 };
          localSuccess++;
          setSuccessCount(localSuccess);
        } catch (err) {
          localFailures.push({
            cc: item.cc,
            name: item.student_name,
            error: errorMessage(err, "Failed to send notice."),
          });
          setFailures([...localFailures]);
        } finally {
          localCompleted++;
          setCompletedCount(localCompleted);
        }
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, students.length) }, () => worker());
    await Promise.all(workers);

    setResults(localResults);
    setPhase("done");

    if (localSuccess > 0) {
      toast.success(`Sent notices to ${localSuccess} student ${localSuccess === 1 ? "family" : "families"}.`);
    }
    if (localFailures.length > 0) {
      toast.error(`${localFailures.length} notice${localFailures.length === 1 ? "" : "s"} failed to send.`);
    }
  };

  const handleFinish = () => {
    onComplete(results);
    onClose();
  };

  const progressPercent = total === 0 ? 0 : Math.round((completedCount / total) * 100);

  return (
    <Modal
      title={
        phase === "done"
          ? "Notification Results"
          : phase === "sending"
            ? `Sending Notices (${completedCount}/${total})`
            : `Notify ${total} Selected ${total === 1 ? "Family" : "Families"}`
      }
      subtitle={`Posts outstanding fee notices on the parent app notice board. Figures as of ${asOfDate}.`}
      icon={BellRing}
      onClose={() => {
        if (phase === "done") handleFinish();
        else if (phase === "confirm") onClose();
      }}
      closeOnBackdrop={false}
      footer={
        phase === "confirm" ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={startSending} disabled={cannotSend}>
              <Send className="h-3.5 w-3.5" />
              Notify All Selected ({total})
            </Button>
          </>
        ) : phase === "sending" ? (
          <p className="text-xs font-medium text-ink-3">Please wait while notifications are being dispatched...</p>
        ) : (
          <Button variant="primary" onClick={handleFinish}>Done</Button>
        )
      }
    >
      <div className="space-y-4">
          {phase === "confirm" && (
            <>
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-sunken border border-line">
                <div>
                  <span className="text-xs font-medium text-ink-3 tracking-wider block">
                    Students Selected
                  </span>
                  <span className="text-lg font-extrabold text-ink tabular-nums">
                    {total.toLocaleString()}
                  </span>
                </div>
                {totalArrears > 0 && (
                  <div>
                    <span className="text-xs font-medium text-ink-3 tracking-wider block">
                      Total Outstanding
                    </span>
                    <span className="text-lg font-extrabold text-bad tabular-nums">
                      {formatRs(totalArrears)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-[13px] font-medium text-ink-2">
                    {students[at].student_name} (C.C. # {shownCc})
                  </p>
                  {total > 1 && (
                    <div className="flex shrink-0 items-center gap-1 text-[12px] tabular-nums text-ink-3">
                      <IconButton icon={ChevronLeft} label="Previous student's notice" disabled={at === 0} onClick={() => setAt(at - 1)} />
                      {at + 1} of {total}
                      <IconButton icon={ChevronRight} label="Next student's notice" disabled={at === total - 1} onClick={() => setAt(at + 1)} />
                    </div>
                  )}
                </div>
                {typeof shown === "string" ? (
                  <p className="flex items-start gap-2 text-sm text-bad">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {shown}
                  </p>
                ) : !shown || !text || !saved ? (
                  <div className="flex items-center justify-center py-10 text-sm text-ink-3">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Preparing the notice…
                  </div>
                ) : (
                  <NoticeEditor text={text} saved={saved} vars={shown.vars} canEdit={shown.can_edit} onChange={setText} />
                )}
                {anyNotice?.disabled && (
                  <p className="rounded-xl bg-warn-tint p-3 text-sm text-warn">
                    Fee defaulter notices are switched off on Notification Templates. Turn them on there to send.
                  </p>
                )}
              </div>

              <div className="space-y-1.5 rounded-xl border border-line bg-sunken p-4 text-xs leading-relaxed text-ink-2">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <Send className="h-3.5 w-3.5" /> What happens when you send?
                </p>
                <p>
                  Each family will receive an individual in-app notice and push notification populated with their child&apos;s specific arrears and late payment surcharge.
                </p>
                <p>Notices skip the super-admin review queue and deliver immediately to the parent app.</p>
              </div>

              {/* Quick preview list of first few students */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink-3 tracking-wider block">
                  Students ({total})
                </span>
                <div className="max-h-36 overflow-y-auto divide-y divide-line border border-line rounded-xl p-1 text-xs">
                  {students.slice(0, 15).map((s) => (
                    <div key={s.cc} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-ink truncate">
                        {s.student_name} <span className="text-ink-3 font-normal text-xs">(C.C. # {s.cc})</span>
                      </span>
                      {s.arrears_outstanding != null && (
                        <span className="font-semibold text-ink-2 shrink-0">
                          {formatRs(s.arrears_outstanding)}
                        </span>
                      )}
                    </div>
                  ))}
                  {students.length > 15 && (
                    <div className="px-2.5 py-1.5 text-xs text-ink-3 text-center font-semibold">
                      +{students.length - 15} more students
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {phase === "sending" && (
            <div className="py-6 space-y-5 text-center">
              <div className="mx-auto w-12 h-12 rounded-xl bg-brand/10 flex items-center justify-center text-brand animate-pulse">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">
                  Sending notifications...
                </p>
                <p className="text-xs text-ink-3">
                  {completedCount} of {total} completed ({progressPercent}%)
                </p>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-fill rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-brand h-2.5 rounded-full transition-colors duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-center gap-4 text-xs font-semibold">
                <span className="text-ok flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {successCount} sent
                </span>
                {failures.length > 0 && (
                  <span className="text-bad flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5" /> {failures.length} failed
                  </span>
                )}
              </div>
            </div>
          )}

          {phase === "done" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-ok-tint border border-ok/20 text-center space-y-1">
                <CheckCircle2 className="h-8 w-8 text-ok mx-auto" />
                <h4 className="text-sm font-semibold text-ok">
                  {successCount} of {total} notices delivered
                </h4>
                <p className="text-xs text-ok">
                  Parent app notice boards have been updated with outstanding fee figures.
                </p>
              </div>

              {failures.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-bad tracking-wider block">
                    Failures ({failures.length})
                  </span>
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-bad/20 bg-bad-tint p-2 space-y-1 text-xs">
                    {failures.map((f) => (
                      <div key={f.cc} className="flex items-start justify-between gap-2 text-bad">
                        <span className="font-semibold truncate">{f.name} (C.C. # {f.cc})</span>
                        <span className="text-xs text-bad shrink-0">{f.error}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
    </Modal>
  );
}
