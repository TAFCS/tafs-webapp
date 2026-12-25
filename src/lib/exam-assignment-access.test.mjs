import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import ts from "typescript";

// Render the real React access hooks, assignment page and staff button using
// the existing Node test runner. Server rendering never starts the API effects.
const require = createRequire(import.meta.url);
const hooks = registerHooks({
    resolve(specifier, context, next) {
        if (specifier.startsWith("@/") || (specifier.startsWith(".") && /\.tsx?$/.test(context.parentURL))) {
            const base = specifier.startsWith("@/") ? new URL("../" + specifier.slice(2), import.meta.url) : new URL(specifier, context.parentURL);
            for (const suffix of [".ts", ".tsx", "/index.ts"]) {
                const url = base.href + suffix;
                if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
            }
        }
        return next(specifier, context);
    },
    load(url, context, next) {
        if (!/\.tsx?$/.test(url)) return next(url, context);
        const fileName = fileURLToPath(url);
        const source = ts.transpileModule(readFileSync(fileName, "utf8"), {
            fileName, compilerOptions: {
                jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
            },
        }).outputText;
        return { format: "commonjs", source, shortCircuit: true };
    },
});
const Page = require("@/components/exams/AssignmentList").AssignmentList;
const { ExamStaffButton } = require("@/components/exams/ExamStaffButton");
const { EXAMS_TILE, MANAGE_ASSIGNMENTS, MANAGE_ASSIGNMENTS_KEY, examAccess } = require("./exam-access.ts");
const { visibleModulesForUser, mergeNavModules, canOpenPath, grantableCatalogModules } = require("./nav-config.ts");
hooks.deregister();

test("render the management page and staff control independently of personal entry", () => {
    const delegate = {
        id: "junior", role: "EMPLOYEE", effectiveTileIds: [EXAMS_TILE],
        effectiveActions: [EXAMS_TILE + "#view", MANAGE_ASSIGNMENTS_KEY],
        examAssignments: { maker: [], checker: [] }, scope: { campuses: [], sections: [], segments: [1], classes: [3] },
    };
    function render(user) {
        const store = configureStore({ reducer: () => ({ auth: { user } }) });
        const withSession = component => renderToStaticMarkup(createElement(Provider, { store }, component));
        return [
            withSession(createElement(Page)),
            withSession(createElement(ExamStaffButton, { id: 2, label: "Junior I", onSaved() {} })),
        ];
    }
    const [page, button] = render(delegate);
    assert.match(page, /Marks/);
    assert.match(page, /Bulk assign staff/);
    assert.doesNotMatch(page, /href="\/exams\/marks"/);
    assert.match(button, /<button/);
    assert.match(render({ ...delegate, role: "SUPER_ADMIN", effectiveActions: [] })[1], /<button/);
    for (const effectiveActions of [[], [EXAMS_TILE + "#*"], [EXAMS_TILE + "#view", EXAMS_TILE + "#marks.assign"]]) {
        assert.deepEqual(render({ ...delegate, effectiveActions }), ["", ""]);
    }
    assert.deepEqual(render({ ...delegate, scope: { ...delegate.scope, sections: [2] } }), ["", ""]);
});

const path = "/exams/assignments";
const user = (...actions) => ({
    role: "EMPLOYEE", permissions: [], effectiveTileIds: [EXAMS_TILE],
    effectiveActions: actions.map(id => EXAMS_TILE + "#" + id),
    examAssignments: { maker: [], checker: [] },
    scope: { segments: [1], classes: [3], campuses: [], sections: [] },
});
const catalog = { modules: [{ id: "school-setup", tiles: [{
    id: EXAMS_TILE, actions: ["view", "marks.assign", MANAGE_ASSIGNMENTS].map(id => ({ id })),
}] }] };
const modules = mergeNavModules(catalog);
const links = viewer => visibleModulesForUser(viewer, modules).flatMap(mod => mod.items.map(item => item.href));

test("People & Access shows the new action on Academics → Exams and retires the old flag", () => {
    const academics = grantableCatalogModules(catalog).find(mod => mod.id === "academics");
    assert.deepEqual(academics.tiles.map(t => t.id), [EXAMS_TILE]);
    assert.deepEqual(academics.tiles[0].actions.map(a => a.id), ["view", MANAGE_ASSIGNMENTS]);
});

test("Junior delegate manages teams in Marks with an empty worklist and no entry, results or publishing", () => {
    const delegate = user("view", MANAGE_ASSIGNMENTS);
    const access = examAccess(delegate, false);
    assert.equal(access.canManageAssignments, true);
    assert.equal(access.canOpen(path + "/"), true);
    assert.equal(canOpenPath(delegate, path, modules), true);
    assert.equal(links(delegate).includes(path), false);
    assert.equal(links(delegate).includes("/exams/marks"), true);
    assert.equal(access.entryRole(7), null);
    for (const route of ["/exams/results", "/exams/runs/7/marks", "/exams/runs/7/results", "/exams/import"]) {
        assert.equal(access.canOpen(route), false);
        assert.equal(links(delegate).includes(route), false);
    }
    for (const action of ["runs.manage", "runs.publish", "marks.check", "results.view"]) assert.equal(access.can(action), false);
});

test("Tile, wildcard, legacy, partial, denied and revoked sessions cannot navigate to management", () => {
    const delegate = user("view", MANAGE_ASSIGNMENTS);
    for (const viewer of [user("view"), user("*"), user("view", "marks.assign", "marks.check"), user(MANAGE_ASSIGNMENTS),
        { ...delegate, effectiveTileIds: [] }, { ...delegate, effectiveActions: [] },
        ...["campuses", "sections"].map(key => ({ ...delegate, scope: { ...delegate.scope, [key]: [1] } }))]) {
        assert.equal(links(viewer).includes(path), false);
        assert.equal(canOpenPath(viewer, path, modules), false);
        assert.equal(examAccess(viewer, false).canOpen(path), false);
    }
    assert.equal(examAccess(delegate, true).canManageAssignments, false);
    const admin = { ...user(), role: "SUPER_ADMIN" };
    assert.equal(links(admin).includes(path), false);
    assert.equal(links(admin).includes("/exams/marks"), true);
    assert.equal(examAccess(admin, false).canManageAssignments, true);
});
