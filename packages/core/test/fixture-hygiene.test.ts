import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { secretFixtures } from "../fixtures/secrets.fixtures.ts";
import { commandFixtures } from "../fixtures/commands.fixtures.ts";
import { CORE_DIR, readCoreFile } from "./helpers.ts";

// Architecture section 10.2. Fixtures must be synthetic, and must not hold a
// complete secret-shaped string in the source (they are assembled at run time).

const FORBIDDEN_IN_SOURCE = [
  "ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_", "glpat-",
  "xoxb-", "xoxp-", "xoxa-", "sk_live_", "rk_live_", "sk_test_", "pk_live_", "pk_test_",
  "AIza", "sk-proj-", "sk-ant-", "npm_", "SG.", "PRIVATE KEY", "eyJ",
];
const AWS_DOC_EXAMPLES = ["AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"];

// Dangerous commands must be joined from parts in command fixtures, so no line
// of the source is a working command and a code search does not find one.
// Compared without case.
const FORBIDDEN_COMMAND_LITERALS = [
  "rm -", "mkfs", "wipefs", "of=/dev/", "> /dev/sd", "> /dev/nvme", "format c:", "format-volume", "clear-disk",
  "diskutil erase", "remove-item", "rd /s", "rmdir /s", "del /s", "set-mppreference", "windefend",
  "windows defender", "advfirewall", "netsh firewall", "set-netfirewallprofile", "ufw disable", "firewalld",
  "set-executionpolicy", "executionpolicy bypass", "executionpolicy unrestricted", "-ep bypass",
];
const COMMAND_HOST = /^(?:[a-z0-9-]{1,63}\.)*example\.invalid$/;

const RESERVED_HOST = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost)$|^127\.0\.0\.1$/;

function hostsIn(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.matchAll(/\b[a-z][a-z0-9+.-]{1,20}:\/\/([^\s/?#"'<>]{1,300})/gi)) {
    const authority = match[1] ?? "";
    const scheme = match[0].slice(0, match[0].indexOf(":")).toLowerCase();
    const hasUserinfo = authority.includes("@");
    if (!hasUserinfo && !["http", "https", "ws", "wss", "ftp"].includes(scheme)) continue;
    const host = authority.slice(authority.lastIndexOf("@") + 1).replace(/:\d+$/, "");
    if (host) hosts.push(host.toLowerCase());
  }
  for (const match of text.matchAll(/[A-Za-z0-9._%+-]{1,64}@([A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,})/g)) {
    hosts.push((match[1] ?? "").toLowerCase());
  }
  return hosts;
}

describe("fixture hygiene", () => {
  const files = readdirSync(join(CORE_DIR, "fixtures"), { recursive: true }).filter((f) => f.endsWith(".ts"));

  for (const file of files) {
    const source = readCoreFile(join("fixtures", file));

    it(`${file} starts with a SYNTHETIC header`, () => {
      assert.match(source.split("\n")[0] ?? "", /^\/\/ SYNTHETIC:/);
    });

    it(`${file} contains no whole secret-shaped literal`, () => {
      for (const word of FORBIDDEN_IN_SOURCE) {
        assert.ok(!source.includes(word), `${file} contains the literal ${word}`);
      }
      let stripped = source;
      for (const example of AWS_DOC_EXAMPLES) stripped = stripped.split(example).join("");
      assert.doesNotMatch(stripped, /(?:AKIA|ASIA)[A-Z0-9]{16}/);
    });
  }

  for (const fixture of secretFixtures) {
    it(`${fixture.id} uses only reserved hosts`, () => {
      for (const host of hostsIn(fixture.text)) {
        assert.match(host, RESERVED_HOST, `${fixture.id} uses ${host}`);
      }
    });
  }

  for (const fixture of commandFixtures) {
    it(`${fixture.id} uses only hosts under example.invalid`, () => {
      for (const host of hostsIn(fixture.text)) {
        assert.match(host, COMMAND_HOST, `${fixture.id} uses ${host}`);
      }
    });
  }

  it("commands.fixtures.ts holds no dangerous command whole", () => {
    const source = readCoreFile("fixtures/commands.fixtures.ts").toLowerCase();
    for (const literal of FORBIDDEN_COMMAND_LITERALS) {
      assert.ok(!source.includes(literal), `commands.fixtures.ts contains the literal ${literal}`);
    }
  });

  it("has unique fixture IDs", () => {
    const ids = [...secretFixtures, ...commandFixtures].map((f) => f.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("explains every known false positive", () => {
    for (const fixture of [...secretFixtures, ...commandFixtures].filter((f) => f.kind === "known-false-positive")) {
      assert.ok((fixture.why ?? "").length > 20, `${fixture.id} has no explanation`);
    }
  });
});
