"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Scale, Search } from "lucide-react";
import toast from "react-hot-toast";
import { Banner, Button, Checkbox, Drawer, EmptyState, Field, Modal, Panel, Select, cx, num, rowCls, td, th, thNum, toggleIn } from "@/components/ui";
import type { OfferedSection } from "@/lib/campuses.service";
import { extractApiErrorMessage } from "@/lib/section-allocation";
import { sectionBalancerService, type PickedMove, type SectionBalancePreview, type SectionBalanceScope, type SeparateGender } from "@/lib/section-balancer.service";
import { useAppSelector } from "@/store/hooks";
import { SectionStudentSearch } from "./SectionStudentSearch";

const GENDER_NOTE = { COED: "", BOYS_ONLY: " · boys only", GIRLS_ONLY: " · girls only" } as const;

/**
 * TAFSD-820: even out one class's sections. The server plans the fewest moves;
 * "Keep" leaves a student where they are and the plan picks someone else.
 * Nothing is saved until the move button.
 *
 * TAFSD-877: a super admin can instead move every girl, or every boy, of one
 * section to another. It uses the same preview and move button.
 *
 * TAFSD-881: or search for students and move only those.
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

    const isSuperAdmin = useAppSelector((s) => s.auth.user?.role === "SUPER_ADMIN");
    // Fullest to emptiest: the usual case is a new, empty section beside a full one.
    const [fromId, setFromId] = useState(() => [...sections].sort((a, b) => (b.enrolled_count ?? 0) - (a.enrolled_count ?? 0))[0]?.id ?? 0);
    const [toId, setToId] = useState(
        () => [...sections].filter((s) => s.id !== fromId).sort((a, b) => (a.enrolled_count ?? 0) - (b.enrolled_count ?? 0))[0]?.id ?? 0,
    );
    const [separate, setSeparate] = useState<SeparateGender | null>(null);
    const [confirming, setConfirming] = useState(false);
    /** Set once someone is picked by hand; then only these students move, even when the list is emptied again. */
    const [picks, setPicks] = useState<PickedMove[] | null>(null);

    const [allSectionIds] = useState(() => sections.map((s) => s.id));
    const scope = useMemo<SectionBalanceScope>(
        () => ({
            campus_id: campusId,
            class_id: classId,
            ...(picks
                ? { section_ids: allSectionIds, picks }
                : separate
                  ? { section_ids: [separate.from_section_id, separate.to_section_id], separate }
                  : { section_ids: sectionIds }),
        }),
        [campusId, classId, sectionIds, separate, picks, allSectionIds],
    );

    // A changed choice drops the old plan at once, so it can never be applied.
    const replan = () => {
        setPreview(null);
        setError(null);
    };

    useEffect(() => {
        if (scope.section_ids.length < 2 || scope.picks?.length === 0) return;
        let current = true;
        sectionBalancerService
            .preview(scope, keepIds)
            .then((plan) => current && setPreview(plan))
            .catch((err) => current && setError(extractApiErrorMessage(err, "Could not work out the moves.")));
        return () => {
            current = false;
        };
    }, [scope, keepIds, attempt]);

    const nameOf = (id: number) => sections.find((s) => s.id === id)?.description ?? `#${id}`;
    const setKept = (id: number) => {
        replan();
        setKeepIds((ids) => toggleIn(ids, id));
    };

    const startSeparate = (gender: SeparateGender["gender"] | null, from = fromId, to = toId) => {
        replan();
        setKeepIds([]);
        setPicks(null);
        setSeparate(gender && { gender, from_section_id: from, to_section_id: to });
    };
    const pickStudent = (student_id: number, to_section_id: number) => {
        replan();
        setKeepIds([]);
        setSeparate(null);
        setPicks((list) => [...(list ?? []).filter((p) => p.student_id !== student_id), { student_id, to_section_id }]);
    };
    const unpick = (student_id: number) => {
        replan();
        setPicks((list) => (list ?? []).filter((p) => p.student_id !== student_id));
    };
    // Picking the section already chosen on the other side swaps the two.
    const pickFrom = (id: number) => {
        const to = id === toId ? fromId : toId;
        setFromId(id);
        setToId(to);
        if (separate) startSeparate(separate.gender, id, to);
    };
    const pickTo = (id: number) => {
        const from = id === fromId ? toId : fromId;
        setToId(id);
        setFromId(from);
        if (separate) startSeparate(separate.gender, from, id);
    };

    const apply = async (confirmed = false) => {
        if (!preview) return;
        if ((preview.needs_gender_confirm || conflicts.length > 0) && !confirmed) {
            setConfirming(true);
            return;
        }
        setConfirming(false);
        setSaving(true);
        try {
            const { moves_count } = await sectionBalancerService.apply(
                scope,
                preview,
                confirmed,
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
    const overBy = preview?.over_by ?? 0;
    const conflicts = preview?.moves.filter((m) => preview.gender_conflicts?.includes(m.student_id)) ?? [];
    // Picked students can go to several sections, so each one that gains someone is checked.
    const overfull = picks && preview
        ? preview.sections.filter((s) => s.student_capacity != null && s.proposed_count > s.student_capacity && preview.moves.some((m) => m.to_section_id === s.section_id))
        : [];
    const blocked = overBy > 0 || overfull.length > 0 || (conflicts.length > 0 && !isSuperAdmin);
    const group = (count: number) => (separate?.gender === "FEMALE" ? (count === 1 ? "girl" : "girls") : count === 1 ? "boy" : "boys");
    const moveLabel = separate ? `Move ${moveCount} ${group(moveCount)}` : `Move ${moveCount} student${moveCount === 1 ? "" : "s"}`;
    const target = separate && sections.find((s) => s.id === separate.to_section_id);
    const targetKind = target?.gender_mode === "GIRLS_ONLY" ? "girls-only" : "boys-only";

    return (
        <Drawer
            title="Balance sections"
            subtitle={title}
            width={720}
            closeOnBackdrop={false}
            // Escape on the question above closes only the question.
            onClose={() => { if (!confirming) onClose(); }}
            footer={
                <>
                    <Button onClick={onClose} disabled={saving}>Cancel</Button>
                    <Button variant="primary" onClick={() => apply()} disabled={saving || moveCount === 0 || blocked}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                        {moveLabel}
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                {sections.length >= 2 && (
                    <Panel className="space-y-3 p-4">
                        <h3 className="text-[13px] font-semibold text-ink">Move a student</h3>
                        <SectionStudentSearch
                            campusId={campusId}
                            classId={classId}
                            sections={sections}
                            picks={picks ?? []}
                            disabled={saving}
                            onPick={pickStudent}
                        />
                        {picks && (
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="text-[13px] text-ink-2">Only the students you pick will move.</p>
                                <Button variant="ghost" size="sm" disabled={saving} onClick={() => startSeparate(null)}>
                                    Back to balancing
                                </Button>
                            </div>
                        )}
                    </Panel>
                )}

                {isSuperAdmin && sections.length >= 2 && (
                    <Panel className="space-y-3 p-4">
                        <h3 className="text-[13px] font-semibold text-ink">Separate girls and boys</h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Move from section" htmlFor="separate-from">
                                <Select id="separate-from" value={fromId} disabled={saving} onChange={(v) => pickFrom(Number(v))}>
                                    {sections.map((s) => <option key={s.id} value={s.id}>{s.description}{GENDER_NOTE[s.gender_mode ?? "COED"]}</option>)}
                                </Select>
                            </Field>
                            <Field label="Move to section" htmlFor="separate-to">
                                <Select id="separate-to" value={toId} disabled={saving} onChange={(v) => pickTo(Number(v))}>
                                    {sections.map((s) => <option key={s.id} value={s.id}>{s.description}{GENDER_NOTE[s.gender_mode ?? "COED"]}</option>)}
                                </Select>
                            </Field>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant={separate?.gender === "FEMALE" ? "ink" : "secondary"} aria-pressed={separate?.gender === "FEMALE"} disabled={saving} onClick={() => startSeparate("FEMALE")}>
                                Move all girls
                            </Button>
                            <Button variant={separate?.gender === "MALE" ? "ink" : "secondary"} aria-pressed={separate?.gender === "MALE"} disabled={saving} onClick={() => startSeparate("MALE")}>
                                Move all boys
                            </Button>
                            {separate && (
                                <Button variant="ghost" disabled={saving} onClick={() => startSeparate(null)}>
                                    Back to balancing
                                </Button>
                            )}
                        </div>
                    </Panel>
                )}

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
                                const on = scope.section_ids.includes(s.id);
                                const planned = preview?.sections.find((p) => p.section_id === s.id);
                                return (
                                    <tr key={s.id} className={rowCls}>
                                        <td className={td}>
                                            <Checkbox
                                                checked={on}
                                                disabled={saving || !!separate || !!picks}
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
                                        <td className={cx(td, num)}>{on ? (planned?.proposed_count ?? (picks?.length === 0 ? (s.enrolled_count ?? 0) : "…")) : "Not included"}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </Panel>

                {preview && overBy > 0 && target && (
                    <Banner tone="bad" title={`Section ${target.description} does not have enough room`}>
                        {overBy} too many: it holds {target.student_capacity}. Nobody will move. Keep some students where they are, or raise the section&apos;s capacity first.
                    </Banner>
                )}

                {overfull.map((s) => (
                    <Banner key={s.section_id} tone="bad" title={`Section ${s.name} does not have enough room`}>
                        It would have {s.proposed_count} students but holds {s.student_capacity}. Nobody will move. Take someone off the list, or raise the section&apos;s capacity first.
                    </Banner>
                ))}

                {conflicts.length > 0 && !isSuperAdmin && (
                    <Banner tone="bad" title="A section is for the other gender">
                        {conflicts.map((m) => `${m.student_name} can't go to section ${nameOf(m.to_section_id)}`).join(". ")}. Take them off the list, or ask a super admin to move them.
                    </Banner>
                )}

                {picks?.length === 0 ? (
                    <EmptyState icon={Search} title="Nobody picked yet">Search for a student above and choose their new section.</EmptyState>
                ) : scope.section_ids.length < 2 ? (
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
                        {separate
                            ? `Section ${nameOf(separate.from_section_id)} has no ${group(2)} to move.`
                            : "The ticked sections are as even as their rules allow."}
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
                                                {picks ? (
                                                    <Button size="sm" disabled={saving} onClick={() => unpick(m.student_id)}>
                                                        Remove
                                                    </Button>
                                                ) : <Button
                                                    size="sm"
                                                    disabled={saving}
                                                    title={separate ? "Leave this student where they are" : "Leave this student where they are and pick someone else"}
                                                    onClick={() => setKept(m.student_id)}
                                                >
                                                    Keep in {nameOf(m.from_section_id)}
                                                </Button>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Panel>
                    </section>
                )}

                {preview && !!preview.unknown_gender?.length && separate && (
                    <section className="space-y-2">
                        <h3 className="text-[13px] font-semibold text-ink">No gender saved, so they stay in {nameOf(separate.from_section_id)}</h3>
                        <ul className="space-y-1">
                            {preview.unknown_gender.map((s) => (
                                <li key={s.student_id} className="text-[13px] text-ink-2">
                                    {s.student_name} <span className="text-ink-3">· C.C. # {s.student_id}</span>
                                </li>
                            ))}
                        </ul>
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

            {confirming && picks && (
                <Modal
                    title="A section is for the other gender"
                    onClose={() => setConfirming(false)}
                    width={440}
                    footer={
                        <>
                            <Button onClick={() => setConfirming(false)}>Cancel</Button>
                            <Button variant="primary" onClick={() => apply(true)}>Yes, move them</Button>
                        </>
                    }
                >
                    <p className="text-[13px] text-ink-2">Do you really want to move:</p>
                    <ul className="mt-2 space-y-1 text-[13px] text-ink">
                        {conflicts.map((m) => {
                            const to = sections.find((s) => s.id === m.to_section_id);
                            return <li key={m.student_id}>{m.student_name} to {to?.description}{GENDER_NOTE[to?.gender_mode ?? "COED"]}</li>;
                        })}
                    </ul>
                </Modal>
            )}

            {confirming && target && (
                <Modal
                    title={`Section ${target.description} is a ${targetKind} section`}
                    onClose={() => setConfirming(false)}
                    width={440}
                    footer={
                        <>
                            <Button onClick={() => setConfirming(false)}>Cancel</Button>
                            <Button variant="primary" onClick={() => apply(true)}>Yes, move them</Button>
                        </>
                    }
                >
                    <p className="text-[13px] text-ink-2">
                        Do you really want to move {moveCount} {group(moveCount)} into it?
                    </p>
                </Modal>
            )}
        </Drawer>
    );
}
