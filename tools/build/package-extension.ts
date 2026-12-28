// Packages the browser extension for a GitHub release.
//
//   node tools/build/package-extension.ts [outDir]     default: dist/release
//
// Writes cliptripwire-extension-<release>.zip, holding exactly the files of a
// normal (not test) build, and cliptripwire-extension-<release>.zip.sha256 in
// the format `sha256sum -c` and `shasum -a 256 -c` read. The release name comes
// from apps/extension/manifest.json. Chrome allows only digits and dots in a
// version, so beta 2 of 0.1.0 is 0.1.0.2 there and 0.1.0-beta.2 everywhere else.
//
// The zip is reproducible: the same commit gives the same bytes, so anyone
// can rebuild it and compare checksums. Compression uses Node's built-in
// zlib, so compare using the same Node.js major version.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { buildExtension } from "./extension.ts";
import { zip } from "./zip.ts";

const ROOT = join(import.meta.dirname, "..", "..");

export interface ExtensionPackage {
  version: string;
  release: string;
  zipName: string;
  zipPath: string;
  sha256: string;
  files: string[];
  size: number;
}

export function extensionVersion(): string {
  const manifest = JSON.parse(readFileSync(join(ROOT, "apps", "extension", "manifest.json"), "utf8")) as { version?: unknown };
  if (typeof manifest.version !== "string") throw new Error("manifest has no version");
  return manifest.version;
}

/** "0.1.0.2" in the manifest is release "0.1.0-beta.2", tagged v0.1.0-beta.2. */
export function releaseName(version: string): string {
  const m = /^(\d+\.\d+\.\d+)\.([1-9]\d*)$/.exec(version);
  if (!m) throw new Error("manifest version must be major.minor.patch.beta");
  return `${m[1]}-beta.${m[2]}`;
}

export function packageExtension(outDir: string): ExtensionPackage {
  const version = extensionVersion();
  const release = releaseName(version);
  const zipName = `cliptripwire-extension-${release}.zip`;
  const buildDir = join(outDir, "_build");
  mkdirSync(outDir, { recursive: true });
  try {
    const files = buildExtension(buildDir, false);
    const bytes = zip(files.map((name) => ({ name, data: readFileSync(join(buildDir, name)) })));
    const zipPath = join(outDir, zipName);
    writeFileSync(zipPath, bytes);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(`${zipPath}.sha256`, `${sha256}  ${zipName}\n`, "utf8");
    return { version, release, zipName, zipPath, sha256, files, size: bytes.length };
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const outDir = join(ROOT, process.argv[2] ?? join("dist", "release"));
  try {
    const p = packageExtension(outDir);
    console.log(`${relative(ROOT, p.zipPath)}  ${p.files.length} files, ${p.size} bytes`);
    console.log(`SHA-256 ${p.sha256}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
