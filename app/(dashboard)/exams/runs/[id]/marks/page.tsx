"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Button, buttonCls, inputCls, Modal, PageHeader, Panel, rowCls, Select, td, th } from "@/components/ui";
import { examRunsService, examErrMsg } from "@/lib/exam-runs.service";
import { importMarks, validMark, workbook, type Roster } from "@/lib/checker-marks";

export default function MarksPage({ params }: { params: Promise<{ id: string }> }) {
    const id = Number(use(params).id);
    return <Marks key={id} id={id} />;
}

function Marks({ id }: { id: number }) {
    const [node, setNode] = useState<number>();
    const [reload, setReload] = useState(0);
    const [roster, setRoster] = useState<Roster>();
    const [error, setError] = useState("");
    const [group, setGroup] = useState("");
    const [edits, setEdits] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(false);
    const upload = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let live = true;
        examRunsService.marks(id, node).then(data => {
            if (live) setRoster(data);
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Could not load marks. Check your checker access."));
        });
        return () => { live = false; };
    }, [id, node, reload]);

    const paper = roster?.paper;
    const groupOf = (r: Roster["rows"][number]) => [r.campus, r.section].filter(Boolean).join(" / ");
    const groups = [...new Set(roster?.rows.map(groupOf))];
    const rows = (roster?.rows ?? []).filter(r => !group || groupOf(r) === group);
    const open = rows.filter(r => !r.finalized);
    const entries = open.map(r => ({ ...r, previous: r.mark, mark: edits[r.cc] ?? r.mark }));
    const changes = entries.filter(r => r.mark !== r.previous);
    const dirty = changes.length > 0;
    const filled = entries.filter(r => r.mark);
    const invalid = entries.some(r => (r.mark || r.previous) && !validMark(r.mark, paper?.max ?? 0));

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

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
            link.download = `TAFS-${roster.className}-${paper.name}-${group || "all"}-marks.xlsx`.replace(/[\\/:*?"<>|]/g, "-");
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
            const values = await importMarks(await file.arrayBuffer(), id, paper, open);
            setEdits(values);
            toast.success("Sheet loaded. Check the marks below before saving.");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not read the Excel template.", { duration: 6500 });
        } finally { setBusy(false); }
    }

    async function save(finalize: boolean) {
        if (!paper || busy || invalid) return;
        setBusy(true);
        try {
            const result = await examRunsService.saveMarks(id, {
                nodeId: paper.id, max: paper.max, finalize,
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

    const back = <Link href={`/exams/runs/${id}`} className={buttonCls()} onClick={e => {
        if (busy || (dirty && !window.confirm("Discard unsaved marks?"))) e.preventDefault();
    }}>Back to exam</Link>;

    return <div className="space-y-5">
        <PageHeader eyebrow="Exams / Checker" title="Enter marks" actions={back}
            subtitle={roster ? `${roster.name} · ${roster.className} · ${roster.year}` : "Student marks"} />
        {!!roster?.incompleteSubjects?.length && <p role="alert" className="text-sm text-warn">
            Marks entry is blocked for {roster.incompleteSubjects.join(", ")}. In exam setup, set a maximum for every examined part or use one subject total.
        </p>}
        {error ? <p role="alert">{error} <Button onClick={() => load()}>Reload</Button></p>
            : !roster ? <p role="status">Loading roster…</p>
            : !paper ? roster.incompleteSubjects?.length ? null : <p>Set a maximum mark on an examined subject or paper to start entering marks.</p>
            : <>
                <Panel className="space-y-4 p-4">
                    <div className="grid gap-3 md:grid-cols-2">
                        <label className="space-y-1 text-sm font-medium">Subject or paper
                            <Select value={paper.id} disabled={busy || dirty} onChange={value => { setGroup(""); load(Number(value)); }}>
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
                        <Button disabled={busy || dirty || !open.length} onClick={download}>Download Excel template</Button>
                        <input hidden ref={upload} type="file" accept=".xlsx" onChange={event => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void read(file);
                        }} />
                        <Button disabled={busy || dirty || !open.length} onClick={() => upload.current?.click()}>Upload Excel</Button>
                        <span className="text-sm text-ink-2">Enter 0 to {paper.max} or AB for absent. Leave unmarked students blank.</span>
                    </div>
                </Panel>
                {!rows.length ? <p>No eligible students in this roster. Check enrollment, subject choices and campus access.</p> : <>
                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-canvas py-3">
                        <p className="text-sm font-medium" aria-live="polite">{rows.length - open.length} final · {filled.length} entered · {open.length - filled.length} blank</p>
                        <div className="flex flex-wrap gap-2">
                            {dirty && <Button disabled={busy} onClick={() => { if (window.confirm("Discard all unsaved changes?")) setEdits({}); }}>Discard edits</Button>}
                            <Button disabled={!dirty || busy || invalid} onClick={() => save(false)}>Save draft</Button>
                            <Button variant="cta" disabled={!filled.length || invalid || busy} onClick={() => setPreview(true)}>Review and finalize</Button>
                        </div>
                    </div>
                    {invalid && <p role="alert">Use 0 to {paper.max} with up to two decimal places, or AB. Saved marks cannot be cleared by leaving them blank.</p>}
                    <Panel className="overflow-x-auto">
                        <table className="w-full">
                            <thead><tr>{["Student", "Campus / section", `Mark / ${paper.max}`, "Status"].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                            <tbody>{rows.map(r => {
                                const value = edits[r.cc] ?? r.mark;
                                const bad = !!(value || r.mark) && !validMark(value, paper.max);
                                return <tr key={r.cc} className={rowCls}>
                                    <td className={td}>{r.name}<div className="text-xs text-ink-3">CC {r.cc}</div></td>
                                    <td className={td}>{groupOf(r)}</td>
                                    <td className={td}>{r.finalized ? value : <div className="w-24">
                                        <input className={inputCls} aria-label={`Mark for ${r.name}, CC ${r.cc}`} disabled={busy}
                                            value={value} aria-invalid={bad} maxLength={8} autoComplete="off"
                                            onChange={event => setEdits({ ...edits, [r.cc]: event.target.value.trim().toUpperCase() })} />
                                    </div>}</td>
                                    <td className={td}>{bad ? "Invalid" : r.finalized ? "Final" : r.mark !== value ? "Unsaved" : r.mark ? "Draft" : "Blank"}</td>
                                </tr>;
                            })}</tbody>
                        </table>
                    </Panel>
                </>}
                {preview && <Modal title={`Finalize ${filled.length} marks?`} subtitle={`${roster.name} · ${roster.className} · ${paper.name} · ${group || "All eligible students"}`}
                    onClose={() => { if (!busy) setPreview(false); }}
                    footer={<><Button disabled={busy} onClick={() => setPreview(false)}>Go back</Button>
                        <Button variant="primary" disabled={busy} onClick={() => save(true)}>Lock final marks</Button></>}>
                    <div className="space-y-3 p-4 text-sm">
                        <p>All entries below, including saved drafts, will be locked. {filled.filter(r => r.mark === "AB").length} absent. {open.length - filled.length} blank rows stay open.</p>
                        <div className="max-h-[46vh] overflow-y-auto">{filled.map(r => <div key={r.cc} className="flex justify-between gap-3 border-b border-line py-2">
                            <span>{r.name} · CC {r.cc}</span><strong>{r.previous && r.previous !== r.mark ? `${r.previous} → ` : ""}{r.mark} / {paper.max}</strong>
                        </div>)}</div>
                    </div>
                </Modal>}
            </>}
    </div>;
}
