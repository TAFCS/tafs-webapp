"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Button, Modal, Select } from "@/components/ui";
import { examErrMsg, examRunsService, type PrintRole } from "@/lib/exam-runs.service";
import { blobErrorMessage, saveBlob } from "@/lib/guide.service";
import { copyKey, printedCopies, type MarkSort, type Paper, type Roster, type TabulationOptions } from "@/lib/checker-marks";

const paperKey = (paper: Paper) => [paper.id, paper.campusId ?? ""].join("/");
export { copyKey };

function DownloadTabulation({ id, role, roster, group, sort, disabled }: {
    id: number; role: PrintRole; roster: Roster; group: string; sort: MarkSort; disabled?: boolean;
}) {
    const [busy, setBusy] = useState(false);
    const version = roster.tabulationVersions?.[group];
    const paper = roster.paper;
    async function download() {
        if (!paper || !version || busy) return;
        setBusy(true);
        try {
            const pdf = await examRunsService.tabulation(id, role, {
                node: paper.id, campusId: paper.campusId, sectionKey: group || undefined, version, sort,
            });
            const code = version.slice(0, 8).toUpperCase();
            saveBlob(pdf, ["Tabulation", roster.className, roster.name, paper.name, code].join("-").replace(/[\\/:*?"<>|]/g, "-") + ".pdf");
            if (role === "checker") {
                try { sessionStorage.setItem(copyKey(id, paper, group), version); }
                catch { toast.error("Browser storage unavailable. Compare the copy number before approval."); }
            }
            toast.success("View-only copy " + code + " downloaded.");
        } catch (err) {
            toast.error(await blobErrorMessage(err, "Could not download. Reload the marks and try again."));
        } finally { setBusy(false); }
    }
    return <Button disabled={busy || disabled || !version || !roster.rows.length} onClick={download}>
        {busy ? "Preparing PDF…" : "Download tabulation PDF"}
    </Button>;
}

type PickerProps = {
    id: number;
    role?: PrintRole;
    adminFilename?: string;
    preferClass?: boolean;
    initialGroup?: string;
    initialPaper?: Paper;
    sort?: MarkSort;
};

export function CheckerTabulation({ disabled, ...props }: PickerProps & { disabled?: boolean }) {
    const [open, setOpen] = useState(false);
    return <>
        <Button disabled={disabled} onClick={() => setOpen(true)}>
            {props.role === "admin" ? "Class tabulation PDF" : "Tabulation PDF"}
        </Button>
        {open && <Picker {...props} close={() => setOpen(false)} />}
    </>;
}

function Picker({ id, role = "checker", adminFilename, preferClass, initialGroup = "", initialPaper, sort = "cc", close }: PickerProps & { close: () => void }) {
    const [format, setFormat] = useState(initialPaper && !preferClass ? "subject" : "class");
    const [busy, setBusy] = useState(false);
    return <Modal title="Tabulation PDF" onClose={close}
        footer={<Button disabled={busy} onClick={close}>Close</Button>}>
        <div className="space-y-4 text-sm">
            <label className="block">Print format
                <Select value={format} disabled={busy} onChange={setFormat}>
                    <option value="class">Whole class · All subjects · Landscape</option>
                    <option value="section">One section · All subjects · Landscape</option>
                    <option value="subject">One subject · Portrait</option>
                </Select>
            </label>
            {format === "subject" ? <SubjectPicker id={id} role={role} initialPaper={initialPaper} initialGroup={initialGroup} sort={sort} /> :
                <Landscape id={id} role={role} filename={adminFilename} single={format === "section"} initialGroup={initialGroup} busy={busy} setBusy={setBusy} />}
        </div>
    </Modal>;
}

function Landscape({ id, role, filename, single, initialGroup, busy, setBusy }: {
    id: number; role: PrintRole; filename?: string; single: boolean; initialGroup: string; busy: boolean; setBusy: (value: boolean) => void;
}) {
    const [options, setOptions] = useState<TabulationOptions>();
    const [group, setGroup] = useState(initialGroup);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let live = true;
        examRunsService.tabulations(id, role).then(data => {
            if (live) setOptions(data);
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Unable to load the assigned papers."));
        });
        return () => { live = false; };
    }, [id, role, reload]);
    const selected = single ? options?.sections.find(s => s.key === group) : options?.whole;
    async function download() {
        if (!options || !selected || busy) return;
        setBusy(true);
        try {
            const pdf = await examRunsService.classTabulation(id, role, {
                version: selected.version, sectionKey: selected.key || undefined,
            });
            const code = selected.version.slice(0, 8).toUpperCase();
            const title = ["Tabulation", options.className, options.name, selected.label, code].join("-");
            saveBlob(pdf, filename && !single ? filename : title.replace(/[\\/:*?"<>|]/g, "-") + ".pdf");
            if (role === "checker") {
                try {
                    for (const [key, version] of printedCopies(id, options, selected)) sessionStorage.setItem(key, version);
                } catch { toast.error("Compare the paper copy number before approval. Browser storage is unavailable."); }
            }
            toast.success("View-only copy " + code + " downloaded.");
        } catch (err) {
            setError(await blobErrorMessage(err, "Could not prepare this tabulation."));
        } finally { setBusy(false); }
    }
    if (error) return <div className="space-y-3">
        <p role="alert">{error}</p>
        <Button onClick={() => { setError(""); setOptions(undefined); setReload(n => n + 1); }}>Reload options</Button>
    </div>;
    if (!options) return <p role="status">Loading assigned papers…</p>;
    return <>
        <p className="font-semibold">{options.className} · {options.name}</p>
        {single ? <label className="block">Campus and section
            <Select value={selected?.key ?? ""} onChange={setGroup} disabled={busy}>
                <option value="">Choose a campus and section</option>
                {options.sections.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
        </label> : <p>Each campus and section starts on a new page.</p>}
        {selected?.partial && <p className="text-warn">Only your assigned papers are available. Overall totals are hidden.</p>}
        <p>{role === "admin" ? "View only. Saved drafts are marked with an asterisk." :
            "View only. Compare each paper’s copy number in Marks before you approve it."}</p>
        <Button variant="primary" disabled={busy || !selected} onClick={download}>
            {busy ? "Preparing PDF…" : single ? "Download section PDF" : "Download class PDF"}
        </Button>
    </>;
}

function SubjectPicker({ id, role, initialPaper, initialGroup = "", sort = "cc" }: PickerProps & { role: PrintRole }) {
    const [paper, setPaper] = useState<Paper | undefined>(initialPaper);
    const [group, setGroup] = useState(initialGroup);
    const [sheet, setSheet] = useState<Roster>();
    const [error, setError] = useState("");
    useEffect(() => {
        let live = true;
        examRunsService.marks(id, role, paper?.id, paper?.campusId).then(data => {
            if (live) setSheet(data);
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Could not load the roster."));
        });
        return () => { live = false; };
    }, [id, role, paper]);
    const groups = new Map(sheet?.rows.map(row => [row.sectionKey, [row.campus, row.section].filter(Boolean).join(" / ")]));
    return <>
        {error ? <p role="alert">{error}</p> : !sheet ? <p role="status">Loading papers…</p>
            : !sheet.paper ? <p>No papers are available.</p> : <div className="space-y-3 text-sm">
                <label className="block">Subject or paper
                    <Select value={paperKey(sheet.paper)} onChange={value => {
                        const next = sheet.papers.find(p => paperKey(p) === value);
                        if (!next || next === paper) return;
                        setGroup(""); setSheet(undefined); setPaper(next);
                    }}>
                        {sheet.papers.map(p => <option key={paperKey(p)} value={paperKey(p)}>{p.name}</option>)}
                    </Select>
                </label>
                <label className="block">Campus and section
                    <Select value={group} onChange={setGroup}>
                        <option value="">All eligible students</option>
                        {[...groups].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </Select>
                </label>
                <p>{!sheet.rows.length ? "No eligible students." : role === "admin" ? "View only. Includes saved drafts." : "Print this read-only copy. Open the same paper and section in Marks to check the copy number before approval."}</p>
            </div>}
        {sheet?.paper && <DownloadTabulation id={id} role={role} roster={sheet} group={group} sort={sort} />}
    </>;
}
