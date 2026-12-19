// Finds values assigned to a named key, such as `password=...`,
// `"client_secret": "..."` or `api_key = '...'`, and reports the span of the
// value only.
//
// Context checks that keep false positives down:
// - the key must end in one of the configured names at a word boundary
//   (`db_password` and `dbPassword` match; `nopassword` does not);
// - comparisons (`==`, `!=`, `<=`, `>=`) and scope operators (`::`) are not
//   assignments, and `://` is a URL;
// - placeholders, masked values and variable references are skipped;
// - an unquoted value that looks like code (`request.form[...]`, `getToken()`)
//   is skipped;
// - an unquoted value in the middle of a line, which is usually code, must
//   also look random: at least 16 characters and 3.5 bits of entropy per
//   character. Quoted values and config-style lines (`KEY=value` at the start
//   of a line, or after `;` in a connection string) only need to meet the
//   rule's own thresholds.

import type { Builtin, RawMatch } from "./types.ts";
import type { Fact } from "../../types.ts";
import { entropy, isAsciiAlnum, isAsciiDigit, isAsciiLetter, isAsciiUpper, isWhitespace } from "../../text.ts";
import { isPlaceholder, looksLikeCode } from "../../placeholders.ts";

type ValueClass = "base64" | "hex" | "token" | "any";

const KEY_MAX = 64;
const SPACE_MAX = 4;
const LINE_PREFIX_MAX = 200;
const MID_LINE_MIN_LENGTH = 16;
const MID_LINE_MIN_ENTROPY = 3.5;
const HIGH_ENTROPY = 3.5;
const CONFIG_PREFIXES = new Set(["", "export", "set", "SET", "-"]);

function isKeyChar(c: number): boolean {
  return isAsciiAlnum(c) || c === 95 || c === 45 || c === 46;
}

function isQuote(c: number): boolean {
  return c === 34 || c === 39 || c === 96;
}

function isUnquotedTerminator(c: number): boolean {
  return (
    isWhitespace(c) ||
    c === 59 || // ;
    c === 44 || // ,
    c === 38 || // &
    isQuote(c) ||
    c === 60 || // <
    c === 62 || // >
    c === 41 || // )
    c === 125 || // }
    c === 93 // ]
  );
}

function inValueClass(value: string, valueClass: ValueClass): boolean {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (isWhitespace(c)) return false;
    switch (valueClass) {
      case "base64":
        if (!(isAsciiAlnum(c) || c === 43 || c === 47 || c === 61)) return false;
        break;
      case "hex":
        if (!(isAsciiDigit(c) || (c >= 97 && c <= 102) || (c >= 65 && c <= 70))) return false;
        break;
      case "token":
        if (!(isAsciiAlnum(c) || c === 45 || c === 95 || c === 43 || c === 47 || c === 61 || c === 46 || c === 126)) {
          return false;
        }
        break;
      case "any":
        break;
    }
  }
  return true;
}

function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/[-_.]/g, "");
}

/** Returns the configured key that `rawKey` ends with at a word boundary, or null. */
function matchKey(rawKey: string, keys: readonly string[]): string | null {
  const norm = normaliseKey(rawKey);
  for (const key of keys) {
    if (norm === key) return key;
    if (!norm.endsWith(key)) continue;
    // Find where the suffix starts in the raw key.
    let counted = 0;
    let pos = rawKey.length;
    while (pos > 0 && counted < key.length) {
      pos--;
      const c = rawKey.charCodeAt(pos);
      if (c !== 45 && c !== 95 && c !== 46) counted++;
    }
    const before = rawKey.charCodeAt(pos - 1);
    const first = rawKey.charCodeAt(pos);
    const separated = before === 95 || before === 45 || before === 46;
    const camelCase = isAsciiUpper(first) && (isAsciiLetter(before) || isAsciiDigit(before)) && !isAsciiUpper(before);
    if (separated || camelCase) return key;
  }
  return null;
}

/** True if the key starts a config-style line, or follows `;` in a connection string. */
function isConfigStyle(text: string, keyStart: number): boolean {
  let j = keyStart - 1;
  if (j >= 0 && isQuote(text.charCodeAt(j))) j--;
  if (j >= 0 && text.charCodeAt(j) === 59) return true;
  let lineStart = j;
  while (lineStart >= 0 && text.charCodeAt(lineStart) !== 10) {
    if (j - lineStart > LINE_PREFIX_MAX) return false;
    lineStart--;
  }
  return CONFIG_PREFIXES.has(text.slice(lineStart + 1, j + 1).trim());
}

interface Separator {
  start: number;
  end: number;
}

