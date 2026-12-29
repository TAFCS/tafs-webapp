import test from "node:test";
import assert from "node:assert/strict";
import { copyKey, printedCopies } from "./checker-marks.ts";

const paper = { id: 7, campusId: 2 };
const whole = { key: "", copies: [{ ...paper, version: "all" }, { id: 5, version: "other" }] };
const a = { key: "2/3", copies: [{ ...paper, version: "A" }] };
const b = { key: "3/3", copies: [{ id: 7, campusId: 3, version: "B" }] };
const choices = { whole, sections: [a, b] };

test("a class print stores the approval version for each paper and section", () => {
    const versions = new Map(printedCopies(1, choices, whole));
    assert.equal(versions.get(copyKey(1, paper, "")), "all");
    assert.equal(versions.get(copyKey(1, { id: 5 }, "")), "other");
    assert.equal(versions.get(copyKey(1, paper, "2/3")), "A");
    assert.equal(versions.get(copyKey(1, { id: 7, campusId: 3 }, "3/3")), "B");
    assert.equal(versions.size, 4);
});

test("a single section never registers another campus, run or the entire class", () => {
    const versions = new Map(printedCopies(1, choices, a));
    assert.deepEqual([...versions], [["tabulation:1:7/2:2/3", "A"]]);
    assert.equal(versions.has(copyKey(1, paper, "")), false);
    assert.equal(versions.has(copyKey(2, paper, a.key)), false);
    assert.equal(versions.has(copyKey(1, { id: 7, campusId: 3 }, a.key)), false);
});
