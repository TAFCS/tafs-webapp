import type { AcademicRun, FinalMarks } from "./exam-runs.service";

export function juniorSemester(run: Pick<AcademicRun, "className" | "name">) {
    return /^(JR|JUNIOR)[ -]+(I|II|III|IV|V)$/i.test(run.className.trim()) && /^(FIRST|1ST) SEMESTER\b/i.test(run.name.trim());
}

export function reportRuns(runs: AcademicRun[], id: number) {
    const base = runs.find(r => r.id === id);
    return base ? runs.filter(r => r.classId === base.classId && r.year === base.year) : [];
}

export function candidates(rows: FinalMarks["rows"]) {
    return [...new Map(rows.map(row => [row.cc, row])).values()];
}
