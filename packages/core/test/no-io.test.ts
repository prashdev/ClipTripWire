import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { applyRemedy, scan, scanHtml, showInvisible, visibleText, withoutHidden } from "../src/index.ts";
import { htmlFixtures } from "../fixtures/html.fixtures.ts";
import { secretFixtures } from "../fixtures/secrets.fixtures.ts";
import { commandFixtures } from "../fixtures/commands.fixtures.ts";
import { hiddenTextFixtures } from "../fixtures/hidden-text.fixtures.ts";
import { CORE_DIR, readCoreFile } from "./helpers.ts";

// Architecture section 6.3: the no-network check, the canary test and the
// zero-write test.

const FORBIDDEN = [
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "sendBeacon",
  "importScripts",
  "import(",
  "require(",
  "console",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "chrome.",
  "process.",
  "globalThis",
  "location",
  "window",
  "document",
];

/**
 * Plain names match as whole identifiers, so `window` is caught but the
 * `C:\Windows` paths in the delete rules are not. Entries with punctuation,
 * such as `import(` and `process.`, match anywhere.
 */
function mentions(source: string, word: string): boolean {
  if (!/^\w+$/.test(word)) return source.includes(word);
  return new RegExp(`(?<![\\w$])${word}(?![\\w$])`).test(source);
}

describe("engine source has no I/O", () => {
  const files = readdirSync(join(CORE_DIR, "src"), { recursive: true }).filter((f) => f.endsWith(".ts"));

  it("still catches a forbidden name used as an identifier", () => {
    assert.ok(mentions("const w = window.open;", "window"));
    assert.ok(mentions("await fetch(url)", "fetch"));
    assert.ok(!mentions('"c:\\windows\\system32"', "window"));
  });

  it("finds the source files", () => {
    assert.ok(files.length > 5);
  });

  for (const file of files) {
    it(`src/${file} uses no network, logging, storage or navigation API`, () => {
      const source = readCoreFile(join("src", file));
      for (const word of FORBIDDEN) {
        assert.ok(!mentions(source, word), `src/${file} mentions ${word}`);
      }
    });
  }
});

describe("engine makes no calls at run time", () => {
  const NAMES = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB"];
  const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace"];

  it("scans and redacts every fixture with all I/O globals replaced by tripwires", () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const realConsole = g["console"] as Record<string, unknown>;
    const saved = new Map<string, unknown>();
    const savedConsole = new Map<string, unknown>();
    const calls: string[] = [];
    const tripwire = (name: string) => () => {
      calls.push(name);
      throw new Error(`engine called ${name}`);
    };

    for (const name of NAMES) {
      saved.set(name, g[name]);
      g[name] = tripwire(name);
    }
    for (const method of CONSOLE_METHODS) {
      savedConsole.set(method, realConsole[method]);
      realConsole[method] = tripwire(`console.${method}`);
    }

    try {
      for (const fixture of [...secretFixtures, ...commandFixtures, ...hiddenTextFixtures]) {
        const result = scan({ text: fixture.text });
        for (const remedy of ["redact", "defang", "clean", "remove-lines"] as const) applyRemedy(fixture.text, result.findings, remedy);
        showInvisible(fixture.text);
      }
      for (const f of htmlFixtures) {
        scanHtml(f);
        withoutHidden(f.text, f.html);
        visibleText(f.html);
      }
    } finally {
      for (const [name, value] of saved) g[name] = value;
      for (const [method, value] of savedConsole) realConsole[method] = value;
    }

    assert.deepEqual(calls, []);
  });
});
