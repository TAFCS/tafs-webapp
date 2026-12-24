import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pickedColumns, reportExportParams, storedColumns } from "./report-export.ts";

const spec = {
    columns: [{ key: "sno", label: "S#" }, { key: "name", label: "Name" }, { key: "billed", label: "Last billed", optional: true }, { key: "amount", label: "Amount" }],
    groups: [{ id: "class", label: "Class" }, { id: "family", label: "Family" }],
};

test("the standard sheet sends only its format", () => {
    assert.deepEqual(reportExportParams(spec, { columns: [], group: "" }, "xlsx", "A3"), { format: "xlsx", paper: undefined });
    assert.deepEqual(storedColumns(spec, ["amount", "sno", "name"]), []);
});

test("picked columns go in sheet order, with the group, and paper only for a PDF", () => {
    assert.deepEqual(reportExportParams(spec, { columns: ["amount", "billed", "gone"], group: "family" }, "pdf", "A3"), {
        format: "pdf",
        paper: "A3",
        export_columns: "billed,amount",
        export_group: "family",
    });
});

test("a report can name its own params, and turning its default group off is sent", () => {
    const own = { ...spec, defaultGroup: "class", params: { columns: "columns", group: "group_by" } };
    assert.deepEqual(reportExportParams(own, { columns: ["name"], group: "none" }, "csv", "A4"), {
        format: "csv",
        paper: undefined,
        columns: "name",
        group_by: "none",
    });
    assert.equal(reportExportParams(own, { columns: [], group: "class" }, "csv", "A4").group_by, undefined);
});

test("a saved choice survives a column the report dropped", () => {
    assert.deepEqual(pickedColumns(spec, ["gone"]), ["sno", "name", "amount"]);
    assert.deepEqual(pickedColumns(spec, ["gone", "name"]), ["name"]);
});

// Every report page exports through <ReportExport>, so a new one gets the
// columns, grouping and A4/A3 dialog without anyone remembering to add it.
const REPORT_PAGES = [
    "financial-reports",
    "student-reports",
    "extracurricular/reports",
    "identity/students/reports",
    "identity/documents/MissingTab.tsx",
    "identity/documents/ActivityTab.tsx",
    "attendance/non-enrolled-check-ins",
    "hr/student-attendance-dashboard/_components/StudentAttendanceCycleWidget.tsx",
    "hr/student-attendance-dashboard/_components/StudentAttendanceBoard.tsx",
    "exam-documents/_components/IssueRunReport.tsx",
];
const filesIn = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => filesIn(path.join(p, f))) : /\.tsx?$/.test(p) ? [p] : []);

test("no report page builds or downloads its own file", () => {
    const root = path.join(import.meta.dirname, "../../app/(dashboard)");
    for (const file of REPORT_PAGES.flatMap((p) => filesIn(path.join(root, p)))) {
        const text = readFileSync(file, "utf8");
        const own = text.match(/downloadReportFile|new Blob\(|createObjectURL|ecSaveBlob|downloadBlob/);
        assert.equal(own, null, `${path.relative(root, file)} exports on its own (${own?.[0]}): use <ReportExport>`);
    }
});
