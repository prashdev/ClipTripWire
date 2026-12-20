// Packages the browser extension for a GitHub release.
//
//   node tools/build/package-extension.ts [outDir]     default: dist/release
//
// Writes cliptripwire-extension-<version>.zip, holding exactly the files of a
// normal (not test) build, and cliptripwire-extension-<version>.zip.sha256 in
// the format `sha256sum -c` and `shasum -a 256 -c` read. The version comes
// from apps/extension/manifest.json.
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

export function packageExtension(outDir: string): ExtensionPackage {
  const version = extensionVersion();
  const zipName = `cliptripwire-extension-${version}.zip`;
  const buildDir = join(outDir, "_build");
  mkdirSync(outDir, { recursive: true });
  try {
    const files = buildExtension(buildDir, false);
    const bytes = zip(files.map((name) => ({ name, data: readFileSync(join(buildDir, name)) })));
    const zipPath = join(outDir, zipName);
    writeFileSync(zipPath, bytes);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(`${zipPath}.sha256`, `${sha256}  ${zipName}\n`, "utf8");
    return { version, zipName, zipPath, sha256, files, size: bytes.length };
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
