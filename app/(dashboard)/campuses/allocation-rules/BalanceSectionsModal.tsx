"use client";

import { useEffect, useState } from "react";
import { Loader2, Scale } from "lucide-react";
import toast from "react-hot-toast";
import { Banner, Button, Checkbox, Drawer, EmptyState, Panel, cx, num, rowCls, td, th, thNum, toggleIn } from "@/components/ui";
import type { OfferedSection } from "@/lib/campuses.service";
import { extractApiErrorMessage } from "@/lib/section-allocation";
import { sectionBalancerService, type SectionBalancePreview } from "@/lib/section-balancer.service";

const GENDER_NOTE = { COED: "", BOYS_ONLY: " · boys only", GIRLS_ONLY: " · girls only" } as const;

/**
 * TAFSD-820: even out one class's sections. The server plans the fewest moves;
 * "Keep" leaves a student where they are and the plan picks someone else.
 * Nothing is saved until the move button.
 */
export function BalanceSectionsModal({
    campusId,
    classId,
    title,
    sections,
    onClose,
    onApplied,
}: {
    campusId: number;
    classId: number;
    title: string;
    sections: OfferedSection[];
    onClose: () => void;
    onApplied: () => Promise<void>;
}) {
    const [sectionIds, setSectionIds] = useState<number[]>(() => sections.map((s) => s.id));
    const [keepIds, setKeepIds] = useState<number[]>([]);
    const [preview, setPreview] = useState<SectionBalancePreview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [saving, setSaving] = useState(false);

    // A changed choice drops the old plan at once, so it can never be applied.
    const replan = () => {
        setPreview(null);
        setError(null);
    };

    useEffect(() => {
        if (sectionIds.length < 2) return;
        let current = true;
        sectionBalancerService
            .preview({ campus_id: campusId, class_id: classId, section_ids: sectionIds }, keepIds)
            .then((plan) => current && setPreview(plan))
            .catch((err) => current && setError(extractApiErrorMessage(err, "Could not work out the moves.")));
        return () => {
            current = false;
        };
    }, [campusId, classId, sectionIds, keepIds, attempt]);

    const nameOf = (id: number) => sections.find((s) => s.id === id)?.description ?? `#${id}`;
    const setKept = (id: number) => {
        replan();
        setKeepIds((ids) => toggleIn(ids, id));
    };

    const apply = async () => {
        if (!preview) return;
        setSaving(true);
        try {
            const { moves_count } = await sectionBalancerService.apply(
                { campus_id: campusId, class_id: classId, section_ids: sectionIds },
                preview,
            );
            toast.success(`${moves_count} student${moves_count === 1 ? "" : "s"} moved.`);
            onClose();
            await onApplied().catch(() => toast.error("Moved, but the page could not refresh. Reload to see the new counts."));
        } catch (err) {
            replan();
            setError(extractApiErrorMessage(err, "Could not move the students."));
        } finally {
            setSaving(false);
        }
    };

    const moveCount = preview?.moves.length ?? 0;

    return (
        <Drawer
            title="Balance sections"
            subtitle={title}
            width={720}
            closeOnBackdrop={false}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button variant="primary" onClick={apply} disabled={saving || moveCount === 0}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                        Move {moveCount} student{moveCount === 1 ? "" : "s"}
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                <Panel>
                    <table className="w-full">
                        <thead>
                            <tr>
                                <th className={cx(th, "w-10")} aria-label="Include" />
                                <th className={th}>Section</th>
                                <th className={thNum}>Capacity</th>
                                <th className={thNum}>Now</th>
                                <th className={thNum}>After</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sections.map((s) => {
                                const on = sectionIds.includes(s.id);
                                const planned = preview?.sections.find((p) => p.section_id === s.id);
                                return (
                                    <tr key={s.id} className={rowCls}>
                                        <td className={td}>
                                            <Checkbox
                                                checked={on}
                                                disabled={saving}
                                                label={`Include section ${s.description}`}
                                                onChange={() => {
                                                    replan();
                                                    setSectionIds((ids) => toggleIn(ids, s.id));
                                                }}
                                            />
                                        </td>
                                        <td className={td}>
                                            {s.description}
                                            <span className="text-ink-3">{GENDER_NOTE[s.gender_mode ?? "COED"]}</span>
                                        </td>
                                        <td className={cx(td, num)}>{s.student_capacity ?? "No limit"}</td>
                                        <td className={cx(td, num)}>{planned?.current_count ?? s.enrolled_count ?? 0}</td>
                                        <td className={cx(td, num)}>{on ? (planned?.proposed_count ?? "…") : "Not included"}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </Panel>

                {sectionIds.length < 2 ? (
                    <p className="text-[13px] text-ink-2">Tick at least two sections.</p>
                ) : error ? (
                    <Banner tone="bad" title={error}>
                        <Button
                            size="sm"
                            className="mt-2"
                            onClick={() => {
                                replan();
                                setAttempt((n) => n + 1);
                            }}
                        >
                            Preview again
                        </Button>
                    </Banner>
                ) : !preview ? (
                    <p className="flex items-center gap-2 text-[13px] text-ink-2">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Working out the moves…
                    </p>
                ) : moveCount === 0 ? (
                    <EmptyState icon={Scale} title="No moves to make">
                        The ticked sections are as even as their rules allow.
                    </EmptyState>
                ) : (
                    <section className="space-y-2">
                        <h3 className="text-[13px] font-semibold text-ink">Students who will move</h3>
                        <Panel>
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        <th className={th}>Student</th>
                                        <th className={th}>Gender</th>
                                        <th className={th}>Move</th>
                                        <th className={th} aria-label="Keep in section" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {preview.moves.map((m) => (
                                        <tr key={m.student_id} className={rowCls}>
                                            <td className={td}>
                                                {m.student_name}
                                                <span className="block text-ink-3">
                                                    C.C. # {m.student_id}
                                                    {m.gr_number ? ` · G.R. # ${m.gr_number}` : ""}
                                                </span>
                                            </td>
                                            <td className={td}>{m.gender || "Not set"}</td>
                                            <td className={td}>
                                                {nameOf(m.from_section_id)} → {nameOf(m.to_section_id)}
                                            </td>
                                            <td className={cx(td, "text-right")}>
                                                <Button
                                                    size="sm"
                                                    disabled={saving}
                                                    title="Leave this student where they are and pick someone else"
                                                    onClick={() => setKept(m.student_id)}
                                                >
                                                    Keep in {nameOf(m.from_section_id)}
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Panel>
                    </section>
                )}

                {preview && preview.kept.length > 0 && (
                    <section className="space-y-2">
                        <h3 className="text-[13px] font-semibold text-ink">Staying where they are</h3>
                        <ul className="space-y-1">
                            {preview.kept.map((s) => (
                                <li key={s.student_id} className="flex items-center justify-between gap-3 text-[13px] text-ink-2">
                                    <span>
                                        {s.student_name} <span className="text-ink-3">· {nameOf(s.from_section_id)}</span>
                                    </span>
                                    <Button size="sm" variant="ghost" disabled={saving} onClick={() => setKept(s.student_id)}>
                                        Allow to move
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </Drawer>
    );
}
