"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { useBackGuard } from "@/hooks/use-back-guard";
import Link from "next/link";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { Button, buttonCls, Modal, PageHeader, Panel, rowCls, Select, td, th } from "@/components/ui";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import { MarkInput } from "@/components/exams/MarkInput";
import { AdminMarks, DecideMark } from "@/components/exams/MarkReview";
import { juniorSemester } from "@/lib/junior-report";
import { conceptualPapers, entryProgress, importMarks, sortMarks, validMark, workbook, type EntryRole, type MarkSort, type Roster } from "@/lib/checker-marks";

export default function MarksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ backfill?: string; admin?: string; role?: string }> }) {
    const id = Number(use(params).id);
    const query = use(searchParams);
    const access = useExamsAccess();
    // A mixed assignment can link to either role. Only the access resolver can grant it.
    const entryRole: (id: number, requested?: string) => EntryRole | null = access.entryRole;
    const adminReview = access.isSuperAdmin && query.admin === "1";
    const role = adminReview ? "admin" : entryRole(id, query.role);
    const backfill = role !== "admin" && query.backfill === "1";
    if (!role || (!adminReview && query.role && query.role !== role)) {
        return <p role="alert">This entry role is unavailable. <Link className="underline" href="/exams/marks">Return to Marks</Link></p>;
    }
    return <Marks key={id + "-" + role + "-" + backfill} id={id} role={role} initialBackfill={backfill} />;
}

const groupOf = (r: Roster["rows"][number]) => [r.campus, r.section].filter(Boolean).join(" / ");
const cell = td + " max-sm:block max-sm:h-auto max-sm:min-w-0 max-sm:border-0 max-sm:px-0";

