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

test("earlier checker entries alone cannot become approvals", () => {
    const made = entryProgress(zeros, {}, maker);
    assert.equal(made.makerSaved, 6);
    assert.equal(made.submitted, 0);
    assert.equal(made.blank, 0);
    assert.equal(made.zeros, 6);
    assert.equal(made.canSubmit, false);
    assert.match(made.next, /save/i);
    const checked = entryProgress(decimals, {}, checker);
    assert.equal(checked.saved, 6);
    assert.equal(checked.zeros, 0);
    assert.equal(checked.canSubmit, false);
    assert.match(checked.next, /Approve/);
    assert.deepEqual(checked.filled, []);
    assert.equal(checked.rows[0].previousCheckerMark, "27.25");
    assert.equal(checked.rows[0].mark, "");
    assert.equal(entryProgress(decimals, { 1: "12" }, checker).canSubmit, false);
});

const submission = ["18", "0", "AB"].map((submittedMark, i) =>
    row(i + 1, i ? "" : "15", { submitted: true, makerRevision: 2, submittedMark }));

test("submitted values prefill review, preserve old work and support a single correction", () => {
    const ready = entryProgress([...submission, row(7, "0", { pending: true }), row(8, "0", { finalized: true })], {}, checker);
    assert.equal(ready.canSubmit, true);
    assert.equal(ready.submitted, 3);
    assert.equal(ready.zeros, 1);
    assert.deepEqual(ready.filled.map(r => r.mark), ["18", "0", "AB"]);
    assert.equal(ready.rows[0].previousCheckerMark, "15");
    assert.equal(ready.changes.length, 0);
    assert.match(ready.next, /Approve/);
    const corrected = entryProgress(submission, { 1: "19" }, checker);
    assert.equal(corrected.canSubmit, true);
    assert.equal(corrected.changes.length, 1);
    assert.equal(corrected.changes[0].previous, "18");
    assert.deepEqual(corrected.filled.map(r => r.mark), ["19", "0", "AB"]);
    assert.equal(submission[0].mark, "15");
    assert.equal(submission[0].submittedMark, "18");
    assert.equal(entryProgress(submission, { 2: "" }, checker).canSubmit, false);
    assert.equal(entryProgress(submission, { 3: "51" }, checker).canSubmit, false);
});

test("approval skips blanks and malformed revisions while allowing ready rows", () => {
    for (const missing of [{ submitted: false }, { makerRevision: undefined }, { makerRevision: 0 },
        { submittedMark: undefined }, { submittedMark: "" }, { submittedMark: "-1" }]) {
        const split = [...submission, { ...submission[0], cc: 6, ...missing }];
        assert.deepEqual(entryProgress(split, { 6: "0" }, checker).filled.map(r => r.cc), [1, 2, 3]);
        assert.equal(entryProgress(split, {}, checker).rows[3].mark, "");
        assert.equal(entryProgress(split.slice(0, 3), {}, checker).canSubmit, true);
    }
    assert.equal(entryProgress([], {}, checker).canSubmit, false);
});

