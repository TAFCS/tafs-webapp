import test from "node:test";
import assert from "node:assert/strict";
import { juniorTabulationFilename } from "./junior-tabulation.ts";

test("five Junior levels each have three distinct whole-class downloads", () => {
    const files = new Set();
    for (const level of ["JR-I", "JR-II", "JR-III", "JR-IV", "JR-V"]) {
        for (const name of ["FIRST UNIT ASSESSMENTS", "CONCEPTUAL EVALUATIONS", "FIRST SEMESTER ASSESSMENTS"]) {
            const file = juniorTabulationFilename(level, name, "2026-2027");
            assert.ok(file.endsWith("2026-2027 - Tabulation.pdf"));
            files.add(file);
        }
    }
    assert.equal(files.size, 15);
    assert.equal(juniorTabulationFilename("SR-I", "FIRST UNIT ASSESSMENTS", "2026-2027"), null);
    assert.equal(juniorTabulationFilename("JR-I", "OTHER", "2026-2027"), null);
});
