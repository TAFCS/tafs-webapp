import { test } from "node:test";
import assert from "node:assert/strict";
import { studentReportTabs, studentReportHref } from "./student-report-tabs.ts";

const viewer = { role: "STAFF", permissions: [] };
const ids = (user) => studentReportTabs(user).map((tab) => tab.id);

test("Directory access opens the five directory student reports and no attendance or document data", () => {
    const tabs = studentReportTabs({ ...viewer, effectiveTileIds: ["student.directory"] });
    assert.deepEqual(tabs.map(studentReportHref), [
        "/student-reports",
        "/student-reports?report=categories",
        "/student-reports?report=movement",
        "/student-reports?report=glance",
        "/student-reports?report=funnel",
    ]);
});

test("TAFSD-811: the directory reports need the Student reports grant, not just directory view", () => {
    const directory = { ...viewer, effectiveTileIds: ["student.directory"] };
    assert.deepEqual(ids({ ...directory, effectiveActions: ["student.directory#view"] }), []);
    assert.deepEqual(ids({ ...directory, effectiveActions: ["student.directory#view", "student.directory#reports.view"] }), [
        "strength",
        "categories",
        "movement",
        "glance",
        "funnel",
    ]);
    assert.deepEqual(ids({ ...directory, effectiveActions: ["student.directory#*"] }).length, 5);
});

test("Individual attendance grants are independent and the first available report has its own address", () => {
    const cycle = { ...viewer, effectiveTileIds: ["attendance.student_attendance_cycle"] };
    assert.deepEqual(ids(cycle), ["cycle"]);
    assert.equal(studentReportHref(studentReportTabs(cycle)[0]), "/student-reports/cycle");
    assert.deepEqual(ids({ ...viewer, effectiveTileIds: ["attendance.student_attendance", "attendance.non_enrolled_check_ins"] }), [
        "attendance",
        "check-ins",
    ]);
});

test("Document reports require both the tile and view action, including compact sessions", () => {
    const documents = { ...viewer, effectiveTileIds: ["student.documents"] };
    assert.deepEqual(ids(documents), []);
    assert.deepEqual(ids({ ...viewer, effectiveActions: ["student.documents#*"] }), []);
    for (const action of ["view", "*"]) {
        assert.deepEqual(ids({ ...documents, effectiveActions: ["student.documents#" + action] }), ["missing", "activity"]);
    }
});

test("Denied tiles stay denied even with legacy capabilities, and a super admin sees all eleven unique destinations", () => {
    const legacy = { ...viewer, permissions: ["students.directory.view"] };
    assert.deepEqual(ids(legacy), ["strength", "categories", "movement", "glance", "funnel"]);
    assert.deepEqual(ids({ ...legacy, effectiveTileIds: [] }), []);
    assert.deepEqual(ids(null), []);
    const all = studentReportTabs({ ...viewer, role: "SUPER_ADMIN", effectiveTileIds: [] });
    assert.equal(new Set(all.map(studentReportHref)).size, 11);
});

test("Exam document reports follow the exam grant independently of document vault access", () => {
    assert.deepEqual(ids({ ...viewer, effectiveTileIds: ["student.exam_documents"] }), ["exams"]);
    assert.deepEqual(ids({ ...viewer, permissions: ["students.exam_documents.view"] }), ["exams"]);
});
