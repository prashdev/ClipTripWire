// Finds PowerShell's -EncodedCommand (or -enc, -ec, -e and the other
// abbreviations PowerShell accepts) followed by a base64 payload of at least
// MIN_PAYLOAD characters that decodes to UTF-16LE text, the only form
// PowerShell will run. Reports the flag and the payload. The payload is
// decoded only to check its form; its content is not read or returned.

import type { Builtin, RawMatch } from "./types.ts";
import { continuationEnd, isBlank, LOOKAHEAD, skipBlanks } from "./command-text.ts";
import { decodeBase64Url } from "../../text.ts";

const MIN_PAYLOAD = 40;
const MAX_PAYLOAD = 65536;
const POWERSHELL = /(?<![\w.-])(?:powershell|pwsh)(?:\.exe)?(?![\w.-])/gi;
const FULL_NAME = "encodedcommand";

function isBase64Char(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 43 || c === 47;
}

function isDash(c: number): boolean {
  return c === 45 || c === 47 || c === 0x2013 || c === 0x2014; // - / en dash, em dash
}

function endsStatement(c: number): boolean {
  return c === 10 || c === 13 || c === 59 || c === 124 || c === 38;
}

/** True for -e, -ec, -en, -enc … -encodedcommand. */
function isEncodedFlag(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === "ec" || (lower.length > 0 && FULL_NAME.startsWith(lower));
}

/** True when the payload decodes to UTF-16LE text that is mostly in the Latin-1 range. */
function isUtf16Text(payload: string): boolean {
  const bytes = decodeBase64Url(payload);
  if (bytes === null || bytes.length < 20 || bytes.length % 2 !== 0) return false;
  let zeros = 0;
  for (let i = 1; i < bytes.length; i += 2) if (bytes.charCodeAt(i) === 0) zeros++;
  return zeros / (bytes.length / 2) >= 0.75;
}

/** Reads a payload at `i`. Returns its end, including a closing quote, or -1. */
function payloadEnd(text: string, i: number): number {
  const quote = text.charCodeAt(i);
  const quoted = quote === 34 || quote === 39;
  const start = quoted ? i + 1 : i;
  let end = start;
  const max = Math.min(text.length, start + MAX_PAYLOAD);
  while (end < max && isBase64Char(text.charCodeAt(end))) end++;
  if (end - start < MIN_PAYLOAD) return -1;
  let padded = end;
  while (padded < end + 2 && text.charCodeAt(padded) === 61) padded++;
  if (!isUtf16Text(text.slice(start, padded))) return -1;
  return quoted && text.charCodeAt(padded) === quote ? padded + 1 : padded;
}

export const encodedCommand: Builtin = {
  name: "encoded-command",
  params: {},

  find(text): RawMatch[] {
    const out: RawMatch[] = [];
    let reached = 0;
    for (const m of text.matchAll(POWERSHELL)) {
      if (m.index < reached) continue;
      const limit = Math.min(text.length, m.index + m[0].length + LOOKAHEAD);
      let i = m.index + m[0].length;
      while (i < limit) {
        i = skipBlanks(text, i, limit);
        if (i >= limit || endsStatement(text.charCodeAt(i))) break;
        const tokenStart = i;
        while (i < limit && !isBlank(text.charCodeAt(i)) && !endsStatement(text.charCodeAt(i)) && continuationEnd(text, i) === -1) i++;
        if (!isDash(text.charCodeAt(tokenStart))) continue;
        const name = text.slice(tokenStart + 1, i).replace(/:$/, "");
        if (!isEncodedFlag(name)) continue;
        const end = payloadEnd(text, skipBlanks(text, i, limit));
        if (end !== -1) {
          out.push({ start: tokenStart, end });
          reached = end;
        }
        break;
      }
    }
    return out;
  },
};
