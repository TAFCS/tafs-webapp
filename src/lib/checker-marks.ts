export type MarkRow = {
    cc: number;
    /** G.R. #, or null when the student has none yet. */
    gr?: string | null;
    name: string;
    campus: string;
    section: string;
    sectionKey: string;
    makerEntered: boolean;
    submitted: boolean;
    pending: boolean;
    submittedMark?: string;
    makerRevision?: number;
    previousCheckerMark?: string;
    carried?: boolean;
    conflict?: boolean;
    choices?: [string, string];
    sourceRevision?: number;
    canCorrect?: boolean;
    difference?: string;
    makerMark?: string;
    history?: MarkRevision[];
    makerHistory?: MarkRevision[];
    mark: string;
    revision: number;
    finalized: boolean;
};

export type Paper = { id: number; name: string; max: number };
export type MarkRevision = {
    revision: number;
    actor: string;
    archived?: boolean;
    makerRevision?: number | null;
    mark: string;
    recordedAt: string;
    reason?: string | null;
    finalized?: boolean;
    submitted?: boolean;
};
export type EntryRole = "maker" | "checker" | "admin";
export type Roster = {
    role: EntryRole;
    assignmentRevision: number;
    hasMaker: boolean;
    name: string;
    className: string;
    year: string;
    incompleteSubjects?: string[];
    papers: Paper[];
    paper: Paper | null;
    rows: MarkRow[];
};

/** A previous draft (including 0 or AB) must never enter a missing-only template or save. */
export function missingMarks(rows: MarkRow[]) {
    return rows.filter(row => !row.finalized && !row.pending && !row.conflict && !row.carried && row.revision === 0 && row.mark === "");
}

export type MarkSort = "cc" | "gr";

/** By number, so 9 comes before 10; students without a G.R. # go last. */
export function sortMarks(rows: MarkRow[], by: MarkSort) {
    return [...rows].sort((a, b) => {
        if (by === "gr" && a.gr !== b.gr) {
            if (!a.gr) return 1;
            if (!b.gr) return -1;
            return a.gr.localeCompare(b.gr, "en", { numeric: true }) || a.cc - b.cc;
        }
        return a.cc - b.cc;
    });
}

export function conceptualPapers(papers: Paper[]) {
    return papers.filter(p => /^(SOCIAL STUDIES|ISLAMIYAT)$/i.test(p.name.trim()));
}

// AB is the stored absence code. Only the separate Absent control sets it on the grid.
export const markInputPattern = /^(?:\d{1,5}(?:\.\d{0,2})?)?$/;

export function validMark(value: unknown, max: number) {
    return typeof value === "string" && (value === "AB" ||
        (/^\d{1,5}(?:\.\d{1,2})?$/.test(value) && Number(value) <= max));
}

export function markStatus(row: MarkRow) {
    if (row.finalized) return "Final";
    if (row.conflict || row.pending) return "Needs review";
    if (row.submitted) return "Submitted";
    if (row.carried) return "Prefilled";
    if (row.mark !== "") return "Draft";
    return row.makerHistory?.length ? "Previous assignment" : "Missing";
}

export function markHistory(row: MarkRow) {
    return [
        ...(row.makerHistory ?? []).map(m => ({ ...m, label: m.submitted ? "Maker submission" : "Maker draft" })),
        ...(row.history ?? []).map(m => ({ ...m, label: m.reason ? "Admin correction" : m.finalized
            ? m.makerRevision ? "Checker approval" : "Checker final"
            : m.makerRevision ? "Difference" : "Checker draft" })),
    ].sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || b.revision - a.revision);
}

// A saved checker draft is historical context, never the default for an approval.
function reviewRow(row: MarkRow, max: number): MarkRow {
    if (row.finalized || row.pending) return row;
    const ready = row.submitted && Number.isInteger(row.makerRevision) && (row.makerRevision ?? 0) > 0 &&
        validMark(row.submittedMark, max);
    return { ...row, previousCheckerMark: row.mark, mark: ready ? row.submittedMark! : "" };
}

export function entryProgress(students: MarkRow[], edits: Record<number, string>, {
    role, hasMaker, max, backfill,
}: { role: EntryRole; hasMaker: boolean; max: number; backfill: boolean }) {
    const maker = role === "maker";
    const paired = role === "checker" && hasMaker;
    const rows = paired ? students.map(r => reviewRow(r, max)) : backfill ? missingMarks(students) : students;
    const open = rows.filter(r => !r.finalized && !r.pending);
    const entries = open.map(r => ({ ...r, previous: r.mark, mark: edits[r.cc] ?? r.mark }));
    const changes = entries.filter(r => r.mark !== r.previous);
    const filled = entries.filter(r => r.mark !== "");
    const invalid = entries.some(r => (r.mark || r.previous) && !validMark(r.mark, max));
    const zeros = filled.filter(r => validMark(r.mark, max) && Number(r.mark) === 0).length;
    const blank = open.length - filled.length;
    const saved = open.filter(r => r.revision > 0).length;
    const makerSaved = open.filter(r => r.makerEntered).length;
    const submitted = open.filter(r => r.submitted).length;
    const unresolved = maker ? entries.filter(r => r.conflict && !r.mark).length : 0;
    const carried = open.filter(r => r.carried).length;
    const waiting = paired && open.some(r => !r.mark);
    const allSubmitted = maker && submitted === open.length && !changes.length;
    const canSubmit = role !== "admin" && !backfill && open.length > 0 && !invalid &&
        !blank && !waiting && !allSubmitted;

    function nextStep() {
        if (!open.length) return "";
        if (invalid) return "Correct the highlighted entries before continuing.";
        if (backfill) return "Save missing marks as a draft, then choose Show all marks to review.";
        if (unresolved) return "Check the original papers and choose a mark for each flagged student before submitting.";
        if (allSubmitted) return "Submitted for approval. If you edit a mark, submit again before approval.";
        if (waiting) return submitted < open.length
            ? "The maker must submit every open mark in this selection. Choose Refresh progress after submission."
            : "Submitted values are unavailable. Refresh progress before approval.";
        if (paired) return "Check each submitted mark and correct any errors. Choose Review and approve when ready.";
        if (blank) return "Enter a mark or select Absent for each blank row. You can save a partial draft.";
        if (maker && changes.some(r => r.submitted)) return "You edited a submitted mark. Choose Review and submit again for approval.";
        if (maker) return "Choose Review and submit to send these marks to the checker. Drafts stay private.";
        return "Choose Review and finalize to lock the checker marks.";
    }
    return { rows, open, changes, filled, invalid, zeros, blank, saved, makerSaved, submitted, paired, canSubmit, carried, unresolved, waiting, next: nextStep() };
}

