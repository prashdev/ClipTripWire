// The complete list of validators a rule may name (architecture section 4.3).
// A validator sees one candidate match and keeps or rejects it.

import { entropy, topCharShare } from "../text.ts";

export type Validator = (match: string) => boolean;

export const VALIDATORS: ReadonlyMap<string, Validator> = new Map<string, Validator>([
  /** Rejects values dominated by one character, such as `AKIAXXXXXXXXXXXXXXXX`. */
  ["not-repetitive", (match) => topCharShare(match) <= 0.5],
  /** Keeps values with at least 3 bits of entropy per character. */
  ["min-entropy", (match) => entropy(match) >= 3],
]);
