import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validatePack, checkJsonText, loadPack, CoreError } from "../src/index.ts";
import { readCoreFile } from "./helpers.ts";

const raw = readCoreFile("rules/secrets.json");
const pack = JSON.parse(raw) as { rules: Record<string, unknown>[] } & Record<string, unknown>;

function mutate(change: (copy: { rules: Record<string, unknown>[] } & Record<string, unknown>) => void) {
  const copy = JSON.parse(raw) as typeof pack;
  change(copy);
  return validatePack(copy);
}

function firstRule(copy: typeof pack): Record<string, unknown> {
  const rule = copy.rules[0];
  assert.ok(rule);
  return rule;
}

describe("rule-pack validation", () => {
  it("accepts the secrets pack", () => {
    assert.deepEqual(validatePack(pack), []);
  });

  it("accepts the raw file as strict JSON with no duplicate keys", () => {
    assert.deepEqual(checkJsonText(raw), []);
  });

  it("accepts the commands pack, as strict JSON", () => {
    const commandsRaw = readCoreFile("rules/commands.json");
    assert.deepEqual(checkJsonText(commandsRaw), []);
    assert.deepEqual(validatePack(JSON.parse(commandsRaw)), []);
  });

  it("accepts the hidden-text pack, as strict JSON", () => {
    const hiddenRaw = readCoreFile("rules/hidden-text.json");
    assert.deepEqual(checkJsonText(hiddenRaw), []);
    assert.deepEqual(validatePack(JSON.parse(hiddenRaw)), []);
  });

  it("rejects a shell-pipeline rule naming a shell outside the fixed list", () => {
    const commands = JSON.parse(readCoreFile("rules/commands.json")) as { rules: { match: { name?: string; params?: Record<string, unknown> } }[] };
    const rule = commands.rules.find((r) => r.match.name === "shell-pipeline");
    assert.ok(rule && rule.match.params);
    rule.match.params["shells"] = ["bash", "python"];
    assert.ok(validatePack(commands).length > 0);
  });

  it("rejects duplicate keys", () => {
    assert.ok(checkJsonText('{"a": 1, "a": 2}').length > 0);
  });

  const cases: Record<string, (copy: typeof pack) => void> = {
    "an unknown top-level field": (c) => { c["extra"] = true; },
    "an unknown rule field": (c) => { firstRule(c)["script"] = "alert(1)"; },
    "a bad severity": (c) => { firstRule(c)["severity"] = "critical"; },
    "a missing explanation": (c) => { delete firstRule(c)["explanation"]; },
    "an explanation over 400 characters": (c) => { firstRule(c)["explanation"] = "x".repeat(401); },
    "an unknown matcher type": (c) => { firstRule(c)["match"] = { type: "javascript", code: "1" }; },
    "an unknown built-in": (c) => { firstRule(c)["match"] = { type: "builtin", name: "eval" }; },
    "an unknown built-in parameter": (c) => {
      const rule = c.rules.find((r) => (r["match"] as { name?: string }).name === "keyed-value");
      assert.ok(rule);
      (rule["match"] as { params: Record<string, unknown> }).params["callback"] = "x";
    },
    "a regex outside the subset": (c) => {
      const rule = c.rules.find((r) => (r["match"] as { type: string }).type === "regex");
      assert.ok(rule);
      (rule["match"] as { pattern: string }).pattern = "(a+)+";
    },
    "a regex flag other than i": (c) => {
      const rule = c.rules.find((r) => (r["match"] as { type: string }).type === "regex");
      assert.ok(rule);
      (rule["match"] as { flags: string }).flags = "s";
    },
    "an unknown validator": (c) => { firstRule(c)["validators"] = ["phone-home"]; },
    "an unknown remedy": (c) => { firstRule(c)["remedies"] = ["upload"]; },
    "a secret that is not marked sensitive": (c) => { firstRule(c)["sensitive"] = false; },
    "a duplicate rule ID": (c) => { c.rules.push({ ...firstRule(c) }); },
    "a rule ID whose prefix is not its category": (c) => { firstRule(c)["id"] = "command.private-key"; },
    "a rule ID with upper case": (c) => { firstRule(c)["id"] = "secret.Private-Key"; },
    "a boost naming a missing rule": (c) => {
      firstRule(c)["boost"] = [{ when: "nearby", rule: "secret.nope", within: 10, severity: "high" }];
    },
    "a recall target over 1": (c) => { firstRule(c)["targets"] = { recall: 1.5 }; },
  };

  for (const [name, change] of Object.entries(cases)) {
    it(`rejects ${name}`, () => {
      assert.ok(mutate(change).length > 0);
    });
  }

  it("refuses an invalid pack at load with a code only", () => {
    const copy = JSON.parse(raw) as typeof pack;
    firstRule(copy)["severity"] = "critical";
    assert.throws(
      () => loadPack(copy),
      (error: unknown) => error instanceof CoreError && error.code === "E_PACK_INVALID" && error.message === "E_PACK_INVALID",
    );
  });
});
