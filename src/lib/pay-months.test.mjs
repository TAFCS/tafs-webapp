import assert from "node:assert/strict";
import test from "node:test";
import { payMonthName, payMonthStart, startNote, upcomingPayMonths } from "./pay-months.ts";

test("a salary month runs from the 26th to the 25th", () => {
    assert.equal(payMonthStart("2026-12-25"), "2026-11-26");
    assert.equal(payMonthStart("2026-12-26"), "2026-12-26");
    assert.equal(payMonthStart("2027-01-10"), "2026-12-26");
    assert.equal(payMonthName("2026-12-25"), "December 2026");
    assert.equal(payMonthName("2026-12-26"), "January 2027");
});

test("upcoming months start after today and cross the year", () => {
    assert.deepEqual(upcomingPayMonths("2026-12-22", 3), ["2026-12-26", "2027-01-26", "2027-02-26"]);
    assert.deepEqual(upcomingPayMonths("2026-12-26", 1), ["2027-01-26"]);
});

test("the note says whether the first month is whole, split or already running", () => {
    assert.match(startNote("2026-12-26", "2026-12-22"), /full January 2027/);
    assert.match(startNote("2027-01-01", "2026-12-22"), /part way through January 2027/);
    assert.match(startNote("2026-12-22", "2026-12-22"), /Starts now/);
    assert.match(startNote("", "2026-12-22"), /Choose/);
});
