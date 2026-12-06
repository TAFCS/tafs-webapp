"use client";

import { DateField } from "../../_components/report-filter-bar";
import {
  SOURCE_LABEL,
  formatTime,
  type DefaulterSnapshot,
  type SnapshotCatalog,
} from "@/lib/defaulter-history.service";

/**
 * TAFSD-675: pick a day, then which saved list of that day to load. A day can
 * hold several (the 12:00 AM and 4:00 PM backups, the 11:30 PM nightly save);
 * the latest is the default. Today also offers the live list, which is its
 * default. Used for both "As of" and "Compare with".
 */

/** The lists saved on `day`, oldest first. */
export function snapshotsOn(catalog: SnapshotCatalog | null, day: string): DefaulterSnapshot[] {
  return catalog?.days.find((d) => d.date === day)?.snapshots ?? [];
}

/** The id the page should load for `day`: the picked one if it is on that day, else null (latest / live). */
export function resolveSnapshotId(catalog: SnapshotCatalog | null, day: string, picked: string): number | null {
  const id = Number(picked);
  if (!Number.isInteger(id) || id <= 0) return null;
  return snapshotsOn(catalog, day).some((s) => s.id === id) ? id : null;
}

export function SnapshotPicker({
  label,
  day,
  snapshotId,
  today,
  catalog,
  placeholder,
  onChange,
}: {
  label: string;
  /** YYYY-MM-DD, or "" for none (Compare with, unset). */
  day: string;
  snapshotId: number | null;
  today: string;
  catalog: SnapshotCatalog | null;
  /** Shown under an empty date. */
  placeholder?: string;
  onChange: (next: { day: string; snap: string }) => void;
}) {
  const lists = day ? snapshotsOn(catalog, day) : [];
  const isToday = day === today;
  const first = catalog?.days[0]?.date;
  // Live is today's default; a past day defaults to its latest list.
  const chosen: number | "live" | null = snapshotId ?? (isToday ? "live" : lists.at(-1)?.id ?? null);
  const options: { id: number | "live"; label: string }[] = [
    ...lists.map((s) => ({ id: s.id, label: `${formatTime(s.taken_at)} · ${SOURCE_LABEL[s.source] ?? s.source}` })),
    ...(isToday ? [{ id: "live" as const, label: "Now · live" }] : []),
  ];

  return (
    <div className="flex flex-col gap-1.5">
      <DateField
        label={label}
        value={day}
        max={today}
        min={first}
        onChange={(v) => onChange({ day: v, snap: "" })}
      />
      {day && options.length > 0 && (
        <div role="group" aria-label={`${label}: which saved list`} className="flex flex-wrap gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 w-fit">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={chosen === o.id}
              onClick={() => onChange({ day, snap: o.id === "live" ? "" : String(o.id) })}
              className={`h-8 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                chosen === o.id
                  ? "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm"
                  : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {day && !isToday && options.length === 0 && catalog && (
        <span className="text-xs font-medium text-zinc-400 ml-1">No list was saved on this day.</span>
      )}
      {!day && placeholder && <span className="text-xs font-medium text-zinc-400 ml-1">{placeholder}</span>}
    </div>
  );
}
