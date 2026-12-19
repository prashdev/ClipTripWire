import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..", "..", "..");

export function readText(relative: string): string {
  return readFileSync(join(ROOT, relative), "utf8");
}

/** Every .ts file under a directory, as paths relative to the repository root. */
export function sourceFiles(relativeDir: string): string[] {
  return readdirSync(join(ROOT, relativeDir), { recursive: true })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(relativeDir, f));
}
