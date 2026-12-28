"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Button, Modal, Select } from "@/components/ui";
import { examErrMsg, examRunsService } from "@/lib/exam-runs.service";
import { blobErrorMessage, saveBlob } from "@/lib/guide.service";
import type { MarkSort, Paper, Roster } from "@/lib/checker-marks";

const paperKey = (paper: Paper) => [paper.id, paper.campusId ?? ""].join("/");
export const copyKey = (id: number, paper: Paper, group: string) =>
    ["tabulation", id, paperKey(paper), group].join(":");

export function DownloadTabulation({ id, roster, group, sort, disabled }: {
    id: number; roster: Roster; group: string; sort: MarkSort; disabled?: boolean;
}) {
    const [busy, setBusy] = useState(false);
    const version = roster.tabulationVersions?.[group];
    const paper = roster.paper;
    async function download() {
        if (!paper || !version || busy) return;
        setBusy(true);
        try {
            const pdf = await examRunsService.tabulation(id, {
                node: paper.id, campusId: paper.campusId, sectionKey: group || undefined, version, sort,
            });
            const code = version.slice(0, 8).toUpperCase();
            saveBlob(pdf, ["Tabulation", roster.className, roster.name, paper.name, code].join("-").replace(/[\\/:*?"<>|]/g, "-") + ".pdf");
            try { sessionStorage.setItem(copyKey(id, paper, group), version); }
            catch { toast.error("Browser storage unavailable. Compare the copy number before approval."); }
            toast.success("View-only copy " + code + " downloaded.");
        } catch (err) {
            toast.error(await blobErrorMessage(err, "Could not download. Reload the marks and try again."));
        } finally { setBusy(false); }
    }
    return <Button disabled={busy || disabled || !version || !roster.rows.length} onClick={download}>
        {busy ? "Preparing PDF…" : "Download tabulation PDF"}
    </Button>;
}

export function CheckerTabulation({ id }: { id: number }) {
    const [open, setOpen] = useState(false);
    return <>
        <Button onClick={() => setOpen(true)}>Tabulation PDF</Button>
        {open && <Picker id={id} close={() => setOpen(false)} />}
    </>;
}

function Picker({ id, close }: { id: number; close: () => void }) {
    const [paper, setPaper] = useState<Paper>();
    const [group, setGroup] = useState("");
    const [sheet, setSheet] = useState<Roster>();
    const [error, setError] = useState("");
    useEffect(() => {
        let live = true;
        examRunsService.marks(id, "checker", paper?.id, paper?.campusId).then(data => {
            if (live) setSheet(data);
        }).catch(err => {
            if (live) setError(examErrMsg(err, "Could not load the checker roster."));
        });
        return () => { live = false; };
    }, [id, paper]);
    const groups = new Map(sheet?.rows.map(row => [row.sectionKey, [row.campus, row.section].filter(Boolean).join(" / ")]));
    return <Modal title="Tabulation PDF" onClose={close} subtitle={sheet && [sheet.className, sheet.name].join(" · ")}
        footer={<><Button onClick={close}>Close</Button>
            {sheet?.paper && <DownloadTabulation id={id} roster={sheet} group={group} sort="cc" />}</>}>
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
                <p>{!sheet.rows.length ? "No eligible students." : "Print this read-only copy. Open the same paper and section in Marks to check the copy number before approval."}</p>
            </div>}
    </Modal>;
}
