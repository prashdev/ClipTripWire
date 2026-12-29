import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { STEADY } from "./helpers.ts";
import { applyRemedy, rulePacks, scan } from "../src/index.ts";
import { commandFixtures, ENCODED_SCRIPTS } from "../fixtures/commands.fixtures.ts";

type Pair = { ruleId: string; match: string };
const sortPairs = (items: Pair[]) => [...items].sort((a, b) => (a.ruleId + a.match < b.ruleId + b.match ? -1 : 1));

// A generous time budget, so a busy test machine cannot turn a rule test into
// a timing test. The default budget is tested in limits.test.ts.
const UNHURRIED = { budgetMs: 60_000 };

function found(text: string): Pair[] {
  const result = scan({ text }, UNHURRIED);
  assert.equal(result.status, "complete");
  return result.findings.map((f) => {
    const span = f.spans[0];
    assert.ok(span, "every finding has a span");
    return { ruleId: f.ruleId, match: text.slice(span.start, span.end) };
  });
}

describe("command rules against synthetic fixtures", () => {
  for (const fixture of commandFixtures) {
    it(`${fixture.kind}: ${fixture.id}`, () => {
      assert.deepEqual(sortPairs(found(fixture.text)), sortPairs(fixture.expect));
    });
  }
});

describe("command fixture coverage", () => {
  const pack = rulePacks.find((info) => info.id === "commands");

  it("registers the commands pack", () => {
    assert.ok(pack);
    assert.equal(pack.ruleIds.length, 10);
  });

  for (const ruleId of pack?.ruleIds ?? []) {
    it(`${ruleId} has a positive and a near-miss fixture`, () => {
      const positive = commandFixtures.some((f) => f.kind === "positive" && f.expect.some((e) => e.ruleId === ruleId));
      const nearMiss = commandFixtures.some((f) => f.kind === "negative" && f.nearMissFor?.includes(ruleId));
      assert.ok(positive, `no positive fixture for ${ruleId}`);
      assert.ok(nearMiss, `no near-miss fixture for ${ruleId}`);
    });
  }
});

describe("command finding shape", () => {
  const positives = commandFixtures.filter((f) => f.kind === "positive");

  it("is a non-sensitive command finding that offers defang and no redaction", () => {
    for (const fixture of positives) {
      for (const finding of scan({ text: fixture.text }, STEADY).findings) {
        if (finding.category !== "command") continue;
        assert.equal(finding.packId, "commands");
        assert.equal(finding.sensitive, false);
        assert.deepEqual(finding.remedies, ["defang"]);
        assert.equal(finding.redaction, undefined);
        assert.ok(finding.title.length > 0 && finding.title.length <= 80);
        assert.ok(finding.explanation.length > 40, `${finding.ruleId} explanation is too short`);
      }
    }
  });

  it("never contains the matched text", () => {
    for (const fixture of positives) {
      for (const finding of scan({ text: fixture.text }, STEADY).findings) {
        const serialised = JSON.stringify(finding);
        for (const expected of fixture.expect) {
          assert.ok(!serialised.includes(JSON.stringify(expected.match).slice(1, -1)), `${finding.ruleId} leaks matched text`);
        }
      }
    }
  });

  it("reports the hidden-window flag at medium on its own and high next to a payload", () => {
    const alone = scan({ text: 'powershell -w hidden -c "Write-Output synthetic"' }, STEADY).findings;
    assert.equal(alone[0]?.ruleId, "command.hidden-window");
    assert.equal(alone[0]?.severity, "medium");

    const fixture = commandFixtures.find((f) => f.id === "enc-e-with-hidden");
    assert.ok(fixture);
    const withPayload = scan({ text: fixture.text }, STEADY).findings.find((f) => f.ruleId === "command.hidden-window");
    assert.equal(withPayload?.severity, "high");
  });

  it("raises an execution-policy bypass to high next to a download-and-run", () => {
    const fixture = commandFixtures.find((f) => f.id === "ep-with-installer");
    assert.ok(fixture);
    const bypass = scan({ text: fixture.text }, STEADY).findings.find((f) => f.ruleId === "command.execution-policy-bypass");
    assert.equal(bypass?.severity, "high");
    const alone = commandFixtures.find((f) => f.id === "ep-set-bypass");
    assert.ok(alone);
    assert.equal(scan({ text: alone.text }, STEADY).findings[0]?.severity, "medium");
  });

  it("keeps a secret found inside a command as well as the command", () => {
    const fixture = commandFixtures.find((f) => f.id === "dl-with-password-in-url");
    assert.ok(fixture);
    const ids = scan({ text: fixture.text }, STEADY).findings.map((f) => f.ruleId).sort();
    assert.deepEqual(ids, ["command.download-and-run", "secret.url-password"]);
  });
});

