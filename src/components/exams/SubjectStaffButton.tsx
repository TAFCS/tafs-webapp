"use client";

import { useEffect, useState } from "react";
import { Button, inputCls, Modal } from "@/components/ui";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { authService } from "@/lib/auth.service";
import { examErrMsg } from "@/lib/exam-runs.service";
import { selection, subjectGroups, targets, toggle, type Catalog, type Outcome, type SubjectRow, type RunChoice, type StaffRole } from "@/lib/subject-staff";
import { subjectStaff } from "@/lib/subject-staff.service";
import { useAppDispatch } from "@/store/hooks";
import { setCredentials } from "@/store/slices/authSlice";
import { StaffListPicker } from "./StaffListPicker";

const isOutcome = (row: SubjectRow): row is Outcome => "proposed" in row && Array.isArray(row.proposed);

type Props = { runId?: number; onSaved?: () => void };
export function SubjectStaffButton({ runId, onSaved }: Props) {
    const access = useExamsAccess();
    const [open, setOpen] = useState(false);
    if (!access.canManageAssignments) return null;
    return <>
        <Button onClick={() => setOpen(true)}>{runId ? "Assign by subject" : "Bulk assign staff"}</Button>
        {open && <SubjectEditor runId={runId} close={saved => { setOpen(false); if (saved) onSaved?.(); }} />}
    </>;
}

