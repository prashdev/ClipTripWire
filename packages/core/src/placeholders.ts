// Recognises values that stand in for a secret rather than being one:
// template variables, masked values, and words people type in examples.

import { topCharShare } from "./text.ts";

const PLACEHOLDER_WORDS = new Set([
  "password", "passwd", "pass", "pwd", "secret", "token", "apikey", "api_key", "key",
  "changeme", "change_me", "example", "sample", "dummy", "test", "testing", "placeholder",
  "redacted", "hidden", "masked", "null", "nil", "none", "undefined", "true", "false",
  "string", "str", "number", "int", "integer", "boolean", "bool", "any", "object",
  "required", "optional", "todo", "tbd", "value", "empty", "default", "foo", "bar", "baz",
]);

const PLACEHOLDER_PREFIXES = ["your", "enter", "insert", "replace", "change-", "change_"];
const MASK_FRAGMENTS = ["***", "\u2022", "\u2026", "xxxx", "____", "redacted"];

/**
 * True if `value` looks like a placeholder. `normalisedKey` is the key it was
 * assigned to, lower-cased with '-' and '_' removed, or "" if there is none.
 */
export function isPlaceholder(value: string, normalisedKey: string): boolean {
  const lower = value.toLowerCase();
  if (lower === normalisedKey) return true;
  if (PLACEHOLDER_WORDS.has(lower)) return true;
  if (PLACEHOLDER_PREFIXES.some((prefix) => lower.startsWith(prefix))) return true;
  if (MASK_FRAGMENTS.some((fragment) => lower.includes(fragment))) return true;

  const first = value[0];
  const last = value[value.length - 1];
  if (first === "<" || first === "[") return true;
  if (value.startsWith("${") || value.startsWith("{{") || value.startsWith("#{")) return true;
  if (first === "%" && last === "%" && value.length > 2) return true;
  if (first === "$" && /^\$[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value)) return true;

  return topCharShare(value) > 0.5;
}

/**
 * True if an unquoted value is a piece of code rather than a literal: a call,
 * an index, a block, or a dotted name such as `request.form`.
 */
export function looksLikeCode(value: string): boolean {
  if (/[([{]/.test(value)) return true;
  return /^[A-Za-z_$][A-Za-z0-9_$]{0,63}(?:\.[A-Za-z_$][A-Za-z0-9_$]{0,63}){1,8}$/.test(value);
}
