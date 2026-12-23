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
    canReveal: boolean;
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
    allowReveal: boolean;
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
    return rows.filter(row => !row.finalized && !row.pending && row.revision === 0 && row.mark === "");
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

const columns = ["C.C. #", "G.R. #", "Student", "Campus", "Section", "Mark", "Revision"];
// Templates downloaded before the G.R. # column was added must still upload.
const oldColumns = ["CC", "Student", "Campus", "Section", "Mark", "Revision"];
const key = (id: number, paper: Paper, role: EntryRole) => `${role === "maker" ? "MAKER-" : ""}TAFS-${id}-${paper.id}-${paper.max}`;

export async function workbook(id: number, roster: Roster, rows: MarkRow[]) {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    const sheet = book.addWorksheet("Marks", { views: [{ state: "frozen", ySplit: 4 }] });
    const paper = roster.paper!;
    [14, 16, 38, 24, 18, 16, 14].forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
    const title = [`${roster.role === "maker" ? "Maker draft · " : ""}${roster.name} · ${roster.className} · ${roster.year} · ${paper.name}`,
        `Enter 0 to ${paper.max} or AB for absent. Leave blank to skip. Edit only the Mark column.`, key(id, paper, roster.role)];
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
        if (row.finalized || row.pending) continue;
        const line = sheet.addRow([row.cc, row.gr ?? "", row.name, row.campus, row.section, row.mark, row.revision]);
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
        if (!row || row.finalized || row.pending || seen.has(row.cc) || row.name !== line.getCell(at("Student")).value
            || row.campus !== line.getCell(at("Campus")).value || row.section !== (line.getCell(at("Section")).value ?? "")) {
            throw new Error(`Row ${n} has a duplicate, locked or unmatched student. Check the C.C. # and roster.`);
        }
        seen.add(row.cc);
        const value = line.getCell(at("Mark")).value;
        if (value == null || value === "") return;
        if (row.revision !== line.getCell(at("Revision")).value) throw new Error(`Row ${n} is out of date. Download a fresh template.`);
        if (typeof value !== "number" && typeof value !== "string") throw new Error(`Row ${n} needs a number or AB. Use values without formulas.`);
        const mark = String(value).trim().toUpperCase();
        if (!validMark(mark, paper.max)) throw new Error(`Row ${n} needs 0 to ${paper.max} or AB. Use values without formulas.`);
        updates[row.cc] = mark;
    });
    if (!Object.keys(updates).length) throw new Error("The sheet has no marks to import.");
    return updates;
}
