"use client";

import { useEffect, useState } from "react";
import { UserRoundCog } from "lucide-react";
import toast from "react-hot-toast";
import { Button, FieldLabel, inputCls, Modal, Select } from "@/components/ui";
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

    const checkers = data?.options.filter((u) => u.canCheck) ?? [];
    const unavailable =
        draft &&
        data &&
        ((draft.makerId && !data.options.some((u) => u.id === draft.makerId)) ||
            (draft.checkerId && !checkers.some((u) => u.id === draft.checkerId)));
    const changed = draft && data && (draft.makerId !== data.assignment.makerId || draft.checkerId !== data.assignment.checkerId);
    const canSave = changed && !busy && !unavailable && !(draft.makerId && draft.makerId === draft.checkerId);

    async function save() {
        if (!canSave || !draft) return;
        setBusy(true);
        try {
            await examRunsService.setStaff(id, draft);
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
                        {busy ? "Saving…" : "Save assignment"}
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
                            Only the named checker can enter, upload and finalize marks within their student scope. A maker is optional
                            and cannot enter marks yet.
                        </p>
                        <StaffPicker
                            role="Checker"
                            options={checkers}
                            selected={draft.checkerId}
                            other={draft.makerId}
                            disabled={busy}
                            change={(checkerId) => setDraft({ ...draft, checkerId })}
                        />
                        <StaffPicker
                            role="Maker"
                            options={data.options}
                            selected={draft.makerId}
                            other={draft.checkerId}
                            disabled={busy}
                            change={(makerId) => setDraft({ ...draft, makerId })}
                        />
                        {unavailable && (
                            <p role="alert" className="text-warn">
                                An assignee is no longer eligible. Choose a replacement or clear the assignment.
                            </p>
                        )}
                        {!draft.checkerId && <p className="text-warn">Marks entry stays closed without a checker.</p>}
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
    const matches = options.filter((u) => u.id === selected || (u.name + " " + u.username).toLowerCase().includes(search));
    return (
        <div>
            <FieldLabel htmlFor={"exam-" + role}>{role}</FieldLabel>
            {options.length > 8 && (
                <input
                    className={inputCls + " mb-2"}
                    type="search"
                    aria-label={"Search " + role.toLowerCase() + "s"}
                    placeholder="Find by name or username"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    disabled={disabled}
                />
            )}
            <Select
                id={"exam-" + role}
                disabled={disabled}
                value={selected ?? ""}
                onChange={(v) => {
                    change(v || null);
                    setQuery("");
                }}
            >
                <option value="">Unassigned</option>
                {selected && !options.some((u) => u.id === selected) && (
                    <option value={selected} disabled>
                        Previously assigned · unavailable
                    </option>
                )}
                {matches.map((u) => (
                    <option key={u.id} value={u.id} disabled={u.id === other}>
                        {u.name} ({u.username})
                    </option>
                ))}
            </Select>
            {role === "Checker" && (
                <p className="mt-1 text-xs text-ink-3">Only active staff with checker access for this class are listed.</p>
            )}
        </div>
    );
}