const columns = ["C.C. #", "G.R. #", "Student", "Campus", "Section", "Mark", "Revision"];
// Templates downloaded before the G.R. # column was added must still upload.
const oldColumns = ["CC", "Student", "Campus", "Section", "Mark", "Revision"];
const key = (id: number, paper: Paper, role: EntryRole) => `${role === "maker" ? "MAKER-" : ""}TAFS-${id}-${paper.id}-${paper.max}`;

// An older blank template must never replace a carried mark, even at maker revision zero.
const workbookRevision = (row: MarkRow) => row.sourceRevision == null
    ? row.revision : `${row.revision}/checker-${row.sourceRevision}`;

export async function workbook(id: number, roster: Roster, rows: MarkRow[]) {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    const sheet = book.addWorksheet("Marks", { views: [{ state: "frozen", ySplit: 4 }] });
    const paper = roster.paper!;
    [14, 16, 38, 24, 18, 16, 14].forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
    const title = [`${roster.role === "maker" ? "Maker draft · " : "Checker draft · "}${roster.name} · ${roster.className} · ${roster.year} · ${paper.name}`,
        `Edit Mark only (0 to ${paper.max} or AB for absent). Blank skips the row. Zero is a score.`, key(id, paper, roster.role)];
    title.forEach((line, i) => {
        sheet.mergeCells(i + 1, 1, i + 1, columns.length);
        const cell = sheet.getCell(i + 1, 1);
        cell.value = line;
        cell.font = { bold: i === 0, size: i === 0 ? 14 : 11 };
        cell.alignment = { vertical: "middle", wrapText: true };
        sheet.getRow(i + 1).height = i === 0 ? 44 : 24;
    });
    const header = sheet.addRow(columns);
    header.height = 22;
    header.eachCell(cell => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF223755" } };
    });
    for (const row of rows) {
        if (row.finalized || row.pending || row.conflict) continue;
        const line = sheet.addRow([row.cc, row.gr ?? "", row.name, row.campus, row.section, row.mark, workbookRevision(row)]);
        line.height = 20;
        line.getCell(6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE1F3FB" } };
    }
    return book.xlsx.writeBuffer();
}

export async function importMarks(file: ArrayBuffer, id: number, paper: Paper, rows: MarkRow[], role: EntryRole = "checker") {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    await book.xlsx.load(file);
    const sheet = book.getWorksheet("Marks");
    const layout = [columns, oldColumns].find(list => list.every((h, i) => sheet?.getCell(4, i + 1).value === h));
    if (!sheet || !layout || book.worksheets.length !== 1 || sheet.getCell("A3").value !== key(id, paper, role)) {
        throw new Error("Use the template for your role, exam, paper and maximum.");
    }
    const at = (header: string) => layout.indexOf(header) + 1;
    const roster = new Map(rows.map(r => [r.cc, r]));
    const updates: Record<number, string> = {};
    const seen = new Set<number>();
    sheet.eachRow((line, n) => {
        if (n <= 4) return;
        const cc = line.getCell(1).value;
        const row = typeof cc === "number" ? roster.get(cc) : undefined;
        if (!row || row.finalized || row.pending || row.conflict || seen.has(row.cc) || row.name !== line.getCell(at("Student")).value
            || row.campus !== line.getCell(at("Campus")).value || row.section !== (line.getCell(at("Section")).value ?? "")) {
            throw new Error(`Row ${n} has a duplicate, locked or unmatched student. Check the C.C. # and roster.`);
        }
        seen.add(row.cc);
        const value = line.getCell(at("Mark")).value;
        if (value == null || value === "") return;
        if (workbookRevision(row) !== line.getCell(at("Revision")).value) throw new Error(`Row ${n} is out of date. Download a fresh template.`);
        if (typeof value !== "number" && typeof value !== "string") throw new Error(`Row ${n} needs a number or AB. Use values without formulas.`);
        const mark = String(value).trim().toUpperCase();
        if (!validMark(mark, paper.max)) throw new Error(`Row ${n} needs 0 to ${paper.max} or AB. Use values without formulas.`);
        updates[row.cc] = mark;
    });
    if (!Object.keys(updates).length) throw new Error("The sheet has no marks to import.");
    return updates;
}
