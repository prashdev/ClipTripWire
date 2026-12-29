import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { STEADY } from "./helpers.ts";
import { applyRemedy, scan, CoreError, type RemedyKind } from "../src/index.ts";
import { secretFixtures } from "../fixtures/secrets.fixtures.ts";

describe("redact remedy", () => {
  for (const fixture of secretFixtures.filter((f) => f.kind === "positive")) {
    it(`removes every secret from ${fixture.id}`, () => {
      const result = scan({ text: fixture.text }, STEADY);
      const remedied = applyRemedy(fixture.text, result.findings, "redact", STEADY);

      for (const expected of fixture.expect) {
        assert.ok(!remedied.text.includes(expected.secret), `${expected.ruleId} survived redaction`);
      }
      assert.equal(remedied.changes.length, result.findings.length);
      assert.equal(remedied.rescan.status, "complete");
      assert.deepEqual(
        remedied.rescan.findings.map((f) => f.ruleId),
        [],
        "the redacted text must scan clean",
      );

      const again = applyRemedy(remedied.text, remedied.rescan.findings, "redact", STEADY);
      assert.equal(again.text, remedied.text, "redaction is idempotent");
    });
  }

  it("keeps the text around each secret", () => {
    const text = "DB_HOST=db.example.com\nDB_PASSWORD=correct-horse-battery-staple\nDB_PORT=5432";
    const result = scan({ text }, STEADY);
    const remedied = applyRemedy(text, result.findings, "redact", STEADY);
    assert.equal(
      remedied.text,
      "DB_HOST=db.example.com\nDB_PASSWORD=[redacted: password-assignment]\nDB_PORT=5432",
    );
  });

  it("refuses a remedy it does not know, with a code only", () => {
    assert.throws(
      () => applyRemedy("x", [], "upload" as unknown as RemedyKind),
      (error: unknown) => error instanceof CoreError && error.code === "E_REMEDY_UNSUPPORTED" && error.message === "E_REMEDY_UNSUPPORTED",
    );
  });

  it("refuses findings that do not fit the text", () => {
    const text = "DB_PASSWORD=correct-horse-battery-staple";
    const findings = scan({ text }, STEADY).findings;
    assert.throws(
      () => applyRemedy("short", findings, "redact"),
      (error: unknown) => error instanceof CoreError && error.code === "E_INPUT",
    );
  });
});
