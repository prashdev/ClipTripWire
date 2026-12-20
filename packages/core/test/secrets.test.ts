import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { scan, rulePacks } from "../src/index.ts";
import { secretFixtures } from "../fixtures/secrets.fixtures.ts";
import { sortExpected, STEADY } from "./helpers.ts";

describe("secrets detector against synthetic fixtures", () => {
  for (const fixture of secretFixtures) {
    it(`${fixture.kind}: ${fixture.id}`, () => {
      const result = scan({ text: fixture.text }, STEADY);
      assert.equal(result.status, "complete");
      const got = result.findings.map((f) => {
        const span = f.spans[0];
        assert.ok(span, "every finding has a span");
        return { ruleId: f.ruleId, secret: fixture.text.slice(span.start, span.end) };
      });
      assert.deepEqual(sortExpected(got), sortExpected(fixture.expect));
    });
  }
});

describe("finding shape", () => {
  const fixture = secretFixtures.find((f) => f.id === "aws-terminal-pair");
  assert.ok(fixture);
  const result = scan({ text: fixture.text }, STEADY);
  const secretFinding = result.findings.find((f) => f.ruleId === "secret.aws-secret-access-key");
  const keyIdFinding = result.findings.find((f) => f.ruleId === "secret.aws-access-key-id");

  it("returns type, severity, location, explanation and a redacted replacement", () => {
    assert.ok(secretFinding);
    assert.equal(secretFinding.category, "secret");
    assert.equal(secretFinding.severity, "high");
    assert.equal(secretFinding.confidence, "high");
    assert.ok(secretFinding.title.length > 0);
    assert.ok(secretFinding.explanation.length > 20);
    assert.equal(secretFinding.sensitive, true);
    assert.deepEqual(secretFinding.remedies, ["redact"]);

    const span = secretFinding.spans[0];
    assert.ok(span);
    assert.equal(span.role, "match");
    assert.equal(span.line, 4);
    assert.equal(span.column, "$ export AWS_SECRET_ACCESS_KEY=".length + 1);

    assert.ok(secretFinding.redaction);
    assert.equal(secretFinding.redaction.start, span.start);
    assert.equal(secretFinding.redaction.end, span.end);
    assert.equal(secretFinding.redaction.replacement, "[redacted: aws-secret-access-key]");
  });

  it("never contains the matched text", () => {
    for (const finding of result.findings) {
      const serialised = JSON.stringify(finding);
      for (const expected of fixture.expect) {
        assert.ok(!serialised.includes(expected.secret), `${finding.ruleId} leaks matched text`);
      }
    }
  });

  it("raises the key ID to high severity when its secret is nearby", () => {
    assert.ok(keyIdFinding);
    assert.equal(keyIdFinding.severity, "high");
    const alone = scan({ text: "For example, AKIAIOSFODNN7EXAMPLE is the format." }, STEADY);
    assert.equal(alone.findings[0]?.severity, "medium");
  });

  it("reports coverage", () => {
    assert.equal(result.coverage.charsScanned, fixture.text.length);
    assert.equal(result.coverage.charsTotal, fixture.text.length);
    assert.ok(result.coverage.rulesRun.includes("secret.private-key"));
    assert.deepEqual(result.coverage.rulesSkipped, []);
  });
});

describe("fixture coverage", () => {
  const pack = rulePacks.find((info) => info.id === "secrets");
  assert.ok(pack);

  for (const ruleId of pack.ruleIds) {
    it(`${ruleId} has a positive and a near-miss fixture`, () => {
      const positive = secretFixtures.some(
        (f) => f.kind === "positive" && f.expect.some((e) => e.ruleId === ruleId),
      );
      const nearMiss = secretFixtures.some((f) => f.kind === "negative" && f.nearMissFor?.includes(ruleId));
      assert.ok(positive, `no positive fixture for ${ruleId}`);
      assert.ok(nearMiss, `no near-miss fixture for ${ruleId}`);
    });
  }
});
