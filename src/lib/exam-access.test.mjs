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
    assert.equal(admin.canOpen("/exams/marks"), true);
    assert.equal(admin.canOpen("/exams/runs/8/marks"), true);
    assert.equal(admin.entryRole(8), "admin");
});

const assigned = (user, maker = [], checker = []) => ({ ...user, examAssignments: { maker, checker } });

test("Only assigned staff with current access can open Marks and each individual sheet", () => {
    for (const user of [null, viewer("*"), viewer("view", "marks.check"), assigned(viewer("view"), [], [8]),
        assigned(viewer("marks.check"), [8]), assigned({ ...viewer("*"), effectiveTileIds: [] }, [8])]) {
        const access = examAccess(user, false);
        assert.equal(access.canOpen("/exams/marks"), false);
        assert.equal(access.canOpen("/exams/runs/8/marks"), false);
    }
    const maker = examAccess(assigned(viewer("view"), [7]), true);
    assert.equal(maker.canOpen("/exams/marks/"), true);
    assert.equal(maker.entryRole(7), "maker");
    assert.equal(maker.canOpen("/exams/runs/7/marks"), true);
    assert.equal(maker.canOpen("/exams/runs/7/results"), false);
    assert.equal(maker.can("marks.check"), false);
    const mixed = examAccess(assigned(viewer("view", "marks.check"), [7], [8]), true);
    assert.equal(mixed.entryRole(7), "maker");
    assert.equal(mixed.entryRole(8), "checker");
    assert.equal(mixed.entryRole(9), null);
    assert.equal(mixed.canOpen("/exams/runs/9/marks"), false);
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

test("Results access does not unlock edits or roster requests, including direct links", () => {
    const results = examAccess(viewer("view", "results.view"), false);
    const checker = examAccess(assigned(viewer("view", "marks.check"), [], [8]), false);
    for (const route of ["/exams/results", "/exams/runs/8/results/"]) {
        assert.equal(results.canOpen(route), true);
        assert.equal(checker.canOpen(route), false);
    }
    for (const route of ["/exams/marks/", "/exams/runs/8/marks"]) {
        assert.equal(results.canOpen(route), false);
        assert.equal(checker.canOpen(route), true);
    }
    assert.equal(results.entryRole(8), null);
});

test("Opening an import directly requires run setup across the whole class", () => {
    const manager = viewer("view", "runs.manage");
    assert.equal(examAccess(manager, true).canOpen("/exams/import/"), false);
    assert.equal(examAccess(manager, false).canOpen("/exams/import"), true);
    assert.equal(examAccess(viewer("view"), false).canOpen("/exams/import"), false);
    assert.equal(examAccess(null, false).canOpen("/exams"), false);
});

test("Different subjects in one run can open either assigned role without a fallback on stale links", () => {
    const both = examAccess(assigned(viewer("view", "marks.check"), [7], [7]), false);
    assert.equal(both.entryRole(7, null), "maker");
    assert.equal(both.entryRole(7, "maker"), "maker");
    assert.equal(both.entryRole(7, "checker"), "checker");
    assert.equal(both.entryRole(7, "admin"), null);
    assert.equal(both.entryRole(8, "maker"), null);
    assert.equal(examAccess(assigned(viewer("view"), [7], [7]), false).entryRole(7, "checker"), null);
    assert.equal(examAccess({ role: "SUPER_ADMIN" }, false).entryRole(7, "maker"), null);
});
