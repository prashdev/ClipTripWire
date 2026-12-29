// Builds the ClipTripwire browser extension (Manifest V3) into a folder Chrome
// or Edge can load unpacked. Not yet published.
//
//   node tools/build/extension.ts [outDir]          default: dist/extension
//   node tools/build/extension.ts [outDir] --test   test build for the harness
//
// tsc emits ES modules; content scripts cannot load modules, so each script
// and the detector core are joined into one classic script by
// tools/build/classic-bundle.ts.
//
// The test build differs in three ways only: the content script keeps scan
// timings and insertion results in its isolated world for the harness to
// read, the popup can be told which page it stands for, and the manifest is granted one test host (http://granted.test/*) at
// install, because a headless browser cannot click Chrome's permission prompt.
//
// The build fails if the manifest asks for anything outside the permission
// model (architecture 7.2, decision D5), or if shipped code uses network
// APIs, page storage, chrome.storage.sync, clipboard APIs, eval, logging, or
// any message other than the fixed { kind } signal for the toolbar badge.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { classicBundle } from "./classic-bundle.ts";
import { inlineJsonImports } from "./playground.ts";
import { ICON_SIZES } from "./extension-icons.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const APP = join(ROOT, "apps", "extension");

export const ALLOWED_PERMISSIONS = ["storage", "activeTab", "scripting"];
export const ALLOWED_OPTIONAL_HOSTS = ["https://*/*", "http://*/*"];
export const TEST_HOST = "http://granted.test/*";
const SCRIPTS = ["content", "popup", "options", "background"] as const;
const STATIC = ["popup.html", "options.html", "extension.css"];

/** The manifest's top-level keys, and nothing else. */
const ALLOWED_KEYS = [
  "manifest_version", "name", "short_name", "version", "description", "minimum_chrome_version",
  "icons", "permissions", "optional_host_permissions", "background", "action", "options_ui",
];

