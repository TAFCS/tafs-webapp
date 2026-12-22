/**
 * Severity bands for the Defaulters report.
 *
 * Mirrors tafs-backend/src/modules/financial-reports/defaulter-severity.ts.
 * Keep the two in sync — the backend decides the band, this decides how it looks.
 *
 * A student appears on this report only if their voucher situation says so:
 *  ARREARS  — an active voucher already carries real, previously-charged
 *             arrears (voucher_arrear_surcharges rows). months_behind counts
 *             distinct arrear months, which is also the number of Rs 1,000
 *             surcharges already charged on it. DEFAULTER (2 months) is the
 *             school's escalation threshold.
 *  EXPIRING — a single-fee_date voucher (no bundled arrears) whose own
 *             status is EXPIRED — not an arrear yet, but about to become one
 *             the moment the next voucher rolls it forward. months_behind is
 *             always 0 for this category, and it is deliberately kept
 *             outside the WATCH..CRITICAL ramp — it is a warning, not a
 *             severity level.
 *
 * Colour is never the only channel: every band is rendered alongside its
 * numeric months-behind (or "Expired bill"), and the row carries a left border
 * accent as well as a tint, because the WATCH/DEFAULTER tints are hard to
 * tell apart in dark mode.
 */

export type SeverityBand = "EXPIRING" | "WATCH" | "DEFAULTER" | "SEVERE" | "CRITICAL";

export type SeverityBandSpec = {
  id: SeverityBand;
  label: string;
  monthsLabel: string;
  /** Stat-tile and chip surface. */
  chip: string;
  /** Row tint + left accent. */
  row: string;
  /** Solid fill for the stacked distribution bar. */
  bar: string;
  /** Text-only accent for counts. */
  text: string;
};

export const SEVERITY_BANDS: SeverityBandSpec[] = [
  {
    id: "EXPIRING",
    // Shown to staff as "Expired bill": the voucher is already past its expiry
    // date unpaid, so "Expiring" read as if there were still time.
    label: "Expired bill",
    monthsLabel: "unpaid, past expiry date",
    // Blue/slate, deliberately outside the red WATCH..CRITICAL ramp — this is
    // an early warning, not a severity level.
    chip: "bg-brand-tint text-brand",
    row: "border-l-4 border-l-brand bg-brand-tint",
    bar: "bg-brand",
    text: "text-brand",
  },
  {
    id: "WATCH",
    label: "Watch",
    monthsLabel: "1 month",
    chip: "bg-warn-tint text-warn",
    row: "border-l-4 border-l-warn bg-warn-tint",
    bar: "bg-warn",
    text: "text-warn",
  },
  {
    id: "DEFAULTER",
    label: "Defaulter",
    monthsLabel: "2 months",
    chip: "bg-bad-tint text-bad",
    row: "border-l-4 border-l-bad bg-bad-tint",
    bar: "bg-highlight",
    text: "text-bad",
  },
  {
    id: "SEVERE",
    label: "Severe",
    monthsLabel: "3 months",
    chip: "bg-bad-tint text-bad",
    row: "border-l-4 border-l-bad bg-bad-tint",
    bar: "bg-bad",
    text: "text-bad",
  },
  {
    id: "CRITICAL",
    label: "Critical",
    monthsLabel: "4+ months",
    chip: "bg-bad text-white",
    row: "border-l-4 border-l-bad bg-bad-tint",
    bar: "bg-brand-ink",
    text: "text-bad",
  },
];

export const SEVERITY_BY_ID: Record<SeverityBand, SeverityBandSpec> =
  Object.fromEntries(SEVERITY_BANDS.map((b) => [b.id, b])) as Record<
    SeverityBand,
    SeverityBandSpec
  >;

/** Payment-strip cell colours, keyed by state. */
export const STRIP_STATE = {
  not_billed: "bg-fill",
  paid: "bg-ok",
  partial: "bg-warn",
  unpaid: "bg-line-strong",
} as const;

/**
 * A month actually recorded as an arrear on the voucher ledger — NOT merely
 * "unpaid and dated before as_of". A head can be unpaid and in the past yet
 * never have been rolled into a voucher as an arrear (one month of a
 * whole-year advance bill that hasn't been superseded yet); that renders
 * STRIP_STATE.unpaid (grey), not red.
 */
export const STRIP_ARREAR = "bg-bad";

export type StripCellState = keyof typeof STRIP_STATE;
