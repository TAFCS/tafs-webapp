"use client";

import { useState } from "react";
import { Check, Loader2, Pencil, Tag, X } from "lucide-react";
import { hrService, PayrollRun } from "@/lib/hr.service";

/**
 * TAFSD-719: the run's name, with an inline rename. A run generated without a
 * name holds whoever it was generated for (the whole campus, or employees
 * picked without a name), so it reads "Unnamed run", never "Whole campus".
 */
export function RunNameEditor({
  run,
  canRename,
  onRenamed,
  onError,
}: {
  run: PayrollRun;
  canRename: boolean;
  onRenamed: (updated: PayrollRun) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(run.group_name ?? "");
  const [saving, setSaving] = useState(false);
  const current = run.group_name ?? "";
  // Test and custom runs can't carry a name (the server refuses them too).
  const renamable = canRename && !run.is_test && run.kind !== "CUSTOM";

  const start = () => {
    setValue(current);
    setEditing(true);
  };

  const save = async () => {
    const name = value.trim().replace(/\s+/g, " ");
    if (name === current) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      onRenamed(await hrService.renamePayrollRun(run.id, name));
      setEditing(false);
    } catch (err) {
      console.error(err);
      onError(
        (err as { response?: { data?: { message?: string } } }).response?.data?.message || "Failed to rename this payroll run.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="mt-2 space-y-1.5">
        <form
          onSubmit={(e) => { e.preventDefault(); void save(); }}
          className="flex flex-wrap items-center gap-2"
        >
          <label htmlFor="run-name" className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Run name</label>
          <input
            id="run-name"
            autoFocus
            maxLength={80}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }}
            placeholder="e.g. Pre Primary"
            className="h-9 w-64 px-3 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={saving}
            className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
          >
            <X className="h-3.5 w-3.5" /> Cancel
          </button>
        </form>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-xl">
          {current
            ? "Leave it empty to make this the campus's unnamed run again (only if the campus doesn't already have one this cycle)."
            : "Naming this run makes it a separate run. A later Generate for the whole campus then starts a new unnamed run instead of adding everyone to this one."}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-2 min-w-0">
      <Tag className={`h-4 w-4 flex-shrink-0 ${current ? "text-primary" : "text-zinc-300 dark:text-zinc-600"}`} />
      {current ? (
        <span className="text-base font-bold text-primary truncate">{current}</span>
      ) : (
        <span
          className="text-base italic text-zinc-400"
          title="This run has no name. It holds whoever was generated without one: the whole campus, or employees picked without a name."
        >
          Unnamed run
        </span>
      )}
      {renamable && (
        <button
          type="button"
          onClick={start}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-semibold text-zinc-500 hover:text-primary hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <Pencil className="h-3.5 w-3.5" /> {current ? "Rename" : "Name this run"}
        </button>
      )}
    </div>
  );
}
