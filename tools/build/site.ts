// Builds the whole website into one folder: the landing page (ClipTripWire/)
// at the root and the playground at play/, the same layout the GitHub Pages
// workflow publishes. Netlify publishes this folder (netlify.toml).
//
//   node tools/build/site.ts [outDir]     default: dist/site
//
// The playground build runs its own CSP and no-network checks and fails on
// any issue, so a broken playground never reaches the folder.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { buildPlayground } from "./playground.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const LANDING = join(ROOT, "ClipTripWire");

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    if (statSync(source).isDirectory()) copyTree(source, join(to, name));
    else copyFileSync(source, join(to, name));
  }
}

export function buildSite(outDir: string): string[] {
  rmSync(outDir, { recursive: true, force: true });
  copyTree(LANDING, outDir);
  if (existsSync(join(outDir, "play"))) throw new Error("ClipTripWire/ must not contain play/: the playground build owns it");
  const { files } = buildPlayground(join(outDir, "play"));
  const landing = readdirSync(LANDING);
  return [...landing, ...files.map((f) => `play/${f}`)].sort();
}

if (import.meta.main) {
  const outDir = join(ROOT, process.argv[2] ?? join("dist", "site"));
  try {
    const files = buildSite(outDir);
    console.log(`Built ${files.length} files into ${relative(ROOT, outDir)}: landing page at /, playground at /play/.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
    process.exitCode = 1;
  }
}
