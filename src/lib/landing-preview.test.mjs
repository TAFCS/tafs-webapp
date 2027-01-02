import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { drafts, preview } from "../../app/landing/preview.ts";

test("each school preview links the full set of designs and uses shared assets", async () => {
    const assets = new Set();
    for (const draft of drafts) {
        const response = await preview(draft);
        assert.equal(response.status, 200);
        assert.match(response.headers.get("x-robots-tag"), /noindex/);
        const html = await response.text();
        for (const id of drafts) assert.ok(html.includes(`href="/landing/${id}"`));
        assert.ok(html.includes(`aria-label="Draft ${draft}" aria-current="page"`));
        assert.doesNotMatch(html, /data:image/);
        const source = await readFile(`landing-drafts/home-draft-${draft}.html`, "utf8");
        const images = [...html.matchAll(/src="(\/landing-assets\/[^"]+)"/g)];
        assert.equal(images.length, source.match(/data:image/g).length);
        for (const [, url] of images) assets.add(url);
    }
    assert.equal(assets.size, 13);
    for (const url of assets) await access("public" + url);
});

test("only known school drafts can be read", async () => {
    for (const id of ["13", "5", "../package.json", "4.html"]) {
        assert.equal((await preview(id)).status, 404);
    }
});
