"use client";

import { PaidOutside, PaidOutsideVia } from "@/lib/hr.service";

/**
 * TAFSD-742: money that already reached the employee outside payroll (a bank
 * transfer, cash or a cheque). Recording it marks the amount paid on the day
 * it was sent, so payroll never pays it again.
 */

export const PAID_VIA_OPTIONS: { value: PaidOutsideVia; label: string }[] = [
  { value: "IBFT", label: "IBFT / bank transfer" },
  { value: "CASH", label: "Cash" },
  { value: "CHEQUE", label: "Cheque" },
];

/** Today in Pakistan, YYYY-MM-DD. */
export function pktTodayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
}

export function emptyPaidOutside(): PaidOutside {
  return { paid_on: pktTodayKey(), paid_via: "IBFT", reference: "" };
}

export function paidOutsideReady(p: PaidOutside): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(p.paid_on) && p.paid_on <= pktTodayKey();
}

/** What the API takes: the reference left out when blank. */
export function paidOutsidePayload(p: PaidOutside): PaidOutside {
  const reference = p.reference?.trim();
  return { paid_on: p.paid_on, paid_via: p.paid_via, ...(reference ? { reference } : {}) };
}

const input = "w-full h-9 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm";
const label = "text-[10px] font-bold text-zinc-500 uppercase tracking-wide";

export function PaidOutsideFields({ idPrefix, value, onChange }: { idPrefix: string; value: PaidOutside; onChange: (next: PaidOutside) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-on`} className={label}>
          Date sent
        </label>
        <input
          id={`${idPrefix}-on`}
          type="date"
          max={pktTodayKey()}
          value={value.paid_on}
          onChange={(e) => onChange({ ...value, paid_on: e.target.value })}
          className={input}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-via`} className={label}>
          Paid by
        </label>
        <select
          id={`${idPrefix}-via`}
          value={value.paid_via}
          onChange={(e) => onChange({ ...value, paid_via: e.target.value as PaidOutsideVia })}
          className={input}
        >
          {PAID_VIA_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-ref`} className={label}>
          Reference (optional)
        </label>
        <input
          id={`${idPrefix}-ref`}
          value={value.reference ?? ""}
          maxLength={100}
          onChange={(e) => onChange({ ...value, reference: e.target.value })}
          placeholder={value.paid_via === "CHEQUE" ? "Cheque no." : "Transaction ID"}
          className={input}
        />
      </div>
    </div>
  );
}
