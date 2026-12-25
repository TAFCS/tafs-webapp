import type { ReactNode } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cx } from "@/components/ui";

/**
 * TAFSD-853: the page parts every financial report shares, in the Defaulters
 * order: header, quick reports, toolbar, ReportTiles, ReportNotes, ReportTable.
 */

/** A report's column heading and cell, sized as on Defaulters. */
export const TH = "px-3 py-3 text-xs font-medium text-ink-3 whitespace-nowrap";

export function ReportTiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

const NOTE_TONE = {
  neutral: "border-line bg-sunken text-ink-2",
  info: "border-brand/20 bg-brand-tint text-brand",
  warn: "border-warn/20 bg-warn-tint text-warn",
  bad: "border-bad/20 bg-bad-tint text-bad",
};

export function ReportNote({ tone = "neutral", icon: Icon, children }: { tone?: keyof typeof NOTE_TONE; icon: LucideIcon; children: ReactNode }) {
  return (
    <div className={cx("flex items-start gap-3 rounded-xl border p-4 text-sm", NOTE_TONE[tone])}>
      <Icon className={cx("mt-0.5 h-5 w-5 shrink-0", tone === "neutral" && "text-ink-3")} />
      <p>{children}</p>
    </div>
  );
}

/** The report's table: its count, the rows (or loading / nothing found), then the pages. */
export function ReportTable({ count, note, loading, loadingText, empty, pager, children }: {
  /** "1,204 deposits" */
  count?: string;
  note?: ReactNode;
  loading: boolean;
  loadingText?: string;
  /** What to say when there are no rows; false when there are some. */
  empty: string | false;
  pager?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-canvas">
      {count !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-6 py-3">
          <span className="text-sm font-semibold text-ink-2">{loading ? "Loading…" : count}</span>
          {note && <span className="text-xs font-medium text-ink-3">{note}</span>}
        </div>
      )}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
          {loadingText && <p className="text-xs font-medium text-ink-3">{loadingText}</p>}
        </div>
      ) : empty ? (
        <p className="px-6 py-20 text-center text-sm font-semibold text-ink-3">{empty}</p>
      ) : (
        <div className="overflow-x-auto">{children}</div>
      )}
      {pager}
    </div>
  );
}
