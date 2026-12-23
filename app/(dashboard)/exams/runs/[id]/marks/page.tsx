"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { useBackGuard } from "@/hooks/use-back-guard";
import Link from "next/link";
import toast from "react-hot-toast";
import { Button, buttonCls, Modal, PageHeader, Panel, rowCls, Select, td, th } from "@/components/ui";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import { MarkInput } from "@/components/exams/MarkInput";
import { AdminMarks, DecideMark, RevealSetting } from "@/components/exams/MarkReview";
import { juniorSemester } from "@/lib/junior-report";
import { conceptualPapers, missingMarks, importMarks, sortMarks, validMark, workbook, type EntryRole, type MarkSort, type Roster } from "@/lib/checker-marks";

export default function MarksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ backfill?: string; admin?: string }> }) {
    const id = Number(use(params).id);
    const query = use(searchParams);
    const access = useExamsAccess();
    const role = access.isSuperAdmin && query.admin === "1" ? "admin" : access.entryRole(id);
    const backfill = role !== "admin" && query.backfill === "1";
    if (!role) return null;
    return <Marks key={id + "-" + role + "-" + backfill} id={id} role={role} initialBackfill={backfill} />;
}

const groupOf = (r: Roster["rows"][number]) => [r.campus, r.section].filter(Boolean).join(" / ");
const cell = td + " max-sm:block max-sm:h-auto max-sm:min-w-0 max-sm:border-0 max-sm:px-0";

