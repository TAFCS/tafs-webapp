export type MarkRow = {
    cc: number;
    name: string;
    campus: string;
    section: string;
    mark: string;
    revision: number;
    finalized: boolean;
};

export type Paper = { id: number; name: string; max: number };
export type Roster = {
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
    return rows.filter(row => !row.finalized && row.revision === 0 && row.mark === "");
}

export function conceptualPapers(papers: Paper[]) {
    return papers.filter(p => /^(SOCIAL STUDIES|ISLAMIYAT)$/i.test(p.name.trim()));
}

export function validMark(value: string, max: number) {
    return value === "AB" || (/^\d{1,5}(?:\.\d{1,2})?$/.test(value) && Number(value) <= max);
}

const columns = ["CC", "Student", "Campus", "Section", "Mark", "Revision"];
const key = (id: number, paper: Paper) => `TAFS-${id}-${paper.id}-${paper.max}`;

export async function workbook(id: number, roster: Roster, rows: MarkRow[]) {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    const sheet = book.addWorksheet("Marks", { views: [{ state: "frozen", ySplit: 4 }] });
    const paper = roster.paper!;
    [14, 38, 24, 18, 16, 14].forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
    const title = [`${roster.name} · ${roster.className} · ${roster.year} · ${paper.name}`,
        `Enter 0 to ${paper.max} or AB for absent. Leave blank to skip. Edit only the Mark column.`, key(id, paper)];
    title.forEach((line, i) => {
        sheet.mergeCells(i + 1, 1, i + 1, 6);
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
        if (row.finalized) continue;
        const line = sheet.addRow([row.cc, row.name, row.campus, row.section, row.mark, row.revision]);
        line.height = 20;
        line.getCell(5).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE1F3FB" } };
    }
    return book.xlsx.writeBuffer();
}

export async function importMarks(file: ArrayBuffer, id: number, paper: Paper, rows: MarkRow[]) {
    const { Workbook } = (await import("exceljs")).default;
    const book = new Workbook();
    await book.xlsx.load(file);
    const sheet = book.getWorksheet("Marks");
    if (!sheet || book.worksheets.length !== 1 || sheet.getCell("A3").value !== key(id, paper)
        || columns.some((h, i) => sheet.getCell(4, i + 1).value !== h)) {
        throw new Error("Use the template for this exam, paper and maximum.");
    }
    const roster = new Map(rows.map(r => [r.cc, r]));
    const updates: Record<number, string> = {};
    const seen = new Set<number>();
    sheet.eachRow((line, n) => {
        if (n <= 4) return;
        const cc = line.getCell(1).value;
        const row = typeof cc === "number" ? roster.get(cc) : undefined;
        if (!row || row.finalized || seen.has(row.cc) || row.name !== line.getCell(2).value
            || row.campus !== line.getCell(3).value || row.section !== (line.getCell(4).value ?? "")) {
            throw new Error(`Row ${n} has a duplicate, locked or unmatched student. Check the CC and roster.`);
        }
        seen.add(row.cc);
        const value = line.getCell(5).value;
        if (value == null || value === "") return;
        if (row.revision !== line.getCell(6).value) throw new Error(`Row ${n} is out of date. Download a fresh template.`);
        const mark = String(value).trim().toUpperCase();
        if (!validMark(mark, paper.max)) throw new Error(`Row ${n} needs 0 to ${paper.max} or AB. Use values without formulas.`);
        updates[row.cc] = mark;
    });
    if (!Object.keys(updates).length) throw new Error("The sheet has no marks to import.");
    return updates;
}
