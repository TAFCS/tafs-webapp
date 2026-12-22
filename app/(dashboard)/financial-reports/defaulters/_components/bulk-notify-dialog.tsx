"use client";

import { useState } from "react";
import { AlertCircle, BellRing, CheckCircle2, Loader2, Send, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { formatRs } from "../../_components/report-utils";
import type { LastNotified } from "./notify-defaulter-dialog";

export interface BulkNotifyStudent {
  cc: number;
  student_name: string;
  arrears_outstanding?: number;
  months_behind?: number;
  class_name?: string;
  section?: string;
}

function errorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(message) ? message.join(" ") : message || fallback;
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

  const total = students.length;
  const totalArrears = students.reduce((acc, s) => acc + (s.arrears_outstanding ?? 0), 0);

  const startSending = async () => {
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
          const { data } = await api.post(`/v1/financial-reports/defaulters/${item.cc}/notify`, {
            as_of_date: asOfDate,
          });
          localResults[item.cc] = {
            sent_at: data.data.sent_at,
            sent_by_name: data.data.sent_by_name,
            count: 1,
          };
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-ink"
      onClick={() => phase !== "sending" && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-notify-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-canvas border border-line rounded-xl w-full max-w-lg shadow-window overflow-hidden animate-in fade-in duration-150"
      >
        {/* Header */}
        <div className="p-6 border-b border-line flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 text-brand shrink-0">
            <BellRing className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 id="bulk-notify-title" className="text-lg font-semibold text-ink truncate">
              {phase === "done"
                ? "Notification Results"
                : phase === "sending"
                  ? `Sending Notices (${completedCount}/${total})`
                  : `Notify ${total} Selected ${total === 1 ? "Family" : "Families"}`}
            </h3>
            <p className="text-xs text-ink-3 mt-0.5">
              Posts outstanding fee notices on the parent app notice board. Figures as of {asOfDate}.
            </p>
          </div>
          {phase !== "sending" && (
            <button
              onClick={phase === "done" ? handleFinish : onClose}
              aria-label="Close"
              className="text-ink-3 hover:text-ink-2 p-1 rounded-lg"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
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

              <div className="rounded-xl p-4 bg-brand-tint border border-brand/20 text-xs text-brand space-y-1.5 leading-relaxed">
                <p className="font-semibold flex items-center gap-1.5 text-brand">
                  <Send className="h-3.5 w-3.5" /> What happens when you send?
                </p>
                <p>
                  Each family will receive an individual in-app notice and push notification populated with their child&apos;s specific arrears and late payment surcharge.
                </p>
                <p className="text-xs text-brand">
                  Notices skip the super-admin review queue and deliver immediately to the parent app.
                </p>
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

        {/* Footer */}
        <div className="p-6 border-t border-line flex items-center justify-end gap-2.5 bg-sunken">
          {phase === "confirm" && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 h-10 rounded-xl text-xs font-semibold text-ink-2 hover:text-ink bg-canvas border border-line transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={startSending}
                className="flex items-center gap-2 px-5 h-10 rounded-xl text-xs font-semibold text-white bg-brand hover:bg-brand/90 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                Notify All Selected ({total})
              </button>
            </>
          )}

          {phase === "sending" && (
            <p className="text-xs font-medium text-ink-3 animate-pulse">
              Please wait while notifications are being dispatched...
            </p>
          )}

          {phase === "done" && (
            <button
              type="button"
              onClick={handleFinish}
              className="px-6 h-10 rounded-xl text-xs font-semibold text-white bg-ok hover:bg-ok transition-colors"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
