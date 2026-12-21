"use client";

/**
 * TAFSD-720: where a run's employees stand on being paid. A run's own status
 * reads "Complete" once every line is finalized, which says nothing about who
 * has been paid, so the list and the run page show this instead.
 *
 *   pending    — not finalized yet
 *   toPay      — finalized, not paid (Settle Payment / Disburse All)
 *   partlyPaid — TAFSD-814: paid in transactions, a balance still owed
 *   paid       — paid in full
 */
export type PaymentCounts = { lines: number; finalized: number; paid: number; partly_paid?: number };

export function splitCounts({ lines, finalized, paid, partly_paid = 0 }: PaymentCounts) {
  return {
    paid,
    partlyPaid: partly_paid,
    toPay: Math.max(finalized - paid - partly_paid, 0),
    pending: Math.max(lines - finalized, 0),
    lines,
  };
}

/** One word for the run: Paid, To pay, Incomplete (or Empty). */
export function PaymentStatusBadge({ counts }: { counts: PaymentCounts }) {
  const { paid, partlyPaid, toPay, pending, lines } = splitCounts(counts);
  const [label, tone, dot] =
    lines === 0
      ? ["No employees", "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400", "bg-zinc-400"]
      : pending > 0
        ? ["Incomplete", "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400", "bg-amber-500"]
        : toPay > 0
          ? [`${toPay} to pay`, "bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-400", "bg-sky-500"]
          : partlyPaid > 0
            ? [`${partlyPaid} partly paid`, "bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400", "bg-orange-500"]
            : ["All paid", "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400", "bg-emerald-500"];
  const title =
    lines === 0
      ? undefined
      : `${paid} paid${partlyPaid > 0 ? ` · ${partlyPaid} partly paid, balance owed` : ""} · ${toPay} finalized, not paid yet · ${pending} not finalized (of ${lines})`;
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

/** A thin bar split into paid / to pay / pending, with the counts under it. */
export function PaymentBar({
  counts,
  className = "",
  showCounts = true,
}: {
  counts: PaymentCounts;
  className?: string;
  /** Off where the counts are already spelled out next to the bar. */
  showCounts?: boolean;
}) {
  const { paid, partlyPaid, toPay, pending, lines } = splitCounts(counts);
  if (lines === 0) return null;
  const pct = (n: number) => `${(n / lines) * 100}%`;
  return (
    <span className={`block ${className}`}>
      <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" aria-hidden>
        <span className="bg-emerald-500" style={{ width: pct(paid) }} />
        <span className="bg-orange-400" style={{ width: pct(partlyPaid) }} />
        <span className="bg-sky-400" style={{ width: pct(toPay) }} />
        <span className="bg-amber-400" style={{ width: pct(pending) }} />
      </span>
      {showCounts && (
        <span className="mt-1 flex flex-wrap gap-x-2 text-[11px] leading-tight whitespace-nowrap">
          <span className="text-emerald-700 dark:text-emerald-400">{paid}/{lines} paid</span>
          {partlyPaid > 0 && <span className="text-orange-700 dark:text-orange-400">{partlyPaid} partly paid</span>}
          {toPay > 0 && <span className="text-sky-700 dark:text-sky-400">{toPay} to pay</span>}
          {pending > 0 && <span className="text-amber-700 dark:text-amber-400">{pending} not finalized</span>}
        </span>
      )}
    </span>
  );
}
