"use client";

import { useEffect, useState } from "react";
import { UserRoundCog } from "lucide-react";
import toast from "react-hot-toast";
import { Button, FieldLabel, inputCls, Modal, Select } from "@/components/ui";
import { useAppDispatch } from "@/store/hooks";
import { updateOwnExamAssignment } from "@/store/slices/authSlice";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { examErrMsg, examRunsService, type StaffAssignment, type StaffChoices } from "@/lib/exam-runs.service";

type Props = { id: number; label: string; onSaved: () => void };

export function ExamStaffButton(props: Props) {
    const access = useExamsAccess();
    const [open, setOpen] = useState(false);
    if (!access.isSuperAdmin) return null;
    return (
        <>
            <Button onClick={() => setOpen(true)}>
                <UserRoundCog size={16} />
                Assign staff
            </Button>
            {open && <AssignmentDialog key={props.id} {...props} close={() => setOpen(false)} />}
        </>
    );
}

function AssignmentDialog({ id, label, onSaved, close }: Props & { close: () => void }) {
    const dispatch = useAppDispatch();
    const [data, setData] = useState<StaffChoices>();
    const [draft, setDraft] = useState<StaffAssignment>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let live = true;
        examRunsService
            .staff(id)
            .then((response) => {
                if (!live) return;
                setData(response);
                setDraft(response.assignment);
            })
            .catch((err) => {
                if (live) setError(examErrMsg(err, "Could not load exam staff."));
            });
        return () => {
            live = false;
        };
    }, [id, reload]);

    const maker = data?.options.find((u) => u.id === draft?.makerId);
    const grantMaker = maker?.canGrantMaker === true && !maker.canMake;
    const checker = data?.options.find((u) => u.id === draft?.checkerId);
    const grant = checker?.canGrant === true && !checker.canCheck;
    const unavailable =
        draft &&
        data &&
        ((draft.makerId && !maker?.canMake && !grantMaker) ||
            (draft.checkerId && !checker?.canCheck && !grant));
    const changed = draft && data && (draft.makerId !== data.assignment.makerId || draft.checkerId !== data.assignment.checkerId);
    const canSave = draft && (changed || grant || grantMaker) && !busy && !unavailable && !(draft.makerId && draft.makerId === draft.checkerId);

    async function save() {
        if (!canSave || !draft) return;
        setBusy(true);
        try {
            const { makerId, checkerId, revision } = draft;
            const { assignment } = await examRunsService.setStaff(id, {
                makerId, checkerId, revision,
                ...(grant && { grantCheckerAccess: true }),
                ...(grantMaker && { grantMakerAccess: true }),
            });
            dispatch(updateOwnExamAssignment({ id, ...assignment }));
            toast.success("Exam staff saved.");
            onSaved();
            close();
        } catch (err) {
            setError(examErrMsg(err, "Could not save exam staff."));
            setBusy(false);
        }
    }

    return (
        <Modal
            title="Assign maker and checker"
            subtitle={label}
            icon={UserRoundCog}
            onClose={() => {
                if (!busy) close();
            }}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button disabled={busy} onClick={close}>
                        Cancel
                    </Button>
                    <Button variant="primary" disabled={!canSave || !!error} onClick={save}>
                        {busy ? "Saving…" : grant || grantMaker ? "Grant access and assign" : "Save assignment"}
                    </Button>
                </>
            }
        >
            <div className="space-y-4 text-sm text-ink-2">
                {error && (
                    <div role="alert">
                        {error}{" "}
                        <Button
                            onClick={() => {
                                setError("");
                                setData(undefined);
                                setDraft(undefined);
                                setReload((n) => n + 1);
                            }}
                        >
                            Reload staff
                        </Button>
                    </div>
                )}
                {(!draft || !data) && !error && <p role="status">Loading eligible staff…</p>}
                {draft && data && (
                    <>
                        <p>
                            With both roles assigned, the checker enters marks independently. Matches finalize automatically and the checker resolves differences.
                            Each person sees only students within their scope.
                        </p>
                        <StaffPicker
                            role="Checker"
                            options={data.options}
                            selected={draft.checkerId}
                            other={draft.makerId}
                            disabled={busy}
                            change={(checkerId) => setDraft({ ...draft, checkerId })}
                        />
                        {grant && (
                            <p role="status" className="rounded-lg bg-brand-tint p-3 text-ink">
                                {checker.name} will get Exams view and checker access. They can enter marks only for assigned
                                exams within their scope. Manage these permissions in People &amp; Access.
                            </p>
                        )}
                        <StaffPicker
                            role="Maker"
                            options={data.options}
                            selected={draft.makerId}
                            other={draft.checkerId}
                            disabled={busy}
                            change={(makerId) => setDraft({ ...draft, makerId })}
                        />
                        {grantMaker && (
                            <p role="status" className="rounded-lg bg-brand-tint p-3 text-ink">
                                {maker.name} will get Exams view access and can save drafts for assigned exams within their scope.
                            </p>
                        )}
                        {unavailable && (
                            <p role="alert" className="text-warn">
                                An assignee is no longer eligible. Choose a replacement or clear the assignment.
                            </p>
                        )}
                        {!draft.checkerId && <p className="text-warn">Assign a checker to enable finalization.</p>}
                        {draft.checkerId !== data.assignment.checkerId && data.assignment.checkerId && (
                            <p className="text-warn">
                                The previous checker will lose entry access. Saved drafts and final marks will remain.
                            </p>
                        )}
                    </>
                )}
            </div>
        </Modal>
    );
}

