import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkRegexSubset } from "../src/index.ts";

describe("regex allowlist", () => {
  const allowed = [
    "\\b(?:AKIA|ASIA)[A-Z0-9]{16}\\b",
    "\\bSG\\.[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}",
    "^[a-f0-9]{32}$",
    "(?:ab|cd)?x{1,256}",
    "(?:abc){0,16}",
    "[^\\s\\d]{2}",
    "\\p{Script=Cyrillic}{1,8}",
    "(?:a(?:b(?:c|d)))",
    "x\\n\\t\\/",
  ];

  for (const pattern of allowed) {
    it(`accepts ${pattern}`, () => {
      assert.deepEqual(checkRegexSubset(pattern), []);
    });
  }

  const rejected: Record<string, string> = {
    "unbounded star": "a*",
    "unbounded plus": "a+",
    "open-ended range": "a{2,}",
    "range over 256": "a{1,257}",
    "reversed range": "a{5,2}",
    "lazy quantifier": "a{1,5}?",
    "capturing group": "(ab)",
    "named group": "(?<name>ab)",
    "backreference": "(?:a)\\1",
    "lookahead": "a(?=b)",
    "negative lookahead": "a(?!b)",
    "lookbehind": "(?<=a)b",
    "dot": "a.b",
    "quantified group containing a quantifier": "(?:a{1,3}){1,3}",
    "quantified group over 16": "(?:ab){0,17}",
    "group nesting over 3": "(?:a(?:b(?:c(?:d))))",
    "quantifier on an anchor": "\\b{2}",
    "nothing to repeat": "?a",
    "unescaped brace": "a{",
    "unterminated class": "[abc",
    "nested class": "[a[b]]",
    "hex escape": "\\x41",
    "unicode escape": "\\u0041",
    "other property": "\\p{Emoji}",
    "stray paren": "a)",
    "trailing backslash": "a\\",
  };

  for (const [name, pattern] of Object.entries(rejected)) {
    it(`rejects ${name}: ${pattern}`, () => {
      assert.ok(checkRegexSubset(pattern).length > 0, `${pattern} was accepted`);
    });
  }

  it("rejects more than 64 branches in one group", () => {
    const pattern = Array.from({ length: 65 }, (_, i) => `a${i}`).join("|");
    assert.ok(checkRegexSubset(pattern).length > 0);
  });

  it("rejects patterns over 512 characters", () => {
    assert.ok(checkRegexSubset("a".repeat(513)).length > 0);
  });
});
