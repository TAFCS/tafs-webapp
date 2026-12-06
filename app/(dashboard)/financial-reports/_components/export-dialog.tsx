"use client";

import type { ReactNode } from "react";
import { Download, Loader2, X } from "lucide-react";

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
  icon: React.ElementType;
  exporting: boolean;
  onCancel: () => void;
  onExport: () => void;
  children: ReactNode;
  exportLabel?: string;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-white dark:bg-zinc-950 rounded-2xl shadow-2xl w-full ${wide ? "max-w-lg" : "max-w-md"} border border-zinc-200 dark:border-zinc-800 max-h-[calc(100vh-2rem)] overflow-y-auto`}
      >
        <div className="px-6 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0 p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300">
              <Icon className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-black text-zinc-900 dark:text-zinc-50">{title}</h2>
              <p className="text-xs font-medium text-zinc-400 mt-0.5">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-4 space-y-4">{children}</div>
        <div className="px-6 py-4 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-4 rounded-xl text-xs font-bold text-zinc-600 bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={exporting}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-bold text-white bg-zinc-900 hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {exportLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const choiceCls = (active: boolean) =>
  active
    ? "border-zinc-900 bg-zinc-50 text-zinc-900 dark:border-zinc-100 dark:bg-zinc-900 dark:text-zinc-50"
    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900";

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
      <span className="text-[11px] font-black uppercase tracking-wide text-zinc-500">{label}</span>
      <div className={`grid ${grid} gap-2`}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={value === option.id}
            className={`min-h-10 px-3 py-2 rounded-xl border text-left transition-colors ${choiceCls(value === option.id)}`}
          >
            <span className="block text-sm font-bold">{option.label}</span>
            {option.hint && <span className="block text-[11px] font-medium opacity-70">{option.hint}</span>}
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
        className="mt-0.5 h-4 w-4 accent-zinc-800"
      />
      <span>
        <span className="block text-sm font-bold text-zinc-800 dark:text-zinc-100">{label}</span>
        {hint && <span className="block text-xs font-medium text-zinc-400">{hint}</span>}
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
