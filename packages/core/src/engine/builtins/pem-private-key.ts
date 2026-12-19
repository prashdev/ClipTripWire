// Finds PEM private key blocks and reports the whole block, from BEGIN to
// END. A block with no END line is still reported, up to the end of its
// base64 body, with an "unterminated-block" fact.
//
// `encrypted: true` finds only keys protected by a passphrase (PKCS#8
// "ENCRYPTED PRIVATE KEY", or an older key with a Proc-Type ENCRYPTED
// header); `encrypted: false` finds the rest. OpenSSH keys do not say whether
// they are encrypted outside the base64 body, so they always count as not
// encrypted.

import type { Builtin, RawMatch } from "./types.ts";

const BEGIN = "-----BEGIN ";
const END = "-----END ";
const DASHES = "-----";
const LABEL_MAX = 64;
const BLOCK_MAX = 65_536;
const HEADER_WINDOW = 200;

function isPrivateLabel(label: string): boolean {
  return label.endsWith("PRIVATE KEY") || label === "PGP PRIVATE KEY BLOCK";
}

function isBodyLine(line: string): boolean {
  return !line.startsWith(DASHES) && /^[A-Za-z0-9+/=:,\- ]{0,128}$/.test(line);
}

/** Every position of `needle`, in order. Linear. */
function positionsOf(text: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) out.push(i);
  return out;
}

/** First value in sorted `list` greater than `after`, by binary search. */
function firstAfter(list: number[], after: number): number | undefined {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((list[mid] ?? 0) > after) hi = mid;
    else lo = mid + 1;
  }
  return list[lo];
}

/** End of an unterminated block: the last line that still looks like base64 body. */
function unterminatedEnd(text: string, bodyStart: number): number {
  const limit = Math.min(text.length, bodyStart + BLOCK_MAX);
  let end = bodyStart;
  let lineStart = bodyStart;
  while (lineStart < limit) {
    let lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd === -1 || lineEnd > limit) lineEnd = limit;
    const line = text.slice(lineStart, lineEnd).replace(/\r$/, "");
    if (!isBodyLine(line)) break;
    if (line.length > 0) end = lineStart + line.length;
    lineStart = lineEnd + 1;
  }
  return end;
}

export const pemPrivateKey: Builtin = {
  name: "pem-private-key",
  params: {
    encrypted: { type: "boolean", required: true },
  },

  find(text, params): RawMatch[] {
    const wantEncrypted = params["encrypted"] === true;
    const ends = positionsOf(text, END);
    const out: RawMatch[] = [];
    let from = 0;

    for (;;) {
      const begin = text.indexOf(BEGIN, from);
      if (begin === -1) break;
      from = begin + BEGIN.length;

      const labelStart = begin + BEGIN.length;
      const labelEnd = text.indexOf(DASHES, labelStart);
      if (labelEnd === -1 || labelEnd - labelStart > LABEL_MAX) continue;
      const label = text.slice(labelStart, labelEnd);
      if (!isPrivateLabel(label)) continue;
      const headerEnd = labelEnd + DASHES.length;

      const endLine = END + label + DASHES;
      const endAt = firstAfter(ends, headerEnd);
      const terminated = endAt !== undefined && endAt - begin <= BLOCK_MAX && text.startsWith(endLine, endAt);
      const blockEnd = terminated ? endAt + endLine.length : unterminatedEnd(text, headerEnd + 1);

      const header = text.slice(headerEnd, Math.min(blockEnd, headerEnd + HEADER_WINDOW));
      const encrypted = label.includes("ENCRYPTED") || /Proc-Type:[ \t]{0,4}4,ENCRYPTED/.test(header);
      from = Math.max(from, blockEnd);
      if (encrypted !== wantEncrypted) continue;

      out.push({ start: begin, end: blockEnd, facts: terminated ? [] : [{ kind: "unterminated-block" }] });
    }
    return out;
  },
};
