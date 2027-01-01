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
    savedMark?: string;
    overridden?: boolean;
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

export type Paper = { campusId?: number; id: number; name: string; max: number };
export type MarkRevision = {
    revision: number;
    actor: string;
    actorId?: string;
    checkerOverride?: boolean;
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
    evaluation?: import("./early-years").Evaluation;
    tabulationVersions?: Record<string, string>;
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
    return papers.filter(p => /^(SOCIAL STUDIES|ISLAMIYAT)$/i.test(p.name.split(" · ")[0].trim()));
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
    if (row.submitted || (row.makerEntered && row.mark)) return "Awaiting approval";
    if (row.carried) return "Prefilled";
    if (row.mark !== "") return "Draft";
    return row.makerHistory?.length ? "Previous assignment" : "Missing";
}

export function markHistory(row: MarkRow) {
    return [
        ...(row.makerHistory ?? []).map(m => ({ ...m, label: m.submitted ? "Maker submission" : "Maker entry" })),
        ...(row.history ?? []).map(m => ({ ...m, label: m.checkerOverride ? "Checker override" : m.reason ? "Admin correction" : m.finalized
            ? m.makerRevision ? "Checker approval" : "Checker final"
            : m.makerRevision ? "Difference" : "Checker draft" })),
    ].sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || b.revision - a.revision);
}

// A saved checker draft is historical context, never the default for an approval.
function reviewRow(row: MarkRow, max: number): MarkRow {
    if (row.finalized || row.pending) return row;
    const saved = row.savedMark ?? (row.submitted ? row.submittedMark : undefined);
    const ready = !row.conflict && !row.carried && Number.isInteger(row.makerRevision) && (row.makerRevision ?? 0) > 0 &&
        validMark(saved, max);
    return { ...row, previousCheckerMark: row.mark, mark: ready ? saved! : "" };
}

export function entryProgress(students: MarkRow[], edits: Record<number, string>, {
    role, hasMaker, max, backfill,
}: { role: EntryRole; hasMaker: boolean; max: number; backfill: boolean }) {
    const maker = role === "maker";
    const paired = role === "checker" && hasMaker;
    const rows = paired ? students.map(r => reviewRow(r, max)) : backfill ? missingMarks(students) : students;
    const open = rows.filter(r => !r.finalized && !r.pending);
    const entries = open.map(r => ({ ...r, previous: r.mark, mark: paired && !r.mark ? "" : edits[r.cc] ?? r.mark }));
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
    const canSubmit = role === "checker" && !backfill && !invalid && filled.length > 0;
    const next = backfill ? "Show all marks to review saved entries." : maker
        ? "Leave a field or press Enter to save. Checkers see saved marks immediately."
        : paired ? "Approve a saved mark or override any row. Both actions update results."
        : "Save drafts as you go. Review and finalize when ready.";
    return { rows, open, changes, filled, invalid, zeros, blank, saved, makerSaved, submitted, paired, canSubmit, carried, unresolved, next };
}

const columns = ["C.C. #", "G.R. #", "Student", "Campus", "Section", "Mark", "Revision"];
// Templates downloaded before the G.R. # column was added must still upload.
const oldColumns = ["CC", "Student", "Campus", "Section", "Mark", "Revision"];
const key = (id: number, paper: Paper, role: EntryRole) => `${role === "maker" ? "MAKER-" : ""}TAFS-${id}-${paper.id}-${paper.max}${paper.campusId ? "-C" + paper.campusId : ""}`;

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

export type TabulationOption = {
    key: string;
    label: string;
    version: string;
    partial: boolean;
    copies: { id: number; campusId?: number; version: string }[];
};

export type TabulationOptions = {
    name: string;
    className: string;
    whole: TabulationOption;
    sections: TabulationOption[];
};

export const copyKey = (id: number, paper: Pick<Paper, "id" | "campusId">, group: string) =>
    ["tabulation", id, [paper.id, paper.campusId ?? ""].join("/"), group].join(":");

// A whole-class printout covers the individual section pages too. A section
// printout never attests to the rest of the class or a different campus.
export function printedCopies(id: number, options: TabulationOptions, selected: TabulationOption) {
    const groups = selected.key ? [selected] : [options.whole, ...options.sections];
    return groups.flatMap(group => group.copies.map(copy =>
        [copyKey(id, copy, group.key), copy.version] as const));
}

// A campus override changes the save target, not the identity of a paper.
// Retain the exact sheet (including its assignment revision) on each cell.
export type ReviewCell = { sheet: Roster; row: MarkRow };
export function marksGrid(sheets: Roster[]) {
    const papers = new Map<number, Paper>();
    const students = new Map<number, { student: MarkRow; cells: Map<number, ReviewCell> }>();
    const sections = new Map<string, string>();
    for (const sheet of sheets) {
        if (sheet.role !== "admin" || !sheet.paper) throw new Error("Invalid admin sheet");
        const paper = sheet.paper;
        papers.set(paper.id, { ...paper, name: paper.campusId == null ? paper.name : paper.name.split(" · ")[0] });
        for (const row of sheet.rows) {
            const person = students.get(row.cc) ?? { student: row, cells: new Map<number, ReviewCell>() };
            if (person.cells.has(paper.id)) throw new Error("Overlapping mark assignments");
            person.cells.set(paper.id, { sheet, row });
            students.set(row.cc, person);
            sections.set(row.sectionKey, [row.campus, row.section].filter(Boolean).join(" / "));
        }
    }
    return { papers: [...papers.values()], students: [...students.values()].sort((a,b) => a.student.cc - b.student.cc), sections };
}

export function reviewState(row: MarkRow) {
    const status = markStatus(row);
    if (status === "Final" || status === "Missing") return status;
    if (status === "Previous assignment" || status === "Needs review") return "Review";
    return "In progress";
}
