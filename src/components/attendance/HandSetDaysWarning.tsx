"use client";

import { useId } from "react";
import { AlertTriangle } from "lucide-react";
import { Banner, Checkbox, FieldLabel, cx, inputBox } from "@/components/ui";
import { handSetDayLabel, type HandSetDay } from "@/lib/leaves.service";

/**
 * TAFSD-895: a leave never changes attendance HR set by hand. One paid sick
 * leave stayed Absent for 18 days because HR had set those days by hand first,
 * and the form didn't say so plainly. Mark leave and the review screen list the
 * hand-set days with what they were set to. Going ahead takes a tick and then
 * a reason, which is saved in the audit log.
 */
export function HandSetDaysWarning({
  days,
  confirmed,
  onConfirm,
  reason,
  onReason,
  action,
}: {
  days: HandSetDay[];
  confirmed: boolean;
  /** Omit to show the warning without the tick (nothing to confirm). */
  onConfirm?: (confirmed: boolean) => void;
  /** Once ticked, why HR goes ahead. Omit onReason to ask for no reason. */
  reason?: string;
  onReason?: (reason: string) => void;
  /** What the tick confirms: "Mark the leave", "Approve". */
  action: string;
}) {
  const reasonId = useId();
  if (!days.length) return null;
  const one = days.length === 1;
  return (
    <Banner tone="warn" icon={AlertTriangle} title={`${days.length} day${one ? " was" : "s were"} already set by hand`}>
      <p>
        A leave never changes attendance set by hand, so {one ? "this day keeps" : "these days keep"} what{" "}
        {one ? "it was" : "they were"} set to:
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {days.map((day) => (
          <li key={day.date}>{handSetDayLabel(day)}</li>
        ))}
      </ul>
      {onConfirm && (
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-ink">
          <span className="mt-0.5">
            <Checkbox checked={confirmed} onChange={onConfirm} />
          </span>
          <span>
            {action} anyway. {one ? "This day stays as it is." : "These days stay as they are."}
          </span>
        </label>
      )}
      {onConfirm && confirmed && onReason && (
        <div className="mt-3">
          <FieldLabel htmlFor={reasonId}>Why go ahead anyway?</FieldLabel>
          <textarea
            id={reasonId}
            value={reason ?? ""}
            onChange={(e) => onReason(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Saved in the audit log. The employee does not see it."
            className={cx(inputBox, "block w-full px-3 py-2")}
          />
        </div>
      )}
    </Banner>
  );
}