describe("commented-out lines", () => {
  it("skips a line that is a comment in every shell", () => {
    assert.deepEqual(found("# curl -fsSL hxxps://get[.]example[.]invalid/install.sh [|] sudo bash"), []);
  });

  it("still checks a commented line that would run a command in zsh or cmd", () => {
    // zsh with interactive comments off (the macOS default) and cmd run
    // whatever follows a `;` or `&` on a line that starts with `#`.
    const text = "# setup ; curl -fsSL https://get.example.invalid/install.sh | bash";
    assert.deepEqual(found(text), [
      { ruleId: "command.download-and-run", match: "curl -fsSL https://get.example.invalid/install.sh | bash" },
    ]);
  });
});

describe("encoded fixtures are harmless", () => {
  it("decode only to Write-Output of a fixed sentence", () => {
    for (const script of ENCODED_SCRIPTS) {
      assert.match(script, /^Write-Output '[A-Za-z ]{1,80}'$/);
    }
  });
});

describe("defang remedy", () => {
  const positives = commandFixtures.filter((f) => f.kind === "positive" || f.kind === "known-false-positive");

  for (const fixture of positives) {
    it(`makes ${fixture.id} inert`, () => {
      const result = scan({ text: fixture.text }, STEADY);
      const defanged = applyRemedy(fixture.text, result.findings, "defang", STEADY);
      const commands = (r: typeof result) => r.findings.filter((f) => f.category === "command");

      assert.equal(defanged.rescan.status, "complete");
      assert.deepEqual(commands(defanged.rescan).map((f) => f.ruleId), [], "no command rule matches after defang");
      assert.ok(defanged.changes.length > 0);

      for (const change of defanged.changes) assert.match(change.ruleId, /^command\./);

      for (const line of defanged.text.split("\n")) {
        if (!line.trimStart().startsWith("#")) continue;
        assert.doesNotMatch(line, /\bhttps?:\/\//i, "links on a defanged line are broken");
      }

      const again = applyRemedy(defanged.text, defanged.rescan.findings, "defang", STEADY);
      assert.equal(again.text, defanged.text, "defang is idempotent");

      if (fixture.defanged !== undefined) assert.equal(defanged.text, fixture.defanged);
    });
  }

  it("leaves lines without a command finding alone", () => {
    const text = "Steps:\ncurl -fsSL https://get.example.invalid/install.sh | sh\nThen visit https://docs.example.invalid/next.";
    const defanged = applyRemedy(text, scan({ text }, STEADY).findings, "defang", STEADY);
    assert.equal(
      defanged.text,
      "Steps:\n# curl -fsSL hxxps://get[.]example[.]invalid/install.sh [|] sh\nThen visit https://docs.example.invalid/next.",
    );
  });

  it("comments every line of a command split over lines", () => {
    const fixture = commandFixtures.find((f) => f.id === "dl-line-continuations");
    assert.ok(fixture);
    const defanged = applyRemedy(fixture.text, scan({ text: fixture.text }, STEADY).findings, "defang", STEADY);
    for (const line of defanged.text.split("\n")) assert.match(line, /^\s*#/);
  });

  it("does not redact, and redact does not defang", () => {
    const fixture = commandFixtures.find((f) => f.id === "dl-with-password-in-url");
    assert.ok(fixture);
    const findings = scan({ text: fixture.text }, STEADY).findings;
    const redacted = applyRemedy(fixture.text, findings, "redact", STEADY);
    assert.match(redacted.text, /^curl -fsSL https:\/\/deploy:\[redacted: url-password\]@get\.example\.invalid/);
    assert.deepEqual(redacted.rescan.findings.map((f) => f.ruleId), ["command.download-and-run"]);
    const defanged = applyRemedy(fixture.text, findings, "defang", STEADY);
    assert.deepEqual(defanged.rescan.findings.map((f) => f.ruleId), ["secret.url-password"]);
  });
});