function Marks({ id, role, initialBackfill = false }: { id: number; role: EntryRole; initialBackfill?: boolean }) {
    const maker = role === "maker";
    const admin = role === "admin";
    const [revealed, setRevealed] = useState<{ cc: number; mark: string }>();
    const [resolve, setResolve] = useState<Roster["rows"][number]>();
    useEffect(() => {
        if (!revealed) return;
        const timer = setTimeout(() => setRevealed(undefined), 15000);
        return () => clearTimeout(timer);
    }, [revealed]);
    const [backfill, setBackfill] = useState(initialBackfill);
    const [node, setNode] = useState<number>();
    const [reload, setReload] = useState(0);
    const [roster, setRoster] = useState<Roster>();
    const [error, setError] = useState("");
    const [group, setGroup] = useState("");
    const [sort, setSort] = useState<MarkSort>("cc");
    const [edits, setEdits] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(false);
    const upload = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let live = true;
        examRunsService.marks(id, role, node).then(data => {
            if (data.role !== role) throw new Error("Assignment changed.");
            if (live) {
                setRoster(data);
                setGroup(previous => data.rows.some(r => r.sectionKey === previous) ? previous : "");
            }
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Could not load marks. Refresh the page and check your assignment."));
        });
        return () => { live = false; };
    }, [id, role, node, reload]);

    const paper = roster?.paper;
    const groups = new Map(roster?.rows.map(r => [r.sectionKey, groupOf(r)]));
    const students = sortMarks(roster?.rows ?? [], sort).filter(r => !group || r.sectionKey === group);
    const missing = missingMarks(students);
    const rows = backfill ? missing : students;
    const ce = roster && juniorSemester(roster) ? conceptualPapers(roster.papers) : [];
    const wrongCeMax = ce.some(p => p.id === paper?.id && p.max !== 20);
    const open = rows.filter(r => !r.finalized && !r.pending);
    const paired = role === "checker" && !!roster?.hasMaker;
    const waiting = paired && open.some(r => !r.submitted);
    const differences = students.filter(r => r.pending);
    const eligible = students.filter(r => !r.finalized);
    const submitted = eligible.filter(r => r.submitted).length;
    const entries = open.map(r => ({ ...r, previous: r.mark, mark: edits[r.cc] ?? r.mark }));
    const changes = entries.filter(r => r.mark !== r.previous);
    const dirty = changes.length > 0;
    const filled = entries.filter(r => r.mark);
    const invalid = wrongCeMax || entries.some(r => (r.mark || r.previous) && !validMark(r.mark, paper?.max ?? 0));

    const allSubmitted = maker && !dirty && open.every(r => r.submitted);
    const canSubmit = !backfill && !allSubmitted && !invalid && !waiting && !!open.length && filled.length === open.length;
    const submitLabel = maker ? "Submit to checker" : paired ? "Compare marks" : "Lock final marks";

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const guard = useCallback(() => !busy && (!dirty || window.confirm("Discard unsaved marks?")), [busy, dirty]);
    useBackGuard(busy || dirty ? guard : null);

    function load(next?: number) {
        setRevealed(undefined);
        setRoster(undefined);
        setNode(next);
        setReload(n => n + 1);
        setError("");
        setEdits({});
    }

    async function download() {
        if (!roster || !paper) return;
        setBusy(true);
        try {
            const bytes = await workbook(id, roster, open);
            const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = `TAFS-${maker ? "Maker-" : ""}${backfill ? "Backfill-" : ""}${roster.className}-${paper.name}-${groups.get(group) || "all"}-marks.xlsx`.replace(/[\\/:*?"<>|]/g, "-");
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch { toast.error("Could not create the Excel file."); }
        finally { setBusy(false); }
    }

    async function read(file: File) {
        if (!paper) return;
        if (file.size > 2_000_000 || !/\.xlsx$/i.test(file.name)) return toast.error("Choose an Excel template under 2 MB.");
        setBusy(true);
        try {
            const values = await importMarks(await file.arrayBuffer(), id, paper, open, role);
            setEdits(values);
            toast.success("Sheet loaded. Check the marks below before saving.");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not read the Excel template.", { duration: 6500 });
        } finally { setBusy(false); }
    }

    async function refreshProgress() {
        if (!paper || !roster || busy) return;
        if (!dirty) return load(paper.id);
        setRevealed(undefined);
        setBusy(true);
        try {
            const next = await examRunsService.marks(id, role, paper.id);
            // Keep unsaved edits tied to the original roster and revisions.
            const sameSheet = next.role === role && next.assignmentRevision === roster.assignmentRevision &&
                next.paper?.id === paper.id && next.paper.max === paper.max && next.rows.length === roster.rows.length &&
                next.rows.every((r, i) => {
                    const old = roster.rows[i];
                    return old.cc === r.cc && old.sectionKey === r.sectionKey && old.revision === r.revision &&
                        old.pending === r.pending && old.finalized === r.finalized;
                });
            if (!sameSheet) return toast.error("The sheet has changed. Copy your unsaved entries before reloading.");
            setRoster(next);
        } catch (err) {
            toast.error(examErrMsg(err, "Could not refresh progress."));
        } finally { setBusy(false); }
    }

    async function reveal(cc: number) {
        if (!paper || !roster || busy) return;
        setRevealed(undefined);
        setBusy(true);
        try {
            const result = await examRunsService.reveal(id, paper.id, cc, roster.assignmentRevision);
            setRevealed({ cc, mark: result.mark });
        } catch (err) {
            toast.error(examErrMsg(err, "Could not reveal this mark."));
        } finally { setBusy(false); }
    }

    async function save(submit: boolean) {
        if (!paper || !roster || busy || invalid || (submit && !canSubmit)) return;
        setBusy(true);
        try {
            const result = await examRunsService.saveMarks(id, role, {
                nodeId: paper.id, max: paper.max, finalize: submit && !maker, backfill,
                assignmentRevision: roster.assignmentRevision, sectionKey: group || undefined, submitMaker: submit && maker,
                rows: (submit ? filled : changes).map(({ cc, mark, revision }) => ({ cc, mark, revision })),
            });
            toast.success(!submit ? `${result.saved} marks saved as draft.` : maker ? "Submitted to checker."
                : `${result.finalized} finalized. ${result.differences} differences to resolve.`);
            setPreview(false);
            load(paper.id);
        } catch (err) {
            setPreview(false);
            toast.error(examErrMsg(err, "Could not save marks. Check your connection and try again."), { duration: 6500 });
        } finally { setBusy(false); }
    }

    const back = <Link href="/exams/marks" className={buttonCls()} onClick={e => {
        if (busy || (dirty && !window.confirm("Discard unsaved marks?"))) e.preventDefault();
    }}>All exams</Link>;

    return <div className="space-y-5">
        <PageHeader eyebrow={admin ? "Academics / Marks / Super Admin" : maker ? "Academics / Marks / Maker" : "Academics / Marks / Checker"} title={admin ? "Review marks" : backfill ? "Backfill missing marks" : maker ? "Enter draft marks" : "Enter marks"} actions={back}
            subtitle={roster ? `${roster.name} · ${roster.className} · ${roster.year}` : "Student marks"} />
        {maker && <p className="text-sm text-ink-2">Save drafts as you go. Submit a complete section or paper for independent checking. Editing a submitted draft requires resubmission.</p>}
        {admin && roster && <RevealSetting id={id} enabled={roster.allowReveal}
            onChange={enabled => setRoster(current => current && { ...current, allowReveal: enabled })} />}
        {!!roster?.incompleteSubjects?.length && <p role="alert" className="text-sm text-warn">
            Marks entry is blocked for {roster.incompleteSubjects.join(", ")}. In exam setup, set a maximum for every examined part or use one subject total.
        </p>}
        {error ? <p role="alert">{error} <Button onClick={() => load()}>Reload</Button></p>
            : !roster ? <p role="status">Loading roster…</p>
            : !paper ? roster.incompleteSubjects?.length ? null : <p>Set a maximum mark on an examined subject or paper to start entering marks.</p>
            : <>
                <Panel className="space-y-4 p-4">
                    {!admin && <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60 text-sm">
                            <p className="font-semibold">{missing.length} missing · {students.filter(r => r.finalized).length} {maker ? "locked" : "final"} · {students.filter(r => !r.finalized && !r.pending && !(maker && r.submitted) && r.revision > 0).length} saved drafts</p>
                            {backfill && <p className="mt-1 text-ink-2">Only blank records appear here and in Excel. Switch to all marks to review saved drafts.</p>}
                        </div>
                        <Button disabled={busy || dirty} onClick={() => { setRevealed(undefined); setEdits({}); setBackfill(!backfill); }}>
                            {backfill ? "Show all marks" : "Backfill missing marks"}
                        </Button>
                    </div>}
                    {backfill && ce.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">Conceptual Evaluation · 20 each</span>
                        {ce.map(p => <Button key={p.id} size="sm" variant={paper.id === p.id ? "primary" : "secondary"}
                            disabled={busy || dirty} aria-pressed={paper.id === p.id} onClick={() => { if (paper.id !== p.id) load(p.id); }}>{p.name}</Button>)}
                    </div>}
                    <div className="grid gap-3 md:grid-cols-2">
                        <label className="space-y-1 text-sm font-medium">Subject or paper
                            <Select value={paper.id} disabled={busy || dirty} onChange={value => { load(Number(value)); }}>
                                {roster.papers.map(p => <option key={p.id} value={p.id}>{p.name} · {p.max} marks</option>)}
                            </Select>
                        </label>
                        <label className="space-y-1 text-sm font-medium">Campus and section
                            <Select value={group} disabled={busy || dirty} onChange={value => { setRevealed(undefined); setEdits({}); setGroup(value); }}>
                                <option value="">All eligible students</option>
                                {[...groups].map(([g, label]) => <option key={g} value={g}>{label}</option>)}
                            </Select>
                        </label>
                    </div>
                    {(maker || paired) && eligible.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
                        <div role="status">
                            <p className="font-semibold">{submitted === eligible.length ? "Maker submission complete" : "Maker progress"} · {eligible.filter(r => r.makerEntered).length}/{eligible.length} saved · {submitted}/{eligible.length} submitted</p>
                            {maker && allSubmitted && <p className="mt-1 text-ink-2">Submitted. You can still correct an entry until comparison.</p>}
                            {paired && <p className="mt-1 text-ink-2">Recheck each paper and enter every mark independently. {waiting ? "Save your draft while you wait for the maker." : "Matching entries finalize automatically."}</p>}
                        </div>
                        <Button size="sm" disabled={busy} onClick={refreshProgress}>Refresh progress</Button>
                    </div>}
                    {!admin && <div className="flex flex-wrap items-center gap-2">
                        <Button disabled={busy || dirty || !open.length || wrongCeMax} onClick={download}>Download Excel template</Button>
                        <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void read(file);
                        }} />
                        <Button disabled={busy || dirty || !open.length || wrongCeMax} onClick={() => upload.current?.click()}>Upload Excel</Button>
                        <span className="text-sm text-ink-2">Enter 0 to {paper.max} with up to two decimal places. Select Absent or use AB in Excel.</span>
                    </div>}
                </Panel>
                {admin ? <AdminMarks id={id} roster={roster} students={students} refresh={() => setReload(n => n + 1)} />
                    : wrongCeMax ? <p role="alert">Set the CE maximum to 20 in exam setup before entering scores.</p>
                    : backfill && students.length > 0 && !rows.length ? <p role="status">No marks are missing for this selection. Use Show all marks to review drafts.</p>
                    : !rows.length ? <p>No eligible students in this roster. Check enrollment, subject choices and campus access.</p> : <>
                    {!!differences.length && <p role="status" className="text-sm font-semibold text-warn">{differences.length} {differences.length === 1 ? "difference" : "differences"} {maker ? "awaiting checker review." : "to resolve. Recheck the flagged rows below."}</p>}
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-canvas py-3">
                        <p className="text-sm font-medium" aria-live="polite">{filled.length} entered · {open.length - filled.length} blank</p>
                        <div className="flex flex-wrap gap-2">
                            {dirty && <Button disabled={busy} onClick={() => { if (window.confirm("Discard all unsaved changes?")) setEdits({}); }}>Discard edits</Button>}
                            <Button variant="secondary" disabled={!dirty || busy || invalid} onClick={() => save(false)}>Save draft</Button>
                            {!backfill && !!open.length && <Button variant="cta" disabled={!canSubmit || busy} onClick={() => { setRevealed(undefined); setPreview(true); }}>
                                {maker ? "Review and submit" : paired ? "Review and compare" : "Review and finalize"}
                            </Button>}
                        </div>
                    </div>
                    {invalid && <p role="alert">Use 0 to {paper.max} with up to two decimal places, or select Absent. Saved marks cannot be cleared by leaving them blank.</p>}
                    <Panel className="overflow-x-auto">
                        <table className="w-full max-sm:block">
                            <thead className="max-sm:sr-only"><tr>
                                {([["cc", "C.C. #"], ["gr", "G.R. #"]] as const).map(([by, label]) =>
                                    <th key={by} className={th} aria-sort={sort === by ? "ascending" : "none"}>
                                        <button type="button" title={`Sort by ${label}`} onClick={() => setSort(by)}
                                            className={"hover:text-ink " + (sort === by ? "font-semibold text-ink" : "")}>{label}{sort === by ? " ↑" : ""}</button>
                                    </th>)}
                                {["Student", "Campus / section", `Mark / ${paper.max}`, "Status"].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                            <tbody className="max-sm:block">{rows.map(r => {
                                const value = edits[r.cc] ?? r.mark;
                                const bad = !!(value || r.mark) && !validMark(value, paper.max);
                                return <tr key={r.cc} className={rowCls + " max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:p-3"}>
                                    <td className={td + " tabular-nums max-sm:hidden"}>{r.cc}</td>
                                    <td className={td + " whitespace-nowrap tabular-nums max-sm:hidden"}>{r.gr || "—"}</td>
                                    <td className={cell + " max-sm:break-words max-sm:font-semibold"}>{r.name}<div className="text-xs text-ink-3 sm:hidden">C.C. # {r.cc} · G.R. # {r.gr || "—"}</div></td>
                                    <td className={cell + " max-sm:col-start-1 max-sm:row-start-2 max-sm:text-xs max-sm:text-ink-2"}>{groupOf(r)}</td>
                                    <td className={cell + " max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right"}>{r.finalized || r.pending ? value || "—" :
                                        <MarkInput value={value} label={`${r.name}, C.C. # ${r.cc}`} max={paper.max} disabled={busy} required={!!r.mark}
                                            onChange={mark => setEdits(current => ({ ...current, [r.cc]: mark }))} />}</td>
                                    <td className={cell + " max-sm:text-right max-sm:text-xs"}>
                                        {r.pending ? maker ? "Under review" : <Button size="sm" disabled={busy || dirty} onClick={() => setResolve(r)}>Resolve difference</Button>
                                            : bad ? "Invalid" : r.finalized ? (maker ? "Locked" : "Final") : r.mark !== value ? "Unsaved" : maker && r.submitted ? "Submitted" : r.mark ? "Draft" : "Blank"}
                                        {paired && r.canReveal && <div className="mt-1">
                                            {revealed?.cc === r.cc ? <><strong>Maker · {revealed.mark}</strong> <Button size="sm" onClick={() => setRevealed(undefined)}>Hide</Button></>
                                                : <Button size="sm" disabled={busy} onClick={() => reveal(r.cc)}>Reveal</Button>}
                                        </div>}
                                    </td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </Panel>
                </>}
                {resolve && <DecideMark id={id} roster={roster} row={resolve} close={() => setResolve(undefined)} refresh={() => load(paper.id)} />}
                {preview && <Modal title={`${submitLabel} (${filled.length})?`} subtitle={`${roster.name} · ${roster.className} · ${paper.name} · ${groups.get(group) || "All eligible students"}`}
                    onClose={() => { if (!busy) setPreview(false); }}
                    footer={<><Button disabled={busy} onClick={() => setPreview(false)}>Go back</Button>
                        <Button variant="primary" disabled={busy} onClick={() => save(true)}>{submitLabel}</Button></>}>
                    <div className="space-y-3 p-4 text-sm">
                        <p>{maker ? "The checker can now compare this submission. You can edit until comparison." : paired ? "Matches become final immediately. You will review any differences." : "All entries below will become final."} {filled.filter(r => r.mark === "AB").length} absent.</p>
                        <div className="max-h-[46vh] overflow-y-auto">{filled.map(r => <div key={r.cc} className="flex justify-between gap-3 border-b border-line py-2">
                            <span>{r.name} · C.C. # {r.cc} · G.R. # {r.gr || "—"}</span><strong>{r.previous && r.previous !== r.mark ? `${r.previous} → ` : ""}{r.mark} / {paper.max}</strong>
                        </div>)}</div>
                    </div>
                </Modal>}
            </>}
    </div>;
}
