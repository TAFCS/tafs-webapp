import test from "node:test";
import assert from "node:assert/strict";
import { entryLinks, selection, staffAccess, subjectGroups, targets, toggle } from "./subject-staff.ts";
import { examAccess, EXAMS_TILE } from "./exam-access.ts";

const runs = [{ id: 1, className: "Junior I" }, { id: 2, className: "Junior II" }];
const rows = runs.flatMap(run => ["English", "Maths"].map((name, i) => ({
    runId: run.id, className: run.className, subjectId: run.id * 10 + i,
    subjectKey: 500 + i, name, revision: run.id, maker: ["Previous"], checker: [],
})));

test("two classes × two catalogue subjects produce four distinct targets, preserving every revision", () => {
    const groups = subjectGroups(rows);
    const keys = groups.map(g => g.key);
    const batch = selection(runs, groups, keys);
    assert.equal(batch.missing.length, 0);
    assert.deepEqual(targets(batch.rows).map(t => [t.runId, t.subjectId, t.revision]),
        [[1,10,1], [2,20,2], [1,11,1], [2,21,2]]);
    assert.equal(selection(runs, groups, toggle(keys, keys[1])).rows.length, 2);
    assert.equal(selection(runs, groups, []).rows.length, 0);
});

test("missing subjects are preview-only and equal labels never infer membership", () => {
    const groups = subjectGroups([...rows.slice(0, 2), { ...rows[2], subjectKey: null }]);
    const pick = selection(runs, groups, [groups[0].key]);
    assert.equal(pick.rows.length, 1);
    assert.equal(pick.missing[0].run.id, 2);
    assert.equal(pick.missing[0].name, "English");
    assert.equal(groups.length, 3);
    const [a, b] = subjectGroups([rows[0], { ...rows[0], subjectId: 99 }]);
    assert.notEqual(a.key, b.key);
});

test("confirmation sends the preview and target only, never display names or edited role data", () => {
    assert.deepEqual(targets([{ ...rows[0], preview: "snapshot", status: "ready", grants: ["staff"] }]),
        [{ runId: 1, subjectId: 10, revision: 1, preview: "snapshot" }]);
    assert.equal(staffAccess({ canMake: true }, "maker"), "ready");
    assert.equal(staffAccess({ canGrant: true }, "checker"), "grant");
    assert.equal(staffAccess({ canMake: true }, "checker"), "blocked");
});

test("mixed assignments retain separate maker and checker links and entry checks", () => {
    const links = entryLinks({ id: 8, is_maker: true, is_checker: true });
    assert.deepEqual(links.map(l => l.path), ["/exams/runs/8/marks?role=maker", "/exams/runs/8/marks?role=checker"]);
    const access = examAccess({ role: "STAFF", effectiveTileIds: [EXAMS_TILE],
        effectiveActions: [EXAMS_TILE + "#view", EXAMS_TILE + "#marks.check"],
        examAssignments: { maker: [8, 9], checker: [8] } }, false);
    for (const { role } of links) assert.equal(access.entryRole(8, role), role);
    assert.equal(access.entryRole(9, "checker"), null);
    assert.equal(access.canManageAssignments, false);
    assert.deepEqual(entryLinks({ id: 10 }), []);
});
