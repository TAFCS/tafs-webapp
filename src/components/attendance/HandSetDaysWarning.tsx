"use client";

import { AlertTriangle } from "lucide-react";
import { Banner, Checkbox } from "@/components/ui";
import { handSetDayLabel, type HandSetDay } from "@/lib/leaves.service";

/**
 * TAFSD-895: a leave never changes attendance HR set by hand. One paid sick
 * leave stayed Absent for 18 days because HR had set those days by hand first,
 * and the form didn't say so plainly. Mark leave and the review screen list the
 * hand-set days with what they were set to, and ask HR to tick before going
 * ahead.
 */
export function HandSetDaysWarning({
  days,
  confirmed,
  onConfirm,
  action,
}: {
  days: HandSetDay[];
  confirmed: boolean;
  /** Omit to show the warning without the tick (nothing to confirm). */
  onConfirm?: (confirmed: boolean) => void;
  /** What the tick confirms: "Mark the leave", "Approve". */
  action: string;
}) {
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
    </Banner>
  );
}
