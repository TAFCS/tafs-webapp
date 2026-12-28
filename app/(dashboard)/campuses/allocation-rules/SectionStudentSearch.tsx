"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar, Button, SearchPill } from "@/components/ui";
import { StudentMatchReason } from "@/components/students/StudentMatchReason";
import type { OfferedSection } from "@/lib/campuses.service";
import type { PickedMove } from "@/lib/section-balancer.service";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";

/**
 * TAFSD-881: finds students of one class by C.C. #, G.R. # or name, and picks
 * the section each goes to. It only picks: the window's Move button moves.
 */
export function SectionStudentSearch({
    campusId,
    classId,
    sections,
    picks,
    disabled,
    onPick,
}: {
    campusId: number;
    classId: number;
    sections: OfferedSection[];
    picks: PickedMove[];
    disabled: boolean;
    onPick: (studentId: number, toSectionId: number) => void;
}) {
    const [query, setQuery] = useState("");
    /** The last answer, with the text it answers: anything else is still loading. */
    const [answer, setAnswer] = useState<{ q: string; rows: SimpleStudentSearchResult[]; failed?: boolean } | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const q = query.trim();
    const ready = answer?.q === q ? answer : null;

    useEffect(() => {
        if (!q) return;
        let current = true;
        const timer = setTimeout(() => {
            studentsService
                .searchSimple({ q, campus_id: campusId, class_id: classId })
                .then((rows) => current && setAnswer({ q, rows }))
                .catch(() => current && setAnswer({ q, rows: [], failed: true }));
        }, 300);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [q, campusId, classId]);

    return (
        <div className="space-y-2" ref={box}>
            <SearchPill
                value={query}
                onChange={setQuery}
                label="Find a student by C.C. #, G.R. # or name"
                placeholder="Search C.C. #, G.R. # or name"
                className="w-full sm:max-w-none"
                busy={!!q && !ready}
            />
            {q && ready && (
                ready.rows.length === 0 ? (
                    <p className="text-[13px] text-ink-2">
                        {ready.failed ? "The search did not work. Check your connection and type again." : `No student of this class matches “${q}”.`}
                    </p>
                ) : (
                    <ul className="divide-y divide-line">
                        {ready.rows.map((s) => {
                            const here = sections.find((x) => x.id === s.section_id);
                            const enrolled = s.status === "ENROLLED";
                            const picked = picks.find((p) => p.student_id === s.cc);
                            return (
                                <li key={s.cc} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
                                    <span className="flex min-w-0 items-center gap-2.5">
                                        <Avatar name={s.full_name ?? String(s.cc)} src={s.photograph_url} />
                                        <span className="min-w-0 text-[13px] text-ink">
                                            {s.full_name}
                                            <span className="block text-ink-3">
                                                C.C. # {s.cc}{s.gr_number ? ` · G.R. # ${s.gr_number}` : ""} · {here ? `Section ${here.description}` : "No section"}
                                            </span>
                                            <StudentMatchReason matchedOn={s.matched_on} />
                                        </span>
                                    </span>
                                    {!enrolled ? (
                                        <span className="text-[13px] text-ink-3">Not enrolled, so can&apos;t move</span>
                                    ) : !here ? (
                                        <span className="text-[13px] text-ink-3">Give them a section first</span>
                                    ) : (
                                        <span className="flex flex-wrap gap-1.5">
                                            {sections.filter((x) => x.id !== here.id).map((x) => {
                                                const on = picked?.to_section_id === x.id;
                                                return (
                                                    <Button
                                                        key={x.id}
                                                        size="sm"
                                                        variant={on ? "ink" : "secondary"}
                                                        aria-pressed={on}
                                                        disabled={disabled || on}
                                                        onClick={() => {
                                                            onPick(s.cc, x.id);
                                                            // Ready for the next student at once.
                                                            setQuery("");
                                                            box.current?.querySelector("input")?.focus();
                                                        }}
                                                    >
                                                        {on ? `Going to ${x.description}` : `Move to ${x.description}`}
                                                    </Button>
                                                );
                                            })}
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )
            )}
        </div>
    );
}
