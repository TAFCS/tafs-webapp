"use client";

import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { Button, inputCls, Panel, Select } from "@/components/ui";
import { marksGrid, markStatus, reviewState, type ReviewCell } from "@/lib/checker-marks";
import { examErrMsg, examRunsService } from "@/lib/exam-runs.service";
import { DecideMark } from "./MarkReview";

const states = ["In progress", "Final", "Review", "Missing"] as const;
const label = (value: string) => value === "AB" ? "Absent" : value || "—";

export function AdminOverview({ id }: { id: number }) {
    const [grid, setGrid] = useState<ReturnType<typeof marksGrid>>();
    const [archive, setArchive] = useState<Awaited<ReturnType<typeof examRunsService.adminOverview>>["archive"]>([]);
    const [partial, setPartial] = useState(false);
    const [query, setQuery] = useState("");
    const [section, setSection] = useState("");
    const [subject, setSubject] = useState("");
    const [status, setStatus] = useState("");
    const [edit, setEdit] = useState<ReviewCell>();
    const [error, setError] = useState("");
    const [sync, setSync] = useState(0);
    const [busy, setBusy] = useState(false);
    const refresh = () => setSync(n => n + 1);

    useEffect(() => {
        let live = true;
        let pending = false;
        const load = async () => {
            if (!live || pending || document.hidden) return;
            pending = true;
            setBusy(true);
            try {
                const data = await examRunsService.adminOverview(id);
                if (!live) return;
                setGrid(marksGrid(data.sheets));
                setPartial(data.partial.length > 0);
                setArchive(data.archive ?? []);
                setError("");
            } catch (err) {
                if (!live) return;
                if (isAxiosError(err) && [401,403,404].includes(err.response?.status ?? 0)) {
                    setGrid(undefined);
                    setEdit(undefined);
                }
                setError(examErrMsg(err, "Could not refresh the overview. Reload before overriding marks."));
            } finally {
                pending = false;
                if (live) setBusy(false);
            }
        };
        void load();
        const interval = setInterval(load, 15000);
        document.addEventListener("visibilitychange", load);
        return () => {
            live = false;
            clearInterval(interval);
            document.removeEventListener("visibilitychange", load);
        };
    }, [id, sync]);

    if (!grid) return error
        ? <p role="alert">{error} <Button onClick={refresh}>Reload</Button></p>
        : <p role="status">Loading all papers…</p>;

    const search = query.trim().toLowerCase();
    const papers = grid.papers.filter(p => !subject || String(p.id) === subject);
    const counts = { "In progress": 0, Final: 0, Review: 0, Missing: 0 };
    const rows = grid.students.filter(({student, cells}) => {
        if (section && student.sectionKey !== section) return false;
        if (search && ![student.name, student.cc, student.gr].some(s => String(s ?? "").toLowerCase().includes(search))) return false;
        let match = false;
        for (const p of papers) {
            const cell = cells.get(p.id);
            if (!cell) continue;
            const state = reviewState(cell.row);
            counts[state]++;
            if (!status || status === state) match = true;
        }
        return match;
    });
    const total = Object.values(counts).reduce((a,b) => a+b, 0);
    const reset = () => { setQuery(""); setSubject(""); setSection(""); setStatus(""); };
    return <div className="space-y-4">
        <div className="grid items-center gap-3 text-sm md:grid-cols-[2fr_1fr_1fr_auto]">
            <input type="search" className={inputCls} aria-label="Find student" placeholder="Student name, C.C. # or G.R. #" value={query} onChange={e => setQuery(e.target.value)} />
            <Select aria-label="Campus and section" value={section} onChange={setSection}>
                <option value="">All campuses and sections</option>
                {[...grid.sections].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </Select>
            <Select aria-label="Paper" value={subject} onChange={setSubject}>
                <option value="">All papers</option>
                {grid.papers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <Button size="sm" disabled={busy} onClick={refresh}>Refresh</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
            {["", ...states].map(key => <button key={key} type="button" aria-pressed={status === key}
                className={"rounded-lg border px-3 py-2 " + (status === key ? "border-brand bg-brand-tint font-semibold text-ink" : "border-line text-ink-2")}
                onClick={() => setStatus(key)}>
                {key || "All entries"} · {key ? counts[key as typeof states[number]] : total}
            </button>)}
            {(query || section || subject || status) && <Button size="sm" onClick={reset}>Reset</Button>}
        </div>
        {partial && <p role="alert" className="text-sm text-warn">Some papers have incomplete setup. Check their maximum marks before entering scores.</p>}
        {error && <p role="alert" className="text-sm text-warn">{error}</p>}
        <p className="text-sm text-ink-2">{rows.length} students · Select a cell to view history or override a mark. N/A means the student does not take that paper.</p>
        {!rows.length ? <p>{grid.students.length ? "No students match these filters." : "No eligible students for these papers."}</p> :
            <Panel className="max-h-[65vh] overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-left text-sm">
                    <thead className="sticky top-0 z-20 bg-white"><tr>
                        <th scope="col" className="sticky left-0 z-10 min-w-40 max-w-56 border-b border-r border-line bg-white p-3">Student</th>
                        {papers.map(p => <th key={p.id} scope="col" className="min-w-32 border-b border-line p-3 text-center">
                            {p.name}<span className="block text-xs font-normal text-ink-2">Out of {p.max}</span>
                        </th>)}
                    </tr></thead>
                    <tbody>{rows.map(({student, cells}) => <tr key={student.cc}>
                        <th scope="row" className="sticky left-0 z-10 max-w-56 border-b border-r border-line bg-white p-3 font-semibold">
                            {student.name}
                            <span className="block text-xs font-normal text-ink-2">C.C. # {student.cc} · {student.campus} {student.section}</span>
                        </th>
                        {papers.map(p => {
                            const cell = cells.get(p.id);
                            if (!cell) return <td key={p.id} className="border-b border-line text-center text-xs text-ink-3">N/A</td>;
                            const { row } = cell;
                            const match = !status || status === reviewState(row);
                            return <td key={p.id} className="border-b border-line p-1 text-center">
                                <button type="button" onClick={() => setEdit(cell)} disabled={!!error}
                                    className={"w-full rounded-lg px-2 py-2 hover:bg-brand-tint " + (match && status ? "bg-brand-tint" : "")}
                                    aria-label={[student.name, p.name, label(row.mark), markStatus(row)].join(", ")}>
                                    <span className="block font-semibold tabular-nums">{label(row.mark)}</span>
                                    <span className={reviewState(row) === "Review" ? "text-xs font-medium text-warn" : "text-xs text-ink-2"}>{markStatus(row)}</span>
                                </button>
                            </td>;
                        })}
                    </tr>)}</tbody>
                </table>
            </Panel>}
        {!!archive.length && <details className="rounded-xl border border-line p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Outside current roster · {archive.length} revisions</summary>
            <p className="my-2 text-ink-2">Read-only history for students or subjects no longer eligible for these papers.</p>
            {archive.map((m, i) => <div key={i} className="border-t border-line py-2">
                <strong>C.C. # {m.cc} · {m.paper} · {label(m.mark)}</strong>
                <p>{m.role} · Rev {m.revision} · {m.actor} · {new Date(m.at).toLocaleString()}</p>
                {m.reason && <p className="break-words">{m.reason}</p>}
            </div>)}
        </details>}
        {edit && <DecideMark id={id} row={edit.row} roster={edit.sheet} close={() => setEdit(undefined)} refresh={refresh} />}
    </div>;
}
