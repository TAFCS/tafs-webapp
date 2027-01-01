"use client";

import { useId } from "react";
import { AlertTriangle } from "lucide-react";
import { Banner, FieldLabel, cx, inputBox } from "@/components/ui";
import { handSetDayLabel, type HandSetChoice, type HandSetDay } from "@/lib/leaves.service";

/**
 * TAFSD-895: a leave doesn't change attendance HR set by hand on its own. One
 * paid sick leave stayed Absent for 18 days because HR had set those days by
 * hand first, and the form didn't say so plainly. Mark leave and the review
 * screen list the hand-set days with what they were set to, and HR chooses:
 * change them to the leave, or keep them as they are (a day the employee
 * actually came in). Either way HR writes why, which goes in the audit log.
 */
export function HandSetDaysWarning({
  days,
  choice,
  onChoice,
  changeTo,
  reason,
  onReason,
}: {
  days: HandSetDay[];
  choice: HandSetChoice | null;
  /** Omit to show the warning without the choice (nothing to decide). */
  onChoice?: (choice: HandSetChoice) => void;
  /** What the days become if changed, e.g. "Sick Leave". Null until the pay is chosen. */
  changeTo: string | null;
  /**
   * Once chosen, why. Omit onReason against an older backend, which can't
   * change the days or save the reason: then only "keep" is offered.
   */
  reason?: string;
  onReason?: (reason: string) => void;
}) {
  const reasonId = useId();
  const name = useId();
  if (!days.length) return null;
  const one = days.length === 1;
  const canChange = !!onReason;
  const options: { value: HandSetChoice; label: string; hint: string }[] = [
    ...(canChange
      ? [{
          value: "change" as const,
          label: `Change ${one ? "it" : "them"} to ${changeTo ?? "this leave"}`,
          hint: "What was set by hand is replaced",
        }]
      : []),
    {
      value: "keep",
      label: `Keep ${one ? "it as it is" : "them as they are"}`,
      hint: "For a day the employee actually came in",
    },
  ];
  return (
    <Banner tone="warn" icon={AlertTriangle} title={`${days.length} day${one ? " was" : "s were"} already set by hand`}>
      <p>{one ? "This day was" : "These days were"} set by hand in attendance:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {days.map((day) => (
          <li key={day.date}>{handSetDayLabel(day)}</li>
        ))}
      </ul>
      {onChoice && (
        <fieldset className="mt-3">
          <legend className="mb-1.5 text-ink">
            {canChange ? `Do you want to change ${one ? "it" : "them"} to this leave?` : "The leave won't change them."}
          </legend>
          <div className={cx("grid gap-2", options.length > 1 && "sm:grid-cols-2")}>
            {options.map((opt) => (
              <label
                key={opt.value}
                className={cx(
                  "cursor-pointer rounded-lg border px-3 py-2 text-ink transition-colors",
                  choice === opt.value ? "border-brand bg-brand-tint" : "border-line bg-white hover:border-line-strong",
                )}
              >
                <input
                  type="radio"
                  name={name}
                  className="sr-only"
                  checked={choice === opt.value}
                  onChange={() => onChoice(opt.value)}
                />
                <span className="block font-medium">{opt.label}</span>
                <span className="block text-xs text-ink-3">{opt.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {onChoice && choice && onReason && (
        <div className="mt-3">
          <FieldLabel htmlFor={reasonId}>
            {choice === "change" ? `Why change ${one ? "it" : "them"}?` : `Why keep ${one ? "it" : "them"}?`}
          </FieldLabel>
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
