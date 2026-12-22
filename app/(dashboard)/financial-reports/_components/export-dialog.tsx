"use client";

import type { ReactNode } from "react";
import { Download, Loader2, type LucideIcon } from "lucide-react";
import { Button, Modal } from "@/components/ui";

/**
 * TAFSD-674: the shell every Financial Reports export dialog shares. The
 * options inside are controlled by the page and live in its URL, so a quick
 * report can pre-set them and a shared link opens with the same choices.
 */
export function ExportDialog({
  title,
  description,
  icon: Icon,
  exporting,
  onCancel,
  onExport,
  children,
  exportLabel = "Export",
  wide = false,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  exporting: boolean;
  onCancel: () => void;
  onExport: () => void;
  children: ReactNode;
  exportLabel?: string;
  wide?: boolean;
}) {
  return (
    <Modal title={title} subtitle={description} icon={Icon} width={wide ? 512 : 448} onClose={onCancel}
      closeOnBackdrop={false}
      footer={<>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={onExport} disabled={exporting} title={exporting ? "Preparing the download" : undefined}>
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exportLabel}
        </Button>
      </>}>
      <div className="space-y-4">{children}</div>
    </Modal>
  );
}

const choiceCls = (active: boolean) =>
  active
    ? "border-brand bg-sunken text-ink"
    : "border-line text-ink-2 hover:bg-sunken";

/** A labelled set of mutually exclusive choices, optionally with a hint each. */
export function OptionChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 1,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
  columns?: 1 | 2 | 3 | 4;
}) {
  const grid = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" }[columns];
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-ink-3">{label}</span>
      <div className={`grid ${grid} gap-2`}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={value === option.id}
            className={`min-h-10 px-3 py-2 rounded-xl border text-left transition-colors ${choiceCls(value === option.id)}`}
          >
            <span className="block text-sm font-semibold">{option.label}</span>
            {option.hint && <span className="block text-xs font-medium opacity-70">{option.hint}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A checkbox with a title and a one-line explanation. */
export function OptionCheck({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-brand"
      />
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {hint && <span className="block text-xs font-medium text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}

export type ExportFormat = "xlsx" | "pdf" | "csv";
export const FORMAT_OPTIONS: ReadonlyArray<{ id: ExportFormat; label: string }> = [
  { id: "xlsx", label: "Excel" },
  { id: "pdf", label: "PDF" },
  { id: "csv", label: "CSV" },
];
export const GROUP_OPTIONS = [
  { id: "none", label: "None" },
  { id: "class", label: "Class" },
  { id: "section", label: "Section" },
  { id: "family", label: "Family" },
] as const;
export type GroupChoice = (typeof GROUP_OPTIONS)[number]["id"];
/** "none" in the URL, nothing sent to the API. */
export const groupParam = (g: string): string | undefined => (g && g !== "none" ? g : undefined);
