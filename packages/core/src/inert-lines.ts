// Decides whether a line is a comment that no shell would run, so that
// command rules can skip it. This is what lets the defang remedy's output
// scan clean, and keeps commented-out lines in scripts from being flagged.
//
// A line counts only if it starts with `#` and holds none of the characters
// that would still run a command in a shell that does not treat `#` as a
// comment: zsh with interactive comments off (the macOS default) and cmd run
// whatever follows `;`, `&`, `|` or a substitution on such a line. Those
// characters are allowed when wrapped in brackets, as defang writes them:
// `[|]`, `[;]`, `[&]`, `[<]`, `[>]`, `` [`] `` and `$[(]`.

import { isBlank } from "./engine/builtins/command-text.ts";
import { LineIndex } from "./text.ts";

const ACTIVE = new Set([124, 59, 38, 60, 62, 96]); // | ; & < > `

export function isInertLine(text: string, start: number, end: number): boolean {
  let i = start;
  while (i < end && isBlank(text.charCodeAt(i))) i++;
  if (text.charCodeAt(i) !== 35) return false;
  for (let k = i + 1; k < end; k++) {
    const c = text.charCodeAt(k);
    const bracketed = text.charCodeAt(k - 1) === 91 && text.charCodeAt(k + 1) === 93;
    if (ACTIVE.has(c) && !bracketed) return false;
    if (c === 40 && text.charCodeAt(k - 1) === 36) return false; // $(
  }
  return true;
}

/** Answers "is the line holding this offset inert?", checking each line once. */
export class InertLines {
  private readonly text: string;
  private lines: LineIndex | null = null;
  private readonly cache = new Map<number, boolean>();

  constructor(text: string) {
    this.text = text;
  }

  covers(offset: number): boolean {
    this.lines ??= new LineIndex(this.text);
    const { column } = this.lines.at(offset);
    const start = offset - column + 1;
    let inert = this.cache.get(start);
    if (inert === undefined) {
      let end = this.text.indexOf("\n", start);
      if (end === -1) end = this.text.length;
      inert = isInertLine(this.text, start, end);
      this.cache.set(start, inert);
    }
    return inert;
  }
}
