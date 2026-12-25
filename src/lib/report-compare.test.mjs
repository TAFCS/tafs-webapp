import assert from "node:assert/strict";
import test from "node:test";
import { comparePeriod, sortRows } from "./report-compare.ts";

test("a period from the 1st compares with the same stretch of the other month", () => {
  assert.deepEqual(comparePeriod("2026-12-01", "2026-12-25", "2026-11-25"), { from: "2026-11-01", to: "2026-11-25" });
  assert.deepEqual(comparePeriod("2026-01-01", "2026-01-31", "2025-12-31"), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(comparePeriod("2026-12-01", "2026-12-31", "2026-12-20"), { from: "2026-12-01", to: "2026-12-20" });
});

test("a single day compares with a single day, other ranges keep their length", () => {
  assert.deepEqual(comparePeriod("2026-12-25", "2026-12-25", "2026-12-24"), { from: "2026-12-24", to: "2026-12-24" });
  assert.deepEqual(comparePeriod("2026-12-01", "2026-12-01", "2026-11-30"), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(comparePeriod("2026-12-10", "2026-12-16", "2026-12-09"), { from: "2026-12-03", to: "2026-12-09" });
});

test("months, an open start, and nothing to compare", () => {
  assert.deepEqual(comparePeriod("2026-01", "2026-12", "2025-12"), { from: "2025-01", to: "2025-12" });
  assert.deepEqual(comparePeriod("", "2026-12-25", "2026-11-25"), { from: "", to: "2026-11-25" });
  assert.equal(comparePeriod("2026-12-01", "2026-12-25", ""), null);
  assert.equal(comparePeriod("2026-12-26", "2026-12-25", "2026-11-25"), null);
});

test("sorting puts blanks last and leaves the report's rows alone", () => {
  const rows = [{ n: "B", a: 1 }, { n: "A", a: null }, { n: "C", a: 5 }];
  const options = [{ id: "a", label: "Amount", by: (r) => r.a }, { id: "n", label: "Name", by: (r) => r.n, ascending: true }];
  assert.deepEqual(sortRows(rows, options, "a").map((r) => r.n), ["C", "B", "A"]);
  assert.deepEqual(sortRows(rows, options, "n").map((r) => r.n), ["A", "B", "C"]);
  assert.equal(sortRows(rows, options, "gone"), rows);
  assert.equal(rows[0].n, "B");
});
