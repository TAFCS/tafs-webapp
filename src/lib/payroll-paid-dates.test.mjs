import test from "node:test";
import assert from "node:assert/strict";
import { salaryPaidDates } from "./payroll-paid-dates.ts";

const paid = (partly, ...payments) => ({
    disbursed_at: "2026-12-01T09:00:00Z",
    salary_payments: { count: payments.length, total_paid: 0, due: 0, balance: 0, partly_paid: partly, payments },
});
const p = (id, paid_on, amount) => ({ id, paid_on, amount, method_label: "Cash" });
const show = (line) => salaryPaidDates(line).map((d) => d.date + (d.partly ? " partly" : ""));

test("a salary paid in one go has one plain date, an unpaid one has none", () => {
    assert.deepEqual(show({ disbursed_at: "2026-12-01T09:00:00Z", salary_payments: null }), ["1 Dec 2026"]);
    assert.deepEqual(show({ disbursed_at: null, salary_payments: null }), []);
});

test("every payment has its date, and all but the last read partly paid", () => {
    assert.deepEqual(show(paid(false, p(1, "2026-12-01", 20000), p(2, "2026-12-05", 15000), p(3, "2026-12-05", 10000))), ["1 Dec 2026 partly", "5 Dec 2026 partly", "5 Dec 2026"]);
});

test("while a balance is owed, the last payment is partly paid too", () => {
    assert.deepEqual(show(paid(true, p(1, "2026-12-01", 20000))), ["1 Dec 2026 partly"]);
});

test("without the list of payments, falls back to the paid date", () => {
    assert.deepEqual(show(paid(true)), ["1 Dec 2026 partly"]);
});
