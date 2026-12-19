// SYNTHETIC: tests over the playground's made-up sample clips.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { scan } from "../../../../packages/core/src/index.ts";
import { CANARY, SAMPLES } from "../src/samples.ts";
import { readText } from "./helpers.ts";

function sample(id: string) {
  const found = SAMPLES.find((s) => s.id === id);
  assert.ok(found, `sample ${id} exists`);
  return found;
}

describe("playground samples", () => {
  it("are the five the playground promises", () => {
    assert.deepEqual(
      SAMPLES.map((s) => s.id),
      ["secret-in-log", "clean-text", "near-miss", "fake-check", "everyday-commands"],
    );
  });

  it("each has a button on the page", () => {
    const html = readText("apps/web/playground/index.html");
    for (const s of SAMPLES) assert.ok(html.includes(`data-sample="${s.id}"`), `no button for ${s.id}`);
  });

  it("fake check page trips the hidden window, the download-and-run and the disguise", () => {
    const { text } = sample("fake-check");
    const result = scan({ text }, { budgetMs: 60_000 });
    assert.equal(result.status, "complete");
    assert.deepEqual(
      result.findings.map((f) => f.ruleId),
      ["command.hidden-window", "command.powershell-download-run", "command.run-box-disguise"],
    );
    assert.ok(result.findings.every((f) => f.severity === "high"));
  });

  it("everyday commands trip nothing", () => {
    const result = scan({ text: sample("everyday-commands").text }, { budgetMs: 60_000 });
    assert.equal(result.status, "complete");
    assert.deepEqual(result.findings, []);
  });

  it("start with the SYNTHETIC header", () => {
    assert.match(readText("apps/web/playground/src/samples.ts"), /^\/\/ SYNTHETIC:/);
  });

  it("use reserved hosts only", () => {
    for (const s of SAMPLES) {
      for (const m of s.text.matchAll(/[a-z][a-z0-9+.-]{0,20}:\/\/(?:[^@\s/]{1,256}@)?([^/:\s]{1,253})/gi)) {
        const host = (m[1] ?? "").toLowerCase();
        assert.ok(
          host === "localhost" || /(^|\.)example\.(com|org|net)$/.test(host) || /\.(test|invalid|example)$/.test(host),
          `${s.id}: ${host} is not a reserved host`,
        );
      }
    }
  });

  it("secret in a log trips the key pair and the URL password", () => {
    const { text } = sample("secret-in-log");
    const result = scan({ text });
    assert.equal(result.status, "complete");
    assert.deepEqual(
      result.findings.map((f) => f.ruleId),
      ["secret.aws-access-key-id", "secret.aws-secret-access-key", "secret.url-password"],
    );
    const keyId = result.findings[0];
    assert.equal(keyId?.severity, "high", "the key ID is boosted by its secret on the next line");
  });

  it("plants the canary inside a secret, exactly once", () => {
    const { text } = sample("secret-in-log");
    assert.equal(text.split(CANARY).length, 2);
    const result = scan({ text });
    const urlPassword = result.findings.find((f) => f.ruleId === "secret.url-password");
    const span = urlPassword?.spans[0];
    assert.ok(span);
    assert.equal(text.slice(span.start, span.end), CANARY);
  });

  for (const id of ["clean-text", "near-miss"]) {
    it(`${id} is fully checked with no findings`, () => {
      const result = scan({ text: sample(id).text });
      assert.equal(result.status, "complete");
      assert.deepEqual(result.findings, []);
    });
  }
});