test("makers edit saved values without a separate submission and cannot clear them", () => {
    const submitted = zeros.map(r => ({ ...r, submitted: true }));
    assert.equal(entryProgress(submitted, {}, maker).canSubmit, false);
    for (const value of ["", "51", "0.", "0.000"]) {
        const state = entryProgress(submitted, { 3: value }, maker);
        assert.equal(state.invalid, true);
        assert.equal(state.canSubmit, false);
        assert.equal(state.zeros, 5);
    }
    const state = entryProgress(submitted, { 3: "19.75" }, maker);
    assert.equal(state.canSubmit, false);
    assert.match(state.next, /save/i);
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

test("legacy marks are visible without becoming submissions and conflicts require a choice", async () => {
    const { missingMarks, markStatus } = await import("./checker-marks.ts");
    const carried = row(1, "AB", { sourceRevision: 1, revision: 0, carried: true, makerEntered: false });
    const disputed = row(2, "", { revision: 1, sourceRevision: 1, conflict: true, choices: ["0", "19"] });
    const draft = row(3, "15");
    const rows = [carried, disputed, draft];
    const state = entryProgress(rows, {}, maker);
    assert.equal(state.canSubmit, false);
    assert.equal(state.carried, 1);
    assert.equal(state.submitted, 0);
    assert.equal(state.unresolved, 1);
    assert.deepEqual(rows.map(markStatus), ["Prefilled", "Needs review", "Awaiting approval"]);
    assert.deepEqual(missingMarks(rows), []);
    for (const mark of ["0", "19", "18.75", "AB"]) {
        const resolved = entryProgress(rows, { 2: mark }, maker);
        assert.equal(resolved.unresolved, 0);
        assert.equal(resolved.changes.length, 1);
        assert.equal(resolved.filled[1].mark, mark);
        assert.equal(resolved.filled[1].sourceRevision, 1);
    }
    assert.equal(entryProgress(rows, { 1: "", 2: "19" }, maker).canSubmit, false);
    const checkerSheet = entryProgress([carried], {}, checker);
    assert.equal(checkerSheet.canSubmit, false);
    assert.equal(checkerSheet.filled.length, 0);
    const paper = { id: 5, max: 50, name: "English" };
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await workbook(1, { role: "maker", paper }, rows));
    const upload = async () => importMarks(await book.xlsx.writeBuffer(), 1, paper, rows, "maker");
    assert.deepEqual(await upload(), { 1: "AB", 3: "15" });
    book.getWorksheet("Marks").getCell("G5").value = 0;
    await assert.rejects(upload(), /out of date/);
});

test("one current status and a combined history keep approved corrections and attribution", async () => {
    const { markHistory, markStatus } = await import("./checker-marks.ts");
    const current = row(1, "19", {
        finalized: true, submitted: true,
        makerHistory: [{ mark: "0", revision: 1, actor: "Maker", recordedAt: "2026-12-22", submitted: true }],
        history: [
            { mark: "19", revision: 2, actor: "Admin", recordedAt: "2026-12-24", finalized: true, reason: "Verified" },
            { mark: "18", revision: 1, actor: "Checker", recordedAt: "2026-12-23", finalized: true, makerRevision: 1 },
        ],
    });
    assert.equal(markStatus(current), "Final");
    assert.deepEqual(markHistory(current).map(m => [m.label, m.actor, m.mark]), [
        ["Admin correction", "Admin", "19"], ["Checker approval", "Checker", "18"], ["Maker submission", "Maker", "0"],
    ]);
    assert.equal(markStatus(row(1, "0", { submitted: true })), "Awaiting approval");
    assert.equal(markStatus(row(2, "", { pending: true, submitted: true })), "Needs review");
    assert.equal(markStatus(row(3, "")), "Missing");
});

test("live review accepts saved zero and AB without a complete sheet, keeping conflicts and finals separate", () => {
    const rows = [
        row(1, "", { savedMark: "0", makerRevision: 1 }),
        row(2, "", { savedMark: "AB", makerRevision: 3 }),
        row(3, "", { makerRevision: 0 }),
        row(4, "13", { conflict: true, savedMark: "0", makerRevision: 1 }),
        row(5, "20", { finalized: true, overridden: true }),
    ];
    const progress = entryProgress(rows, {}, checker);
    assert.equal(progress.canSubmit, true);
    assert.deepEqual(progress.filled.map(r => r.mark), ["0", "AB"]);
    assert.deepEqual(entryProgress(rows, { 5: "15" }, maker).changes, []);
});

test("a checker override keeps its own actor and reason in the combined history", async () => {
    const { markHistory } = await import("./checker-marks.ts");
    const history = markHistory(row(1, "19", { history: [
        { mark: "19", revision: 2, actor: "Checker", recordedAt: "2026-12-25", checkerOverride: true, reason: "Retotalled" },
    ] }));
    assert.equal(history[0].label, "Checker override");
    assert.equal(history[0].reason, "Retotalled");
    assert.equal(history[0].actor, "Checker");
});
