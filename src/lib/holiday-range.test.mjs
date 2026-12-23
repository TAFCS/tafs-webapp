import test from "node:test";
import assert from "node:assert/strict";
import { holidayRangeDays, holidayRangeLabel, holidayRangeProblem } from "./holiday-range.ts";

test("counts both ends, across a year end", () => {
    assert.equal(holidayRangeDays("2026-12-21", "2026-12-21"), 1);
    assert.equal(holidayRangeDays("2026-12-21", "2027-01-03"), 14);
});

test("names the range", () => {
    assert.equal(holidayRangeLabel("2026-12-21", "2026-12-21"), "1 day, 21 Dec 2026");
    assert.equal(holidayRangeLabel("2026-12-21", "2026-12-31"), "11 days, 21 Dec 2026 to 31 Dec 2026");
});

test("refuses missing, reversed and overlong ranges", () => {
    assert.equal(holidayRangeProblem("2026-12-21", "2026-12-31"), null);
    assert.match(holidayRangeProblem("2026-12-21", ""), /both dates/);
    assert.match(holidayRangeProblem("2026-12-21", "2026-12-20"), /on or after/);
    assert.match(holidayRangeProblem("2026-01-01", "2026-12-31"), /365 days/);
});
