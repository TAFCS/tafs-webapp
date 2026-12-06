"use client";

import { Receipt } from "lucide-react";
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

/** fee: the month the fee head was billed for; deposit: the month the money came in. */
export type RecoveriesMonthBy = "fee" | "deposit";

/** TAFSD-674: the dialog's choices, held in the page URL. */
export interface RecoveriesOptions {
  monthBy: RecoveriesMonthBy;
  breakdownByHead: boolean;
  groupBy: GroupChoice;
  format: ExportFormat;
  paper: PdfPaper;
}

const MONTH_BY: ReadonlyArray<{ id: RecoveriesMonthBy; label: string; hint: string }> = [
  { id: "fee", label: "Fee month paid for", hint: "The month each fee head was billed for, like the receivables sheet." },
  { id: "deposit", label: "Month received", hint: "The month the money came in." },
];

/**
 * TAFSD-604: Consolidated Recoveries — the deposits in the defaulters /
 * receivables sheet: a row per student who paid, a column per fee month (and
 * per fee head with the breakdown), the money columns, and every deposit's
 * date in REMARKS. Uses the page's filters.
 */
export function ConsolidatedRecoveriesDialog({
  options,
  onChange,
  exporting,
  onCancel,
  onExport,
}: {
  options: RecoveriesOptions;
  onChange: (patch: Partial<RecoveriesOptions>) => void;
  exporting: boolean;
  onCancel: () => void;
  onExport: () => void;
}) {
  const { monthBy, breakdownByHead, groupBy, format, paper } = options;
  return (
    <ExportDialog
      title="Consolidated Recoveries"
      description="What each student paid in this date range, by fee head, in the defaulters sheet format."
      icon={Receipt}
      exporting={exporting}
      onCancel={onCancel}
      onExport={onExport}
    >
      <OptionChoice label="Month columns" value={monthBy} options={MONTH_BY} columns={2} onChange={(v) => onChange({ monthBy: v })} />
      <OptionCheck
        label="Break down by fee head"
        hint="A column per fee head under each month, then the month total."
        checked={breakdownByHead}
        onChange={(v) => onChange({ breakdownByHead: v })}
      />
      <OptionChoice label="Group by" value={groupBy} options={GROUP_OPTIONS} columns={4} onChange={(v) => onChange({ groupBy: v })} />
      <OptionChoice label="Format" value={format} options={FORMAT_OPTIONS} columns={3} onChange={(v) => onChange({ format: v })} />
      {format === "pdf" && <PaperPicker paper={paper} onChange={(p) => onChange({ paper: p })} />}
    </ExportDialog>
  );
}
