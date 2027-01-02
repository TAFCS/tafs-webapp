"use client";

import { EarlyEvaluation } from "@/components/exams/EarlyEvaluation";
import { juniorTabulationFilename } from "@/lib/junior-tabulation";
import { JuniorTabulation } from "@/components/exams/JuniorTabulation";
import { use, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSocket } from "@/context/SocketContext";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { useBackGuard } from "@/hooks/use-back-guard";
import Link from "next/link";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { Button, buttonCls, Modal, PageHeader, Panel, rowCls, Select, td, th } from "@/components/ui";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import { copyKey, CheckerTabulation } from "@/components/exams/CheckerTabulation";
import { MarkInput } from "@/components/exams/MarkInput";
import { AdminOverview } from "@/components/exams/AdminOverview";
import { AdminMarks, DecideMark } from "@/components/exams/MarkReview";
import { juniorSemester } from "@/lib/junior-report";
import { conceptualPapers, entryProgress, importMarks, sortMarks, validMark, workbook, type EntryRole, type MarkRow, type MarkSort, type Paper, type Roster } from "@/lib/checker-marks";

export default function MarksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ backfill?: string; admin?: string; role?: string }> }) {
    const id = Number(use(params).id);
    const query = use(searchParams);
    const access = useExamsAccess();
    // A mixed assignment can link to either role. Only the access resolver can grant it.
    const entryRole: (id: number, requested?: string) => EntryRole | null = access.entryRole;
    const adminReview = access.isSuperAdmin && (query.admin === "1" || !query.role);
    const role = adminReview ? "admin" : entryRole(id, query.role);
    const backfill = role !== "admin" && query.backfill === "1";
    if (!role || (!adminReview && query.role && query.role !== role)) {
        return <p role="alert">This entry role is unavailable. <Link className="underline" href="/exams/marks">Return to Marks</Link></p>;
    }
    return <Marks key={id + "-" + role + "-" + backfill} id={id} role={role} initialBackfill={backfill} />;
}

const paperKey = (p: Paper) => [p.id, p.campusId ?? ""].join("/");
const groupOf = (r: Roster["rows"][number]) => [r.campus, r.section].filter(Boolean).join(" / ");
const cell = td + " max-sm:block max-sm:h-auto max-sm:min-w-0 max-sm:border-0 max-sm:px-0";

