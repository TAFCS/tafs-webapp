"use client";

import { Columns3, Download, X } from "lucide-react";
import { PaperPicker, type PdfPaper } from "../../_components/pdf-paper";

export type DefaulterExportFormat = "xlsx" | "csv" | "pdf";
export type { PdfPaper };

/**
 * The defaulters sheet's columns, in sheet order. Keys match the backend's
 * DEFAULTER_COLUMN_KEYS (financial-report-query.dto.ts) — keep the two in sync.
 */
export const DEFAULTER_EXPORT_COLUMNS = [
  { key: "sno", label: "S#" },
  { key: "cc", label: "C.C. #" },
  { key: "gr", label: "G.R. #" },
  { key: "link_to_gr", label: "Link to G.R. # (siblings)" },
  { key: "level", label: "Level" },
  { key: "name", label: "Student name" },
  { key: "status", label: "Status" },
  { key: "contact", label: "Contact (guardian phones)" },
  { key: "last_billed", label: "Last billed (month of the latest voucher)" },
  { key: "not_billed", label: "Not billed yet (due months with no voucher)" },
  { key: "months_unpaid", label: "Months unpaid (billed or not)" },
  { key: "months", label: "Month columns" },
  { key: "amount", label: "Defaulting amount" },
  { key: "remarks", label: "Remarks" },
] as const;
export type DefaulterExportColumn = (typeof DEFAULTER_EXPORT_COLUMNS)[number]["key"];

export const ALL_EXPORT_KEYS: DefaulterExportColumn[] = DEFAULTER_EXPORT_COLUMNS.map((c) => c.key);
const ALL_KEYS = ALL_EXPORT_KEYS;

/**
 * TAFSD-764: the school's standard sheet — every column except the billing
 * ones, which are opt-in. Matches the backend's DEFAULTER_DEFAULT_COLUMN_KEYS:
 * sending no columns gets exactly this.
 */
const BILLING_KEYS: readonly DefaulterExportColumn[] = ["last_billed", "not_billed", "months_unpaid"];
export const DEFAULT_EXPORT_KEYS: DefaulterExportColumn[] = ALL_KEYS.filter((k) => !BILLING_KEYS.includes(k));

/** True when `picked` is the standard sheet, so the request can leave `columns` out. */
export function isDefaultExportColumns(picked: readonly DefaulterExportColumn[]): boolean {
  return picked.length === DEFAULT_EXPORT_KEYS.length && DEFAULT_EXPORT_KEYS.every((k) => picked.includes(k));
}

/**
 * TAFSD-417: each column's Excel width (financial-reports.service.ts
 * buildStudentMonthReport) and how many width units fit across a landscape
 * page at the PDF's smallest shrink (sheet-pdf.ts MIN_SCALE). The server has
 * the last word — a sheet too wide for A4 goes on A3 whatever is picked.
 */
const COLUMN_WIDTH: Record<DefaulterExportColumn, number> = {
  sno: 5, cc: 8, gr: 8, link_to_gr: 14, level: 11, name: 30, status: 11, contact: 24,
  last_billed: 10, not_billed: 16, months_unpaid: 9, months: 0, amount: 15, remarks: 34,
};
const MONTH_COLUMN_WIDTH = 10;
/** EARLIER is wider than a month: the sheet widens it to fit its header (TAFSD-425). */
const EARLIER_COLUMN_WIDTH = 11.5;
const A4_MAX_WIDTH = 231;

/**
 * The sheet's estimated width: the picked columns plus one per month, and the
 * EARLIER and LATER columns, which almost every real sheet has. Counting them
 * keeps A4 from being offered for a sheet the server then moves to A3.
 */
