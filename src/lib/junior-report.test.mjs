import { test } from "node:test";
import assert from "node:assert/strict";
import { candidates, juniorSemester, reportRuns } from "./junior-report.ts";

test("Only Junior I–V first semesters offer Junior cards", () => {
    for (const className of ["JR-I", "JR-II", "Junior III", "JR-IV", "JR-V"]) {
        assert.ok(juniorSemester({ className, name: "FIRST SEMESTER ASSESSMENTS" }));
        assert.ok(!juniorSemester({ className, name: "First Unit Assessment" }));
    }
    assert.ok(!juniorSemester({ className: "JR-VI", name: "First Semester" }));
});
test("Keep only the same year and class and deduplicate candidates by CC", () => {
    const base = { id: 9, year: "2026-2027", classId: 5 };
    const runs = [base, { ...base, id: 10 }, { ...base, id: 11, year: "2025-2026" }, { ...base, id: 12, classId: 4 }];
    assert.deepEqual(reportRuns(runs, 9).map(r => r.id), [9, 10]);
    assert.deepEqual(reportRuns(runs, 99), []);
    assert.deepEqual(candidates([{cc: 1}, {cc: 1}, {cc: 2}]), [{cc: 1}, {cc: 2}]);
});