function StaffPicker({
    role,
    options,
    selected,
    other,
    disabled,
    change,
}: {
    role: "Maker" | "Checker";
    options: StaffChoices["options"];
    selected: string | null;
    other: string | null;
    disabled: boolean;
    change: (value: string | null) => void;
}) {
    const [query, setQuery] = useState("");
    const search = query.trim().toLowerCase();
    const matches = options.filter((u) => (u.name + " " + u.username).toLowerCase().includes(search));
    type Person = StaffChoices["options"][number];
    const restricted = (u: Person) => role === "Checker" ? !u.canCheck && !u.canGrant : !u.canMake && !u.canGrantMaker;
    const note = (u: Person) =>
        u.id === other
            ? " · Already assigned"
            : restricted(u)
              ? " · Review in People & Access"
              : (role === "Checker" ? !u.canCheck : !u.canMake)
                ? " · Needs access"
                : "";
    const choose = (v: string) => {
        change(v || null);
        setQuery("");
    };
    return (
        <div>
            <FieldLabel htmlFor={"exam-" + role}>{role}</FieldLabel>
            <input
                className={inputCls + " mb-2"}
                type="search"
                aria-label={"Search " + role.toLowerCase() + "s"}
                placeholder={"Search " + role.toLowerCase() + " by name or username"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={disabled}
            />
            {search && (
                <div className="mb-2 max-h-40 overflow-y-auto rounded-lg border border-line">
                    {!matches.length && (
                        <p role="status" className="p-2 text-ink-3">
                            No active staff match in this class scope.
                        </p>
                    )}
                    {matches.map((u) => (
                        <button
                            key={u.id}
                            type="button"
                            disabled={disabled || u.id === other || restricted(u)}
                            onClick={() => choose(u.id)}
                            className="block w-full px-3 py-2 text-left hover:bg-brand-tint focus:bg-brand-tint disabled:opacity-60"
                        >
                            {u.name} ({u.username}){note(u)}
                        </button>
                    ))}
                </div>
            )}
            <Select id={"exam-" + role} disabled={disabled} value={selected ?? ""} onChange={choose}>
                <option value="">Unassigned</option>
                {selected && !options.some((u) => u.id === selected) && (
                    <option value={selected} disabled>
                        Previously assigned · unavailable
                    </option>
                )}
                {options.map((u) => (
                    <option key={u.id} value={u.id} disabled={u.id === other || restricted(u)}>
                        {u.name} ({u.username}){note(u)}
                    </option>
                ))}
            </Select>
            {role === "Checker" && (
                <p className="mt-1 text-xs text-ink-3">
                    Showing active staff in scope for this class.
                </p>
            )}
        </div>
    );
}
