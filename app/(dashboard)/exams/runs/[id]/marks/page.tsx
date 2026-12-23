"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useExamsAccess } from "@/hooks/use-exams-access";
import { useBackGuard } from "@/hooks/use-back-guard";
import Link from "next/link";
import toast from "react-hot-toast";
import { Button, buttonCls, inputCls, Modal, PageHeader, Panel, rowCls, Select, td, th } from "@/components/ui";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import { juniorSemester } from "@/lib/junior-report";
import { conceptualPapers, missingMarks, importMarks, sortMarks, validMark, workbook, type EntryRole, type MarkSort, type Roster } from "@/lib/checker-marks";

export default function MarksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ backfill?: string }> }) {
    const id = Number(use(params).id);
    const backfill = use(searchParams).backfill === "1";
    const role = useExamsAccess().entryRole(id);
    if (!role) return null;
    return <Marks key={id + "-" + role + "-" + backfill} id={id} role={role} initialBackfill={backfill} />;
}

const groupOf = (r: Roster["rows"][number]) => [r.campus, r.section].filter(Boolean).join(" / ");
const cell = td + " max-sm:block max-sm:h-auto max-sm:min-w-0 max-sm:border-0 max-sm:px-0";

function Marks({ id, role, initialBackfill = false }: { id: number; role: EntryRole; initialBackfill?: boolean }) {
    const maker = role === "maker";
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
                setGroup(previous => data.rows.some(r => groupOf(r) === previous) ? previous : "");
            }
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Could not load marks. Refresh the page and check your assignment."));
        });
        return () => { live = false; };
    }, [id, role, node, reload]);

    const paper = roster?.paper;
    const groups = [...new Set(roster?.rows.map(groupOf))];
    const students = sortMarks(roster?.rows ?? [], sort).filter(r => !group || groupOf(r) === group);
    const missing = missingMarks(students);
    const rows = backfill ? missing : students;
    const ce = roster && juniorSemester(roster) ? conceptualPapers(roster.papers) : [];
    const wrongCeMax = ce.some(p => p.id === paper?.id && p.max !== 20);
    const open = rows.filter(r => !r.finalized);
    const entries = open.map(r => ({ ...r, previous: r.mark, mark: edits[r.cc] ?? r.mark }));
    const changes = entries.filter(r => r.mark !== r.previous);
    const dirty = changes.length > 0;
    const filled = entries.filter(r => r.mark);
    const invalid = wrongCeMax || entries.some(r => (r.mark || r.previous) && !validMark(r.mark, paper?.max ?? 0));

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const guard = useCallback(() => !busy && (!dirty || window.confirm("Discard unsaved marks?")), [busy, dirty]);
    useBackGuard(busy || dirty ? guard : null);

    function load(next?: number) {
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
            link.download = `TAFS-${maker ? "Maker-" : ""}${backfill ? "Backfill-" : ""}${roster.className}-${paper.name}-${group || "all"}-marks.xlsx`.replace(/[\\/:*?"<>|]/g, "-");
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

    async function save(finalize: boolean) {
        if (!paper || busy || invalid || (maker && finalize)) return;
        setBusy(true);
        try {
            const result = await examRunsService.saveMarks(id, role, {
                nodeId: paper.id, max: paper.max, finalize, backfill,
                rows: (finalize ? filled : changes).map(({ cc, mark, revision }) => ({ cc, mark, revision })),
            });
            toast.success(`${result.saved} marks ${finalize ? "finalized" : "saved as draft"}.`);
            setPreview(false);
            load(paper.id);
        } catch (err) {
            setPreview(false);
            toast.error(examErrMsg(err, "Could not save marks. Check your connection and try again."), { duration: 6500 });
        } finally { setBusy(false); }
    }

    const back = <Link href="/exams/marks" className={buttonCls()} onClick={e => {
        if (busy || (dirty && !window.confirm("Discard unsaved marks?"))) e.preventDefault();
    }}>All assigned exams</Link>;

    return <div className="space-y-5">
        <PageHeader eyebrow={maker ? "Academics / Marks / Maker" : "Academics / Marks / Checker"} title={backfill ? "Backfill missing marks" : maker ? "Enter draft marks" : "Enter marks"} actions={back}
            subtitle={roster ? `${roster.name} · ${roster.className} · ${roster.year}` : "Student marks"} />
        {maker && <p className="text-sm text-ink-2">Only you can see your drafts. The checker enters marks separately and finalizes them. Locked rows can no longer be edited.</p>}
        {!!roster?.incompleteSubjects?.length && <p role="alert" className="text-sm text-warn">
            Marks entry is blocked for {roster.incompleteSubjects.join(", ")}. In exam setup, set a maximum for every examined part or use one subject total.
        </p>}
        {error ? <p role="alert">{error} <Button onClick={() => load()}>Reload</Button></p>
            : !roster ? <p role="status">Loading roster…</p>
            : !paper ? roster.incompleteSubjects?.length ? null : <p>Set a maximum mark on an examined subject or paper to start entering marks.</p>
            : <>
                <Panel className="space-y-4 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60 text-sm">
                            <p className="font-semibold">{missing.length} missing · {students.filter(r => r.finalized).length} {maker ? "locked" : "final"} · {students.filter(r => !r.finalized && r.revision > 0).length} saved drafts</p>
                            {backfill && <p className="mt-1 text-ink-2">Only blank records appear here and in Excel. Switch to all marks to review saved drafts.</p>}
                        </div>
                        <Button disabled={busy || dirty} onClick={() => { setEdits({}); setBackfill(!backfill); }}>
                            {backfill ? "Show all marks" : "Backfill missing marks"}
                        </Button>
                    </div>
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
                                {groups.map(g => <option key={g} value={g}>{g}</option>)}
                            </Select>
                        </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button disabled={busy || dirty || !open.length || wrongCeMax} onClick={download}>Download Excel template</Button>
                        <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void read(file);
                        }} />
                        <Button disabled={busy || dirty || !open.length || wrongCeMax} onClick={() => upload.current?.click()}>Upload Excel</Button>
                        <span className="text-sm text-ink-2">Enter 0 to {paper.max} or AB for absent. Leave unmarked students blank.</span>
                    </div>
                </Panel>
                {wrongCeMax ? <p role="alert">Set the CE maximum to 20 in exam setup before entering scores.</p>
                    : backfill && students.length > 0 && !rows.length ? <p role="status">No marks are missing for this selection. Use Show all marks to review drafts.</p>
                    : !rows.length ? <p>No eligible students in this roster. Check enrollment, subject choices and campus access.</p> : <>
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-canvas py-3">
                        <p className="text-sm font-medium" aria-live="polite">{filled.length} entered · {open.length - filled.length} blank</p>
                        <div className="flex flex-wrap gap-2">
                            {dirty && <Button disabled={busy} onClick={() => { if (window.confirm("Discard all unsaved changes?")) setEdits({}); }}>Discard edits</Button>}
                            <Button variant={maker ? "cta" : "secondary"} disabled={!dirty || busy || invalid} onClick={() => save(false)}>Save draft</Button>
                            {!maker && <Button variant="cta" disabled={!filled.length || invalid || busy} onClick={() => setPreview(true)}>Review and finalize</Button>}
                        </div>
                    </div>
                    {invalid && <p role="alert">Use 0 to {paper.max} with up to two decimal places, or AB. Saved marks cannot be cleared by leaving them blank.</p>}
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
                                    <td className={cell + " max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right"}>{r.finalized ? value : <div className="w-24">
                                        <input className={inputCls} aria-label={`Mark for ${r.name}, C.C. # ${r.cc}`} disabled={busy}
                                            value={value} aria-invalid={bad} maxLength={8} autoComplete="off"
                                            onChange={event => setEdits({ ...edits, [r.cc]: event.target.value.trim().toUpperCase() })} />
                                    </div>}</td>
                                    <td className={cell + " max-sm:text-right max-sm:text-xs"}>{bad ? "Invalid" : r.finalized ? (maker ? "Locked" : "Final") : r.mark !== value ? "Unsaved" : r.mark ? "Draft" : "Blank"}</td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </Panel>
                </>}
                {!maker && preview && <Modal title={`Finalize ${filled.length} marks?`} subtitle={`${roster.name} · ${roster.className} · ${paper.name} · ${group || "All eligible students"}`}
                    onClose={() => { if (!busy) setPreview(false); }}
                    footer={<><Button disabled={busy} onClick={() => setPreview(false)}>Go back</Button>
                        <Button variant="primary" disabled={busy} onClick={() => save(true)}>Lock final marks</Button></>}>
                    <div className="space-y-3 p-4 text-sm">
                        <p>{backfill ? "Only the new marks below will be locked. Existing records stay unchanged." : "All entries below, including saved drafts, will be locked."} {filled.filter(r => r.mark === "AB").length} absent. {open.length - filled.length} blank rows stay open.</p>
                        <div className="max-h-[46vh] overflow-y-auto">{filled.map(r => <div key={r.cc} className="flex justify-between gap-3 border-b border-line py-2">
                            <span>{r.name} · C.C. # {r.cc} · G.R. # {r.gr || "—"}</span><strong>{r.previous && r.previous !== r.mark ? `${r.previous} → ` : ""}{r.mark} / {paper.max}</strong>
                        </div>)}</div>
                    </div>
                </Modal>}
            </>}
    </div>;
}
