"use client";

import { Scale } from "lucide-react";
import { PaperPicker, type PdfPaper } from "../../_components/pdf-paper";
import {
  ExportDialog,
  FORMAT_OPTIONS,
  GROUP_OPTIONS,
  OptionCheck,
  OptionChoice,
  type ExportFormat,
  type GroupChoice,
} from "../../_components/export-dialog";

export type FeePositionLayout = "detail" | "monthly" | "summary";

/** TAFSD-674: the dialog's choices, held in the page URL. */
export interface FeePositionOptions {
  layout: FeePositionLayout;
  groupBy: GroupChoice;
  includeUnbilledAfterLeaving: boolean;
  format: ExportFormat;
  paper: PdfPaper;
}

export const FEE_POSITION_LAYOUTS: ReadonlyArray<{ id: FeePositionLayout; label: string; hint: string }> = [
  { id: "detail", label: "Student detail", hint: "A row per student: billed, discount, waived; cash and credit; on vouchers, not yet billed." },
  { id: "monthly", label: "Month by month", hint: "A row per student, each group spread over the fee months, so you see which month is behind." },
  { id: "summary", label: "Summary by class", hint: "No student rows: all campuses, then each campus by class, with % recovered." },
];

/**
 * TAFSD-620: Consolidated Fee Position Statement — for the fee heads the page's
 * filters select, what was receivable, what has been recovered against it and
 * what is still owed, side by side, ending in the net balance.
 */
export function FeePositionDialog({
  options,
  onChange,
  exporting,
  onCancel,
  onExport,
}: {
  options: FeePositionOptions;
  onChange: (patch: Partial<FeePositionOptions>) => void;
  exporting: boolean;
  onCancel: () => void;
  onExport: () => void;
}) {
  const { layout, groupBy, includeUnbilledAfterLeaving, format, paper } = options;
  return (
    <ExportDialog
      title="Consolidated Fee Position"
      description="Receivables, recoveries and balance for these fee months and filters, ending in the net balance."
      icon={Scale}
      exporting={exporting}
      onCancel={onCancel}
      onExport={onExport}
    >
      <OptionChoice label="Layout" value={layout} options={FEE_POSITION_LAYOUTS} onChange={(v) => onChange({ layout: v })} />
      {layout !== "summary" && (
        <OptionChoice label="Group by" value={groupBy} options={GROUP_OPTIONS} columns={4} onChange={(v) => onChange({ groupBy: v })} />
      )}
      <OptionCheck
        label="Count fees never billed to students who have left"
        hint="Off: fee heads of left, graduated or expelled students that were never put on a voucher are left out, since they will never be billed. The sheet says how much was left out."
        checked={includeUnbilledAfterLeaving}
        onChange={(v) => onChange({ includeUnbilledAfterLeaving: v })}
      />
      <OptionChoice label="Format" value={format} options={FORMAT_OPTIONS} columns={3} onChange={(v) => onChange({ format: v })} />
      {format === "pdf" && <PaperPicker paper={paper} onChange={(p) => onChange({ paper: p })} />}
    </ExportDialog>
  );
}
