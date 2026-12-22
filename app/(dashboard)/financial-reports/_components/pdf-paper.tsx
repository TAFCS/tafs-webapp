"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button, Modal } from "@/components/ui";

/**
 * TAFSD-417/425: the paper choice for a school-format PDF, the landscape print
 * of a report's Excel sheet. Shared by every financial report that prints one.
 * The server has the last word: a sheet too wide for A4 comes out on A3, and
 * one too wide even for A3 is refused with a message saying what to cut.
 */

export type PdfPaper = "A4" | "A3";

const PAPER_KEY = "financial-reports-pdf-paper";

/** The last paper picked on this browser, else A4. */
export function loadSavedPaper(): PdfPaper {
  try {
    return window.localStorage.getItem(PAPER_KEY) === "A3" ? "A3" : "A4";
  } catch {
    return "A4";
  }
}

export function savePaper(paper: PdfPaper) {
  try {
    window.localStorage.setItem(PAPER_KEY, paper);
  } catch {
    // Not remembering is fine.
  }
}

/** A4 / A3 buttons, with A4 greyed out when the caller knows it won't fit. */
export function PaperPicker({
  paper,
  onChange,
  tooWideForA4 = false,
  note,
}: {
  paper: PdfPaper;
  onChange: (paper: PdfPaper) => void;
  tooWideForA4?: boolean;
  /** Shown under the buttons when A4 isn't ruled out. */
  note?: React.ReactNode;
}) {
  const chosen: PdfPaper = tooWideForA4 ? "A3" : paper;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-ink-3">Paper (landscape)</span>
      <div className="grid grid-cols-2 gap-2">
        {(["A4", "A3"] as const).map((p) => {
          const disabled = p === "A4" && tooWideForA4;
          return (
            <button
              key={p}
              type="button"
              disabled={disabled}
              onClick={() => onChange(p)}
              aria-pressed={chosen === p}
              className={`h-10 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                chosen === p
                  ? "border-brand bg-sunken text-ink"
                  : "border-line text-ink-2 hover:bg-sunken"
              }`}
            >
              {p}
            </button>
          );
        })}
      </div>
      {tooWideForA4 ? (
        <p className="text-xs font-medium text-warn">
          Too many columns to fit A4, so this prints on A3. Fewer months back or fewer columns brings A4 back.
        </p>
      ) : (
        <p className="text-xs font-medium text-ink-3">
          {note ?? "If the columns don't fit A4, the file comes out on A3. If they don't fit A3 either, narrow the filters or export Excel."}
        </p>
      )}
    </div>
  );
}

/** The paper question on its own, for reports whose PDF has no other options. */
export function PdfPaperDialog({
  reportName,
  onCancel,
  onExport,
}: {
  /** "Fee Heads by fee date", shown in the title. */
  reportName: string;
  onCancel: () => void;
  onExport: (paper: PdfPaper) => void;
}) {
  const [paper, setPaper] = useState<PdfPaper>(loadSavedPaper);
  const submit = () => {
    savePaper(paper);
    onExport(paper);
  };
  return (
    <Modal title={"Print " + reportName} subtitle="The Excel sheet as a landscape PDF." icon={Printer}
      onClose={onCancel} width={400}
      footer={<>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={submit}>Export PDF</Button>
      </>}>
      <PaperPicker paper={paper} onChange={setPaper} />
    </Modal>
  );
}
