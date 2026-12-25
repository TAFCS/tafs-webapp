"use client";

import { useEffect, useState } from "react";
import { UserRoundCog } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Modal } from "@/components/ui";
import { useAppDispatch } from "@/store/hooks";
import { setCredentials } from "@/store/slices/authSlice";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { authService } from "@/lib/auth.service";
import { examErrMsg, examRunsService, type StaffChoices } from "@/lib/exam-runs.service";
import { staffAccess, type StaffRole } from "@/lib/subject-staff";
import { StaffListPicker } from "./StaffListPicker";
import { SubjectStaffButton } from "./SubjectStaffButton";

type Props = { id: number; label: string; onSaved: () => void };
const roles = ["maker", "checker"] as const;

export function ExamStaffButton(props: Props) {
    const access = useExamsAccess();
    const [open, setOpen] = useState(false);
    if (!access.canManageAssignments) return null;
    return <>
        <Button onClick={() => setOpen(true)}><UserRoundCog size={16} /> Assign staff</Button>
        <SubjectStaffButton runId={props.id} onSaved={props.onSaved} />
        {open && <AssignmentDialog key={props.id} {...props} close={() => setOpen(false)} />}
    </>;
}

function defaults(data: StaffChoices, role: StaffRole) {
    const a = data.assignment;
    const id = role === "maker" ? a.makerId : a.checkerId;
    return (role === "maker" ? a.makerIds : a.checkerIds) ?? (id ? [id] : []);
}

function AssignmentDialog({ id, label, onSaved, close }: Props & { close: () => void }) {
    const dispatch = useAppDispatch();
    const [data, setData] = useState<StaffChoices>();
    const [selected, setSelected] = useState<Record<StaffRole, string[]>>({ maker: [], checker: [] });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let live = true;
        examRunsService.staff(id).then(response => {
            if (!live) return;
            setData(response);
            setSelected({ maker: defaults(response, "maker"), checker: defaults(response, "checker") });
        }).catch(err => { if (live) setError(examErrMsg(err, "Could not load exam staff.")); });
        return () => { live = false; };
    }, [id, reload]);

    const changes = roles.map(role => {
        const previous = data ? defaults(data, role) : [];
        const added = selected[role].filter(person => !previous.includes(person));
        const removed = previous.filter(person => !selected[role].includes(person));
        const grants = data?.options.filter(p => added.includes(p.id) && staffAccess(p, role) === "grant") ?? [];
        return { role, grants, removed, changed: !!(added.length || removed.length) };
    });
    const grant = changes.some(c => c.grants.length);
    const canSave = data && !busy && !error && changes.some(c => c.changed) && !selected.maker.some(p => selected.checker.includes(p));
    async function save() {
        if (!data || !canSave) return;
        setBusy(true);
        try {
            await examRunsService.setStaff(id, {
                revision: data.assignment.revision,
                ...(changes[0].changed && { makerIds: selected.maker }),
                ...(changes[1].changed && { checkerIds: selected.checker }),
                ...(changes[0].grants.length > 0 && { grantMakerAccess: true }),
                ...(changes[1].grants.length > 0 && { grantCheckerAccess: true }),
            });
            try { dispatch(setCredentials({ user: await authService.getStaffMe() })); }
            catch { toast.error("Refresh to update your own exam access."); }
            toast.success("Exam defaults saved.");
            onSaved();
            close();
        } catch (err) {
            setError(examErrMsg(err, "Could not save exam staff."));
            setBusy(false);
        }
    }

    return <Modal title="Assign exam defaults" subtitle={label} width={740} icon={UserRoundCog}
        onClose={() => { if (!busy) close(); }} closeOnBackdrop={false} footer={<>
            <Button disabled={busy} onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={!canSave} onClick={save}>
                {busy ? "Saving…" : grant ? "Grant access and assign" : "Save exam defaults"}
            </Button>
        </>}>
        <div className="space-y-4 text-sm text-ink-2">
            {error && <p role="alert">{error} <Button onClick={() => { setError(""); setData(undefined); setReload(n => n + 1); }}>Reload staff</Button></p>}
            {!data && !error && <p role="status">Loading staff…</p>}
            {data && <>
                <p>Defaults apply to every subject without its own assignment for that role. For individual subjects, use Assign by subject.</p>
                <p>Staff share work within their role and student scope. Checkers review and approve submitted marks. Without a maker, checkers enter and finalize marks directly.</p>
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
