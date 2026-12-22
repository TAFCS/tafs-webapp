"use client";

import { useState } from "react";
import { Button, Panel, Select } from "@/components/ui";
import { examErrMsg, examRunsService, type AcademicRun, type FinalMarks } from "@/lib/exam-runs.service";
import { candidates, reportRuns } from "@/lib/junior-report";

export function JuniorReport({ id, rows }: { id: number; rows: FinalMarks["rows"] }) {
    const [open, setOpen] = useState(false);
    const [runs, setRuns] = useState<AcademicRun[]>();
    const [cc, setCc] = useState("");
    const [unit, setUnit] = useState("");
    const [ce, setCe] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const pupils = candidates(rows);
    const student = pupils.find(p => String(p.cc) === cc);

    async function toggle() {
        setOpen(!open);
        if (open || runs) return;
        setError("");
        try {
            const eligible = reportRuns(await examRunsService.worklist("results"), id);
            if (!eligible.length) throw new Error();
            setRuns(eligible);
        } catch (err) {
            setError(examErrMsg(err, "Could not load source runs. Close and reopen to retry."));
        }
    }

    async function download() {
        if (!student || busy || !runs) return;
        setError("");
        setBusy(true);
        try {
            const file = await examRunsService.juniorDraft(id, {
                cc: student.cc, unitId: unit ? Number(unit) : undefined, ceId: ce ? Number(ce) : undefined,
            });
            if (file.type !== "application/pdf") throw new Error();
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = `Junior-${student.cc}-draft.pdf`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch {
            setError("Could not create the draft. Refresh results and check that the selected runs and candidate are still available.");
        } finally {
            setBusy(false);
        }
    }

    return <Panel>
        <div className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="font-semibold">Junior report card</h2>
                    <p className="text-sm text-ink-2">First semester · Staff draft</p>
                </div>
                <Button aria-expanded={open} disabled={busy} onClick={toggle}>{open ? "Close" : "Prepare draft"}</Button>
            </div>
            {open && <>
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                {!runs && !error && <p role="status">Loading assessment runs…</p>}
                {runs && <div className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2">
                        <div className="min-w-0 space-y-1 md:col-span-2">
                            <label className="text-sm font-medium" htmlFor="jr-pupil">Candidate</label>
                            <Select id="jr-pupil" value={student ? cc : ""} onChange={setCc} disabled={busy}>
                                <option value="">{pupils.length ? "Choose a pupil from the filtered results" : "No matching finalized results"}</option>
                                {pupils.map(p => <option key={p.cc} value={p.cc}>{p.name} · {p.cc} · {p.campus} {p.section}</option>)}
                            </Select>
                        </div>
                        <div className="min-w-0 space-y-1">
                            <label className="text-sm font-medium" htmlFor="jr-unit">Unit Assessment</label>
                            <Select id="jr-unit" value={unit} onChange={setUnit} disabled={busy}>
                                <option value="">Leave pending</option>
                                {runs.filter(r => r.id !== id).map(r => <option key={r.id} disabled={String(r.id) === ce} value={r.id}>{r.name} · #{r.id}</option>)}
                            </Select>
                        </div>
                        <div className="min-w-0 space-y-1">
                            <label className="text-sm font-medium" htmlFor="jr-ce">Conceptual Evaluation</label>
                            <Select id="jr-ce" value={ce} onChange={setCe} disabled={busy}>
                                <option value="">Leave pending</option>
                                {runs.map(r => <option key={r.id} disabled={String(r.id) === unit} value={r.id}>{r.id === id ? "This semester's Social Studies and Islamiyat" : r.name} · #{r.id}</option>)}
                            </Select>
                        </div>
                    </div>
                    <p className="text-sm text-ink-2">The PDF includes all seven subjects for this pupil. Only finalized subject totals are used. Missing scores and uncombined papers stay pending. Percentages use the five semester subjects only.</p>
                    <Button variant="primary" disabled={busy || !student} onClick={download}>{busy ? "Generating…" : "Download draft PDF"}</Button>
                </div>}
            </>}
        </div>
    </Panel>;
}
