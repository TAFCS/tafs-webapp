import test from "node:test";
import assert from "node:assert/strict";
import { isTracing, legacyTracing, validRange, editBody, skillTitle } from "./early-years.ts";

test("range order follows the individual skill", () => {
    assert.equal(validRange("numbers", "1", "100"), true);
    assert.equal(validRange("numbers", "", "100"), false);
    assert.equal(validRange("names", "2", "1"), false);
    assert.equal(validRange("backward", "20", "1"), true);
    assert.equal(validRange("backward", "1", "20"), false);
});
test("approval keeps every reviewed value and both concurrency checks", () => {
    const targets = [1, 2].map((n) => ({
        child: { cc: n },
        skill: { id: 9 },
        cell: { value: n === 1 ? "EMG" : "EXC", revision: n, assignment: 5 },
    }));
    assert.deepEqual(editBody("approve", targets).cells, [
        { cc: 1, node: 9, revision: 1, assignment: 5, value: "EMG" },
        { cc: 2, node: 9, revision: 2, assignment: 5, value: "EXC" },
    ]);
    assert.equal(editBody("save", [targets[0]], "").cells[0].value, "");
    assert.equal(skillTitle({ group: "Reading", label: "Picture discussion" }), "Reading / Picture discussion");
});

test("tracing keeps ordered noncontiguous selections, including individual Urdu letters", () => {
    const t = {child:{cc:1},skill:{code:"EY1-english-4-3",kind:"english"},cell:{value:"C, A, M",revision:3,assignment:1}};
    assert.deepEqual(editBody("approve",[t]).cells[0].selectedLetters,["C","A","M"]);
    assert.deepEqual(editBody("save",[t],"").cells[0].selectedLetters,[]);
    const u = {...t,skill:{code:"EY2-urdu-4-3",kind:"urdu",tracing:true}};
    assert.deepEqual(editBody("correct",[u],"ت, آ","Reviewed").cells[0].selectedLetters,["ت","آ"]);
    assert.equal(legacyTracing({...u,cell:{value:"ا – ڈ"}}),true);
    assert.equal(isTracing({code:"EY2-urdu-4-2",kind:"urdu"}),false);
    assert.equal(isTracing({code:"EY1-maths-1-5",kind:"numbers"}),false);
});
