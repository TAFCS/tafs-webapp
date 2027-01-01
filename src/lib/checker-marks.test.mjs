import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { markInputPattern, validMark, workbook, importMarks, sortMarks } from "./checker-marks.ts";

const paper = { id: 7, max: 25, name: "English" };
const roster = { name: "Unit test", year: "2026", className: "VI", paper };
const rows = [1, 2, 3, 4].map(cc => ({ cc, gr: cc === 2 ? null : "GR-" + (12 - cc), name: "Student " + cc, campus: "East", section: "", revision: 0, mark: "", finalized: cc === 4 }));

test("accepts absences, zero and hundredths only within the paper maximum", () => {
    for (const value of ["AB", "0", "25", "24.75"]) assert.ok(validMark(value, 25));
    for (const value of [null, undefined, false, ["7"], "null", "12a", "1.", "", " ", "-1", "1e1", "1.999", "25.01", "NaN"]) assert.ok(!validMark(value, 25));
});

test("Excel round trip skips blanks and final marks and rejects wrong, stale or invalid rows", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(6, roster, rows));
    const sheet = book.worksheets[0];
    assert.equal(sheet.rowCount, 7);
    sheet.getCell("F5").value = 0;
    sheet.getCell("F6").value = "ab";
    const file = await book.xlsx.writeBuffer();
    assert.deepEqual(await importMarks(file, 6, paper, rows), { 1: "0", 2: "AB" });
    await assert.rejects(importMarks(file, 5, paper, rows), /template/);
    await assert.rejects(importMarks(file, 6, paper, [{ ...rows[0], revision: 1 }, ...rows.slice(1)]), /out of date/);
    for (const bad of ["A", "5.222", "null", true, 26, { formula: "2+2", result: 4 }]) {
        sheet.getCell("F7").value = bad;
        await assert.rejects(importMarks(await book.xlsx.writeBuffer(), 6, paper, rows), /Row 7/);
    }
    sheet.getCell("A7").value = 1;
    await assert.rejects(importMarks(await book.xlsx.writeBuffer(), 6, paper, rows), /duplicate/);
});

test("backfill exports missing pupils only and rejects existing draft or locked CCs", async () => {
    const { missingMarks, conceptualPapers } = await import("./checker-marks.ts");
    const missing = missingMarks([
        rows[0], { ...rows[1], mark: "0", revision: 1 }, { ...rows[2], mark: "AB", revision: 1 },
        rows[3], { ...rows[0], cc: 5, mark: "", revision: 2 },
    ]);
    assert.deepEqual(missing, [rows[0]]);
    const ce = { id: 9, name: "SOCIAL STUDIES", max: 20 };
    assert.deepEqual(conceptualPapers([paper, ce, { ...ce, name: "Islamiyat" }]).length, 2);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(10, { ...roster, paper: ce }, missing));
    const sheet = book.getWorksheet("Marks");
    assert.equal(sheet.rowCount, 5);
    sheet.getCell("F5").value = 19.25;
    assert.deepEqual(await importMarks(await book.xlsx.writeBuffer(), 10, ce, missing), { 1: "19.25" });
    sheet.getCell("A5").value = 2;
    await assert.rejects(importMarks(await book.xlsx.writeBuffer(), 10, ce, missing), /unmatched/);
});

test("the template carries G.R. # in the order given, and older templates without it still upload", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(6, roster, sortMarks(rows, "gr")));
    const sheet = book.worksheets[0];
    assert.deepEqual([4, 5, 6, 7].map(n => [sheet.getCell(n, 1).value, sheet.getCell(n, 2).value || null]),
        [["C.C. #", "G.R. #"], [3, "GR-9"], [1, "GR-11"], [2, null]]);
    sheet.getCell("F5").value = 12;

    const old = new ExcelJS.Workbook();
    const before = old.addWorksheet("Marks");
    for (let n = 1; n <= sheet.rowCount; n++) {
        const [cc, , ...rest] = sheet.getRow(n).values.slice(1);
        before.addRow(n === 4 ? ["CC", ...rest] : [cc, ...(n > 4 ? rest : [])]);
    }
    assert.equal(before.getCell("E5").value, 12);
    assert.deepEqual(await importMarks(await old.xlsx.writeBuffer(), 6, paper, rows), { 3: "12" });
});

test("sorts by number, with missing G.R. #s last", () => {
    const list = [{ cc: 10, gr: "100" }, { cc: 9, gr: null }, { cc: 11, gr: "20" }];
    assert.deepEqual(sortMarks(list, "cc").map(r => r.cc), [9, 10, 11]);
    assert.deepEqual(sortMarks(list, "gr").map(r => r.cc), [11, 10, 9]);
});

test("maker and checker templates cannot be loaded into one another's sheets", async () => {
    for (const role of ["maker", "checker"]) {
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(await workbook(6, { ...roster, role }, rows));
        book.worksheets[0].getCell("F5").value = 19;
        const file = await book.xlsx.writeBuffer();
        assert.deepEqual(await importMarks(file, 6, paper, rows, role), { 1: "19" });
        await assert.rejects(importMarks(file, 6, paper, rows, role === "maker" ? "checker" : "maker"), /template/);
    }
});

test("the numeric editor refuses letters, exponents, negative signs and excess precision", () => {
    for (const value of ["", "0", "1.", "0.2", "14.75"]) assert.ok(markInputPattern.test(value));
    for (const value of ["AB", "N", "2a", "-1", "3e1", "1.999", " ", "2.5.3"]) assert.ok(!markInputPattern.test(value));
});

import { marksGrid, reviewState } from "./checker-marks.ts";

test("admin grid combines campus papers and keeps each entry's own save revision", () => {
    const east = { ...roster, role: "admin", paper: { ...paper, campusId: 1, name: "English · East" },
        assignmentRevision: 14, rows: [{...rows[0], mark: "0", makerEntered: true, sectionKey: "1/1"}] };
    const west = { ...east, paper: { ...paper, campusId: 2, name: "English · West" },
        assignmentRevision: 17, rows: [{...rows[1], campus: "West", sectionKey: "2/1", mark: "AB", finalized: true}] };
    const maths = { ...east, paper: {id: 9, name: "Maths", max: 50}, rows: [{...east.rows[0], mark:"", makerEntered: false}] };
    const grid = marksGrid([maths, east, west]);
    assert.deepEqual(grid.papers.map(p => p.name), ["Maths","English"]);
    assert.equal(grid.students.length, 2);
    const [a,b] = grid.students;
    assert.equal(a.cells.get(7).sheet.assignmentRevision,14);
    assert.equal(b.cells.get(7).sheet.assignmentRevision,17);
    assert.equal(b.cells.has(9),false);
    assert.equal(reviewState(a.cells.get(9).row),"Missing");
    assert.equal(reviewState(a.cells.get(7).row),"In progress");
    assert.equal(reviewState(b.cells.get(7).row),"Final");
    assert.equal(reviewState({...a.student, conflict:true}),"Review");
    assert.throws(() => marksGrid([east, east]));
    assert.throws(() => marksGrid([{...east,role:"maker"}]));
});
