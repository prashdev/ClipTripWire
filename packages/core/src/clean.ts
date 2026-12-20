// The clean and remove-lines remedies (architecture section 5.1).
//
// clean removes hidden characters inside each finding that offers it. A span
// made only of hidden characters (a tag run, an invisible run) is removed
// whole. A span with visible text in it (the stretch between bidi controls)
// loses only its bidi controls, tag characters and invisible characters;
// joiners and variation selectors there are kept, since emoji may need them.
//
// remove-lines removes every line that holds a finding offering it, with its
// line break.

import type { Finding, RemedyChange } from "./types.ts";
import { isBidiControl, isHidden, isInvisible, isTag } from "./hidden-chars.ts";

export function cleanChanges(text: string, findings: readonly Finding[]): RemedyChange[] {
  const removed = new Map<number, { end: number; ruleId: string }>();
  for (const finding of findings) {
    if (!finding.remedies.includes("clean")) continue;
    for (const span of finding.spans) {
      const piece = text.slice(span.start, span.end);
      const allHidden = Array.from(piece).every((ch) => isHidden(ch.codePointAt(0) ?? 0));
      let i = span.start;
      while (i < span.end) {
        const cp = text.codePointAt(i) ?? 0;
        const size = cp > 0xffff ? 2 : 1;
        const remove = allHidden || isBidiControl(cp) || isTag(cp) || isInvisible(cp);
        if (remove && !removed.has(i)) removed.set(i, { end: i + size, ruleId: finding.ruleId });
        i += size;
      }
    }
  }

  // Join neighbouring removals from the same finding into one change.
  const changes: RemedyChange[] = [];
  for (const [start, { end, ruleId }] of [...removed.entries()].sort((a, b) => a[0] - b[0])) {
    const last = changes[changes.length - 1];
    if (last && last.end === start && last.ruleId === ruleId) last.end = end;
    else changes.push({ start, end, replacement: "", ruleId });
  }
  return changes;
}

export function removeLineChanges(text: string, findings: readonly Finding[]): RemedyChange[] {
  const lines = new Map<number, { end: number; ruleId: string }>();
  for (const finding of findings) {
    if (!finding.remedies.includes("remove-lines")) continue;
    for (const span of finding.spans) {
      let start = text.lastIndexOf("\n", span.start - 1) + 1;
      for (;;) {
        let end = text.indexOf("\n", start);
        if (end === -1) end = text.length;
        if (!lines.has(start)) lines.set(start, { end, ruleId: finding.ruleId });
        if (end >= span.end || end === text.length) break;
        start = end + 1;
      }
    }
  }

  // A line takes its own line break with it; the last line takes the one before it.
  const ranges = [...lines.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([start, { end, ruleId }]) =>
      end < text.length ? { start, end: end + 1, ruleId } : { start: Math.max(0, start - 1), end, ruleId },
    );
  const changes: RemedyChange[] = [];
  for (const r of ranges) {
    const last = changes[changes.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else changes.push({ start: r.start, end: r.end, replacement: "", ruleId: r.ruleId });
  }
  return changes;
}