function Marks({ id, role, initialBackfill = false }: { id: number; role: EntryRole; initialBackfill?: boolean }) {
    const maker = role === "maker";
    const admin = role === "admin";
    const [resolve, setResolve] = useState<Roster["rows"][number]>();
    const [wantBackfill, setBackfill] = useState(initialBackfill);
    const [node, setNode] = useState<number>();
    const [reload, setReload] = useState(0);
    const [roster, setRoster] = useState<Roster>();
    const [error, setError] = useState("");
    const [group, setGroup] = useState("");
    const [sort, setSort] = useState<MarkSort>("cc");
    const [edits, setEdits] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(false);
    const [stale, setStale] = useState(false);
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
    const readySections = new Set<string>();
    if (role === "checker" && roster?.hasMaker) {
        const waiting = new Set<string>();
        for (const row of roster.rows) {
            if (row.finalized || row.pending) continue;
            if (row.submitted && row.makerRevision && validMark(row.submittedMark, roster.paper?.max ?? 0)) readySections.add(row.sectionKey);
            else waiting.add(row.sectionKey);
        }
        for (const key of waiting) readySections.delete(key);
    }
    const students = sortMarks(roster?.rows ?? [], sort).filter(r => !group || r.sectionKey === group);
    const ce = roster && juniorSemester(roster) ? conceptualPapers(roster.papers) : [];
    const wrongCeMax = ce.some(p => p.id === paper?.id && p.max !== 20);
    const differences = students.filter(r => r.pending);
    const backfill = wantBackfill && !(role === "checker" && roster?.hasMaker);
    const progress = entryProgress(students, edits, { role, hasMaker: !!roster?.hasMaker, max: paper?.max ?? 0, backfill });
    const { rows, open, changes, filled, paired, zeros, blank, next } = progress;
    const allFinal = !admin && rows.length > 0 && rows.every(r => r.finalized);
    const dirty = changes.length > 0;
    const invalid = wrongCeMax || progress.invalid;
    const canSubmit = !stale && !wrongCeMax && progress.canSubmit;
    const roleLabel = maker ? "Maker" : "Checker";
    const zeroNote = zeros ? `${zeros} ${zeros === 1 ? "mark is" : "marks are"} zero. Verify against the papers before continuing.` : "";
    const submitLabel = maker ? "Submit to checker" : paired ? "Approve marks" : "Lock final marks";

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const guard = useCallback(() => !busy && (!dirty || window.confirm("Discard unsaved marks?")), [busy, dirty]);
    useBackGuard(busy || dirty ? guard : null);

    function load(next?: number) {
        setStale(false);
        setResolve(undefined);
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
            link.download = `TAFS-${roleLabel}-${backfill ? "Backfill-" : ""}${roster.className}-${paper.name}-${groups.get(group) || "all"}-marks.xlsx`.replace(/[\\/:*?"<>|]/g, "-");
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

    function handleReviewError(err: unknown) {
        if (!isAxiosError(err)) return;
        const status = err.response?.status;
        if (status === 403 || status === 404) {
            setEdits({});
            setRoster(undefined);
            setError("This paper is no longer available. Check your assignment and access.");
        } else if (status === 409) setStale(true);
    }

    async function refreshProgress() {
        if (!paper || !roster || busy) return;
        if (!dirty) return load(paper.id);
        setBusy(true);
        try {
            const next = await examRunsService.marks(id, role, paper.id);
            // Drop a revoked roster immediately, even when there are unsaved corrections.
            if (paired || maker) {
                const visible = new Set(next.rows.map(r => r.cc));
                if (next.role !== role || roster.rows.some(r => !visible.has(r.cc))) {
                    toast.error("The roster changed. Reloading your current students.");
                    return load(paper.id);
                }
            }
            // Keep unsaved edits tied to the original roster and revisions.
            const sameSheet = next.role === role && next.hasMaker === roster.hasMaker && next.assignmentRevision === roster.assignmentRevision &&
                next.paper?.id === paper.id && next.paper.max === paper.max && next.rows.length === roster.rows.length &&
                next.rows.every((r, i) => {
                    const old = roster.rows[i];
                    return old.cc === r.cc && old.sectionKey === r.sectionKey && old.revision === r.revision &&
                        old.sourceRevision === r.sourceRevision && old.conflict === r.conflict && old.mark === r.mark &&
                        old.makerRevision === r.makerRevision && old.submittedMark === r.submittedMark &&
                        old.pending === r.pending && old.finalized === r.finalized;
                });
            if (!sameSheet) {
                if (paired || maker) return setStale(true);
                return toast.error("The sheet has changed. Copy your unsaved entries before reloading.");
            }
            setRoster(next);
        } catch (err) {
            handleReviewError(err);
            toast.error(examErrMsg(err, "Could not refresh progress."));
        } finally { setBusy(false); }
    }

    async function save(submit: boolean) {
        if (!paper || !roster || busy || stale || invalid || (paired && !submit) || (submit && !canSubmit)) return;
        setBusy(true);
        try {
            const result = await examRunsService.saveMarks(id, role, {
                nodeId: paper.id, max: paper.max, finalize: submit && !maker, backfill,
                assignmentRevision: roster.assignmentRevision, sectionKey: group || undefined, submitMaker: submit && maker,
                approve: paired || undefined,
                rows: (submit ? filled : changes).map(({ cc, mark, revision, previous, makerRevision, sourceRevision }) => paired
                    ? { cc, revision, makerRevision, ...(mark !== previous && { mark }) }
                    : { cc, mark, revision, sourceRevision }),
            });
            toast.success(!submit ? `${roleLabel} draft saved (${result.saved}).${maker ? " Submit separately for checking." : ""}` : maker ? "Submitted to checker."
                : paired ? `${result.finalized} approved and locked.` : `${result.finalized} finalized.`);
            setPreview(false);
            load(paper.id);
        } catch (err) {
            setPreview(false);
            handleReviewError(err);
            toast.error(examErrMsg(err, "Could not save marks. Check your connection and try again."), { duration: 6500 });
        } finally { setBusy(false); }
    }

    const back = <Link href="/exams/marks" className={buttonCls()} onClick={e => {
        if (busy || (dirty && !window.confirm("Discard unsaved marks?"))) e.preventDefault();
    }}>All exams</Link>;

    return <div className="space-y-5">
        <PageHeader eyebrow={admin ? "Academics / Marks / Super Admin" : maker ? "Academics / Marks / Maker" : "Academics / Marks / Checker"} title={admin ? "Review marks" : paired ? "Checker approval" : backfill ? `${roleLabel} · Backfill missing marks` : `${roleLabel} entry`} actions={back}
            subtitle={roster ? `${roster.name} · ${roster.className} · ${roster.year}` : "Student marks"} />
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
                            <p>{allFinal ? <><strong>All marks are final.</strong> This selection is locked. A Super Admin can correct a final mark with a reason.</>
                                : maker ? <><strong>Maker entry.</strong> Save drafts as you go. Submit the completed marks for checker approval.</>
                                : paired ? <><strong>Review submitted marks.</strong> Correct only the marks that need changing. Approval locks the selected marks and sends them to results.</>
                                : <><strong>Checker only.</strong> Save drafts as you go. You can finalize without a maker.</>}</p>
                            {paired && wantBackfill && <p className="mt-1 text-ink-2">This paper has a maker. Select a checker-only paper to enter missing marks.</p>}
                            {backfill && <p className="mt-1 text-ink-2">Only missing rows appear here and in Excel. Prefilled marks, conflicts, saved zeros and absences stay on the full sheet.</p>}
                        </div>
                        {!paired && <Button disabled={busy || dirty} onClick={() => { setEdits({}); setBackfill(!backfill); }}>
                            {backfill ? "Show all marks" : "Backfill missing marks"}
                        </Button>}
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
                            <Select value={group} disabled={busy || dirty} onChange={value => { setEdits({}); setGroup(value); }}>
                                <option value="">All eligible students</option>
                                {[...groups].map(([g, label]) => <option key={g} value={g}>{label}{readySections.has(g) ? " · Ready for approval" : ""}</option>)}
                            </Select>
                        </label>
                    </div>
                    {!admin && !wrongCeMax && (!!rows.length || stale) && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
                        <div className="min-w-0 flex-1 basis-64 space-y-1 tabular-nums" role="status">
                            {!backfill && <>
                                {!!open.length && (maker || paired) && <p><strong>Maker</strong> · {progress.makerSaved}/{open.length} saved · {progress.submitted}/{open.length} submitted</p>}
                                {!!open.length && !maker && !paired && <p><strong>Checker</strong> · {progress.saved}/{open.length} saved</p>}
                                {students.length > open.length && <p>{open.length} open · {differences.length} under review · {students.length - open.length - differences.length} {maker ? "locked" : "final"}</p>}
                            </>}
                            {!!open.length && <div id="entry-next" className="space-y-1">
                                {stale ? <p role="alert" className="font-semibold text-warn">The sheet has changed. Reload and review the latest marks before continuing. Reloading discards your edits.</p>
                                    : <p>{next}{!group && groups.size > 1 && !readySections.size && !backfill && !dirty && !canSubmit && !(maker && progress.submitted === open.length)
                                    ? " You can select one campus and section to work on it separately." : ""}</p>}
                                {progress.waiting && !group && readySections.size > 0 && <p className="font-medium">Select a section marked Ready for approval to review its marks now.</p>}
                                {zeroNote && <p className="font-semibold text-warn">{zeroNote}</p>}
                            </div>}
                        </div>
                        {stale ? <Button disabled={busy} onClick={() => { if (guard()) load(paper.id); }}>Reload marks</Button>
                            : !backfill && <Button disabled={busy} onClick={refreshProgress}>Refresh progress</Button>}
                    </div>}
                    {maker && !!progress.carried && <p className="text-sm">
                        <strong>{progress.carried} {progress.carried === 1 ? "mark" : "marks"} prefilled from earlier checker entries.</strong> Verify these marks against the papers. Submit to send them for approval.
                    </p>}
                    {maker && open.some(r => r.conflict) && <p role="alert" className="text-sm text-warn">
                        {progress.unresolved ? `${progress.unresolved} ${progress.unresolved === 1 ? "mark needs" : "marks need"} review.` : "All conflicts reviewed."} Choose a previous value or enter the correct mark. Flagged rows are excluded from Excel.
                    </p>}
                    {paired && !!progress.carried && <p className="text-sm">Previous entries are prefilled for the maker. Approval is available after submission.</p>}
                    {!admin && !paired && !allFinal && <div className="flex flex-wrap items-center gap-2">
                        <Button className="max-sm:px-3" disabled={busy || stale || dirty || !open.some(r => !r.conflict) || wrongCeMax} onClick={download}>Download Excel template</Button>
                        <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void read(file);
                        }} />
                        <Button className="max-sm:px-3" disabled={busy || stale || dirty || !open.some(r => !r.conflict) || wrongCeMax} onClick={() => upload.current?.click()}>Upload Excel</Button>
                        <span className="text-sm text-ink-2">Enter 0 to {paper.max} (up to 2 decimal places). Blank means missing. Zero is a score. Select Absent or use AB in Excel.</span>
                    </div>}
                </Panel>
                {admin ? <AdminMarks key={paper.id + "/" + group} id={id} roster={roster} students={students} refresh={() => load(paper.id)} />
                    : wrongCeMax ? <p role="alert">Set the CE maximum to 20 in exam setup before entering scores.</p>
                    : backfill && students.length > 0 && !rows.length ? <p role="status">No marks are missing for this selection. Use Show all marks to review drafts.</p>
                    : !rows.length ? <p>No eligible students in this roster. Check enrollment, subject choices and campus access.</p> : <>
                    {!backfill && !!differences.length && <p role="status" className="text-sm font-semibold text-warn">{differences.length} {differences.length === 1 ? "difference" : "differences"} {maker ? "awaiting checker review." : "to resolve. Recheck the flagged rows below."}</p>}
                    {!!open.length && <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-canvas py-2 [@media(max-height:500px)]:static">
                        <p className="text-sm font-medium" aria-live="polite">{paired
                            ? `${progress.submitted} submitted · ${open.length - progress.submitted} waiting · ${changes.length} edited`
                            : `${roleLabel} · ${filled.length} entered · ${blank} blank · ${changes.length} unsaved`}</p>
                        <div className="flex flex-wrap gap-2">
                            {!!progress.unresolved && <Button disabled={busy || stale} onClick={() => {
                                const next = open.find(r => r.conflict && !edits[r.cc]);
                                const row = next && document.getElementById("mark-" + next.cc);
                                row?.scrollIntoView({ block: "center" });
                                row?.querySelector("input")?.focus({ preventScroll: true });
                            }}>Next conflict</Button>}
                            {dirty && <Button disabled={busy} onClick={() => { if (window.confirm("Discard all unsaved changes?")) setEdits({}); }}>Discard edits</Button>}
                            {!paired && <Button variant="secondary" disabled={!dirty || busy || stale || invalid} onClick={() => save(false)}>Save draft</Button>}
                            {!backfill && <Button variant="cta" aria-describedby="entry-next" disabled={!canSubmit || busy} onClick={() => { setPreview(true); }}>
                                {maker ? "Review and submit" : paired ? "Review and approve" : "Review and finalize"}
                            </Button>}
                        </div>
                    </div>}
                    {invalid && <p role="alert">Use 0 to {paper.max} with up to two decimal places, or select Absent. A blank cannot replace a mark.</p>}
                    <Panel className="overflow-x-auto">
                        <table className="w-full max-sm:block">
                            <thead className="max-sm:sr-only"><tr>
                                {([["cc", "C.C. #"], ["gr", "G.R. #"]] as const).map(([by, label]) =>
                                    <th key={by} className={th} aria-sort={sort === by ? "ascending" : "none"}>
                                        <button type="button" title={`Sort by ${label}`} onClick={() => setSort(by)}
                                            className={"hover:text-ink " + (sort === by ? "font-semibold text-ink" : "")}>{label}{sort === by ? " ↑" : ""}</button>
                                    </th>)}
                                {["Student", "Campus / section", `${allFinal ? "Final mark" : "Mark"} / ${paper.max}`, "Status"].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                            <tbody className="max-sm:block">{rows.map(r => {
                                const value = edits[r.cc] ?? r.mark;
                                const bad = !!(value || r.mark) && !validMark(value, paper.max);
                                return <tr key={r.cc} id={"mark-" + r.cc} className={rowCls + " max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:p-3"}>
                                    <td className={td + " tabular-nums max-sm:hidden"}>{r.cc}</td>
                                    <td className={td + " whitespace-nowrap tabular-nums max-sm:hidden"}>{r.gr || "—"}</td>
                                    <td className={cell + " max-sm:break-words max-sm:font-semibold"}>{r.name}<div className="text-xs text-ink-3 sm:hidden">C.C. # {r.cc} · G.R. # {r.gr || "—"}</div></td>
                                    <td className={cell + " max-sm:col-start-1 max-sm:row-start-2 max-sm:text-xs max-sm:text-ink-2"}>{groupOf(r)}</td>
                                    <td className={cell + " max-sm:col-span-2 max-sm:row-start-3"}>{r.finalized || r.pending ? value || "—" : paired && !r.mark ? (r.carried ? r.previousCheckerMark : "—") :
                                        <MarkInput value={value} label={`${r.name}, C.C. # ${r.cc} (${roleLabel}, out of ${paper.max})`} max={paper.max} disabled={busy || stale || progress.waiting} required={!!r.mark}
                                            onChange={mark => setEdits(current => ({ ...current, [r.cc]: mark }))} />}
                                        {maker && r.conflict && r.choices && <div className="mt-1 flex flex-wrap gap-2">
                                            {r.choices.map((choice, index) => <Button key={index} size="sm" disabled={busy || stale}
                                                aria-pressed={value === choice} onClick={() => setEdits(current => ({ ...current, [r.cc]: choice }))}>
                                                {index ? "Checker" : "Maker"} · {choice}
                                            </Button>)}
                                        </div>}
                                    </td>
                                    <td className={cell + " max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 max-sm:text-right max-sm:text-xs"}>
                                        {r.pending ? maker ? "Under review" : <Button size="sm" disabled={busy || dirty || stale} onClick={() => setResolve(r)}>Resolve difference</Button>
                                            : bad ? "Invalid" : r.finalized ? (maker ? "Locked" : "Final")
                                            : r.conflict ? <strong className="text-warn">{maker && value ? "Reviewed · unsaved" : "Needs maker review"}</strong>
                                            : paired ? !r.mark ? "Awaiting submission" : r.mark !== value ? "Edited" : "For approval"
                                            : r.mark !== value ? "Unsaved" : r.carried ? "Prefilled" : maker && r.submitted ? "Submitted" : r.mark ? "Saved draft" : "Missing"}
                                        {paired && !r.finalized && !r.pending && r.mark && r.mark !== value &&
                                            <div className="text-xs text-ink-2">Submitted · {r.mark}</div>}
                                    </td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </Panel>
                </>}
                {resolve && <DecideMark id={id} roster={roster} row={resolve} close={() => setResolve(undefined)} refresh={() => load(paper.id)} />}
                {preview && <Modal title={`${submitLabel} (${filled.length})?`} subtitle={`${roster.name} · ${roster.className} · ${paper.name} · ${groups.get(group) || "All eligible students"}`}
                    onClose={() => { if (!busy) setPreview(false); }}
                    footer={<><Button autoFocus disabled={busy} onClick={() => setPreview(false)}>Go back</Button>
                        <Button variant="primary" disabled={busy} onClick={() => save(true)}>{submitLabel}</Button></>}>
                    <div className="space-y-3 text-sm">
                        <p>{maker ? "The checker will see your submitted marks. If you edit a mark before approval, submit again." : paired ? `Approve and lock these marks for results? ${changes.length} edited. Original submissions and earlier drafts stay in history.` : "All checker entries below will become final."}</p>
                        <p><strong>{paired ? "Proposed final" : roleLabel} marks</strong> · {filled.filter(r => r.mark === "AB").length} absent</p>
                        {maker && !!progress.carried && <p>Verify the {progress.carried} prefilled {progress.carried === 1 ? "mark" : "marks"} before submitting.</p>}
                        {maker && filled.some(r => r.conflict) && <p className="text-warn">Check the selected values for the flagged students below.</p>}
                        {zeroNote && <p className="font-semibold text-warn">{zeroNote}</p>}
                        <div className="max-h-[46vh] overflow-y-auto" tabIndex={0} role="region" aria-label={`${roleLabel} marks to review`}>{filled.map(r => <div key={r.cc} className="flex justify-between gap-3 border-b border-line py-2">
                            <span className="min-w-0 break-words">{r.conflict && "Reviewed · "}{r.name} · C.C. # {r.cc} · G.R. # {r.gr || "—"}</span><strong>{r.previous && r.previous !== r.mark ? `${r.previous} → ` : ""}{r.mark} / {paper.max}</strong>
                        </div>)}</div>
                    </div>
                </Modal>}
            </>}
    </div>;
}
