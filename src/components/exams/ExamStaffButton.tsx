"use client";

import { useEffect, useState } from "react";
import { UserRoundCog } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Modal, Select } from "@/components/ui";
import { useAppDispatch } from "@/store/hooks";
import { setCredentials } from "@/store/slices/authSlice";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { authService } from "@/lib/auth.service";
import { examErrMsg, examRunsService, type StaffChoices } from "@/lib/exam-runs.service";
import { staffAccess, type StaffRole } from "@/lib/subject-staff";
import { StaffListPicker } from "./StaffListPicker";
import type { StaffTarget } from "@/lib/exam-runs.service";

type Props = { initial?: StaffTarget; id: number; label: string; onSaved: () => void };
const roles = ["maker", "checker"] as const;

export function ExamStaffButton(props: Props) {
    const access = useExamsAccess();
    const [open, setOpen] = useState(false);
    if (!access.canManageAssignments) return null;
    return <>
        {props.initial ? <Button size="sm" onClick={() => setOpen(true)}>Edit team</Button> :
            <Button onClick={() => setOpen(true)}><UserRoundCog size={16} /> Assign staff</Button>}
        {open && <AssignmentDialog key={props.id} {...props} close={() => setOpen(false)} />}
    </>;
}

function defaults(data: StaffChoices, role: StaffRole) {
    const a = data.assignment;
    const id = role === "maker" ? a.makerId : a.checkerId;
    return (role === "maker" ? a.makerIds : a.checkerIds) ?? (id ? [id] : []);
}

