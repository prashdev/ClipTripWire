// Finds a download handed straight to a POSIX shell:
//
//   curl … | sh          wget -qO- … | sudo bash      curl … | tee f | bash
//   bash -c "$(curl …)"  bash <(curl …)               source <(wget -qO- …)
//
// Line continuations are followed. The pipe or substitution must come within
// LOOKAHEAD characters of the trigger word. curl piped into anything else
// (jq, python -m json.tool, a file) is not matched.

import type { Builtin, RawMatch } from "./types.ts";
import { closeParen, continuationEnd, dropOverlaps, isBlank, LOOKAHEAD, programName, readWord, skipBlanks } from "./command-text.ts";

export const SHELLS = ["sh", "bash", "zsh", "dash", "ksh"] as const;

const DOWNLOAD = /(?<![\w./\\-])(?:curl|wget)(?![\w.-])/gi;
const DOWNLOAD_AT = /^(?:curl|wget)(?![\w.-])/i;

/** Words that run the next word as the command: `sudo bash`, `env X=1 sh`. */
const PREFIXES = new Set(["sudo", "doas", "env", "command", "exec", "nohup", "time"]);
/** sudo options that take a value. */
const PREFIX_OPTIONS_WITH_VALUE = new Set(["-u", "-g", "-h", "-p", "-c", "-r", "-t", "-C", "-D"]);

function startsDownload(text: string, at: number, limit: number): boolean {
  const i = skipBlanks(text, at, limit);
  return DOWNLOAD_AT.test(text.slice(i, i + 5));
}

/**
 * Scans a pipeline that starts after a download word. Returns the end of the
 * shell word the download is piped into, or -1.
 */
function pipedIntoShell(text: string, from: number, shells: ReadonlySet<string>): number {
  const limit = Math.min(text.length, from + LOOKAHEAD);
  let quote = 0;
  let depth = 0;
  for (let i = from; i < limit; i++) {
    const c = text.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
      else if (c === 92 && quote === 34) i++;
      continue;
    }
    if (c === 34 || c === 39) {
      quote = c;
      continue;
    }
    const next = continuationEnd(text, i);
    if (next !== -1) {
      i = next - 1;
      continue;
    }
    if (c === 92) {
      i++;
      continue;
    }
    if (c === 38 && (text.charCodeAt(i - 1) === 62 || text.charCodeAt(i + 1) === 62)) continue; // 2>&1, &>
    if (c === 10 || c === 59 || c === 38) return -1; // newline, ; and &
    if (c === 35 && isBlank(text.charCodeAt(i - 1))) return -1; // a # comment
    if (c === 40) depth++;
    if (c === 41 && depth-- === 0) return -1; // end of an enclosing $( … )
    if (c !== 124) continue;
    if (text.charCodeAt(i + 1) === 124) return -1; // ||

    let word = readWord(text, i + 1, limit);
    let afterPrefix = false;
    while (word) {
      const name = text.slice(word.start, word.end);
      const lower = name.toLowerCase();
      if (PREFIXES.has(lower)) {
        afterPrefix = true;
      } else if (afterPrefix && (name.startsWith("-") || name.includes("="))) {
        if (PREFIX_OPTIONS_WITH_VALUE.has(name)) word = readWord(text, word.end, limit) ?? word;
      } else {
        break;
      }
      word = readWord(text, word.end, limit);
    }
    if (!word) return -1;
    if (shells.has(programName(text.slice(word.start, word.end)))) return word.end;
    i = word.end - 1;
  }
  return -1;
}

/**
 * After a shell word, looks for `-c "$(curl …)"`, `-c '`curl …`'` or
 * `<(curl …)` among its first few arguments. Returns the end of the
 * substitution, or -1.
 */
function runsSubstitution(text: string, from: number): number {
  const limit = Math.min(text.length, from + LOOKAHEAD);
  let i = from;
  for (let n = 0; n < 6; n++) {
    i = skipBlanks(text, i, limit);
    if (i >= limit) return -1;
    if (text.startsWith("<(", i)) {
      if (!startsDownload(text, i + 2, limit)) return -1;
      const end = closeParen(text, i + 1, limit);
      return end === -1 ? -1 : end;
    }
    const word = readWord(text, i, limit);
    if (!word) return -1;
    const value = text.slice(word.start, word.end);
    if (!value.startsWith("-")) return -1;
    i = word.end;
    if (value !== "-c") continue;

    i = skipBlanks(text, i, limit);
    const q = text.charCodeAt(i);
    if (q === 34 || q === 39) i++;
    if (text.startsWith("$(", i)) {
      if (!startsDownload(text, i + 2, limit)) return -1;
      return closeParen(text, i + 1, limit);
    }
    if (text.charCodeAt(i) === 96) {
      if (!startsDownload(text, i + 1, limit)) return -1;
      const close = text.indexOf("`", i + 1);
      return close !== -1 && close < limit ? close + 1 : -1;
    }
    return -1;
  }
  return -1;
}

function shellWords(shells: readonly string[]): RegExp {
  const names = [...shells, "source"].join("|");
  return new RegExp(`(?<![\\w./\\\\-])(?:/(?:usr/)?(?:local/)?bin/)?(?:${names})(?![\\w./-])`, "g");
}

export const shellPipeline: Builtin = {
  name: "shell-pipeline",
  params: {
    shells: { type: "string-list", required: true, minItems: 1, maxItems: SHELLS.length, itemPattern: /^(?:sh|bash|zsh|dash|ksh)$/ },
  },

  find(text, params): RawMatch[] {
    const list = params["shells"] as string[];
    const shells = new Set(list);
    const out: RawMatch[] = [];

    let reachedA = 0;
    for (const m of text.matchAll(DOWNLOAD)) {
      if (m.index < reachedA) continue;
      const end = pipedIntoShell(text, m.index + m[0].length, shells);
      if (end === -1) continue;
      out.push({ start: m.index, end });
      reachedA = end;
    }

    let reachedB = 0;
    for (const m of text.matchAll(shellWords(list))) {
      if (m.index < reachedB) continue;
      const end = runsSubstitution(text, m.index + m[0].length);
      if (end === -1) continue;
      out.push({ start: m.index, end });
      reachedB = end;
    }

    return dropOverlaps(out);
  },
};
