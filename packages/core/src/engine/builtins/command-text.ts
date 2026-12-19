// Small helpers shared by the command built-ins. Every scan here looks at most
// LOOKAHEAD code units ahead of where it starts, so each built-in stays linear
// in the length of the text.

/** How far a built-in reads ahead of a trigger word, in UTF-16 code units. */
export const LOOKAHEAD = 500;

/** Space, tab and the Unicode spaces used to pad a command out of view. */
export function isBlank(c: number): boolean {
  return (
    c === 32 ||
    c === 9 ||
    c === 0xa0 ||
    (c >= 0x2000 && c <= 0x200b) ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000 ||
    c === 0x2800 || // Braille pattern blank
    c === 0x3164 || // Hangul filler
    c === 0xffa0
  );
}

/**
 * If a line continuation starts at `i` (a backslash for POSIX shells, a
 * backtick for PowerShell, then LF or CRLF), returns the index after it.
 * Otherwise -1.
 */
export function continuationEnd(text: string, i: number): number {
  const c = text.charCodeAt(i);
  if (c !== 92 && c !== 96) return -1;
  if (text.charCodeAt(i + 1) === 10) return i + 2;
  if (text.charCodeAt(i + 1) === 13 && text.charCodeAt(i + 2) === 10) return i + 3;
  return -1;
}

/** Skips blanks and line continuations from `i`, up to `limit`. */
export function skipBlanks(text: string, i: number, limit: number): number {
  while (i < limit) {
    if (isBlank(text.charCodeAt(i))) {
      i++;
      continue;
    }
    const next = continuationEnd(text, i);
    if (next === -1) break;
    i = next;
  }
  return i;
}

/** `;`, `&`, `|`, `(`, `)`, `<`, `>` and line ends: characters that end a plain word. */
function endsWord(c: number): boolean {
  return c === 59 || c === 38 || c === 124 || c === 40 || c === 41 || c === 60 || c === 62 || c === 10 || c === 13;
}

export interface Word {
  start: number;
  end: number;
}

/** Reads one unquoted word after any blanks. Null at a separator or `limit`. */
export function readWord(text: string, i: number, limit: number): Word | null {
  const start = skipBlanks(text, i, limit);
  let end = start;
  while (end < limit) {
    const c = text.charCodeAt(end);
    if (isBlank(c) || endsWord(c)) break;
    end++;
  }
  return end > start ? { start, end } : null;
}

/** The last path segment of a program name, lower-cased, without `.exe`. */
export function programName(word: string): string {
  const slash = Math.max(word.lastIndexOf("/"), word.lastIndexOf("\\"));
  const base = word.slice(slash + 1).toLowerCase();
  return base.endsWith(".exe") ? base.slice(0, -4) : base;
}

/**
 * From an opening bracket at `open`, returns the index after the matching
 * `)`, or -1 if it does not close within `limit`. Quotes are respected.
 */
export function closeParen(text: string, open: number, limit: number): number {
  let depth = 0;
  let quote = 0;
  for (let i = open; i < limit; i++) {
    const c = text.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
      continue;
    }
    if (c === 34 || c === 39) quote = c;
    else if (c === 40) depth++;
    else if (c === 41 && --depth === 0) return i + 1;
  }
  return -1;
}

/** Sorts matches and drops any that overlap an earlier one. */
export function dropOverlaps<T extends { start: number; end: number }>(matches: T[]): T[] {
  const sorted = [...matches].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: T[] = [];
  for (const m of sorted) {
    const last = out[out.length - 1];
    if (last && m.start < last.end) continue;
    out.push(m);
  }
  return out;
}
