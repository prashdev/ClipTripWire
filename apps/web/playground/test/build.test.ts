// Builds the playground and checks the output the way the deploy does:
// the Content Security Policy (decision D3), no network or navigation in
// any shipped script, and no external resources.

import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildPlayground } from "../../../../tools/build/playground.ts";
import { REQUIRED_CSP, checkCsp, checkHtml, checkSource, STORE_URL } from "../../../../tools/checks/playground.ts";
import { ROOT } from "./helpers.ts";

const OUT = join(ROOT, "dist", "test-play");

describe("playground build", () => {
  let files: string[] = [];
  let html = "";

  before(() => {
    files = buildPlayground(OUT).files;
    html = readFileSync(join(OUT, "index.html"), "utf8");
  });

  it("produces the page, the stylesheet, the worker and the engine", () => {
    for (const f of ["index.html", "play.css"]) assert.ok(files.includes(f), f);
    assert.ok(files.some((f) => f.endsWith("playground/src/main.js")));
    assert.ok(files.some((f) => f.endsWith("playground/src/worker.js")));
    assert.ok(files.some((f) => f.endsWith("packages/core/src/scan.js")));
    assert.ok(files.some((f) => f.endsWith("packages/core/rules/secrets.json.js")));
    assert.ok(files.some((f) => f.endsWith("packages/core/rules/commands.json.js")));
  });

  it("ships no TypeScript, JSON modules or source maps", () => {
    for (const f of files) assert.doesNotMatch(f, /\.(ts|json|map)$/, f);
  });

  it("loads the rule pack as a script, not a JSON module", () => {
    // JSON module imports are fetched under connect-src, which is 'none'.
    for (const f of files.filter((f) => f.endsWith(".js"))) {
      const js = readFileSync(join(OUT, f), "utf8");
      assert.doesNotMatch(js, /\.json["']/, f);
      assert.doesNotMatch(js, /\bwith\s*\{\s*type/, f);
    }
  });

  it("has the required CSP as the first element in <head>", () => {
    assert.deepEqual(checkCsp(html), []);
    assert.ok(html.includes(REQUIRED_CSP));
  });

  it("passes the HTML check: no inline code, no external resources", () => {
    assert.deepEqual(checkHtml(html), []);
  });

  it("references only files that exist in the build", () => {
    for (const m of html.matchAll(/\b(?:src|href)="(?!https:|#|\.\.\/|data:)([^"]+)"/g)) {
      assert.ok(existsSync(join(OUT, m[1] ?? "")), `missing ${m[1]}`);
    }
  });

  it("every shipped script passes the no-network check", () => {
    for (const f of files.filter((f) => f.endsWith(".js"))) {
      assert.deepEqual(checkSource(readFileSync(join(OUT, f), "utf8"), f), [], f);
    }
  });

  it("the stylesheet loads nothing from outside", () => {
    const css = readFileSync(join(OUT, "play.css"), "utf8");
    assert.doesNotMatch(css, /@import|url\(\s*["']?(?!data:)/i);
  });

  it("is reproducible: building twice gives the same bytes", () => {
    const first = new Map(files.map((f) => [f, readFileSync(join(OUT, f), "utf8")]));
    const second = buildPlayground(OUT).files;
    assert.deepEqual(second, files);
    for (const f of second) assert.equal(readFileSync(join(OUT, f), "utf8"), first.get(f), f);
  });
});

describe("CSP check", () => {
  const page = (head: string) => `<!DOCTYPE html><html lang="en-GB"><head>${head}<title>t</title></head><body></body></html>`;
  const meta = (policy: string) => `<meta http-equiv="Content-Security-Policy" content="${policy}">`;

  it("accepts the required policy", () => {
    assert.deepEqual(checkCsp(page(meta(REQUIRED_CSP) + '<meta charset="utf-8">')), []);
  });

  it("accepts a stricter policy", () => {
    const stricter = REQUIRED_CSP.replace("img-src 'self' data:", "img-src 'self'") + "; worker-src 'self'; frame-src 'none'";
    assert.deepEqual(checkCsp(page(meta(stricter))), []);
  });

  const rejected: [string, string][] = [
    ["no policy", page('<meta charset="utf-8">')],
    ["policy not first", page('<meta charset="utf-8">' + meta(REQUIRED_CSP))],
    ["stylesheet before policy", page('<link rel="stylesheet" href="a.css">' + meta(REQUIRED_CSP))],
    ["connect-src opened", page(meta(REQUIRED_CSP.replace("connect-src 'none'", "connect-src 'self'")))],
    ["connect-src removed", page(meta(REQUIRED_CSP.replace("; connect-src 'none'", "")))],
    ["default-src weakened", page(meta(REQUIRED_CSP.replace("default-src 'none'", "default-src *")))],
    ["external script host", page(meta(REQUIRED_CSP.replace("script-src 'self'", "script-src 'self' https://cdn.example.com")))],
    ["unsafe-inline styles", page(meta(REQUIRED_CSP.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")))],
    ["form-action removed", page(meta(REQUIRED_CSP.replace("; form-action 'none'", "")))],
    ["base-uri opened", page(meta(REQUIRED_CSP.replace("base-uri 'none'", "base-uri 'self'")))],
    ["extra directive opened", page(meta(REQUIRED_CSP + "; frame-src https:"))],
    ["report-uri added", page(meta(REQUIRED_CSP + "; report-uri https://example.com/r"))],
    ["report-only header", page(`<meta http-equiv="Content-Security-Policy-Report-Only" content="${REQUIRED_CSP}">`)],
  ];
  for (const [name, html] of rejected) {
    it(`rejects: ${name}`, () => assert.notDeepEqual(checkCsp(html), []));
  }
});

describe("HTML check", () => {
  const bad: [string, string][] = [
    ["inline script", "<script>alert(1)</script>"],
    ["inline style element", "<style>p{}</style>"],
    ["style attribute", '<p style="color:red">x</p>'],
    ["event handler attribute", '<button onclick="go()">x</button>'],
    ["external script", '<script src="https://cdn.example.com/x.js"></script>'],
    ["external stylesheet", '<link rel="stylesheet" href="https://fonts.example.com/f.css">'],
    ["preconnect", '<link rel="preconnect" href="https://example.com">'],
    ["external image", '<img src="https://example.com/p.png" alt="">'],
    ["form", '<form action="/x"></form>'],
    ["iframe", '<iframe src="a.html"></iframe>'],
  ];
  for (const [name, fragment] of bad) {
    it(`rejects: ${name}`, () => assert.notDeepEqual(checkHtml(`<html><body>${fragment}</body></html>`), []));
  }

  it("allows a link to ClipTripwire's own store page, and to no other store page or resource", () => {
    const link = (url: string) => checkHtml(`<html><body><a href="${url}">Add to Chrome</a></body></html>`);
    assert.deepEqual(link(STORE_URL), []);
    for (const url of [`${STORE_URL}x`, `${STORE_URL}?q=1`, "https://chromewebstore.google.com/", "https://chromewebstore.google.com/detail/other"]) {
      assert.notDeepEqual(link(url), [], url);
    }
    assert.notDeepEqual(checkHtml(`<html><body><img src="${STORE_URL}"></body></html>`), []);
  });

  it("allows plain links to the project on GitHub and back to the landing page", () => {
    assert.deepEqual(
      checkHtml('<html><body><a href="https://github.com/prashdev/ClipTripWire">GitHub</a><a href="../">Home</a></body></html>'),
      [],
    );
  });
});
