import { readFileSync } from "node:fs";
import { join } from "node:path";

export const CORE_DIR = join(import.meta.dirname, "..");

export function readCoreFile(relativePath: string): string {
  return readFileSync(join(CORE_DIR, relativePath), "utf8");
}

export function sortExpected<T extends { ruleId: string; secret: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.ruleId + a.secret < b.ruleId + b.secret ? -1 : 1));
}

/**
 * Scan options with a stopped clock, so the time budget never runs out. Rule
 * tests use it so that a busy test machine cannot turn them into timing
 * tests; limits.test.ts tests the budget itself.
 */
export const STEADY = { clock: () => 0 } as const;
