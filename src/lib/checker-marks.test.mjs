import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { validMark, workbook, importMarks } from "./checker-marks.ts";

const paper = { id: 7, max: 25, name: "English" };
const roster = { name: "Unit test", year: "2026", className: "VI", paper };
const rows = [1, 2, 3, 4].map(cc => ({ cc, name: "Student " + cc, campus: "East", section: "", revision: 0, mark: "", finalized: cc === 4 }));

test("accepts absences, zero and hundredths only within the paper maximum", () => {
    for (const value of ["AB", "0", "25", "24.75"]) assert.ok(validMark(value, 25));
    for (const value of ["", " ", "-1", "1e1", "1.999", "25.01", "NaN"]) assert.ok(!validMark(value, 25));
});

test("Excel round trip skips blanks and final marks and rejects wrong, stale or invalid rows", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(6, roster, rows));
    const sheet = book.worksheets[0];
    assert.equal(sheet.rowCount, 7);
    sheet.getCell("E5").value = 0;
    sheet.getCell("E6").value = "ab";
    const file = await book.xlsx.writeBuffer();
    assert.deepEqual(await importMarks(file, 6, paper, rows), { 1: "0", 2: "AB" });
    await assert.rejects(importMarks(file, 5, paper, rows), /template/);
    await assert.rejects(importMarks(file, 6, paper, [{ ...rows[0], revision: 1 }, ...rows.slice(1)]), /out of date/);
    for (const bad of [26, { formula: "2+2", result: 4 }]) {
        sheet.getCell("E7").value = bad;
        await assert.rejects(importMarks(await book.xlsx.writeBuffer(), 6, paper, rows), /Row 7/);
    }
    sheet.getCell("A7").value = 1;
    await assert.rejects(importMarks(await book.xlsx.writeBuffer(), 6, paper, rows), /duplicate/);
});
