// Turns a validated pack into runnable rules. The engine re-validates every
// pack at load and refuses an invalid one with E_PACK_INVALID, rather than
// skipping a rule silently (architecture section 4.5).

import { CoreError } from "../errors.ts";
import type { Fact } from "../types.ts";
import type { CodepointsMatcher, KeywordsMatcher, Pack, Rule } from "../pack/schema.ts";
import { validatePack } from "../pack/validate.ts";
import { BUILTINS, type RawMatch } from "./builtins/index.ts";
import { VALIDATORS } from "./validators.ts";
import { isAsciiAlnum } from "../text.ts";

export interface CompiledRule {
  readonly rule: Rule;
  readonly packId: string;
  readonly packVersion: string;
  /** Cheaper matchers run first (architecture section 9). */
  readonly cost: number;
  find(text: string): RawMatch[];
}

const COST = { codepoints: 0, keywords: 1, regex: 2, builtin: 3 } as const;

function regexFinder(pattern: string, flags: string): (text: string) => RawMatch[] {
  const re = new RegExp(pattern, `gu${flags}`);
  return (text) => {
    const out: RawMatch[] = [];
    re.lastIndex = 0;
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      out.push({ start: m.index, end: m.index + m[0].length });
    }
    return out;
  };
}

function codepointsFinder(matcher: CodepointsMatcher): (text: string) => RawMatch[] {
  const ranges = matcher.ranges.map(([a, b]) => [parseInt(a, 16), parseInt(b, 16)] as const);
  const inRange = (cp: number) => ranges.some(([a, b]) => cp >= a && cp <= b);
  return (text) => {
    const out: RawMatch[] = [];
    let runStart = -1;
    let runLength = 0;
    let i = 0;
    while (i <= text.length) {
      const cp = i < text.length ? (text.codePointAt(i) ?? 0) : -1;
      const width = cp > 0xffff ? 2 : 1;
      if (cp >= 0 && inRange(cp)) {
        if (runStart === -1) runStart = i;
        runLength++;
      } else {
        if (runStart !== -1 && runLength >= matcher.minRun) out.push({ start: runStart, end: i });
        runStart = -1;
        runLength = 0;
      }
      i += width;
    }
    return out;
  };
}

function keywordsFinder(matcher: KeywordsMatcher): (text: string) => RawMatch[] {
  const flags = matcher.caseInsensitive ? "giu" : "gu";
  const res = matcher.words.map((w) => new RegExp(w.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), flags));
  const boundary = (c: number) => Number.isNaN(c) || !(isAsciiAlnum(c) || c === 95);
  return (text) => {
    const out: RawMatch[] = [];
    for (const re of res) {
      re.lastIndex = 0;
      for (let m = re.exec(text); m !== null; m = re.exec(text)) {
        const end = m.index + m[0].length;
        if (matcher.wholeWord && !(boundary(text.charCodeAt(m.index - 1)) && boundary(text.charCodeAt(end)))) continue;
        out.push({ start: m.index, end });
      }
    }
    return out.sort((a, b) => a.start - b.start);
  };
}

function compileRule(rule: Rule, pack: Pack): CompiledRule {
  const m = rule.match;
  let find: (text: string) => RawMatch[];
  switch (m.type) {
    case "regex":
      find = regexFinder(m.pattern, m.flags);
      break;
    case "codepoints":
      find = codepointsFinder(m);
      break;
    case "keywords":
      find = keywordsFinder(m);
      break;
    case "builtin": {
      const builtin = BUILTINS.get(m.name);
      if (!builtin) throw new CoreError("E_PACK_INVALID");
      const params = m.params ?? {};
      find = (text) => builtin.find(text, params);
      break;
    }
  }

  const validators = (rule.validators ?? []).map((name) => {
    const v = VALIDATORS.get(name);
    if (!v) throw new CoreError("E_PACK_INVALID");
    return v;
  });

  return {
    rule,
    packId: pack.pack,
    packVersion: pack.version,
    cost: COST[m.type],
    find: validators.length === 0
      ? find
      : (text) => find(text).filter((r) => validators.every((v) => v(text.slice(r.start, r.end)))),
  };
}

/** Validates and compiles a pack. Throws CoreError("E_PACK_INVALID") on any issue. */
export function loadPack(input: unknown): CompiledRule[] {
  if (validatePack(input).length > 0) throw new CoreError("E_PACK_INVALID");
  const pack = input as Pack;
  return pack.rules.map((rule) => compileRule(rule, pack));
}

export type { Fact };
