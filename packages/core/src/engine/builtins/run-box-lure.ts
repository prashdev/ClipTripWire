// Finds the shape of a fake "verification" paste: a line that starts with a
// program that runs commands (powershell, cmd, mshta, curl and so on), runs
// something, and ends in a comment that either reassures ("I am not a robot",
// "verification ID", a tick) or sits after a long run of padding. The Run box
// and narrow terminals show the end of a long line, so the padding pushes the
// real command out of view and leaves the comment showing.
//
// Reports the comment only. The command itself is reported by the other
// command rules, where one applies.

import type { Builtin, RawMatch } from "./types.ts";
import { isBlank, programName } from "./command-text.ts";

/** Padding before the comment at or above this length is suspicious on its own. */
const PADDING = 40;

const LAUNCHERS = new Set([
  "powershell", "pwsh", "cmd", "mshta", "msiexec", "rundll32", "regsvr32", "conhost", "wscript", "cscript",
  "bitsadmin", "certutil", "curl", "wget", "bash", "sh", "zsh", "osascript", "iex", "iwr", "irm",
]);

const LURES = [
  "not a robot", "not a bot", "i am human", "i'm human", "i am a human", "human verification",
  "verify you are human", "verify that you are human", "verification id", "verification code",
  "verification complete", "verification successful", "\u2705", "\u2714", "\u2611",
];

function isLure(comment: string): boolean {
  const lower = comment.toLowerCase().replace(/\s+/g, " ");
  return LURES.some((l) => lower.includes(l));
}

function paddingBefore(text: string, i: number, floor: number): number {
  let n = 0;
  while (i - 1 - n >= floor && isBlank(text.charCodeAt(i - 1 - n))) n++;
  return n;
}

/** Checks one line. Returns the comment's span, or null. */
function checkLine(text: string, start: number, end: number): RawMatch | null {
  let i = start;
  while (i < end && isBlank(text.charCodeAt(i))) i++;
  const q = text.charCodeAt(i);
  if (q === 34 || q === 39) i++;
  const programStart = i;
  while (i < end && !isBlank(text.charCodeAt(i)) && text.charCodeAt(i) !== 34 && text.charCodeAt(i) !== 39) i++;
  if (!LAUNCHERS.has(programName(text.slice(programStart, i)))) return null;
  const programEnd = i;

  let quote = 0;
  let marker = -1;
  let padFrom = -1;
  for (; i < end; i++) {
    const c = text.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
      continue;
    }
    if (c === 34 || c === 39) {
      quote = c;
    } else if (c === 35 && isBlank(text.charCodeAt(i - 1))) {
      marker = i;
      padFrom = i;
      break;
    } else if (c === 38) {
      let k = i + 1;
      if (text.charCodeAt(k) === 38) k++;
      while (k < end && isBlank(text.charCodeAt(k))) k++;
      const word = text.slice(k, k + 4).toLowerCase();
      if (word.startsWith("::") || (word.startsWith("rem") && (k + 3 === end || isBlank(text.charCodeAt(k + 3))))) {
        marker = k;
        padFrom = i;
        break;
      }
    }
  }
  if (marker === -1) return null;

  // There must be a command between the program and the comment.
  let hasCommand = false;
  for (let k = programEnd; k < padFrom; k++) {
    if (!isBlank(text.charCodeAt(k))) {
      hasCommand = true;
      break;
    }
  }
  if (!hasCommand) return null;

  let commentEnd = end;
  while (commentEnd > marker && isBlank(text.charCodeAt(commentEnd - 1))) commentEnd--;
  const padded = paddingBefore(text, padFrom, programEnd) >= PADDING;
  if (!padded && !isLure(text.slice(marker, commentEnd))) return null;
  return { start: marker, end: commentEnd };
}

export const runBoxLure: Builtin = {
  name: "run-box-lure",
  params: {},

  find(text): RawMatch[] {
    const out: RawMatch[] = [];
    let start = 0;
    while (start <= text.length) {
      let end = text.indexOf("\n", start);
      if (end === -1) end = text.length;
      const lineEnd = end > start && text.charCodeAt(end - 1) === 13 ? end - 1 : end;
      const match = checkLine(text, start, lineEnd);
      if (match) out.push(match);
      start = end + 1;
    }
    return out;
  },
};
