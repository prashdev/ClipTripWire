// SYNTHETIC: tests for the extension spike's build, over made-up fixtures.
// The browser behaviour itself is tested by apps/extension/harness/run.ts.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runInNewContext } from "node:vm";
import { scan } from "../../../packages/core/src/index.ts";
import { secretFixtures } from "../../../packages/core/fixtures/secrets.fixtures.ts";
import { commandFixtures } from "../../../packages/core/fixtures/commands.fixtures.ts";
import { hiddenTextFixtures } from "../../../packages/core/fixtures/hidden-text.fixtures.ts";
import { buildExtension, checkCode, checkManifest } from "../../../tools/build/extension.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const STEADY = { clock: () => 0 };

type Listener = (event: unknown) => void;
interface Sandbox {
  window: { addEventListener(type: string, fn: Listener, capture: boolean): void };
  globalThis?: unknown;
  __cliptripwireTest?: { scan: typeof scan; scans: number[] };
  [key: string]: unknown;
}

let dir = "";
let sandbox: Sandbox;
const listeners: { type: string; fn: Listener; capture: boolean }[] = [];

before(() => {
  dir = mkdtempSync(join(tmpdir(), "ctw-ext-"));
  buildExtension(dir, true);
  sandbox = {
    window: { addEventListener: (type, fn, capture) => void listeners.push({ type, fn, capture }) },
    performance: { now: () => 0 },
  };
  sandbox.globalThis = sandbox;
  runInNewContext(readFileSync(join(dir, "content.js"), "utf8"), sandbox);
});

after(() => rmSync(dir, { recursive: true, force: true }));

describe("bundled content script", () => {
  it("adds one capture-phase paste listener on window", () => {
    assert.deepEqual(listeners.map((l) => [l.type, l.capture]), [["paste", true]]);
  });

  it("runs the same engine as packages/core on every fixture", () => {
    const bundled = sandbox.__cliptripwireTest?.scan;
    assert.ok(bundled, "the test build exposes the bundled scan");
    for (const f of [...secretFixtures, ...commandFixtures, ...hiddenTextFixtures]) {
      // Array.from copies into this realm: arrays made inside the sandbox have their own prototype.
      const ids = (r: ReturnType<typeof scan>) => Array.from(r.findings, (x) => `${x.ruleId}@${x.spans[0]?.start}-${x.spans[0]?.end}`);
      assert.deepEqual(ids(bundled({ text: f.text }, STEADY)), ids(scan({ text: f.text }, STEADY)), f.id);
    }
  });

  it("leaves a clean paste untouched: no preventDefault, no stopping", () => {
    const listener = listeners[0];
    assert.ok(listener);
    const calls: string[] = [];
    listener.fn({
      isTrusted: true,
      clipboardData: { types: ["text/plain"], getData: (type: string) => (type === "text/plain" ? "Thursday's deploy went fine." : "") },
      preventDefault: () => calls.push("preventDefault"),
      stopImmediatePropagation: () => calls.push("stop"),
      composedPath: () => [],
    });
    assert.deepEqual(calls, []);
  });

  it("ignores paste events a page makes up", () => {
    const calls: string[] = [];
    listeners[0]?.fn({
      isTrusted: false,
      clipboardData: { types: ["text/plain"], getData: () => "AKIAIOSFODNN7EXAMPLE" },
      preventDefault: () => calls.push("preventDefault"),
      stopImmediatePropagation: () => calls.push("stop"),
      composedPath: () => [],
    });
    assert.deepEqual(calls, []);
  });
});

describe("spike build checks", () => {
  const manifest = () => JSON.parse(readFileSync(join(ROOT, "apps", "extension", "manifest.json"), "utf8")) as Record<string, unknown>;

  it("accepts the source manifest: storage, activeTab, scripting and optional hosts only", () => {
    assert.deepEqual(checkManifest(manifest(), false), []);
  });

  const cases: Record<string, (m: Record<string, unknown>) => void> = {
    clipboardRead: (m) => { m["permissions"] = ["storage", "activeTab", "scripting", "clipboardRead"]; },
    "install-time host access": (m) => { m["host_permissions"] = ["<all_urls>"]; },
    "static content scripts": (m) => { m["content_scripts"] = [{ matches: ["<all_urls>"], js: ["content.js"] }]; },
    "a different background worker": (m) => { m["background"] = { service_worker: "sw.js" }; },
    "a background page": (m) => { m["background"] = { service_worker: "background.js", type: "module", persistent: true }; },
    "web-accessible files": (m) => { m["web_accessible_resources"] = []; },
    tabs: (m) => { m["permissions"] = ["storage", "activeTab", "scripting", "tabs"]; },
  };
  for (const [name, change] of Object.entries(cases)) {
    it(`rejects ${name}`, () => {
      const m = manifest();
      change(m);
      assert.ok(checkManifest(m, false).length > 0);
    });
  }

  it("rejects network, messaging, clipboard reads, sync storage and logging in shipped code", () => {
    for (const bad of ["fetch(u)", "chrome.runtime.sendMessage(x)", "navigator.clipboard.readText()", "chrome.storage.sync.set(x)", "console.log(x)", "eval(x)"]) {
      assert.ok(checkCode(bad, "x.js").length > 0, bad);
    }
    assert.deepEqual(checkCode(readFileSync(join(dir, "content.js"), "utf8"), "content.js"), []);
  });
});
