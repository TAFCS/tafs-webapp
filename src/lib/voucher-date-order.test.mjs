import { test } from "node:test";
import assert from "node:assert/strict";
import { voucherDateError } from "./voucher-date-order.ts";

const day = n => n ? "2027-01-" + n : "";
const check = (i, d, v) => voucherDateError({ issueDate: day(i), dueDate: day(d), validityDate: day(v) });

test("voucher dates allow equal days and optional validity", () => {
    for (const days of [[10,11,12],[10,10,12],[10,12,12],[10,10,10],[10,11,null]]) {
        assert.equal(check(...days), null);
    }
});

test("voucher dates identify the first reversed pair", () => {
    assert.equal(check(11,10,12), "Due date cannot be before the issue date.");
    assert.equal(check(10,12,11), "Validity date cannot be before the due date.");
});