function estimatedWidth(picked: DefaulterExportColumn[], monthsBack: number): number {
  const fixed = picked.reduce((sum, key) => sum + COLUMN_WIDTH[key], 0);
  return fixed + (picked.includes("months") ? (monthsBack + 1) * MONTH_COLUMN_WIDTH + EARLIER_COLUMN_WIDTH : 0);
}
interface Props {
  format: DefaulterExportFormat;
  /** Fee heads inside the month cells: many more columns, so A4 can't be judged here. */
  breakdownByHead?: boolean;
  /** TAFSD-674: the choices live in the page URL, so a quick report can set them. */
  picked: DefaulterExportColumn[];
  monthsBack: number;
  paper: PdfPaper;
  onChange: (patch: { picked?: DefaulterExportColumn[]; monthsBack?: number; paper?: PdfPaper }) => void;
  /** The as-of date, so the dialog can name the months the file will cover. */
  asOfDate: string;
  onCancel: () => void;
  /** Columns in sheet order; `undefined` for the standard sheet (every column but the opt-in billing ones). */
  onExport: (columns: DefaulterExportColumn[] | undefined, monthsBack: number, paper?: PdfPaper) => void;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jun 2026 – Oct 2026" for n months ending at the as-of month. */
function monthRangeLabel(asOfDate: string, n: number): string {
  const [y, m] = asOfDate.split("-").map(Number);
  if (!y || !m) return "";
  const end = y * 12 + (m - 1);
  const start = end - (n - 1);
  const label = (idx: number) => `${MONTH_SHORT[idx % 12]} ${Math.floor(idx / 12)}`;
  return n === 1 ? label(end) : `${label(start)} – ${label(end)}`;
}

/** TAFSD-301: pick which columns the defaulters export carries. */
export function ExportColumnsDialog({
  format,
  breakdownByHead,
  picked,
  monthsBack,
  paper: paperChoice,
  onChange,
  asOfDate,
  onCancel,
  onExport,
}: Props) {
  const isPdf = format === "pdf";
  const tooWideForA4 = estimatedWidth(picked, monthsBack) > A4_MAX_WIDTH;
  // Too many columns for A4: it has to be A3.
  const paper: PdfPaper = tooWideForA4 ? "A3" : paperChoice;
  const setPicked = (next: DefaulterExportColumn[]) => onChange({ picked: next });
  const toggle = (key: DefaulterExportColumn) =>
    setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : ALL_KEYS.filter((k) => k === key || picked.includes(k)));
  const setMonthsBack = (n: number) => onChange({ monthsBack: n });
  const setPaperChoice = (p: PdfPaper) => onChange({ paper: p });

  const submit = () => {
    if (!picked.length) return;
    onExport(isDefaultExportColumns(picked) ? undefined : picked, monthsBack, isPdf ? paper : undefined);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-canvas rounded-xl shadow-window w-full max-w-md max-h-[90vh] overflow-y-auto border border-line">
        <div className="px-6 py-4 border-b border-line flex items-start justify-between gap-4 bg-sunken">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 p-2 rounded-xl bg-fill text-ink-2">
              <Columns3 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-ink">
                Columns for the {format === "xlsx" ? "Excel" : format === "pdf" ? "PDF" : "CSV"} file
              </h2>
              <p className="text-xs font-medium text-ink-3 mt-0.5">
                Untick what you don&apos;t need. Your choice is kept in the page link.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-ink-3 hover:text-ink-2 hover:bg-fill"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 flex flex-col gap-1">
          <div className="flex items-center gap-3 mb-2 text-xs font-semibold">
            <button type="button" onClick={() => setPicked(ALL_KEYS)} className="text-ink hover:underline">
              Select all
            </button>
            <button type="button" onClick={() => setPicked(DEFAULT_EXPORT_KEYS)} className="text-ink-3 hover:underline">
              Standard sheet
            </button>
            <button type="button" onClick={() => setPicked([])} className="text-ink-3 hover:underline">
              Clear
            </button>
            <span className="ml-auto text-ink-3">
              {picked.length} of {ALL_KEYS.length}
            </span>
          </div>
          {DEFAULTER_EXPORT_COLUMNS.map((c) => (
            <div key={c.key}>
              <label className="flex items-center gap-3 px-3 py-2 rounded-xl cursor-pointer hover:bg-sunken text-sm font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={picked.includes(c.key)}
                  onChange={() => toggle(c.key)}
                  className="h-4 w-4 accent-brand"
                />
                {c.label}
              </label>
              {/* TAFSD-355: how many month columns, counting back from the as-of month. */}
              {c.key === "months" && picked.includes("months") && (
                <div className="ml-10 mr-3 mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-2">
                  <label htmlFor="months-back">Months back</label>
                  <input
                    id="months-back"
                    type="number"
                    min={1}
                    max={24}
                    value={monthsBack}
                    onChange={(e) => {
                      const n = Math.round(Number(e.target.value));
                      if (Number.isFinite(n)) setMonthsBack(Math.min(24, Math.max(1, n)));
                    }}
                    className="h-8 w-16 px-2 rounded-lg border border-line bg-canvas text-sm tabular-nums"
                  />
                  <span className="text-ink-3">
                    {monthRangeLabel(asOfDate, monthsBack)}; anything older goes in one EARLIER column
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* TAFSD-417: the PDF is a landscape print of the Excel sheet. */}
        {isPdf && (
          <div className="px-6 pb-4">
            <PaperPicker
              paper={paperChoice}
              onChange={setPaperChoice}
              tooWideForA4={tooWideForA4}
              note={
                breakdownByHead
                  ? "The fee head breakdown adds columns. If they don't fit A4, the file comes out on A3. If they don't fit A3 either, lower months back or export Excel."
                  : undefined
              }
            />
          </div>
        )}

        <div className="px-6 py-4 border-t border-line flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-4 rounded-xl text-xs font-semibold text-ink-2 bg-fill hover:bg-fill-2"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!picked.length}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold text-white bg-brand-ink hover:bg-ink-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>
    </div>
  );
}
