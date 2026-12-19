"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";
import { cx, inputBox } from "@/components/ui";
import { admissionTestsService, type SubjectHit } from "@/lib/admission-tests.service";

/**
 * The Subjects search box: active catalogue subjects, searched on the server
 * (CLAUDE.md Rule 2). Subjects already in the test show but cannot be picked.
 */
export function SubjectSearch({ taken, onPick, disabled }: { taken: Set<number>; onPick: (s: SubjectHit) => void; disabled?: boolean }) {
    const id = useId();
    const [q, setQ] = useState("");
    const debounced = useDebounce(q, 250);
    const [hits, setHits] = useState<SubjectHit[]>([]);
    const [searched, setSearched] = useState("");
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let live = true;
        const term = debounced.trim();
        // An empty box shows no list, so the last results can stay.
        if (!term) return;
        admissionTestsService
            .searchSubjects(term)
            .then((r) => {
                if (!live) return;
                setHits(r);
                setFailed(false);
                setSearched(term);
            })
            .catch(() => {
                if (!live) return;
                setFailed(true);
                setSearched(term);
            });
        return () => {
            live = false;
        };
    }, [debounced]);

    useEffect(() => {
        if (!open) return;
        const close = (e: MouseEvent) => {
            if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [open]);

    const term = q.trim();
    const waiting = !!term && (term !== debounced.trim() || searched !== term);

    // The box sits at the foot of a scrolling drawer: bring the results into view.
    useEffect(() => {
        if (open && term && !waiting) listRef.current?.scrollIntoView({ block: "nearest" });
    }, [open, term, waiting, hits]);

    const pick = (s: SubjectHit) => {
        onPick(s);
        setQ("");
        setOpen(false);
    };

    return (
        <div ref={box} className="relative">
            <label htmlFor={id} className="mb-1.5 block text-[12px] font-medium text-ink-2">
                Add a subject
            </label>
            <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                <input
                    id={id}
                    value={q}
                    disabled={disabled}
                    title={disabled ? "Needs “Edit test settings”" : undefined}
                    onChange={(e) => {
                        setQ(e.target.value);
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={(e) => {
                        if (e.key === "Escape") {
                            e.stopPropagation();
                            setOpen(false);
                        }
                        if (e.key === "Enter") {
                            e.preventDefault();
                            const first = hits.find((h) => !taken.has(h.id));
                            if (first && !waiting) pick(first);
                        }
                    }}
                    placeholder="Search the subject catalogue by name or code"
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={open && !!term}
                    aria-controls={`${id}-list`}
                    className={cx(inputBox, "h-9 w-full pl-9 pr-3")}
                />
            </div>
            {open && term && (
                <div ref={listRef} id={`${id}-list`} role="listbox" className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-canvas py-1">
                    {waiting ? (
                        <p className="flex items-center gap-2 px-3 py-2 text-[13px] text-ink-3">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Searching…
                        </p>
                    ) : failed ? (
                        <p className="px-3 py-2 text-[13px] text-bad">Couldn&apos;t search the catalogue. Try again.</p>
                    ) : hits.length === 0 ? (
                        <p className="px-3 py-2 text-[13px] text-ink-3">No active subject matches “{term}”. Subjects are added on the Subjects page.</p>
                    ) : (
                        hits.map((h) => {
                            const isTaken = taken.has(h.id);
                            return (
                                <button
                                    key={h.id}
                                    type="button"
                                    role="option"
                                    aria-selected={false}
                                    disabled={isTaken}
                                    onClick={() => pick(h)}
                                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] text-ink hover:bg-sunken disabled:cursor-default disabled:text-ink-3 disabled:hover:bg-transparent"
                                >
                                    <span className="truncate">
                                        {h.name}
                                        {h.code && <span className="ml-2 text-ink-3">{h.code}</span>}
                                    </span>
                                    {isTaken && <span className="shrink-0 text-[12px]">Already in the test</span>}
                                </button>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
}
