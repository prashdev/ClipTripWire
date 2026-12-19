// The defang remedy (architecture section 5.1). For every line that holds a
// finding offering `defang`, it:
//
// - puts `# ` before the first non-blank character, unless the line already
//   starts with `#`;
// - rewrites links so they no longer work: `https://` becomes `hxxps://`,
//   `http://` becomes `hxxp://`, `ftp://` becomes `fxp://`, and each `.` in
//   the host becomes `[.]`;
// - wraps the characters that would still start a command in a shell that
//   does not treat `#` as a comment (zsh with interactive comments off, cmd)
//   in brackets: `|` becomes `[|]`, likewise `;`, `&`, `<`, `>` and the
//   backtick, and `$(` becomes `$[(]`.
//
// The result is meant to be read or shared, not run. Lines without such a
// finding are left exactly as they were.

import type { Finding, RemedyChange } from "./types.ts";
import { isBlank } from "./engine/builtins/command-text.ts";

const ACTIVE = new Set(["|", ";", "&", "<", ">", "`"]);
const LINK = /\b(https?|ftp):\/\/([^\s/?#"'<>()[\]{}|;&`\\]{1,512})/gi;

function lineStartAt(text: string, offset: number): number {
  return text.lastIndexOf("\n", offset - 1) + 1;
}

function lineEndAt(text: string, offset: number): number {
  const end = text.indexOf("\n", offset);
  return end === -1 ? text.length : end;
}

function defangLine(text: string, start: number, end: number, ruleId: string, out: RemedyChange[]): void {
  let first = start;
  while (first < end && (isBlank(text.charCodeAt(first)) || text.charCodeAt(first) === 13)) first++;
  if (first === end) return;
  if (text[first] !== "#") out.push({ start: first, end: first, replacement: "# ", ruleId });

  const line = text.slice(start, end);
  for (const m of line.matchAll(LINK)) {
    const at = start + m.index;
    const scheme = (m[1] ?? "").toLowerCase();
    if (scheme === "ftp") out.push({ start: at + 1, end: at + 2, replacement: "x", ruleId });
    else out.push({ start: at + 1, end: at + 3, replacement: "xx", ruleId });

    const authority = m[2] ?? "";
    const hostStart = at + m[0].length - authority.length + authority.lastIndexOf("@") + 1;
    for (let k = hostStart; k < at + m[0].length; k++) {
      if (text[k] === ".") out.push({ start: k, end: k + 1, replacement: "[.]", ruleId });
    }
  }

  for (let k = start; k < end; k++) {
    const c = text[k] ?? "";
    const bracketed = text[k - 1] === "[" && text[k + 1] === "]";
    if (ACTIVE.has(c) && !bracketed) out.push({ start: k, end: k + 1, replacement: `[${c}]`, ruleId });
    else if (c === "(" && text[k - 1] === "$") out.push({ start: k, end: k + 1, replacement: "[(]", ruleId });
  }
}

/** Builds the defang changes for `findings`. Offsets must already be checked against `text`. */
export function defangChanges(text: string, findings: readonly Finding[]): RemedyChange[] {
  const lines = new Map<number, { end: number; ruleId: string }>();
  for (const finding of findings) {
    if (!finding.remedies.includes("defang")) continue;
    for (const span of finding.spans) {
      let start = lineStartAt(text, span.start);
      while (start <= span.end && start <= text.length) {
        const end = lineEndAt(text, start);
        if (!lines.has(start)) lines.set(start, { end, ruleId: finding.ruleId });
        if (end >= span.end || end === text.length) break;
        start = end + 1;
      }
    }
  }

  const changes: RemedyChange[] = [];
  for (const [start, { end, ruleId }] of lines) defangLine(text, start, end, ruleId, changes);
  return changes;
}
