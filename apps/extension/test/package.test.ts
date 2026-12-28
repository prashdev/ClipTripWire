// Tests for the release package: tools/build/package-extension.ts and zip.ts.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildExtension, checkManifest } from "../../../tools/build/extension.ts";
import { packageExtension, releaseName, type ExtensionPackage } from "../../../tools/build/package-extension.ts";
import { unzip, zip } from "../../../tools/build/zip.ts";

let dir = "";
let first: ExtensionPackage;
let second: ExtensionPackage;

before(() => {
  dir = mkdtempSync(join(tmpdir(), "ctw-pkg-"));
  first = packageExtension(join(dir, "a"));
  second = packageExtension(join(dir, "b"));
});

after(() => rmSync(dir, { recursive: true, force: true }));

describe("extension release package", () => {
  it("is named for the manifest's version", () => {
    assert.equal(first.zipName, `cliptripwire-extension-${first.release}.zip`);
    assert.equal(first.release, releaseName(first.version));
    assert.equal(releaseName("0.1.0.2"), "0.1.0-beta.2");
    for (const bad of ["0.1.0", "0.1.0.0", "0.1.0-beta.2"]) assert.throws(() => releaseName(bad));
  });

  it("is reproducible: two builds give the same bytes", () => {
    assert.deepEqual(readFileSync(second.zipPath), readFileSync(first.zipPath));
    assert.equal(second.sha256, first.sha256);
  });

  it("holds exactly the files of a normal build, unchanged", () => {
    const plain = join(dir, "plain");
    const files = buildExtension(plain, false).sort();
    const entries = unzip(readFileSync(first.zipPath));
    assert.deepEqual(entries.map((e) => e.name), files);
    for (const e of entries) assert.deepEqual(e.data, readFileSync(join(plain, e.name)), e.name);
  });

  it("is the release build, not the test build", () => {
    const entries = unzip(readFileSync(first.zipPath));
    const manifest = JSON.parse(new TextDecoder().decode(entries.find((e) => e.name === "manifest.json")?.data)) as Record<string, unknown>;
    assert.deepEqual(checkManifest(manifest, false), []);
    assert.equal(manifest["host_permissions"], undefined);
    assert.doesNotMatch(String(manifest["name"]), /test/i);
    const content = new TextDecoder().decode(entries.find((e) => e.name === "content.js")?.data);
    assert.match(content, /const TEST_HOOKS = false;/);
  });

  it("writes a checksum file sha256sum can read", () => {
    const line = readFileSync(`${first.zipPath}.sha256`, "utf8");
    const hash = createHash("sha256").update(readFileSync(first.zipPath)).digest("hex");
    assert.equal(line, `${hash}  ${first.zipName}\n`);
    assert.equal(first.sha256, hash);
  });
});

describe("zip writer", () => {
  it("round-trips, sorts entries and stores what does not compress", () => {
    const random = new Uint8Array(64).map((_, i) => (i * 97 + 13) % 256);
    const bytes = zip([
      { name: "b/two.txt", data: new TextEncoder().encode("two ".repeat(50)) },
      { name: "a.bin", data: random },
    ]);
    const out = unzip(bytes);
    assert.deepEqual(out.map((e) => e.name), ["a.bin", "b/two.txt"]);
    assert.deepEqual(out[0]?.data, random);
    assert.equal(new TextDecoder().decode(out[1]?.data), "two ".repeat(50));
  });

  it("refuses names that could escape the folder", () => {
    for (const name of ["../x", "a/../b", "./x", "/abs", "a\\b", "a//b", ""]) {
      assert.throws(() => zip([{ name, data: new Uint8Array(1) }]), undefined, name);
    }
  });
});
