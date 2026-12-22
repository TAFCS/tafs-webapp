import { test } from "node:test";
import assert from "node:assert/strict";
import { examAccess, EXAMS_TILE, SUBJECTS_TILE } from "./exam-access.ts";

const viewer = (...actions) => ({
    role: "STAFF", effectiveTileIds: [EXAMS_TILE], effectiveActions: actions.map(action => EXAMS_TILE + "#" + action),
});

test("Even full Exams access or a retired assignment grant cannot assign staff", () => {
    for (const key of ["*", "marks.assign"]) assert.equal(examAccess(viewer("view", key), false).can("marks.assign"), false);
    const admin = examAccess({ role: "SUPER_ADMIN" }, false);
    assert.equal(admin.can("marks.assign"), true);
    assert.equal(admin.canEnter(false), false);
    assert.equal(admin.canEnter(true), true);
});

test("Entry requires a named checker and live tile, view and checker grants", () => {
    for (const user of [null, viewer("view"), viewer("marks.check"), { ...viewer("*"), effectiveTileIds: [] }]) {
        assert.equal(examAccess(user, false).canEnter(true), false);
    }
    const checker = examAccess(viewer("view", "marks.check"), true);
    assert.equal(checker.canEnter(true), true);
    assert.equal(checker.canEnter(false), false);
});

test("Campus and section restrictions take precedence over setup and publishing", () => {
    const scoped = examAccess(viewer("*"), true);
    assert.equal(scoped.can("runs.manage"), false);
    assert.equal(scoped.can("runs.publish"), false);
    assert.equal(scoped.can("view"), true);
});

test("Filling subject rows requires both setup grants", () => {
    const user = viewer("view", "runs.manage");
    assert.equal(examAccess(user, false).canFillSubjects, false);
    user.effectiveTileIds.push(SUBJECTS_TILE);
    user.effectiveActions.push(SUBJECTS_TILE + "#trees.manage");
    assert.equal(examAccess(user, false).canFillSubjects, true);
    assert.equal(examAccess(user, true).canFillSubjects, false);
});
