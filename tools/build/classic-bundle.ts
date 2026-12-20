// Joins ES modules emitted by tsc into one classic script, for places that
// cannot load modules (extension content scripts). It is not a general
// bundler: it accepts only the statement shapes tsc emits for this
// repository's own code, and throws on anything else rather than guessing.
//
// Accepted, each at the start of a line:
//   import { a, b as c } from "./x.js";
//   import name from "./x.json.js";
//   export function f / export async function f / export const x / export let x / export class C
//   export default <expression>;
//   export { a, b } from "./x.js";      export {};
//
// Modules run once each, dependencies first. A cycle is an error.

import { readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";

interface Module {
  id: string;
  deps: string[];
  body: string;
}

const IMPORT_NAMED = /^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";\s*$/;
const IMPORT_DEFAULT = /^import\s+([A-Za-z_$][\w$]*)\s+from\s*"([^"]+)";\s*$/;
const EXPORT_FROM = /^export\s*\{([^}]*)\}\s*from\s*"([^"]+)";\s*$/;
const EXPORT_DECL = /^export\s+((?:async\s+)?function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/;
const EXPORT_DEFAULT = /^export\s+default\s+/;

function names(list: string): { imported: string; local: string }[] {
  return list
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [imported, local] = s.split(/\s+as\s+/);
      if (!imported) throw new Error(`classic-bundle: cannot read "${s}"`);
      return { imported: imported.trim(), local: (local ?? imported).trim() };
    });
}

function key(root: string, file: string): string {
  return relative(root, file).split("\\").join("/");
}

function parse(root: string, file: string): Module {
  const id = key(root, file);
  const deps: string[] = [];
  const out: string[] = [];
  const exported: string[] = [];
  const reexports: string[] = [];
  const dep = (spec: string) => {
    if (!spec.startsWith(".")) throw new Error(`classic-bundle: ${id} imports a package (${spec}); only relative imports are allowed`);
    const target = key(root, normalize(join(dirname(file), spec)));
    if (!deps.includes(target)) deps.push(target);
    return target;
  };

  for (const line of readFileSync(file, "utf8").split("\n")) {
    let m: RegExpExecArray | null;
    if ((m = IMPORT_NAMED.exec(line))) {
      const target = dep(m[2] ?? "");
      const parts = names(m[1] ?? "").map((n) => (n.imported === n.local ? n.local : `${n.imported}: ${n.local}`));
      out.push(`const { ${parts.join(", ")} } = __m[${JSON.stringify(target)}];`);
    } else if ((m = IMPORT_DEFAULT.exec(line))) {
      const target = dep(m[2] ?? "");
      out.push(`const ${m[1]} = __m[${JSON.stringify(target)}].default;`);
    } else if ((m = EXPORT_FROM.exec(line))) {
      const target = dep(m[2] ?? "");
      for (const n of names(m[1] ?? "")) reexports.push(`${n.local}: __m[${JSON.stringify(target)}].${n.imported}`);
    } else if (/^export\s*\{\s*\};?\s*$/.test(line)) {
      // a type-only module
    } else if ((m = EXPORT_DECL.exec(line))) {
      exported.push(m[2] ?? "");
      out.push(line.replace(/^export\s+/, ""));
    } else if (EXPORT_DEFAULT.test(line)) {
      exported.push("default: __default");
      out.push(line.replace(EXPORT_DEFAULT, "const __default = "));
    } else if (/^\s*(import|export)\b/.test(line)) {
      throw new Error(`classic-bundle: unsupported statement in ${id}: ${line.trim()}`);
    } else {
      out.push(line);
    }
  }
  const body = `${out.join("\n")}\nreturn { ${[...exported, ...reexports].join(", ")} };`;
  return { id, deps, body };
}

/**
 * Bundles `entry` and everything it imports. `root` is the folder module IDs
 * are relative to. `footer` runs after every module, with `__m` in scope.
 */
export function classicBundle(root: string, entry: string, footer = ""): string {
  const modules = new Map<string, Module>();
  const order: string[] = [];
  const visiting = new Set<string>();

  const visit = (file: string) => {
    const id = key(root, file);
    if (modules.has(id)) return;
    if (visiting.has(id)) throw new Error(`classic-bundle: import cycle through ${id}`);
    visiting.add(id);
    const mod = parse(root, file);
    for (const d of mod.deps) visit(join(root, d));
    visiting.delete(id);
    modules.set(id, mod);
    order.push(id);
  };
  visit(entry);

  const parts = order.map((id) => `__m[${JSON.stringify(id)}] = (() => {\n${modules.get(id)?.body ?? ""}\n})();`);
  return `(() => {\n"use strict";\nconst __m = Object.create(null);\n${parts.join("\n")}\n${footer}\n})();\n`;
}