function AssignmentDialog({ id, label, onSaved, close, initial }: Props & { close: () => void }) {
    const dispatch = useAppDispatch();
    const [target, setTarget] = useState<StaffTarget>(initial ?? {});
    const [data, setData] = useState<StaffChoices>();
    const [selected, setSelected] = useState<Record<StaffRole, string[]>>({ maker: [], checker: [] });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let live = true;
        examRunsService.staff(id, target).then(response => {
            if (!live) return;
            setData(response);
            setSelected({ maker: defaults(response, "maker"), checker: defaults(response, "checker") });
        }).catch(err => { if (live) setError(examErrMsg(err, "Could not load exam staff.")); });
        return () => { live = false; };
    }, [id, reload, target]);

    const changes = roles.map(role => {
        const previous = data ? defaults(data, role) : [];
        const added = selected[role].filter(person => !previous.includes(person));
        const removed = previous.filter(person => !selected[role].includes(person));
        const grants = data?.options.filter(p => added.includes(p.id) && staffAccess(p, role) === "grant") ?? [];
        return { role, grants, removed, changed: !!(added.length || removed.length) };
    });
    const grant = changes.some(c => c.grants.length);
    const canSave = data && !busy && !error && changes.some(c => c.changed) && !selected.maker.some(p => selected.checker.includes(p));
    function choose(next: StaffTarget) {
        if (changes.some(c => c.changed) && !window.confirm("Discard unsaved staff changes?")) return;
        setData(undefined);
        setTarget(next);
    }
    async function save() {
        if (!data || !canSave) return;
        setBusy(true);
        try {
            await examRunsService.setStaff(id, {
                ...target, revision: data.assignment.revision,
                ...(changes[0].changed && { makerIds: selected.maker }),
                ...(changes[1].changed && { checkerIds: selected.checker }),
                ...(changes[0].grants.length > 0 && { grantMakerAccess: true }),
                ...(changes[1].grants.length > 0 && { grantCheckerAccess: true }),
            });
            try { dispatch(setCredentials({ user: await authService.getStaffMe() })); }
            catch { toast.error("Refresh to update your own exam access."); }
            toast.success("Staff assignments saved.");
            onSaved();
            close();
        } catch (err) {
            setError(examErrMsg(err, "Could not save exam staff."));
            setBusy(false);
        }
    }

    return <Modal title="Assign staff" subtitle={label} width={740} icon={UserRoundCog}
        onClose={() => { if (!busy) close(); }} closeOnBackdrop={false} footer={<>
            <Button disabled={busy} onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={!canSave} onClick={save}>
                {busy ? "Saving…" : grant ? "Grant access and assign" : "Save assignments"}
            </Button>
        </>}>
        <div className="space-y-4 text-sm text-ink-2">
            {error && <p role="alert">{error} <Button onClick={() => { setError(""); setData(undefined); setReload(n => n + 1); }}>Reload staff</Button></p>}
            {!data && !error && <p role="status">Loading staff…</p>}
            {data && <>
                <div className="grid gap-3 rounded-xl bg-brand-tint p-3 sm:grid-cols-2">
                    <label className="space-y-1 font-medium text-ink">Subject
                        <Select aria-label="Subject" value={target.subjectId ?? ""} disabled={busy}
                            onChange={v => choose(v ? { subjectId: Number(v) } : {})}>
                            <option value="">Exam defaults</option>
                            {data.targets.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </Select>
                    </label>
                    <label className="space-y-1 font-medium text-ink">Campus
                        <Select aria-label="Campus" value={target.campusId ?? ""} disabled={busy || !target.subjectId}
                            onChange={v => choose({ subjectId: target.subjectId, campusId: v ? Number(v) : undefined })}>
                            <option value="">All campuses</option>
                            {data.targets.find(t => t.id === target.subjectId)?.campuses.map(c =>
                                <option key={c.id} value={c.id}>{c.name}</option>)}
                        </Select>
                    </label>
                </div>
                {target.subjectId ? <p>{roles.map(role => {
                    const inherited = role === "maker" ? data.assignment.makerInherited : data.assignment.checkerInherited;
                    return <span className="mr-4 inline-block capitalize" key={role}>{role} · {inherited ? "Inherited" : "Custom"}</span>;
                })}</p> : <p>These defaults apply wherever a subject or campus has no separate team.</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                    {roles.map(role => <StaffListPicker key={role} role={role} options={data.options}
                        selected={selected[role]} other={selected[role === "maker" ? "checker" : "maker"]} disabled={busy}
                        change={ids => setSelected({ ...selected, [role]: ids })} />)}
                </div>
                {changes.map(c => c.grants.length > 0 && <p key={c.role} role="status">
                    Grant Exams view{c.role === "checker" ? " and checker access" : ""} to {c.grants.map(p => p.name).join(", ")}.
                </p>)}
                {changes.some(c => c.removed.length) && <p className="text-warn">Removed staff lose inherited access. Saved entries and final marks remain.</p>}
                {!selected.checker.length && <p className="text-warn">Subjects without a checker cannot be finalized.</p>}
            </>}
        </div>
    </Modal>;
}

export function SubjectTeams({ id, label, onSaved }: Props) {
    const [subjects, setSubjects] = useState<StaffChoices["targets"]>();
    const [error, setError] = useState("");
    const [campus, setCampus] = useState("");
    useEffect(() => {
        let live = true;
        examRunsService.staff(id).then(data => { if (live) setSubjects(data.targets); })
            .catch(err => { if (live) setError(examErrMsg(err, "Could not load subject teams.")); });
        return () => { live = false; };
    }, [id]);
    if (error) return <p role="alert">{error}</p>;
    if (!subjects) return <p role="status">Loading teams…</p>;
    if (!subjects.length) return <p className="text-sm text-ink-2">Set up subjects and maximum marks to assign teams.</p>;
    const campuses = new Map(subjects.flatMap(t => t.campuses.map(c => [c.id, c.name] as const)));
    return <div className="w-full rounded-xl border border-line bg-canvas p-3 text-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Subject teams</h3>
            <Select aria-label="Show teams for campus" value={campus} onChange={setCampus}>
                <option value="">Subject defaults</option>
                {[...campuses].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </Select>
        </div>
        {subjects.map(subject => {
            const team = campus ? subject.campuses.find(c => c.id === Number(campus)) : subject;
            if (!team) return null;
            const exceptions = subject.campuses.filter(c => c.custom);
            return <div key={subject.id} className="grid items-center gap-2 border-t border-line py-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <div><p className="font-semibold">{subject.name}</p>
                    <p className="text-xs text-ink-2">{team.custom ? "Custom" : "Inherited"}</p>
                    {!campus && exceptions.map(c => <button key={c.id} className="mr-2 text-xs font-medium text-brand underline"
                        onClick={() => setCampus(String(c.id))}>{c.name} team</button>)}
                </div>
                <div><p className="text-xs text-ink-2">Maker</p>{team.makers?.join(", ") || "Unassigned"}</div>
                <div><p className="text-xs text-ink-2">Checker</p>{team.checkers?.join(", ") || "Unassigned"}</div>
                <ExamStaffButton id={id} label={label} onSaved={onSaved} initial={{ subjectId: subject.id, campusId: Number(campus) || undefined }} />
            </div>;
        })}
    </div>;
}