/** Recognises an assignment separator at `i`, or returns null. */
function separatorAt(text: string, i: number): Separator | null {
  const c = text.charCodeAt(i);
  const prev = text.charCodeAt(i - 1);
  const next = text.charCodeAt(i + 1);
  if (c === 61) {
    // '='
    if (prev === 61 || prev === 33 || prev === 60 || prev === 62) return null;
    if (next === 61) return null;
    if (next === 62) return { start: i, end: i + 2 }; // =>
    if (prev === 58) return { start: i - 1, end: i + 1 }; // :=
    return { start: i, end: i + 1 };
  }
  if (c === 58) {
    // ':'
    if (next === 58 || prev === 58) return null; // ::
    if (next === 61) return null; // handled at the '='
    if (next === 47 && text.charCodeAt(i + 2) === 47) return null; // ://
    return { start: i, end: i + 1 };
  }
  return null;
}

export const keyedValue: Builtin = {
  name: "keyed-value",
  params: {
    keys: { type: "string-list", minItems: 1, maxItems: 64, itemPattern: /^[a-z0-9_-]{2,40}$/, required: true },
    valueClass: { type: "enum", values: ["base64", "hex", "token", "any"], required: true },
    minLength: { type: "integer", min: 1, max: 256, required: true },
    maxLength: { type: "integer", min: 1, max: 256, required: true },
    minEntropy: { type: "number", min: 0, max: 8, required: true },
  },

  find(text, params): RawMatch[] {
    const keys = (params["keys"] as string[]).map(normaliseKey);
    const valueClass = params["valueClass"] as ValueClass;
    const minLength = params["minLength"] as number;
    const maxLength = params["maxLength"] as number;
    const minEntropy = params["minEntropy"] as number;
    const out: RawMatch[] = [];
    const length = text.length;

    for (let i = 0; i < length; i++) {
      const c = text.charCodeAt(i);
      if (c !== 61 && c !== 58) continue;
      const sep = separatorAt(text, i);
      if (!sep) continue;

      // Key, looking back from the separator.
      let k = sep.start - 1;
      let spaces = 0;
      while (k >= 0 && (text.charCodeAt(k) === 32 || text.charCodeAt(k) === 9) && spaces < SPACE_MAX) {
        k--;
        spaces++;
      }
      let keyQuote = 0;
      if (k >= 0 && isQuote(text.charCodeAt(k))) {
        keyQuote = text.charCodeAt(k);
        k--;
      }
      const keyEnd = k + 1;
      while (k >= 0 && isKeyChar(text.charCodeAt(k)) && keyEnd - k <= KEY_MAX) k--;
      const keyStart = k + 1;
      if (keyStart === keyEnd || keyEnd - keyStart > KEY_MAX) continue;
      if (keyQuote && text.charCodeAt(keyStart - 1) !== keyQuote) continue;
      const matchedKey = matchKey(text.slice(keyStart, keyEnd), keys);
      if (!matchedKey) continue;

      // Value, looking forward from the separator.
      let v = sep.end;
      spaces = 0;
      while (v < length && (text.charCodeAt(v) === 32 || text.charCodeAt(v) === 9) && spaces < SPACE_MAX) {
        v++;
        spaces++;
      }
      let quote = 0;
      if (isQuote(text.charCodeAt(v))) {
        quote = text.charCodeAt(v);
        v++;
      }
      const valueStart = v;
      const limit = Math.min(length, valueStart + maxLength + 1);
      let valueEnd = valueStart;
      if (quote) {
        while (valueEnd < limit && text.charCodeAt(valueEnd) !== quote && text.charCodeAt(valueEnd) !== 10) valueEnd++;
        if (text.charCodeAt(valueEnd) !== quote) continue;
      } else {
        while (valueEnd < limit && !isUnquotedTerminator(text.charCodeAt(valueEnd))) valueEnd++;
        if (valueEnd < length && !isUnquotedTerminator(text.charCodeAt(valueEnd))) continue; // longer than maxLength
      }

      const valueLength = valueEnd - valueStart;
      if (valueLength < minLength || valueLength > maxLength) continue;
      const value = text.slice(valueStart, valueEnd);
      if (!inValueClass(value, valueClass)) continue;
      if (isPlaceholder(value, matchedKey)) continue;

      const bits = entropy(value);
      if (bits < minEntropy) continue;
      if (!quote) {
        if (looksLikeCode(value)) continue;
        if (!isConfigStyle(text, keyStart) && (valueLength < MID_LINE_MIN_LENGTH || bits < MID_LINE_MIN_ENTROPY)) continue;
      }

      const facts: Fact[] = bits >= HIGH_ENTROPY ? [{ kind: "high-entropy" }] : [];
      out.push({ start: valueStart, end: valueEnd, facts });
    }
    return out;
  },
};
