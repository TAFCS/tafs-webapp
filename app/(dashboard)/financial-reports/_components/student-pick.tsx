"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { useDebounce } from "@/hooks/use-debounce";

/**
 * TAFSD-813: pick students by name, C.C. #, G.R. # or parent phone, on every
 * report that takes them (Collections, Fee Heads, Deposits); the Defaulters
 * benchmark offers one student. Several can be picked (CLAUDE.md Rule 1) and
 * none picked means everyone. The value is C.C. #s, kept in the URL by the page.
 */
export function StudentPick({
  id,
  value,
  onChange,
  campusId,
}: {
  /** Unique per page, for the input's label. */
  id: string;
  value: number[];
  onChange: (next: number[]) => void;
  /** Narrow the search to one campus when the report is on one. */
  campusId?: number;
}) {
  const [names, setNames] = useState<Record<number, string>>({});
  return (
    <StudentSearch
      id={id}
      selected={value}
      names={names}
      campusId={campusId}
      onAdd={(s) => {
        setNames((prev) => ({ ...prev, [s.cc]: s.full_name ?? `C.C. # ${s.cc}` }));
        if (!value.includes(s.cc)) onChange([...value, s.cc]);
      }}
      onRemove={(cc) => onChange(value.filter((x) => x !== cc))}
    />
  );
}

/**
 * Rule 2: a server-side student search (students/search-simple, which merges
 * the caller's scope). Picked students narrow the report; the list is scoped
 * again on the server either way.
 */
function StudentSearch({
  id,
  selected,
  names,
  campusId,
  onAdd,
  onRemove,
}: {
  id: string;
  selected: number[];
  names: Record<number, string>;
  campusId?: number;
  onAdd: (s: SimpleStudentSearchResult) => void;
  onRemove: (cc: number) => void;
}) {
  const [query, setQuery] = useState("");
  const debounced = useDebounce(query.trim(), 350);
  // The hits remember which query they answer, so "still searching" is derived, not set.
  const [hits, setHits] = useState<{ q: string; items: SimpleStudentSearchResult[] } | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounced.length < 2) return;
    let cancelled = false;
    studentsService
      .searchSimple({ q: debounced, campus_id: campusId })
      .then((items) => {
        if (!cancelled) setHits({ q: debounced, items });
      })
      .catch(() => {
        if (!cancelled) setHits({ q: debounced, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, campusId]);

  const searching = debounced.length >= 2 && hits?.q !== debounced;
  const results = hits?.q === debounced ? hits.items : [];

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const typing = query.trim() !== debounced || searching;
  let status: string | null = null;
  if (query.trim().length > 0 && query.trim().length < 2) status = "Keep typing: at least 2 characters.";
  else if (query.trim().length >= 2 && typing) status = "Searching…";
  else if (debounced.length >= 2 && results.length === 0) status = `No student found for "${debounced}".`;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-[11px] font-black uppercase tracking-wide text-zinc-500">
        Student
      </label>
      <div ref={boxRef} className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Name, C.C. #, G.R. # or parent phone"
          className="w-full h-10 pl-9 pr-3 text-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        {open && query.trim().length > 0 && (
          <div className="absolute z-20 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg">
            {status ? (
              <p className="px-3 py-3 text-xs font-medium text-zinc-400">{status}</p>
            ) : (
              results.map((s) => (
                <button
                  key={s.cc}
                  type="button"
                  onClick={() => {
                    onAdd(s);
                    setQuery("");
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {s.full_name ?? "—"} <span className="font-medium text-zinc-400">· C.C. # {s.cc}</span>
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    {[s.gr_number && `G.R. # ${s.gr_number}`, s.classes?.description, s.sections?.description, s.campuses?.campus_name]
                      .filter(Boolean)
                      .join(" · ")}
                    {s.matched_on ? ` — ${s.matched_on}` : ""}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((cc) => (
            <span key={cc} className="inline-flex items-center gap-1 pl-2.5 pr-1 h-7 rounded-lg bg-primary/10 text-primary text-[11px] font-bold">
              {names[cc] ? `${names[cc]} · C.C. # ${cc}` : `C.C. # ${cc}`}
              <button
                type="button"
                onClick={() => onRemove(cc)}
                aria-label={`Remove C.C. # ${cc}`}
                className="p-0.5 rounded hover:bg-primary/20"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