function SubjectEditor({ runId, close }: Props & { close: (saved: boolean) => void }) {
    const dispatch = useAppDispatch();
    const [runs, setRuns] = useState<RunChoice[]>([]);
    const [query, setQuery] = useState("");
    const [ids, setIds] = useState<number[]>(runId ? [runId] : []);
    const [catalog, setCatalog] = useState<Catalog>();
    const [keys, setKeys] = useState<string[]>([]);
    const [role, setRole] = useState<StaffRole>("maker");
    const [people, setPeople] = useState<string[]>([]);
    const [outcomes, setOutcomes] = useState<Outcome[]>();
    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        let live = true;
        subjectStaff.runs().then(data => { if (live) setRuns(data); })
            .catch(err => { if (live) setError(examErrMsg(err, "Could not load exams.")); });
        return () => { live = false; };
    }, []);
    const selected = runs.filter(r => ids.includes(r.id));
    const groups = subjectGroups(catalog?.rows ?? []);
    const { rows, missing } = selection(selected, groups, keys);
    const ready = outcomes?.filter(row => row.status === "ready") ?? [];
    const grants = ready.some(row => row.grants.length);
    const cancel = () => { if (!busy) close(done && !!outcomes?.some(row => row.status === "saved")); };
    async function next() {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            if (!catalog) setCatalog(await subjectStaff.catalog(ids));
            else if (!outcomes) setOutcomes(await subjectStaff.preview({ role, userIds: people, targets: targets(rows) }));
            else {
                const saved = await subjectStaff.apply({ role, userIds: people, targets: targets(outcomes), confirmGrants: grants });
                setOutcomes(saved);
                setDone(true);
                try { dispatch(setCredentials({ user: await authService.getStaffMe() })); }
                catch { setError("Changes processed. Refresh the page to update your own exam access."); }
            }
        } catch (err) {
            setError(examErrMsg(err, "Could not complete this step. Reload and preview again."));
        } finally { setBusy(false); }
    }
    function back() {
        setError("");
        if (outcomes) setOutcomes(undefined);
        else { setCatalog(undefined); setKeys([]); setPeople([]); }
    }
    const valid = !catalog ? selected.length === ids.length && ids.length > 0 :
        !outcomes ? rows.length > 0 && rows.length <= 200 && people.length > 0 : ready.length > 0;
    const action = !catalog ? "Choose subjects" : !outcomes ? "Preview changes" :
        (grants ? "Grant access and assign" : "Confirm assignments") + " (" + ready.length + ")";
    return <Modal width={830} title={done ? "Assignment summary" : outcomes ? "Review assignments" : "Assign staff by subject"}
        subtitle={done ? "Only saved rows changed." : outcomes ? "Check each proposed change and any additional access before confirming." : "Select class exams, choose subjects and preview one role at a time."}
        onClose={cancel} closeOnBackdrop={false} footer={<>
            {catalog && !done && <Button disabled={busy} onClick={back}>Back</Button>}
            <Button disabled={busy} onClick={cancel}>{done ? "Done" : "Cancel"}</Button>
            {!done && <Button disabled={busy || !valid} variant="primary" onClick={next}>{busy ? "Checking…" : action}</Button>}
        </>}>
        <div className="space-y-4 text-sm text-ink-2">
            {error && <p role="alert" className="text-warn">{error}</p>}
            {!catalog ? <fieldset disabled={busy} className="space-y-2">
                <legend className="font-medium text-ink">Class exams · {ids.length} of 30 selected</legend>
                <input className={inputCls} aria-label="Filter class exams" placeholder="Search class, exam or year"
                    value={query} onChange={e => setQuery(e.target.value)} />
                <div className="max-h-80 divide-y divide-line overflow-auto">
                    {runs.filter(r => (r.className + " " + r.name + " " + r.year).toLowerCase().includes(query.toLowerCase().trim()))
                        .map(r => <label key={r.id} className="flex items-center gap-2 py-2">
                            <input type="checkbox" checked={ids.includes(r.id)} disabled={ids.length >= 30 && !ids.includes(r.id)}
                                onChange={() => setIds(toggle(ids, r.id))} />
                            {r.className} · {r.name} · {r.year}
                        </label>)}
                </div>
                {!runs.length && !error && <p role="status">No class exams loaded.</p>}
            </fieldset> : !outcomes ? <>
                <fieldset disabled={busy} className="space-y-2">
                    <legend className="font-medium text-ink">{selected.length === 1 ? "Subjects for " + selected[0].className : "Subjects across " + selected.length + " class exams"}</legend>
                    <p>Each selection covers all marked parts. Existing staff and work in progress stay in place.</p>
                    {!groups.length && <p role="status">No marked subjects in these exams.</p>}
                    <div className="flex max-h-36 flex-wrap gap-2 overflow-auto">
                        {groups.map(g => <label key={g.key} className="flex gap-2 rounded-lg border border-line px-3 py-2">
                            <input type="checkbox" checked={keys.includes(g.key)} onChange={() => setKeys(toggle(keys, g.key))} />
                            {g.name} ({g.rows.length}/{ids.length})
                        </label>)}
                    </div>
                    <div className="flex gap-4">
                        {(["maker", "checker"] as const).map(r => <label key={r} className="flex gap-2 capitalize">
                            <input type="radio" name="assignment-role" checked={role === r} onChange={() => { setRole(r); setPeople([]); }} />{r}
                        </label>)}
                    </div>
                </fieldset>
                <StaffListPicker role={role} options={catalog.people} selected={people} change={setPeople} disabled={busy} />
                {rows.length > 200 && <p role="alert">Select up to 200 class and subject combinations.</p>}
            </> : <p role="status" className="rounded-lg bg-brand-tint p-3 text-ink">
                {done ? outcomes.filter(r => r.status === "saved").length + " saved" : ready.length + " ready"} ·{" "}
                {outcomes.filter(r => r.status === "unchanged").length} unchanged ·{" "}
                {outcomes.filter(r => r.status === "skipped").length + missing.length} skipped
            </p>}
            {catalog && <div className="max-h-[50vh] divide-y divide-line overflow-auto rounded-lg border border-line">
                {(outcomes ?? rows).map(row => <div key={row.runId + "/" + row.subjectId} className="space-y-1 break-words p-3">
                    <p className="font-medium text-ink">{row.className} · {row.name} · {row.exam} · {row.year}</p>
                    <p>{row.paperCount ? row.paperCount + (row.paperCount === 1 ? " marked paper" : " marked papers") : "Incomplete marks setup"}</p>
                    {(["maker", "checker"] as const).map(r => <p key={r}>
                        {r === "maker" ? "Maker" : "Checker"} ({row[r === "maker" ? "makerInherited" : "checkerInherited"] ? "exam default" : "subject"}):{" "}
                        {row[r].join(", ") || "Unassigned"}
                        {isOutcome(row) && r === role && <> → {row.proposed.join(", ")} (subject)</>}
                    </p>)}
                    {isOutcome(row) && <>
                        <p className="font-medium text-ink"><span className="capitalize">{row.status}</span> {row.reason}</p>
                        {!!row.grants.length && row.status === "ready" && <p className="text-warn">
                            Grant Exams view{role === "checker" ? " and checker access" : ""} to {row.grants.join(", ")}.
                        </p>}
                    </>}
                </div>)}
                {missing.map(m => <p key={m.run.id + "/" + m.key} className="p-3 text-warn">
                    {m.run.className} · {m.name} · {m.run.name} · {m.run.year} — Skipped. Subject unavailable.
                </p>)}
            </div>}
        </div>
    </Modal>;
}
