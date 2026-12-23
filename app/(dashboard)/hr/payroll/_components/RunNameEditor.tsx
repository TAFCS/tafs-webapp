"use client";

import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { Button, cx, FieldLabel, IconButton, inputBox } from "@/components/ui";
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
      <div className="space-y-1.5">
        <form
          onSubmit={(e) => { e.preventDefault(); void save(); }}
          className="flex flex-wrap items-end gap-2"
        >
          <div>
          <FieldLabel htmlFor="run-name">Run name</FieldLabel>
          <input
            id="run-name"
            autoFocus
            maxLength={80}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }}
            placeholder="e.g. Pre Primary"
            className={cx(inputBox, "h-9 w-64 px-3")}
          />
          </div>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />} Save
          </Button>
          <Button onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
        </form>
        <p className="max-w-xl text-[12px] text-ink-3">
          {current
            ? "Leave it empty to make this the campus's unnamed run again (only if the campus doesn't already have one this cycle)."
            : "Naming this run makes it a separate run. A later Generate for the whole campus then starts a new unnamed run instead of adding everyone to this one."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      {current ? (
        <span className="truncate text-[14px] font-semibold text-ink">{current}</span>
      ) : (
        <span
          className="text-[14px] text-ink-3"
          title="This run has no name. It holds whoever was generated without one: the whole campus, or employees picked without a name."
        >
          Unnamed run
        </span>
      )}
      {renamable && (
        <IconButton icon={Pencil} label={current ? "Rename this run" : "Name this run"} onClick={start} />
      )}
    </div>
  );
}
