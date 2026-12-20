// SYNTHETIC: canary and zero-write tests over the playground's made-up
// sample clips (docs/architecture.md section 6.3).
//
// A marker planted inside a secret in a sample clip must never appear in a
// log, an error or stored settings. The playground stores no settings, so
// "stored settings" means any write to a storage API at all.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleRequest, type EngineResponse } from "../src/engine-host.ts";
import { CANARY, SAMPLES } from "../src/samples.ts";
import { findingViews, segments, statusView } from "../src/view.ts";
import { checkSource } from "../../../../tools/checks/playground.ts";
import { readText, sourceFiles } from "./helpers.ts";

type Calls = string[];
const g = globalThis as Record<string, unknown>;
const TRAPPED_GLOBALS = [
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB",
  "caches", "document", "navigator", "importScripts",
];
const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace", "dir", "table"];

function trapEverything(calls: Calls): () => void {
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const name of TRAPPED_GLOBALS) {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    // A proxy that records any use: call, construct, property read or write.
    const trap: unknown = new Proxy(function () {}, {
      apply: () => void calls.push(`${name}()`),
      construct: () => (calls.push(`new ${name}`), {}),
      get: (_t, prop) => (calls.push(`${name}.${String(prop)}`), undefined),
      set: (_t, prop) => (calls.push(`${name}.${String(prop)} =`), true),
    });
    Object.defineProperty(globalThis, name, { value: trap, configurable: true, writable: true });
  }
  const con = g["console"] as Record<string, unknown>;
  const savedConsole = new Map<string, unknown>();
  for (const m of CONSOLE_METHODS) {
    savedConsole.set(m, con[m]);
    con[m] = (...args: unknown[]) => void calls.push(`console.${m}(${JSON.stringify(args).slice(0, 80)})`);
  }
  return () => {
    for (const [name, desc] of saved) {
      if (desc) Object.defineProperty(globalThis, name, desc);
      else delete g[name];
    }
    for (const [m, fn] of savedConsole) con[m] = fn;
  };
}

describe("canary marker", () => {
  const calls: Calls = [];
  const responses: EngineResponse[] = [];
  const statusTexts: string[] = [];
  let restore = () => {};

  before(() => {
    restore = trapEverything(calls);
    let id = 1;
    responses.push(handleRequest({ id: id++, kind: "ping" }));
    for (const s of SAMPLES) {
      const res = handleRequest({ id: id++, kind: "scan", text: s.text });
      responses.push(res);
      if (res.kind === "scan") {
        statusTexts.push(JSON.stringify(statusView({ kind: "result", result: res.result, ruleCount: 19 })));
        statusTexts.push(JSON.stringify(findingViews(res.result.findings)));
        statusTexts.push(JSON.stringify(segments(s.text, res.result.findings, false)));
        for (const kind of ["redact", "defang", "clean"]) responses.push(handleRequest({ id: id++, kind, text: s.text }));
      }
    }
    // Malformed requests: error paths, each carrying the canary somewhere.
    responses.push(handleRequest({ id: id++, kind: "scan", text: 42, note: CANARY }));
    responses.push(handleRequest({ id: id++, kind: "redact", text: [CANARY] }));
    responses.push(handleRequest({ id: id++, kind: "explode", text: CANARY }));
    responses.push(handleRequest({ id: CANARY, kind: "scan", text: CANARY }));
    responses.push(handleRequest(CANARY));
    responses.push(handleRequest(null));
    restore();
  });

  after(() => restore());

  it("is planted in the log sample", () => {
    assert.ok(SAMPLES.some((s) => s.text.includes(CANARY)));
  });

  it("never appears in any response from the engine", () => {
    for (const r of responses) assert.ok(!JSON.stringify(r).includes(CANARY), `${r.kind} response leaks the canary`);
  });

  it("is removed by redaction, and the redacted text rescans with no sensitive findings", () => {
    // Redaction replaces secrets only. Command findings, which are not
    // sensitive, are expected to survive it (the fake-check sample).
    const redacted = responses.filter((r) => r.kind === "redact" || r.kind === "defang" || r.kind === "clean");
    assert.equal(redacted.length, SAMPLES.length * 3, "every safer copy redacts secrets first");
    for (const r of redacted) {
      if (r.kind !== "redact" && r.kind !== "defang" && r.kind !== "clean") continue;
      assert.ok(!r.text.includes(CANARY));
      assert.deepEqual(r.rescan.findings.filter((f) => f.sensitive), []);
    }
  });

  it("never appears in status text, finding views or masked highlights", () => {
    for (const t of statusTexts) assert.ok(!t.includes(CANARY));
  });

  it("errors carry a fixed code and nothing else", () => {
    const errors = responses.filter((r) => r.kind === "error");
    assert.ok(errors.length >= 6, `expected at least 6 error responses, got ${errors.length}`);
    for (const e of errors) {
      assert.deepEqual(Object.keys(e).sort(), ["code", "id", "kind"]);
      if (e.kind === "error") assert.match(e.code, /^E_[A-Z_]{2,30}$/);
    }
  });

  it("scanning and redacting make no log, storage or network call (zero-write)", () => {
    assert.deepEqual(calls, []);
  });
});

describe("playground source", () => {
  const files = sourceFiles("apps/web/playground/src");

  it("has the expected modules", () => {
    for (const name of ["main.ts", "view.ts", "engine-host.ts", "engine-client.ts", "worker.ts", "samples.ts"]) {
      assert.ok(files.some((f) => f.endsWith(name)), `${name} exists`);
    }
  });

  for (const file of files) {
    it(`${file} has no logging, storage, network or navigation`, () => {
      assert.deepEqual(checkSource(readText(file), file), []);
    });
  }

  it("the check itself catches each kind of leak", () => {
    const bad = [
      "console.log(text)",
      "localStorage.setItem('k', v)",
      "sessionStorage.x = 1",
      "indexedDB.open('x')",
      "document.cookie = v",
      "fetch('/x')",
      "new XMLHttpRequest()",
      "new WebSocket(u)",
      "navigator.sendBeacon(u, d)",
      "await import(u)",
      "location.href = u",
      "window.open(u)",
      "a.href = u",
      "el.innerHTML = html",
      "el.style.color = c",
      "new Function(code)",
    ];
    for (const line of bad) assert.notDeepEqual(checkSource(line, "bad.ts"), [], line);
  });
});