function Marks({ id, role, initialBackfill = false }: { id: number; role: EntryRole; initialBackfill?: boolean }) {
    const maker = role === "maker";
    const admin = role === "admin";
    const [overview, setOverview] = useState(admin);
    const [resolve, setResolve] = useState<Roster["rows"][number]>();
    const [wantBackfill, setBackfill] = useState(initialBackfill);
    const [node, setNode] = useState<Paper>();
    const { socket, isConnected } = useSocket();
    const [offline, setOffline] = useState(false);
    const [saving, setSaving] = useState<number[]>([]);
    const pending = useRef(new Set<number>());
    const epoch = useRef(0);
    const refreshing = useRef(false);
    const [sync, setSync] = useState(0);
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
        examRunsService.marks(id, role, node?.id, node?.campusId).then(data => {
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
    const ce = roster && juniorSemester(roster) ? conceptualPapers(roster.papers) : [];
    const wrongCeMax = ce.some(p => p.id === paper?.id && p.max !== 20);

    const backfill = wantBackfill && !(role === "checker" && roster?.hasMaker);
    const progress = entryProgress(students, edits, { role, hasMaker: !!roster?.hasMaker, max: paper?.max ?? 0, backfill });
    const { rows, open, changes, filled, paired, zeros, next } = progress;
    const allFinal = !admin && rows.length > 0 && rows.every(r => r.finalized);
    const dirty = changes.length > 0;
    const working = busy || saving.length > 0;
    const invalid = wrongCeMax || progress.invalid;
    const canSubmit = !stale && !wrongCeMax && progress.canSubmit;
    const roleLabel = maker ? "Maker" : "Checker";
    const zeroNote = zeros ? `${zeros} ${zeros === 1 ? "mark is" : "marks are"} zero. Verify against the papers before continuing.` : "";
    const version = paired && !dirty ? roster?.tabulationVersions?.[group] : undefined;
    const [changedCopy, setChangedCopy] = useState(false);
    const [reviewedOnline, setReviewedOnline] = useState(false);
    function review() {
        let printed: string | null = null;
        if (paired && paper) {
            try { printed = sessionStorage.getItem(copyKey(id, paper, group)); } catch { /* Compare the visible copy number. */ }
        }
        setChangedCopy(!!printed && printed !== version);
        setReviewedOnline(false);
        setPreview(true);
    }
    const submitLabel = paired ? "Approve all" : "Finalize marks";

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const guard = useCallback(() => !working && (!dirty || window.confirm("Discard unsaved marks?")), [working, dirty]);
    useBackGuard(working || dirty ? guard : null);

    function load(next?: Paper) {
        epoch.current++;
        setOffline(false);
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
            epoch.current++;
            setResolve(undefined);
            setPreview(false);
            setEdits({});
            setRoster(undefined);
            setError("This paper is no longer available. Check your assignment and access.");
        } else if (status === 409) setStale(true);
    }

    // Ignore reads that started before a save or a paper change. Preserve typing
    // on unrelated rows and never apply local edits on top of a newer revision.
    const refresh = useEffectEvent(async () => {
        if (!paper || !roster || working || preview || resolve || refreshing.current || document.hidden) return;
        const version = epoch.current;
        refreshing.current = true;
        try {
            const data = await examRunsService.marks(id, role, paper.id, paper.campusId);
            if (version === epoch.current) reconcile(data);
        } catch (err) {
            if (version !== epoch.current) return;
            handleReviewError(err);
            setOffline(true);
        } finally { refreshing.current = false; }
    });
    const reconcile = useEffectEvent((data: Roster) => {
        if (!paper || !roster || working || preview || resolve) return;
        setOffline(false);
        if (data.role !== role || !data.paper || paperKey(data.paper) !== paperKey(paper) ||
            data.assignmentRevision !== roster.assignmentRevision || data.paper.max !== paper.max || data.hasMaker !== roster.hasMaker) {
            toast.error("Assignments or paper settings changed. Reopening Marks.");
            return load();
        }
        const previous = new Map(roster.rows.map(row => [row.cc, row]));
        const keep: Record<number, string> = {};
        for (const row of data.rows) {
            const old = previous.get(row.cc);
            if (!old || edits[row.cc] === undefined || edits[row.cc] === old.mark) continue;
            if (row.finalized || row.pending) {
                toast.error(row.name + " was locked by the checker. Your unsaved edit was cleared.");
                continue;
            }
            if (row.revision !== old.revision || row.sourceRevision !== old.sourceRevision || row.sectionKey !== old.sectionKey)
                setStale(true);
            keep[row.cc] = edits[row.cc];
        }
        setEdits(keep);
        setRoster(data);
        if (group && !data.rows.some(r => r.sectionKey === group)) setGroup("");
    });
    const paperId = paper?.id;
    useEffect(() => {
        if (!paperId || overview) return;
        let timer: ReturnType<typeof setTimeout>;
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(() => void refresh(), 150);
        };
        const changed = (event: { runId: number; nodeId: number }) => {
            if (event.runId === id && event.nodeId === paperId) schedule();
        };
        socket?.on("examMarksChanged", changed);
        socket?.on("connect", schedule);
        document.addEventListener("visibilitychange", schedule);
        window.addEventListener("focus", schedule);
        const interval = setInterval(() => void refresh(), isConnected && !admin ? 15000 : 4000);
        if (sync) schedule();
        return () => {
            clearInterval(interval);
            clearTimeout(timer);
            socket?.off("examMarksChanged", changed);
            socket?.off("connect", schedule);
            document.removeEventListener("visibilitychange", schedule);
            window.removeEventListener("focus", schedule);
        };
    }, [id, paperId, paper?.campusId, socket, isConnected, admin, sync, overview]);

    async function saveRow(row: MarkRow, mark: string) {
        if (!paper || !roster || busy || stale || wrongCeMax || row.finalized || row.pending ||
            pending.current.has(row.cc) || !validMark(mark, paper.max) ||
            (maker && mark === row.mark && !row.carried) || (paired && mark !== row.mark)) return;
        pending.current.add(row.cc);
        setSaving([...pending.current]);
        epoch.current++;
        try {
            await examRunsService.saveMarks(id, role, {
                nodeId: paper.id, campusId: paper.campusId, max: paper.max, sectionKey: row.sectionKey,
                assignmentRevision: roster.assignmentRevision, finalize: !maker, approve: paired || undefined, backfill,
                rows: [{ cc: row.cc, revision: row.revision, ...(paired
                    ? { makerRevision: row.makerRevision } : { mark, sourceRevision: row.sourceRevision }) }],
            });
            const saved = mark === "AB" ? mark : String(Number(mark));
            setRoster(old => old && ({ ...old, rows: old.rows.map(r => r.cc !== row.cc ? r : {
                ...r, mark: saved, revision: r.revision + 1, finalized: !maker,
                makerEntered: maker || r.makerEntered, submitted: !maker && r.submitted,
                carried: false, conflict: false, choices: undefined, sourceRevision: undefined,
            }) }));
            setEdits(old => {
                const copy = { ...old };
                if (copy[row.cc] === mark) delete copy[row.cc];
                return copy;
            });
        } catch (err) {
            handleReviewError(err);
            toast.error(examErrMsg(err, "Save failed. Check the mark and retry."));
        } finally {
            pending.current.delete(row.cc);
            setSaving([...pending.current]);
            if (!pending.current.size) setSync(n => n + 1);
        }
    }

    async function save(submit: boolean) {
        if (!paper || !roster || working || stale || invalid || (paired && !submit) || (submit && !canSubmit)) return;
        epoch.current++;
        setBusy(true);
        try {
            const result = await examRunsService.saveMarks(id, role, {
                nodeId: paper.id, campusId: paper.campusId, max: paper.max, finalize: submit && !maker, backfill,
                assignmentRevision: roster.assignmentRevision, sectionKey: group || undefined,
                approve: paired || undefined, tabulationVersion: version,
                rows: (submit ? filled : changes).map(({ cc, mark, revision, previous, makerRevision, sourceRevision }) => paired
                    ? { cc, revision, makerRevision, ...(mark !== previous && { mark }) }
                    : { cc, mark, revision, sourceRevision }),
            });
            toast.success(!submit ? `${result.saved} saved.`
                : paired ? `${result.finalized} approved and locked.` : `${result.finalized} finalized.`);
            setPreview(false);
            load(paper);
        } catch (err) {
            setPreview(false);
            handleReviewError(err);
            toast.error(examErrMsg(err, "Could not save marks. Check your connection and try again."), { duration: 6500 });
        } finally { setBusy(false); }
    }

    if (roster?.evaluation) return <EarlyEvaluation id={id} role={role} roster={roster} initial={roster.evaluation} />;

    const back = <Link href="/exams/marks" className={buttonCls()} onClick={e => {
        if (!guard()) e.preventDefault();
    }}>All marks</Link>;

    return <div className="space-y-5">
        <PageHeader eyebrow={admin ? "Marks / Admin" : maker ? "Marks / Maker" : "Marks / Checker"}
            title={roster ? roster.name : "Marks"} actions={<>{admin && roster && <JuniorTabulation id={id} level={roster.className} name={roster.name} year={roster.year} disabled={working || dirty || stale || offline} />}{back}</>}
            subtitle={roster ? `${roster.className} · ${roster.year}` : "Student marks"} />
        {admin && paper && <div className="flex gap-2">
            <Button size="sm" variant={overview ? "primary" : "secondary"} onClick={() => setOverview(true)}>All papers</Button>
            <Button size="sm" variant={!overview ? "primary" : "secondary"} onClick={() => { if (overview) { setOverview(false); load(paper); } }}>Single paper</Button>
        </div>}
        {!!roster?.incompleteSubjects?.length && <p role="alert" className="text-sm text-warn">
            Marks entry is blocked for {roster.incompleteSubjects.join(", ")}. In exam setup, set a maximum for every examined part or use one subject total.
        </p>}
        {error ? <p role="alert">{error} <Button onClick={() => load()}>Reload</Button></p>
            : !roster ? <p role="status">Loading roster…</p>
            : overview ? <AdminOverview id={id} />
            : !paper ? roster.incompleteSubjects?.length ? null : <p>Set a maximum mark on an examined subject or paper to start entering marks.</p>
            : <>
                <Panel className="space-y-3 p-4">
                    <div className="grid gap-3 md:grid-cols-2">
                        <label className="min-w-0 space-y-1 text-sm font-medium">Subject or paper
                            <Select value={paperKey(paper)} disabled={working || dirty} onChange={v => load(roster.papers.find(p => paperKey(p) === v))}>
                                {roster.papers.map(p => <option key={paperKey(p)} value={paperKey(p)}>{p.name} · {p.max} marks</option>)}
                            </Select>
                        </label>
                        <label className="min-w-0 space-y-1 text-sm font-medium">Campus and section
                            <Select value={group} disabled={working || dirty} onChange={value => { setEdits({}); setGroup(value); }}>
                                <option value="">All eligible students</option>
                                {[...groups].map(([g, label]) => <option key={g} value={g}>{label}</option>)}
                            </Select>
                        </label>
                    </div>
                    {!admin && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-2">
                        <p className="min-w-0 flex-1 basis-60">{allFinal ? maker ? "All marks are locked." : "All marks are final. Use Override to record a correction." : next}</p>
                        {role === "checker" && !backfill && <CheckerTabulation id={id} initialGroup={group} initialPaper={paper ?? undefined} sort={sort}
                            preferClass={!!roster && !!juniorTabulationFilename(roster.className, roster.name, roster.year)}
                            disabled={working || dirty || stale || offline || !students.length} />}
                        {!paired && <>
                            <Button size="sm" disabled={working || dirty} onClick={() => { setEdits({}); setBackfill(!backfill); }}>
                                {backfill ? "Show all marks" : "Missing only"}
                            </Button>
                            {!allFinal && <details className="text-sm">
                                <summary className="cursor-pointer font-medium text-ink">Excel</summary>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <Button size="sm" disabled={working || stale || dirty || !open.some(r => !r.conflict) || wrongCeMax} onClick={download}>Download template</Button>
                                    <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                                        const file = event.target.files?.[0];
                                        event.target.value = "";
                                        if (file) void read(file);
                                    }} />
                                    <Button size="sm" disabled={working || stale || dirty || !open.some(r => !r.conflict) || wrongCeMax} onClick={() => upload.current?.click()}>Upload Excel</Button>
                                </div>
                            </details>}
                        </>}
                    </div>}
                    {maker && !!progress.carried && <p className="text-sm text-warn">Check prefilled marks against the papers, then confirm each one.</p>}
                    {stale ? <p role="alert" className="text-sm text-warn">Marks changed. Review your edits before reloading.
                        <Button disabled={working} onClick={() => { if (guard()) load(); }}>Reload marks</Button></p>
                        : offline && <p role="alert" className="text-sm text-warn">Live updates interrupted. Retrying…</p>}
                </Panel>
                {admin ? <AdminMarks key={paperKey(paper) + "/" + group} id={id} roster={roster} students={students} refresh={() => load(paper)} />
                    : wrongCeMax ? <p role="alert">Set the CE maximum to 20 in exam setup before entering scores.</p>
                    : backfill && students.length > 0 && !rows.length ? <p role="status">No missing marks.</p>
                    : !rows.length ? <p>No eligible students in this roster. Check enrollment, subject choices and campus access.</p> : <>
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-canvas py-2 [@media(max-height:500px)]:static">
                        <p className="text-sm font-medium tabular-nums" aria-live="polite">
                            {rows.length} students · {rows.filter(r => r.finalized).length} final · {filled.length} {paired ? "ready" : "entered"}
                            {saving.length ? " · Saving…" : dirty ? " · " + changes.length + " unsaved" : ""}
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {dirty && <Button disabled={working} onClick={() => { if (window.confirm("Discard all unsaved changes?")) setEdits({}); }}>Discard edits</Button>}
                            {!paired && dirty && <Button disabled={working || stale || invalid} onClick={() => save(false)}>{maker ? "Save changes" : "Save draft"}</Button>}
                            {!maker && canSubmit && <Button variant="cta" disabled={working} onClick={review}>
                                {paired ? "Approve all" : "Review and finalize"} ({filled.length})
                            </Button>}
                        </div>
                    </div>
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
                                    <td className={cell + " max-sm:col-span-2 max-sm:row-start-3"}>
                                        {r.finalized || r.pending || paired ? <span className="text-base font-semibold tabular-nums">
                                            {r.conflict || r.pending ? "Needs review" : value || (r.carried ? r.previousCheckerMark : "—")}
                                        </span> :
                                        <MarkInput value={value} label={`${r.name}, C.C. # ${r.cc} (${roleLabel}, out of ${paper.max})`} max={paper.max}
                                            disabled={busy || stale || saving.includes(r.cc)} required={!!r.mark}
                                            onCommit={maker ? mark => { if (mark !== r.mark) void saveRow(r, mark); } : undefined}
                                            onChange={mark => setEdits(current => ({ ...current, [r.cc]: mark }))} />}
                                        {maker && r.conflict && r.choices && <div className="mt-1 flex flex-wrap gap-2">
                                            {r.choices.map((choice, index) => <Button key={index} size="sm" disabled={busy || stale || saving.includes(r.cc)}
                                                onClick={() => void saveRow(r, choice)}>{index ? "Checker" : "Maker"} · {choice}</Button>)}
                                        </div>}
                                    </td>
                                    <td className={cell + " max-sm:col-span-2"}>
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            {saving.includes(r.cc) ? "Saving…" : r.finalized ?
                                                <span className="rounded-full bg-emerald-500/10 px-2 py-1 font-medium text-emerald-700 dark:text-emerald-400">
                                                    {r.overridden ? "Overridden" : "Final"}{maker && " · Locked"}
                                                </span>
                                                : r.pending ? "Under review" : bad ? "Invalid" : r.conflict ? <strong className="text-warn">Check paper</strong>
                                                : paired ? r.mark ? <Button size="sm" variant="primary" disabled={busy || stale} onClick={() => saveRow(r, r.mark)}>Approve</Button>
                                                    : r.carried ? "Prefilled" : "Blank"
                                                : value !== r.mark ? "Unsaved" : maker && r.carried ? <Button size="sm" disabled={busy || stale} onClick={() => saveRow(r, r.mark)}>Confirm</Button>
                                                : r.mark ? "Saved" : "Blank"}
                                            {!maker && !backfill && <Button size="sm" disabled={working || stale || dirty}
                                                onClick={() => setResolve(r)}>Override</Button>}
                                        </div>
                                    </td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </Panel>
                </>}
                {resolve && <DecideMark id={id} roster={roster} row={resolve} close={() => setResolve(undefined)} refresh={() => setSync(n => n + 1)} />}
                {preview && <Modal title={`${submitLabel} (${filled.length})?`} subtitle={`${roster.name} · ${roster.className} · ${paper.name} · ${groups.get(group) || "All eligible students"}`}
                    onClose={() => { if (!busy) { setPreview(false); setSync(n => n + 1); } }}
                    footer={<><Button autoFocus disabled={busy} onClick={() => { setPreview(false); setSync(n => n + 1); }}>Go back</Button>
                        <Button variant="primary" disabled={busy || (changedCopy && !reviewedOnline)} onClick={() => save(true)}>{submitLabel}</Button></>}>
                    <div className="space-y-3 text-sm">
                        {version && <p>Using a printout? Check that its copy number is <strong>{version.slice(0, 8).toUpperCase()}</strong>.</p>}
                        {changedCopy && <div className="space-y-2">
                            <p className="text-warn" role="alert">Your downloaded copy is out of date. Download a new PDF or review the current marks below.</p>
                            <label><input type="checkbox" checked={reviewedOnline} onChange={e => setReviewedOnline(e.target.checked)} /> I reviewed the current marks online.</label>
                        </div>}
                        <p>Only these {filled.length} marks will become final. Blank and flagged rows stay open.</p>
                        <p>{filled.filter(r => r.mark === "AB").length} absent</p>
                        {zeroNote && <p className="font-semibold text-warn">{zeroNote}</p>}
                        <div className="max-h-[46vh] overflow-y-auto" tabIndex={0} role="region" aria-label={`${roleLabel} marks to review`}>{filled.map(r => <div key={r.cc} className="flex justify-between gap-3 border-b border-line py-2">
                            <span className="min-w-0 break-words">{r.conflict && "Reviewed · "}{r.name} · C.C. # {r.cc} · G.R. # {r.gr || "—"}</span><strong>{r.previous && r.previous !== r.mark ? `${r.previous} → ` : ""}{r.mark} / {paper.max}</strong>
                        </div>)}</div>
                    </div>
                </Modal>}
            </>}
    </div>;
}
