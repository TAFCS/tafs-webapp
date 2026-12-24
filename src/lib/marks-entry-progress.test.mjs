import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { entryProgress, importMarks, workbook } from "./checker-marks.ts";

const maker = { role: "maker", max: 50, hasMaker: true, backfill: false };
const checker = { ...maker, role: "checker" };
const row = (cc, mark, overrides = {}) => ({
    cc, name: `Student ${cc}`, section: "A", campus: "Test", mark, revision: mark ? 1 : 0,
    makerEntered: true, submitted: false, finalized: false, pending: false, ...overrides,
});
const zeros = Array.from({ length: 6 }, (_, i) => row(i + 1, "0"));
const decimals = zeros.map(r => ({ ...r, mark: "27.25" }));

test("six saved zeros can be submitted, without copying them to the checker", () => {
    const made = entryProgress(zeros, {}, maker);
    assert.equal(made.makerSaved, 6);
    assert.equal(made.submitted, 0);
    assert.equal(made.blank, 0);
    assert.equal(made.zeros, 6);
    assert.equal(made.canSubmit, true);
    assert.match(made.next, /Review and submit/);
    const checked = entryProgress(decimals, {}, checker);
    assert.equal(checked.saved, 6);
    assert.equal(checked.zeros, 0);
    assert.equal(checked.canSubmit, false);
    assert.match(checked.next, /maker.*submit.*Refresh progress/);
    assert.deepEqual(checked.filled.map(r => r.mark), Array(6).fill("27.25"));
});

test("comparison requires both complete passes for open rows in this selection", () => {
    const split = decimals.map((r, i) => ({ ...r, submitted: i < 5 }));
    assert.equal(entryProgress(split, {}, checker).canSubmit, false);
    const selected = split.slice(0, 5);
    const ready = entryProgress([...selected, row(7, "0", { pending: true }), row(8, "0", { finalized: true })], {}, checker);
    assert.equal(ready.canSubmit, true);
    assert.equal(ready.submitted, 5);
    assert.equal(ready.zeros, 0);
    assert.match(ready.next, /Review and compare/);
    const missing = [...selected, row(6, "", { submitted: true })];
    assert.equal(entryProgress(missing, {}, checker).canSubmit, false);
    const complete = entryProgress(missing, { 6: "AB" }, checker);
    assert.equal(complete.saved, 5);
    assert.equal(complete.changes.length, 1);
    assert.equal(complete.canSubmit, true);
    assert.equal(complete.zeros, 0);
    assert.equal(entryProgress([], {}, checker).canSubmit, false);
});

test("submitted drafts require a change to resubmit and cannot be cleared or invalid", () => {
    const submitted = zeros.map(r => ({ ...r, submitted: true }));
    assert.equal(entryProgress(submitted, {}, maker).canSubmit, false);
    for (const value of ["", "51", "0.", "0.000"]) {
        const state = entryProgress(submitted, { 3: value }, maker);
        assert.equal(state.invalid, true);
        assert.equal(state.canSubmit, false);
        assert.equal(state.zeros, 5);
    }
    const state = entryProgress(submitted, { 3: "19.75" }, maker);
    assert.equal(state.canSubmit, true);
    assert.match(state.next, /submit again/);
    assert.equal(state.changes[0].previous, "0");
    assert.equal(state.changes[0].revision, 1);
    assert.equal(submitted[2].mark, "0");
});

test("checker-only locks directly, backfill stays draft-only and excludes saved zeros", () => {
    const solo = { ...checker, hasMaker: false };
    const ready = entryProgress(zeros, {}, solo);
    assert.equal(ready.canSubmit, true);
    assert.match(ready.next, /Review and finalize/);
    const backfill = entryProgress([...zeros, row(7, "")], { 7: "0.00" }, { ...solo, backfill: true });
    assert.equal(backfill.canSubmit, false);
    assert.equal(backfill.zeros, 1);
    assert.deepEqual(backfill.rows.map(r => r.cc), [7]);
    assert.match(backfill.next, /Show all marks/);
});

test("maker Excel skips untouched blanks, accepts explicit zeros and rejects formula results", async () => {
    const paper = { id: 1, max: 50, name: "English" };
    const roster = { paper, name: "Test", year: "2026", className: "JR-I", role: "maker" };
    const rows = zeros.map(r => row(r.cc, "", { makerEntered: false }));
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(1, roster, rows));
    const upload = async () => importMarks(await book.xlsx.writeBuffer(), 1, paper, rows, "maker");
    await assert.rejects(upload(), /no marks/);
    const sheet = book.getWorksheet("Marks");
    sheet.getCell("F5").value = 0;
    sheet.getCell("F6").value = "0.00";
    sheet.getCell("F7").value = "AB";
    const edits = await upload();
    assert.deepEqual(edits, { 1: "0", 2: "0.00", 3: "AB" });
    const state = entryProgress(rows, edits, maker);
    assert.equal(state.zeros, 2);
    assert.equal(state.blank, 3);
    assert.equal(state.makerSaved, 0);
    sheet.getCell("F8").value = { formula: "1-1", result: 0 };
    await assert.rejects(upload(), /formulas/);
});
