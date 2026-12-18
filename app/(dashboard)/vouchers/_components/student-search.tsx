"use client";

// The search that leads the Vouchers toolbar: a grey pill wired to the
// server-side student search (CLAUDE.md Rule 2, GET /v1/students/search-simple
// through studentsService). Picking a student narrows the list to their
// vouchers; the pill then shows who is picked, with a way to clear it.
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { SearchPill, cx, useDismiss } from "@/components/ui";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";

export function StudentSearch({
    selected,
    onPick,
    onClear,
}: {
    selected: { cc: number; name: string | null } | null;
    onPick: (s: SimpleStudentSearchResult) => void;
    onClear: () => void;
}) {
    const [q, setQ] = useState("");
    const [results, setResults] = useState<SimpleStudentSearchResult[]>([]);
    /** The term `results` answer, so "still typing" and "found nothing" read differently. */
    const [answered, setAnswered] = useState("");
    const [searching, setSearching] = useState(false);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(false);
    const [cursor, setCursor] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);

    useEffect(() => {
        const term = q.trim();
        if (!term) {
            setResults([]);
            setAnswered("");
            setSearching(false);
            return;
        }
        setSearching(true);
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const found = await studentsService.searchSimple({ q: term });
                if (cancelled) return;
                setResults(found);
                setFailed(false);
                setAnswered(term);
                setCursor(0);
                setOpen(true);
            } catch (err) {
                console.error("Search failed:", err);
                if (cancelled) return;
                setResults([]);
                setFailed(true);
                setAnswered(term);
            } finally {
                if (!cancelled) setSearching(false);
            }
        }, 300);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [q]);

    const pick = (s: SimpleStudentSearchResult) => {
        onPick(s);
        setQ("");
        setOpen(false);
    };

    if (selected) {
        return (
            <div className="flex h-9 w-full items-center justify-between gap-2 rounded-full bg-brand-ink pl-4 pr-1.5 text-[13px] text-white sm:w-[320px]">
                <span className="truncate font-semibold" title="Showing this student's vouchers only">
                    {selected.name ?? "Student"} <span className="font-normal tabular-nums text-on-brand-2">CC {selected.cc}</span>
                </span>
                <button type="button" onClick={onClear} aria-label="Clear student" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-ink-2 text-on-brand hover:text-white">
                    <X className="h-3.5 w-3.5" aria-hidden />
                </button>
            </div>
        );
    }

    const term = q.trim();
    const typing = term !== "" && (searching || term !== answered);
    return (
        <div ref={ref} className="relative w-full sm:w-[320px]" onFocus={() => setOpen(true)}>
            <SearchPill
                value={q}
                onChange={(v) => {
                    setQ(v);
                    setOpen(true);
                }}
                busy={typing}
                label="Search students"
                placeholder={STUDENT_SEARCH_PLACEHOLDER}
                onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setOpen(true);
                        setCursor((c) => Math.max(0, Math.min(c + 1, results.length - 1)));
                    } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setCursor((c) => Math.max(c - 1, 0));
                    } else if (e.key === "Enter" && open && !typing && results[cursor]) {
                        e.preventDefault();
                        pick(results[cursor]);
                    } else if (e.key === "Escape") {
                        setOpen(false);
                    }
                }}
            />
            {open && term !== "" && (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-full min-w-[300px] overflow-hidden rounded-xl border border-line bg-canvas p-1.5 shadow-float">
                    {typing ? (
                        <p className="px-2.5 py-2 text-[13px] text-ink-3">Searching…</p>
                    ) : failed ? (
                        <p className="px-2.5 py-2 text-[13px] text-bad">The search failed. Check the connection and type again.</p>
                    ) : results.length === 0 ? (
                        <p className="px-2.5 py-2 text-[13px] text-ink-3">No student matches “{term}”. Try a CC, GR or guardian name.</p>
                    ) : (
                        <ul role="listbox" aria-label="Students" className="max-h-72 overflow-y-auto">
                            {results.map((s, i) => (
                                <li key={s.cc}>
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={i === cursor}
                                        onMouseEnter={() => setCursor(i)}
                                        onClick={() => pick(s)}
                                        className={cx("flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left", i === cursor && "bg-sunken")}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate text-[13px] font-medium text-ink">{s.full_name ?? "—"}</span>
                                            <span className="block truncate text-[12px] text-ink-3">
                                                GR {s.gr_number || "N/A"}
                                                {s.classes?.description && ` · ${s.classes.description}`}
                                                {s.sections?.description && ` ${s.sections.description}`}
                                                {s.campuses?.campus_name && ` · ${s.campuses.campus_name}`}
                                            </span>
                                            <StudentMatchReason matchedOn={s.matched_on} className="max-w-full" />
                                        </span>
                                        <span className="shrink-0 text-[12px] tabular-nums text-ink-3">CC {s.cc}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}
