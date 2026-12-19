import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { applyRemedy, scan } from "../src/index.ts";
import { secretFixtures } from "../fixtures/secrets.fixtures.ts";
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

describe("engine source has no I/O", () => {
  const files = readdirSync(join(CORE_DIR, "src"), { recursive: true }).filter((f) => f.endsWith(".ts"));

  it("finds the source files", () => {
    assert.ok(files.length > 5);
  });

  for (const file of files) {
    it(`src/${file} uses no network, logging, storage or navigation API`, () => {
      const source = readCoreFile(join("src", file));
      for (const word of FORBIDDEN) {
        assert.ok(!source.includes(word), `src/${file} mentions ${word}`);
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
      for (const fixture of secretFixtures) {
        const result = scan({ text: fixture.text });
        applyRemedy(fixture.text, result.findings, "redact");
      }
    } finally {
      for (const [name, value] of saved) g[name] = value;
      for (const [method, value] of savedConsole) realConsole[method] = value;
    }

    assert.deepEqual(calls, []);
  });
});
