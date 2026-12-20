// Builds the extension spike (docs/extension-spike.md) into a folder Chrome
// or Edge can load unpacked. Throwaway: not for release, never published.
//
//   node tools/build/extension.ts [outDir]          default: dist/extension
//   node tools/build/extension.ts [outDir] --test   test build for the harness
//
// tsc emits ES modules; content scripts cannot load modules, so the content
// script and the detector core are joined into one classic script by
// tools/build/classic-bundle.ts. The popup is joined the same way.
//
// The test build differs in two ways only: the content script keeps scan
// timings and insertion results in its isolated world for the harness to
// read, and the manifest is granted one test host (http://granted.test/*) at
// install, because a headless browser cannot click Chrome's permission prompt.
//
// The build fails if the manifest asks for anything outside the spike's
// permission model, or if shipped code uses network, storage other than
// chrome.storage.local, messaging, clipboard reading, eval or logging.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { classicBundle } from "./classic-bundle.ts";
import { inlineJsonImports } from "./playground.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const APP = join(ROOT, "apps", "extension");

export const ALLOWED_PERMISSIONS = ["storage", "activeTab", "scripting"];
export const ALLOWED_OPTIONAL_HOSTS = ["https://*/*", "http://*/*"];
export const TEST_HOST = "http://granted.test/*";

const FORBIDDEN_CODE: [RegExp, string][] = [
  [/\bfetch\s*\(/, "fetch"],
  [/XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts/, "network API"],
  [/\bimport\s*\(/, "dynamic import"],
  [/\beval\s*\(|new Function\s*\(/, "eval"],
  [/\bconsole\./, "console"],
  [/localStorage|sessionStorage|indexedDB|document\.cookie/, "page storage"],
  [/storage\.sync/, "chrome.storage.sync"],
  [/sendMessage|postMessage|connectNative|runtime\.connect/, "messaging"],
  [/navigator\.clipboard/, "clipboard API"],
  [/clipboardRead|clipboardWrite/, "clipboard permission"],
];

export function checkManifest(manifest: Record<string, unknown>, test: boolean): string[] {
  const issues: string[] = [];
  const same = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && b.every((x) => a.includes(x));
  if (manifest["manifest_version"] !== 3) issues.push("manifest_version must be 3");
  if (!same(manifest["permissions"], ALLOWED_PERMISSIONS)) issues.push(`permissions must be exactly ${ALLOWED_PERMISSIONS.join(", ")}`);
  if (!same(manifest["optional_host_permissions"], ALLOWED_OPTIONAL_HOSTS)) issues.push("optional_host_permissions must be exactly https://*/* and http://*/*");
  const hosts = manifest["host_permissions"];
  if (test ? !same(hosts, [TEST_HOST]) : hosts !== undefined) issues.push("host_permissions must be absent (test build: only the test host)");
  const background = manifest["background"] as Record<string, unknown> | undefined;
  if (!background || background["service_worker"] !== "background.js" || Object.keys(background).length !== 1) {
    issues.push("background must be exactly { service_worker: background.js }");
  }
  for (const key of ["content_scripts", "web_accessible_resources", "externally_connectable", "optional_permissions", "content_security_policy"]) {
    if (key in manifest) issues.push(`${key} is not allowed in the spike`);
  }
  return issues;
}

export function checkCode(source: string, file: string): string[] {
  return FORBIDDEN_CODE.filter(([re]) => re.test(source)).map(([, what]) => `${file} uses ${what}`);
}

export function buildExtension(outDir: string, test = false): string[] {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const jsDir = join(outDir, "_js");
  const tsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");
  const run = spawnSync(process.execPath, [tsc, "-p", join(APP, "tsconfig.build.json"), "--outDir", jsDir], { encoding: "utf8", cwd: ROOT });
  if (run.status !== 0) throw new Error(`TypeScript compile failed\n${run.stdout}${run.stderr}`);
  inlineJsonImports(jsDir);

  let content = classicBundle(jsDir, join(jsDir, "apps", "extension", "src", "content.js"));
  if (test) {
    const flag = "const TEST_HOOKS = false;";
    if (!content.includes(flag)) throw new Error("test build: TEST_HOOKS flag not found");
    content = content.replace(flag, "const TEST_HOOKS = true;");
  }
  writeFileSync(join(outDir, "content.js"), content, "utf8");
  writeFileSync(join(outDir, "popup.js"), classicBundle(jsDir, join(jsDir, "apps", "extension", "src", "popup.js")), "utf8");
  writeFileSync(join(outDir, "background.js"), classicBundle(jsDir, join(jsDir, "apps", "extension", "src", "background.js")), "utf8");
  rmSync(jsDir, { recursive: true, force: true });

  copyFileSync(join(APP, "popup.html"), join(outDir, "popup.html"));
  const manifest = JSON.parse(readFileSync(join(APP, "manifest.json"), "utf8")) as Record<string, unknown>;
  if (test) {
    manifest["name"] = `${String(manifest["name"])} (test build)`;
    manifest["host_permissions"] = [TEST_HOST];
  }
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

  const issues = [
    ...checkManifest(manifest, test),
    ...checkCode(readFileSync(join(outDir, "content.js"), "utf8"), "content.js"),
    ...checkCode(readFileSync(join(outDir, "popup.js"), "utf8"), "popup.js"),
    ...checkCode(readFileSync(join(outDir, "background.js"), "utf8"), "background.js"),
  ];
  if (issues.length > 0) throw new Error(`Extension checks failed:\n- ${issues.join("\n- ")}`);
  return ["background.js", "content.js", "manifest.json", "popup.html", "popup.js"];
}

if (import.meta.main) {
  const test = process.argv.includes("--test");
  const dirArg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const outDir = join(ROOT, dirArg ?? join("dist", test ? "extension-test" : "extension"));
  try {
    const files = buildExtension(outDir, test);
    console.log(`Built ${files.length} files into ${relative(ROOT, outDir)}${test ? " (test build)" : ""}; permission and code checks passed.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
    process.exitCode = 1;
  }
}
