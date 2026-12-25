"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { ReportFilter } from "@/components/reports/report-toolbar";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { useDebounce } from "@/hooks/use-debounce";

/**
 * TAFSD-813: pick students on every report that takes them (Collections, Fee
 * Heads, Deposits). Several can be picked (CLAUDE.md Rule 1); none picked means
 * everyone. The value is C.C. #s, kept in the URL by the page.
 */
export function studentPickFilter(ids: number[], names: Record<number, string>, onChange: (next: number[]) => void): ReportFilter {
  return {
    label: "Students",
    chips: ids.map((cc) => ({
      key: "student-" + cc,
      label: [names[cc], "C.C. # " + cc].filter(Boolean).join(" · "),
      onRemove: () => onChange(ids.filter((x) => x !== cc)),
    })),
  };
}

/**
 * Rule 2: a server-side student search (students/search-simple, which merges
 * the caller's scope). Picked students narrow the report; the list is scoped
 * again on the server either way.
 */
export function StudentSearch({
  id,
  campusId,
  onAdd,
}: {
  /** Unique per page, for the input's label. */
  id: string;
  campusId?: number;
  onAdd: (s: SimpleStudentSearchResult) => void;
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
    <div className="min-w-[220px] flex-1 max-sm:basis-full sm:max-w-[360px]">
      <label htmlFor={id} className="sr-only">
        Student
      </label>
      <div ref={boxRef} className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3 pointer-events-none" />
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
          placeholder="Name, C.C. #, G.R. # or parent phone"
          className="w-full h-9 pl-9 pr-3 text-[13px] rounded-full bg-fill text-ink focus:outline-none focus:ring-2 focus:ring-brand"
        />
        {open && query.trim().length > 0 && (
          <div className="absolute z-20 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-line bg-canvas shadow-float">
            {status ? (
              <p className="px-3 py-3 text-xs font-medium text-ink-3">{status}</p>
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
                  className="w-full text-left px-3 py-2 hover:bg-sunken border-b border-line last:border-0"
                >
                  <span className="block text-sm font-semibold text-ink">
                    {s.full_name ?? "—"} <span className="font-medium text-ink-3">· C.C. # {s.cc}</span>
                  </span>
                  <span className="block text-xs text-ink-3">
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
    </div>
  );
}
