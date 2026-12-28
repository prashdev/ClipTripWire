// Holds the HTML copy spike's page and script to the project's rules:
// synthetic samples only, nothing stored, nothing sent, no new permissions.
// The measurement itself needs a browser: pnpm spike:html-copy.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const HARNESS = join(import.meta.dirname, "..", "harness");
const page = ["html-copy.html", "hidden-html.html"].map((f) => readFileSync(join(HARNESS, "pages", f), "utf8")).join("\n");
const runner = readFileSync(join(HARNESS, "html-copy.ts"), "utf8");
const manifest = readFileSync(join(import.meta.dirname, "..", "manifest.json"), "utf8");

describe("HTML copy spike", () => {
  it("says its content is synthetic and uses only reserved hosts", () => {
    assert.match(page, /SYNTHETIC/);
    for (const m of page.matchAll(/https?:\/\/([a-z0-9.-]+)/g)) assert.match(m[1] ?? "", /(?:^|\.)example\.(?:com|invalid)$/);
  });

  it("cannot connect anywhere: its policy blocks connections and remote pictures", () => {
    assert.match(page, /default-src 'none'/);
    assert.match(page, /connect-src 'none'/);
    assert.match(page, /img-src data:;/);
  });

  it("stores and logs nothing, and never reads the clipboard outside a paste", () => {
    assert.doesNotMatch(page, /localStorage|sessionStorage|indexedDB|cookie|console\.|fetch\(|sendBeacon|XMLHttpRequest/);
    assert.doesNotMatch(page, /clipboard\.read|clipboardRead/);
    assert.doesNotMatch(runner, /writeFileSync|appendFile|clipboardRead/);
    assert.doesNotMatch(manifest, /clipboardRead/);
  });
});