const FORBIDDEN_CODE: [RegExp, string][] = [
  [/\bfetch\s*\(/, "fetch"],
  [/XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|RTCPeerConnection/, "network API"],
  [/\bimport\s*\(/, "dynamic import"],
  [/\beval\s*\(|new Function\s*\(/, "eval"],
  [/\bconsole\./, "console"],
  [/localStorage|sessionStorage|indexedDB|document\.cookie|caches\./, "page storage"],
  [/storage\.sync|storage\.session|storage\.managed/, "storage other than chrome.storage.local"],
  [/postMessage|connectNative|runtime\.connect|tabs\.sendMessage|BroadcastChannel/, "messaging"],
  [/navigator\.clipboard/, "clipboard API"],
  [/clipboardRead|clipboardWrite/, "clipboard permission"],
];

export function checkManifest(manifest: Record<string, unknown>, test: boolean): string[] {
  const issues: string[] = [];
  const same = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && b.every((x) => a.includes(x));
  const json = (a: unknown) => JSON.stringify(a);
  if (manifest["manifest_version"] !== 3) issues.push("manifest_version must be 3");
  for (const key of Object.keys(manifest)) {
    if (!ALLOWED_KEYS.includes(key) && !(test && key === "host_permissions")) issues.push(`${key} is not allowed`);
  }
  if (!same(manifest["permissions"], ALLOWED_PERMISSIONS)) issues.push(`permissions must be exactly ${ALLOWED_PERMISSIONS.join(", ")}`);
  if (!same(manifest["optional_host_permissions"], ALLOWED_OPTIONAL_HOSTS)) issues.push("optional_host_permissions must be exactly https://*/* and http://*/*");
  const hosts = manifest["host_permissions"];
  if (test ? !same(hosts, [TEST_HOST]) : hosts !== undefined) issues.push("host_permissions must be absent (test build: only the test host)");
  if (json(manifest["background"]) !== json({ service_worker: "background.js" })) issues.push("background must be exactly { service_worker: background.js }");
  if (json(manifest["options_ui"]) !== json({ page: "options.html", open_in_tab: true })) issues.push("options_ui must be exactly { page: options.html, open_in_tab: true }");
  const action = manifest["action"] as Record<string, unknown> | undefined;
  if (!action || action["default_popup"] !== "popup.html" || Object.keys(action).some((k) => !["default_title", "default_popup", "default_icon"].includes(k))) {
    issues.push("action must have default_popup popup.html and only a title and icon besides");
  }
  const icons = manifest["icons"] as Record<string, string> | undefined;
  for (const size of ICON_SIZES) if (icons?.[String(size)] !== `icons/icon-${size}.png`) issues.push(`icons must include ${size}`);
  if (typeof manifest["description"] !== "string" || manifest["description"].length > 132) issues.push("description must be at most 132 characters");
  if (!/^\d+\.\d+\.\d+\.[1-9]\d*$/.test(String(manifest["version"]))) issues.push("version must be major.minor.patch.beta");
  return issues;
}

/** Every chrome.runtime.sendMessage call must send exactly { kind }, a fixed word. */
function checkMessages(source: string, file: string): string[] {
  const calls = source.match(/sendMessage\s*\([^)]*\)/g) ?? [];
  return calls.filter((c) => !/^sendMessage\(\{ kind \}\)$/.test(c)).map((c) => `${file} sends a message other than { kind }: ${c}`);
}

export function checkCode(source: string, file: string): string[] {
  return [
    ...FORBIDDEN_CODE.filter(([re]) => re.test(source)).map(([, what]) => `${file} uses ${what}`),
    ...checkMessages(source, file),
  ];
}

export function buildExtension(outDir: string, test = false): string[] {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "icons"), { recursive: true });
  const jsDir = join(outDir, "_js");
  const tsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");
  const run = spawnSync(process.execPath, [tsc, "-p", join(APP, "tsconfig.build.json"), "--outDir", jsDir], { encoding: "utf8", cwd: ROOT });
  if (run.status !== 0) throw new Error(`TypeScript compile failed\n${run.stdout}${run.stderr}`);
  inlineJsonImports(jsDir);

  for (const name of SCRIPTS) {
    let code = classicBundle(jsDir, join(jsDir, "apps", "extension", "src", `${name}.js`));
    if (name === "content" && test) {
      const flag = "const TEST_HOOKS = false;";
      if (!code.includes(flag)) throw new Error("test build: TEST_HOOKS flag not found");
      code = code.replace(flag, "const TEST_HOOKS = true;");
    }
    if (name === "popup" && test) {
      const line = "const harnessUrl = null;";
      if (!code.includes(line)) throw new Error("test build: harnessUrl line not found");
      code = code.replace(line, 'const harnessUrl = new URLSearchParams(location.search).get("tabUrl");');
    }
    writeFileSync(join(outDir, `${name}.js`), code, "utf8");
  }
  rmSync(jsDir, { recursive: true, force: true });

  for (const f of STATIC) copyFileSync(join(APP, f), join(outDir, f));
  for (const size of ICON_SIZES) copyFileSync(join(APP, "icons", `icon-${size}.png`), join(outDir, "icons", `icon-${size}.png`));
  const manifest = JSON.parse(readFileSync(join(APP, "manifest.json"), "utf8")) as Record<string, unknown>;
  if (test) {
    manifest["name"] = `${String(manifest["name"])} (test build)`;
    manifest["host_permissions"] = [TEST_HOST];
  }
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

  const issues = [...checkManifest(manifest, test)];
  for (const name of SCRIPTS) issues.push(...checkCode(readFileSync(join(outDir, `${name}.js`), "utf8"), `${name}.js`));
  for (const page of ["popup.html", "options.html"]) {
    const html = readFileSync(join(outDir, page), "utf8");
    if (/<script(?![^>]*\bsrc=)/.test(html) || /\son[a-z]+=/i.test(html) || /(?:src|href)="(?:https?:)?\/\//.test(html)) {
      issues.push(`${page} has inline script, an event-handler attribute or an external resource`);
    }
  }
  if (issues.length > 0) throw new Error(`Extension checks failed:\n- ${issues.join("\n- ")}`);
  return ["background.js", "content.js", "extension.css", ...ICON_SIZES.map((s) => `icons/icon-${s}.png`), "manifest.json", "options.html", "options.js", "popup.html", "popup.js"];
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
