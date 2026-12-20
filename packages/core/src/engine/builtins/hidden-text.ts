// The three built-ins of the hidden-text pack. Each walks the text once.
//
// tag-text           runs of Unicode tag characters, except the tag sequences
//                    that spell a subdivision flag (England, Scotland, Wales)
// invisible-chars    runs of zero-width characters, joiners in places that do
//                    not need them, and variation selectors stacked together,
//                    with a run length between minRun and maxRun
// bidi-controls      bidirectional controls on a line that either overrides,
//                    leaves a control open, or has no right-to-left letters
//                    for the controls to arrange (Trojan Source)

import type { Builtin, RawMatch } from "./types.ts";
import { isBidiControl, isInvisible, isJoinable, isJoiner, isTag, isVariationSelector } from "../../hidden-chars.ts";

const WAVING_BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;

function cpAt(text: string, i: number): number {
  return i >= 0 && i < text.length ? (text.codePointAt(i) ?? -1) : -1;
}

/** The code point that ends just before `i`, or -1. */
function cpBefore(text: string, i: number): number {
  if (i <= 0) return -1;
  const low = text.charCodeAt(i - 1);
  if (low >= 0xdc00 && low <= 0xdfff && i >= 2) {
    const high = text.charCodeAt(i - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.codePointAt(i - 2) ?? -1;
  }
  return low;
}

const width = (cp: number) => (cp > 0xffff ? 2 : 1);

/** True for the tag run of a subdivision flag such as England's: lower-case letters or digits, then CANCEL TAG. */
function isFlagSequence(text: string, start: number, cps: number[]): boolean {
  if (cpBefore(text, start) !== WAVING_BLACK_FLAG) return false;
  if (cps.length < 3 || cps.length > 8 || cps[cps.length - 1] !== CANCEL_TAG) return false;
  return cps.slice(0, -1).every((cp) => (cp >= 0xe0061 && cp <= 0xe007a) || (cp >= 0xe0030 && cp <= 0xe0039));
}

export const tagText: Builtin = {
  name: "tag-text",
  params: { minRun: { type: "integer", min: 1, max: 1000 } },

  find(text, params): RawMatch[] {
    const minRun = (params["minRun"] as number | undefined) ?? 1;
    const out: RawMatch[] = [];
    let i = 0;
    while (i < text.length) {
      const cp = cpAt(text, i);
      if (!isTag(cp)) {
        i += width(cp);
        continue;
      }
      const start = i;
      const cps: number[] = [];
      while (i < text.length && isTag(cpAt(text, i))) {
        const c = cpAt(text, i);
        if (cps.length < 9) cps.push(c); // a flag sequence is at most 8 long
        i += 2;
      }
      const count = (i - start) / 2;
      if (count >= minRun && !(count <= 8 && isFlagSequence(text, start, cps))) out.push({ start, end: i });
    }
    return out;
  },
};

/** Decides whether a run of joiners and selectors is ordinary emoji or script spelling. */
function isLegitimateRun(text: string, start: number, end: number, cps: readonly number[]): boolean {
  const before = cpBefore(text, start);
  if (cps.length === 1 && cps[0] === 0xfeff && start === 0) return true; // byte order mark at the start
  if (cps.length === 1 && isVariationSelector(cps[0] ?? 0)) return before !== -1; // one selector after a character
  const last = cps[cps.length - 1] ?? 0;
  const first = cps[0] ?? 0;
  const shapeOk = (cps.length === 1 && isJoiner(first)) || (cps.length === 2 && isVariationSelector(first) && isJoiner(last));
  return shapeOk && isJoinable(before) && isJoinable(cpAt(text, end));
}

export const invisibleChars: Builtin = {
  name: "invisible-chars",
  params: {
    minRun: { type: "integer", min: 1, max: 1000, required: true },
    maxRun: { type: "integer", min: 1, max: 100000 },
  },

  find(text, params): RawMatch[] {
    const minRun = params["minRun"] as number;
    const maxRun = (params["maxRun"] as number | undefined) ?? Number.POSITIVE_INFINITY;
    const out: RawMatch[] = [];
    let i = 0;
    while (i < text.length) {
      let cp = cpAt(text, i);
      if (!(isInvisible(cp) || isJoiner(cp) || isVariationSelector(cp))) {
        i += width(cp);
        continue;
      }
      const start = i;
      const head: number[] = [];
      let count = 0;
      while (i < text.length && (isInvisible(cp) || isJoiner(cp) || isVariationSelector(cp))) {
        if (head.length < 3) head.push(cp);
        count++;
        i += width(cp);
        cp = cpAt(text, i);
      }
      if (count <= 2 && isLegitimateRun(text, start, i, head)) continue;
      if (count >= minRun && count <= maxRun) out.push({ start, end: i });
    }
    return out;
  },
};

const RIGHT_TO_LEFT =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
const OPENS_EMBEDDING = new Set([0x202a, 0x202b, 0x202d, 0x202e]);
const OPENS_ISOLATE = new Set([0x2066, 0x2067, 0x2068]);
const OVERRIDES = new Set([0x202d, 0x202e]);

function checkLine(text: string, start: number, end: number): RawMatch | null {
  let first = -1;
  let last = -1;
  let override = false;
  let broken = false;
  const stack: number[] = [];
  for (let i = start; i < end; i++) {
    const c = text.charCodeAt(i);
    if (!isBidiControl(c)) continue;
    if (first === -1) first = i;
    last = i + 1;
    if (OVERRIDES.has(c)) override = true;
    if (OPENS_EMBEDDING.has(c) || OPENS_ISOLATE.has(c)) stack.push(c);
    else if (c === 0x202c) {
      if (stack.length > 0 && OPENS_EMBEDDING.has(stack[stack.length - 1] ?? 0)) stack.pop();
      else broken = true;
    } else if (c === 0x2069) {
      // PDI closes the nearest isolate and any embeddings opened inside it.
      while (stack.length > 0 && !OPENS_ISOLATE.has(stack[stack.length - 1] ?? 0)) stack.pop();
      if (stack.length > 0) stack.pop();
      else broken = true;
    }
  }
  if (first === -1) return null;
  const unterminated = stack.length > 0;
  if (!override && !unterminated && !broken && RIGHT_TO_LEFT.test(text.slice(start, end))) return null;
  return unterminated ? { start: first, end: last, facts: [{ kind: "unterminated-block" }] } : { start: first, end: last };
}

export const bidiControls: Builtin = {
  name: "bidi-controls",
  params: {},

  find(text): RawMatch[] {
    const out: RawMatch[] = [];
    let start = 0;
    while (start <= text.length) {
      let end = text.indexOf("\n", start);
      if (end === -1) end = text.length;
      const match = checkLine(text, start, end);
      if (match) out.push(match);
      start = end + 1;
    }
    return out;
  },
};
