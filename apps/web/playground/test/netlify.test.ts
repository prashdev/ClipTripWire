// Checks the Netlify configuration and the site build it publishes.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkCsp } from "../../../../tools/checks/playground.ts";
import { buildSite } from "../../../../tools/build/site.ts";
import { ROOT, readText } from "./helpers.ts";

const toml = readText("netlify.toml");
const value = (key: string) => new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, "m").exec(toml)?.[1];

describe("netlify.toml", () => {
  it("builds the site the same way the Pages workflow does, tests first", () => {
    const command = value("command") ?? "";
    assert.match(command, /--frozen-lockfile/);
    assert.ok(command.indexOf("typecheck") < command.indexOf("build:site"));
    assert.ok(command.indexOf("pnpm test") < command.indexOf("build:site"));
    assert.equal(value("publish"), "dist/site");
    assert.equal(value("NODE_VERSION"), "24");
  });

  it("sends a Content-Security-Policy header at least as strict as the pages' own", () => {
    const policy = value("Content-Security-Policy") ?? "";
    assert.deepEqual(checkCsp(`<html><head><meta http-equiv="Content-Security-Policy" content="${policy}"></head></html>`), []);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.match(policy, /connect-src 'none'/);
  });

  it("never serves the playground itself, because Netlify adds a script to its pages", () => {
    const rules = toml.split("[[redirects]]").slice(1).map((r) => r.split(/^\[/m)[0] ?? "");
    assert.equal(rules.length, 1);
    const rule = rules[0] ?? "";
    assert.match(rule, /^\s*from = "\/play\/\*"$/m);
    assert.match(rule, /^\s*to = "https:\/\/prashdev\.github\.io\/ClipTripWire\/play\/"$/m);
    assert.match(rule, /^\s*status = 302$/m);
    assert.match(rule, /^\s*force = true$/m, "without force, Netlify serves the built files instead");
  });
});

describe("site build", () => {
  let dir = "";
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "ctw-site-"));
    buildSite(join(dir, "site"));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it("puts the landing page at the root and the playground at /play/", () => {
    const site = join(dir, "site");
    for (const f of ["index.html", "site.css", "site.js", "motion.css", "motion.js", "og.png", "play/index.html", "play/play.css"]) {
      assert.ok(existsSync(join(site, f)), f);
    }
    assert.equal(readFileSync(join(site, "index.html"), "utf8"), readText("ClipTripWire/index.html"));
    assert.match(readFileSync(join(site, "play/index.html"), "utf8"), /<script src="\.\.\/motion\.js" defer><\/script>/);
  });
});
