"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button, cx, FoldPanel, StatusPill } from "@/components/ui";
import type { PayrollRunLine } from "@/lib/hr.service";
import { STATUTORY_LABELS, stateOf, type StatutoryKey } from "./StatutoryWaiverToggles";

const KEYS: StatutoryKey[] = ["eobi", "sessi", "income_tax"];

interface ItemSummary {
  key: StatutoryKey;
  charged: number;
  waived: number;
  exempt: number;
  /** Lines the switch can affect: everything but profile exemptions. */
  eligible: number;
}

/** Counts per item over the lines the bulk buttons act on. Display only. */
export function summarizeStatutory(lines: PayrollRunLine[]): ItemSummary[] {
  return KEYS.map((key) => {
    let charged = 0;
    let waived = 0;
    let exempt = 0;
    for (const line of lines) {
      const state = stateOf(line, key);
      if (state === "exempt") exempt += 1;
      else if (state === "waived") waived += 1;
      else charged += 1;
    }
    return { key, charged, waived, exempt, eligible: charged + waived };
  });
}

function pct(n: number, total: number) {
  return total > 0 ? `${(n / total) * 100}%` : "0%";
}

/**
 * TAFSD-470: the bulk EOBI / SESSI / income tax controls on the payroll run
 * page, one line until opened (TAFSD-831). Each item shows how many target lines are charged, waived
 * or exempt, and two buttons that call the same bulk action as before. The
 * button matching the current state is shown as done instead of offered.
 * Nothing here decides what gets charged; the server does, as before.
 */
export function StatutoryBulkPanel({
  targets,
  selectedCount,
  canAct,
  busy,
  onBulk,
  onClearSelection,
}: {
  /** The lines the buttons act on: the ticked unfinalized lines, or every unfinalized line. */
  targets: PayrollRunLine[];
  /** How many lines are ticked; 0 means the buttons act on every unfinalized line. */
  selectedCount: number;
  /** Permission, a real run, and at least one unfinalized line. */
  canAct: boolean;
  /** `${key}:${waive}` of the bulk call in flight, as the page tracks it. */
  busy: string | null;
  onBulk: (key: StatutoryKey, waive: boolean) => void;
  onClearSelection: () => void;
}) {
  const [open, setOpen] = useState(false);
  const total = targets.length;
  const items = summarizeStatutory(targets);
  const selected = selectedCount > 0;
  const headline = (item: ItemSummary) =>
    item.eligible === 0
      ? `all ${item.exempt} exempt`
      : item.waived === 0
        ? `all ${item.eligible} charged`
        : item.charged === 0
          ? `all ${item.eligible} waived`
          : `${item.charged} of ${item.eligible} charged`;

  return (
    <FoldPanel
      title={canAct ? "Statutory deductions this cycle" : "What the statutory labels mean"}
      summary={canAct ? items.map((i) => `${STATUTORY_LABELS[i.key]}: ${headline(i)}`).join(" · ") : undefined}
      // Ticking lines is how a bulk change starts, so the buttons show without another click.
      open={open || (canAct && selected)}
      onToggle={() => setOpen((o) => !o)}
      aside={
        canAct && selected ? (
          <StatusPill tone="highlight">
            {total} line{total === 1 ? "" : "s"} selected
            <button type="button" onClick={onClearSelection} className="font-semibold text-brand hover:underline">
              Clear selection
            </button>
          </StatusPill>
        ) : undefined
      }
    >
      {canAct && (
        <div className="px-4 pt-3">
          <p className="text-[12px] text-ink-3">
            {selected
              ? `Buttons change only the ${total} ticked line${total === 1 ? "" : "s"}, for this cycle only. Clear the selection to act on every unfinalized line.`
              : `Buttons change all ${total} unfinalized line${total === 1 ? "" : "s"}, for this cycle only. Finalized lines and employee profiles are not touched.`}
          </p>
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const label = STATUTORY_LABELS[item.key];
              return (
                <li key={item.key} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-2.5">
                  <span className="w-24 text-[13px] font-semibold text-ink">{label}</span>
                  <span className="min-w-[180px] flex-1">
                    <span className="flex h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden>
                      <span className="bg-ok" style={{ width: pct(item.charged, total) }} />
                      <span className="bg-warn" style={{ width: pct(item.waived, total) }} />
                      <span className="bg-line-strong" style={{ width: pct(item.exempt, total) }} />
                    </span>
                    <span className="mt-1 block text-[12px] text-ink-2">
                      {item.charged} charged · {item.waived} waived{item.exempt > 0 ? ` · ${item.exempt} exempt on profile` : ""}
                    </span>
                  </span>
                  {item.eligible > 0 && (
                    <span className="flex gap-2">
                      <BulkButton
                        done={item.waived === 0}
                        doneLabel="All charged"
                        label={`Charge all ${item.eligible}`}
                        busy={busy === `${item.key}:false`}
                        disabled={busy !== null}
                        ariaLabel={`Charge ${label} on all ${item.eligible} lines this cycle`}
                        onClick={() => onBulk(item.key, false)}
                      />
                      <BulkButton
                        done={item.charged === 0}
                        doneLabel="All waived"
                        label={`Waive all ${item.eligible}`}
                        busy={busy === `${item.key}:true`}
                        disabled={busy !== null}
                        ariaLabel={`Waive ${label} on all ${item.eligible} lines this cycle`}
                        onClick={() => onBulk(item.key, true)}
                      />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[12px] text-ink-3", canAct && "border-t border-line")}>
        <span className="font-medium text-ink-2">On each line:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-6 items-center gap-1.5 text-ink-2">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" /> EOBI
          </span>
          charged
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-warn-tint px-1.5 text-warn line-through">
            <span className="h-1.5 w-1.5 rounded-full bg-warn" /> EOBI
          </span>
          waived this cycle
        </span>
        <span>EOBI exempt: exempt on the employee&apos;s profile</span>
        <span>Click a label on an unfinalized line to switch it.</span>
      </div>
    </FoldPanel>
  );
}

function BulkButton({
  done,
  doneLabel,
  label,
  busy,
  disabled,
  ariaLabel,
  onClick,
}: {
  done: boolean;
  doneLabel: string;
  label: string;
  busy: boolean;
  disabled: boolean;
  ariaLabel: string;
  onClick: () => void;
}) {
  if (done) {
    // Already the state of every line: show it as done, not as an action.
    return (
      <span className="inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-semibold text-ink-3">
        <Check className="h-3.5 w-3.5" aria-hidden /> {doneLabel}
      </span>
    );
  }
  return (
    <Button size="sm" onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}
