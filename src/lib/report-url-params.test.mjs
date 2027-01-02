// TAFSD-674: `npm run test:unit` — the Financial Reports URL codec.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    STUDENT_FILTER_SCHEMA,
    cleanReportQuery,
    decodeParams,
    encodeParams,
    defaultsOf,
    anySet,
    studentFilterParams,
    yesNoParam,
    monthRange,
    firstHalfOfMonth,
    schoolYearSoFar,
    todayPk,
} from "./report-url-params.ts";

const SCHEMA = {
    ...STUDENT_FILTER_SCHEMA,
    from: { kind: "text", default: "2026-12-01" },
    view: { kind: "text", default: "heads", allowed: ["heads", "student"] },
    split: { kind: "flag", default: true },
    breakdown: { kind: "flag" },
    method: { kind: "list", alias: "pm" },
};

test("an empty URL decodes to the defaults: empty means all", () => {
    const v = decodeParams(SCHEMA, "");
    assert.deepEqual(v, defaultsOf(SCHEMA));
    assert.deepEqual(v.campus, []);
    assert.equal(v.split, true);
    assert.equal(v.view, "heads");
});

test("round-trips every kind and leaves defaults out", () => {
    const values = {
        ...defaultsOf(SCHEMA),
        campus: [1, 3],
        student_status: ["LEFT", "EXPELLED"],
        endowment: ["yes"],
        grad_year: ["2024-2025", "2025-2026"],
        view: "student",
        split: false,
        breakdown: true,
    };
    const qs = encodeParams(SCHEMA, values);
    assert.equal(
        qs,
        "campus=1%2C3&student_status=LEFT%2CEXPELLED&endowment=yes&grad_year=2024-2025%2C2025-2026&view=student&split=0&breakdown=1",
    );
    assert.deepEqual(decodeParams(SCHEMA, qs), values);
    assert.equal(encodeParams(SCHEMA, defaultsOf(SCHEMA)), "");
});

test("drops junk: bad ids, unknown list values, unknown text choices", () => {
    const v = decodeParams(SCHEMA, "campus=1,x,-2,1&student_status=LEFT,NOPE&view=bogus");
    assert.deepEqual(v.campus, [1]);
    assert.deepEqual(v.student_status, ["LEFT"]);
    assert.equal(v.view, "heads");
});

test("reads repeated params and an old alias", () => {
    const v = decodeParams(SCHEMA, "class=4&class=5&pm=cash,cheque");
    assert.deepEqual(v.class, [4, 5]);
    assert.deepEqual(v.method, ["cash", "cheque"]);
});

test("anySet sees a filter that differs from its default", () => {
    const v = decodeParams(SCHEMA, "segment=2");
    assert.equal(anySet(SCHEMA, v, ["segment", "endowment"]), true);
    assert.equal(anySet(SCHEMA, v, ["endowment", "grad_year"]), false);
});

test("Yes/No: one tick filters, none or both is all", () => {
    assert.equal(yesNoParam([]), undefined);
    assert.equal(yesNoParam(["yes", "no"]), undefined);
    assert.equal(yesNoParam(["yes"]), "true");
    assert.equal(yesNoParam(["no"]), "false");
});

test("studentFilterParams builds the API params once for every tab", () => {
    const v = decodeParams(STUDENT_FILTER_SCHEMA, "campus=2&class=7,8&complementary=no&grad_year=2025-2026");
    assert.deepEqual(studentFilterParams(v), {
        campus_id: "2",
        class_id: "7,8",
        section_id: undefined,
        segment_id: undefined,
        student_status: undefined,
        is_fee_endowment: undefined,
        is_complementary: "false",
        graduated_from_class_id: undefined,
        graduated_year_range: "2025-2026",
    });
});

test("quick-report date helpers", () => {
    assert.deepEqual(monthRange("2026-12-06"), { from: "2026-12-01", to: "2026-12-31" });
    assert.deepEqual(monthRange("2026-03-15", -1), { from: "2026-02-01", to: "2026-02-28" });
    assert.deepEqual(monthRange("2026-01-10", -1), { from: "2025-12-01", to: "2025-12-31" });
    assert.deepEqual(firstHalfOfMonth("2026-11-20"), { from: "2026-11-01", to: "2026-11-15" });
    assert.deepEqual(schoolYearSoFar("2026-12-06"), { from: "2026-08-01", to: "2026-12-06" });
    assert.deepEqual(schoolYearSoFar("2027-03-02"), { from: "2026-08-01", to: "2027-03-02" });
    // 21:00 UTC on 6 Dec is already 7 Dec in Karachi.
    assert.equal(todayPk(new Date("2026-12-06T21:00:00Z")), "2026-12-07");
});

test("a list with a default: absent = default, cleared = all", () => {
    const schema = { student_status: { kind: "list", default: ["ENROLLED"] } };
    assert.deepEqual(decodeParams(schema, "").student_status, ["ENROLLED"]);
    assert.equal(encodeParams(schema, { student_status: ["ENROLLED"] }), "");
    assert.equal(encodeParams(schema, { student_status: [] }), "student_status=all");
    assert.deepEqual(decodeParams(schema, "student_status=all").student_status, []);
    assert.deepEqual(decodeParams(schema, "student_status=LEFT,EXPELLED").student_status, ["LEFT", "EXPELLED"]);
    assert.equal(anySet(schema, decodeParams(schema, ""), ["student_status"]), false);
    assert.equal(anySet(schema, decodeParams(schema, "student_status=all"), ["student_status"]), true);
});

test("old debtor filters disappear on load and stay gone after edits and reset", () => {
    const schema = { ...SCHEMA, student: { kind: "ids" }, money: { kind: "list" } };
    const valid = "campus=2&student=81&from=2026-09-01&money=DEFAULTERS&pm=cash";
    const stale = "min=1&max=3&severity=WATCH&severity=CRITICAL&arrear_month=2026-08&last_billed=2026-09&defaulter_min_months=1";
    const cleaned = cleanReportQuery(schema, valid + "&" + stale);
    assert.equal(cleaned, valid);
    const values = decodeParams(schema, cleaned);
    assert.deepEqual(values, decodeParams(schema, valid + "&" + stale));
    assert.equal(studentFilterParams(values).campus_id, "2");
    assert.deepEqual(values.method, ["cash"]);
    const reset = encodeParams(schema, { ...values, ...defaultsOf(STUDENT_FILTER_SCHEMA), student: [], money: [], method: [] });
    assert.equal(reset, "from=2026-09-01");
    assert.equal(cleanReportQuery(schema, stale), "");
});

test("the Defaulters tab keeps the debtor criteria it declares", () => {
    const schema = { min: { kind: "text" }, max: { kind: "text" }, severity: { kind: "list" },
        arrear_month: { kind: "text" }, last_billed: { kind: "list" } };
    const query = "min=2&max=4&severity=WATCH&arrear_month=2026-08&last_billed=2026-09";
    assert.equal(cleanReportQuery(schema, query), query);
    assert.equal(encodeParams(schema, decodeParams(schema, query)), query);
});
