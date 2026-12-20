// Builds the web playground into a static folder that GitHub Pages serves at
// /ClipTripWire/play/ (decision D3).
//
//   node tools/build/playground.ts [outDir]     default: dist/play
//
// No bundler: the TypeScript compiler (D2) emits the playground and the
// detector core as plain ES modules, keeping the source folder layout under
// js/. The one change after compiling is the rule pack: browsers fetch JSON
// module imports under the CSP's connect-src, which is 'none', so each JSON
// import is rewritten to import a small generated script instead.
//
// The build fails, and writes nothing usable, if the page's CSP is missing or
// weaker than the required policy, if the page loads anything from outside,
// or if any shipped script contains network, storage, logging or navigation
// code (tools/checks/playground.ts).

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { checkCsp, checkHtml, checkSource } from "../checks/playground.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const APP = join(ROOT, "apps", "web", "playground");
const STATIC_FILES = ["index.html", "play.css"];
const JSON_IMPORT = /import\s+([A-Za-z_$][\w$]*)\s+from\s+"([^"]+\.json)"\s+with\s*\{\s*type:\s*"json"\s*\};/g;

export interface BuildResult {
  /** Paths relative to the output folder, sorted, with forward slashes. */
  files: string[];
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true })
    .filter((f) => statSync(join(dir, f)).isFile())
    .map((f) => f.split("\\").join("/"))
    .sort();
}

function compile(jsDir: string): void {
  const tsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");
  const run = spawnSync(
    process.execPath,
    [tsc, "-p", join(APP, "tsconfig.build.json"), "--outDir", jsDir],
    { encoding: "utf8", cwd: ROOT },
  );
  if (run.status !== 0) {
    throw new Error(`TypeScript compile failed\n${run.stdout}${run.stderr}`);
  }
}

/** Replaces JSON module imports with imports of generated `<file>.json.js` scripts. */
export function inlineJsonImports(jsDir: string): void {
  for (const file of listFiles(jsDir)) {
    const path = join(jsDir, file);
    if (file.endsWith(".json")) {
      rmSync(path, { recursive: true, force: true });
      continue;
    }
    if (!file.endsWith(".js")) continue;
    const source = readFileSync(path, "utf8");
    const rewritten = source.replace(JSON_IMPORT, (_all, name: string, spec: string) => {
      // Read the JSON from the source tree: the compiled copy may be absent.
      const jsonSource = join(ROOT, relative(jsDir, join(dirname(path), spec)));
      const data: unknown = JSON.parse(readFileSync(jsonSource, "utf8"));
      writeFileSync(join(dirname(path), `${spec}.js`), `export default ${JSON.stringify(data)};\n`, "utf8");
      return `import ${name} from "${spec}.js";`;
    });
    if (rewritten !== source) writeFileSync(path, rewritten, "utf8");
  }
}

function check(outDir: string, files: string[]): void {
  const issues: string[] = [];
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  issues.push(...checkCsp(html), ...checkHtml(html));
  for (const f of files) {
    if (f.endsWith(".js")) issues.push(...checkSource(readFileSync(join(outDir, f), "utf8"), f));
    if (/\.(ts|json|map)$/.test(f)) issues.push(`${f} should not be shipped`);
  }
  if (issues.length > 0) throw new Error(`Playground checks failed:\n- ${issues.join("\n- ")}`);
}

export function buildPlayground(outDir: string): BuildResult {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const jsDir = join(outDir, "js");
  compile(jsDir);
  inlineJsonImports(jsDir);
  for (const f of STATIC_FILES) copyFileSync(join(APP, f), join(outDir, f));
  const files = listFiles(outDir);
  check(outDir, files);
  return { files };
}

if (import.meta.main) {
  const outDir = join(ROOT, process.argv[2] ?? join("dist", "play"));
  try {
    const { files } = buildPlayground(outDir);
    console.log(`Built ${files.length} files into ${relative(ROOT, outDir)}; CSP and no-network checks passed.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
    process.exitCode = 1;
  }
}
