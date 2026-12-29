import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { STEADY } from "./helpers.ts";
import { scan, DEFAULT_LIMITS } from "../src/index.ts";

const SECRET_LINE = "\nDB_PASSWORD=correct-horse-battery-staple\n";

describe("size limits", () => {
  it("skips clips over the hard limit and never calls them clean", () => {
    const text = "a".repeat(DEFAULT_LIMITS.hardLimitChars + 1);
    const result = scan({ text }, STEADY);
    assert.equal(result.status, "skipped");
    assert.equal(result.coverage.charsScanned, 0);
    assert.equal(result.coverage.rulesRun.length, 0);
    assert.ok(result.coverage.rulesSkipped.every((s) => s.reason === "size"));
  });

  it("scans only the first maxChars and reports partial", () => {
    const padding = "a ".repeat(100);
    const text = padding + SECRET_LINE;
    const result = scan({ text }, { ...STEADY, maxChars: 50 });
    assert.equal(result.status, "partial");
    assert.equal(result.coverage.charsScanned, 50);
    assert.equal(result.coverage.charsTotal, text.length);
    assert.equal(result.findings.length, 0, "the secret past the limit is not seen");
  });

  it("does not split a surrogate pair at the limit", () => {
    const text = "a".repeat(9) + "😀" + "b";
    const result = scan({ text }, { ...STEADY, maxChars: 10 });
    assert.equal(result.coverage.charsScanned, 9);
  });

  it("stops at the time budget and reports which rules did not run", () => {
    let now = 0;
    const clock = () => (now += 30);
    const result = scan({ text: SECRET_LINE }, { budgetMs: 50, clock });
    assert.equal(result.status, "partial");
    assert.ok(result.coverage.rulesSkipped.length > 0);
    assert.ok(result.coverage.rulesSkipped.every((s) => s.reason === "budget"));
  });

  it("can disable a rule without making the scan partial", () => {
    const result = scan({ text: SECRET_LINE }, { ...STEADY, disabledRules: ["secret.password-assignment"] });
    assert.equal(result.status, "complete");
    assert.equal(result.findings.length, 0);
    assert.ok(result.coverage.rulesSkipped.some((s) => s.ruleId === "secret.password-assignment" && s.reason === "disabled"));
  });
});

describe("worst-case inputs at the full-scan limit", () => {
  // Generous ceiling for a slow CI machine. The target in the architecture
  // document is far lower; this test exists to catch quadratic or worse
  // behaviour, which would take many seconds at this size.
  const CEILING_MS = 2000;
  const size = DEFAULT_LIMITS.maxChars;
  const fill = (unit: string) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);

  const adversarial: Record<string, string> = {
    "letters": fill("a"),
    "upper and digits": fill("A1"),
    "base64 run": fill("aB3+/"),
    "equals signs": fill("="),
    "key and equals": fill("token="),
    "colons": fill(":"),
    "open quotes": fill('password: "'),
    "scheme separators": fill("://"),
    "userinfo without host": fill("a://b:c"),
    // Header only, no key body. Split so secret scanners do not flag the source line.
    "pem headers": fill("-----BEGIN RSA " + "PRIVATE KEY-----\n"),
    "jwt starts": fill("eyJ"),
    "jwt-like segments": fill("eyJabcdefghijk."),
    "token prefixes": fill("ghp_sk-proj-xoxb-AKIA"),
    "newlines": fill("\n"),
    "curl pipes": fill("curl x | "),
    "unclosed process substitution": fill("bash <(curl "),
    "bash -c substitutions": fill('bash -c "$(curl '),
    "iex and open brackets": fill("iex ("),
    "download tokens": fill("iwr irm "),
    "powershell flags": fill("powershell -e "),
    "base64 after a flag": "powershell -enc " + fill("QUFB"),
    "launcher and hashes": "powershell x" + fill(" #"),
    "padding": "cmd /c x" + fill(" "),
    "recursive deletes": fill("rm -rf x "),
    "open quotes in commands": fill("rm -rf \"/"),
    "line continuations": fill("curl \\\n"),
    "commented lines": fill("# a ; b\n"),
    "hidden-window prefixes": fill("powershell -w "),
    "Set-MpPreference": fill("Set-MpPreference -Disable"),
    "zero-width spaces": fill("\u200B"),
    "alternating joiners": fill("a\u200Db"),
    "emoji joiner chains": fill("\u{1F468}\u200D"),
    "tag characters": fill("\u{E0041}"),
    "flag starts": fill("\u{1F3F4}\u{E0067}"),
    "variation selectors": fill("\u{E0100}"),
    "bidi overrides": fill("\u202E"),
    "bidi isolates and right-to-left letters": fill("\u2067\u05D0"),
    "instruction phrases": fill("ignore previous instructions "),
  };

  for (const [name, text] of Object.entries(adversarial)) {
    it(`finishes quickly on ${name}`, () => {
      const started = Date.now();
      const result = scan({ text });
      const took = Date.now() - started;
      assert.ok(took < CEILING_MS, `${name} took ${took} ms`);
      assert.notEqual(result.status, "skipped");
    });
  }
});
