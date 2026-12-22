// TAFSD-823: every page has a Back button. `npm run test:unit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isPageToReturnTo, pageAbove } from "./page-back.ts";

const ORIGIN = "https://www.tafs.cloud";
const HREFS = {
    "/hr/employees": "hr",
    "/hr/employees/new": "hr",
    "/extracurricular": "finance",
    "/extracurricular/vouchers": "finance",
    "/vouchers": "finance",
};

test("returns to a page of this app, never to sign-in or another site", () => {
    assert.equal(isPageToReturnTo(ORIGIN + "/vouchers?campus=1", ORIGIN), true);
    assert.equal(isPageToReturnTo(ORIGIN + "/home", ORIGIN), true);
    for (const url of [ORIGIN + "/", ORIGIN + "/auth/login?redirect=%2Fvouchers", "https://example.com/vouchers", "about:blank", "", null, undefined]) {
        assert.equal(isPageToReturnTo(url, ORIGIN), false, String(url));
    }
});

test("with no previous page, goes to the nearest page above", () => {
    assert.equal(pageAbove("/hr/employees/42", HREFS), "/hr/employees");
    assert.equal(pageAbove("/hr/employees/new", HREFS), "/hr/employees");
    assert.equal(pageAbove("/extracurricular/vouchers", HREFS), "/extracurricular");
    assert.equal(pageAbove("/vouchers", HREFS), "/dashboard?module=finance");
    assert.equal(pageAbove("/vouchers-old", HREFS), "/home");
    assert.equal(pageAbove("/dashboard", HREFS), "/home");
    assert.equal(pageAbove("/home", HREFS), null);
});

// The shell's slim bar carries Back until a page claims it away; whoever
// claims it must show PageHeader, which carries Back instead.
test("no page hides the shell's bar without showing PageHeader", () => {
    const files = readdirSync("app/(dashboard)", { recursive: true }).filter((f) => f.endsWith(".tsx"));
    assert.ok(files.length > 100);
    for (const file of files) {
        const source = readFileSync(join("app/(dashboard)", file), "utf8");
        if (source.includes("useClaimPageChrome(")) assert.match(source, /<PageHeader\b/, file);
    }
});
