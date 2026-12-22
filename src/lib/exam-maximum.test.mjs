import { test } from "node:test";
import assert from "node:assert/strict";
import { maximumChanges } from "./exam-maximum.ts";

const parts = [{ node_id: 2 }, { node_id: 3 }];

test("a total replaces paper marks and weights in one save without touching dates", () => {
    assert.deepEqual(maximumChanges(1, parts, "total", { 1: "50" }), [
        { node_id: 1, max_marks: 50 },
        { node_id: 2, max_marks: null, counts_as: null },
        { node_id: 3, max_marks: null, counts_as: null },
    ]);
    assert.equal(maximumChanges(1, parts, "total", { 1: "" })[0].max_marks, null);
});

test("a complete split clears the total and preserves the paper weights", () => {
    assert.deepEqual(maximumChanges(1, parts, "papers", { 2: "20.5", 3: "29.5" }), [
        { node_id: 1, max_marks: null },
        { node_id: 2, max_marks: 20.5 },
        { node_id: 3, max_marks: 29.5 },
    ]);
});

test("incomplete or invalid splits cannot be submitted", () => {
    for (const value of ["", "0", "-5", "x", "1.234", "100000"]) {
        assert.equal(maximumChanges(1, parts, "papers", { 2: value, 3: "20" }), null);
    }
});
