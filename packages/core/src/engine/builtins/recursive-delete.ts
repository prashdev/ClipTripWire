// Finds a recursive delete whose target is the whole system, a system folder
// or the home folder:
//
//   rm -rf /    rm -rf ~/*    rm -fr /etc    sudo rm -r -f "$HOME"
//   Remove-Item -Recurse C:\Windows\System32    rd /s /q C:\    del /s %SystemRoot%\*
//
// The text is split into simple commands at ; & | ( ) { } ` and line ends,
// respecting quotes and line continuations, and the delete must be the
// command word (after sudo, env and the like). So `echo "rm -rf /"` and a
// sentence that mentions the command are not matched. Folders below the
// listed ones, such as /var/lib/apt/lists/*, are not matched either.

import type { Builtin, RawMatch } from "./types.ts";
import { continuationEnd, isBlank, programName } from "./command-text.ts";

const MAX_WORDS = 64;

const PREFIXES = new Set(["sudo", "doas", "env", "command", "exec", "nohup", "time", "$", ">"]);
const PREFIX_OPTIONS_WITH_VALUE = new Set(["-u", "-g", "-C", "-D"]);
const CMD_DELETES = new Set(["rd", "rmdir", "del", "erase"]);
const PS_DELETES = new Set(["remove-item", "ri", "rd", "rmdir", "del", "erase"]);

const UNIX_SHORT_FLAGS = /^-[fiIrRdv]{1,6}$/;
const PS_RECURSE = /^-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?$/i;
const CMD_SWITCH = /^\/[a-z](?::\S{0,16})?$/i;

const UNIX_BROAD = new Set([
  "", "~", "$home", "${home}", "/bin", "/boot", "/dev", "/etc", "/home", "/lib", "/lib32", "/lib64", "/opt", "/proc",
  "/root", "/run", "/sbin", "/srv", "/sys", "/usr", "/usr/bin", "/usr/lib", "/usr/local", "/usr/sbin", "/var",
  "/var/lib", "/system", "/library", "/applications", "/users", "/private",
]);

const WINDOWS_BROAD = new Set([
  "c:\\windows", "c:\\windows\\system32", "c:\\users", "c:\\program files", "c:\\program files (x86)", "c:\\programdata",
  "%systemroot%", "%windir%", "%systemdrive%", "%userprofile%", "%programfiles%", "%systemroot%\\system32",
  "%windir%\\system32", "$env:systemroot", "$env:windir", "$env:systemdrive", "$env:userprofile", "$env:programfiles",
  "$env:systemroot\\system32", "$env:windir\\system32",
]);

interface Word {
  start: number;
  end: number;
  value: string;
}

function isUnixBroad(value: string): boolean {
  let v = value.toLowerCase();
  if (v.endsWith("/*")) v = v.slice(0, -2);
  while (v.endsWith("/")) v = v.slice(0, -1);
  return UNIX_BROAD.has(v) && !(v === "" && value === "");
}

function isWindowsBroad(value: string): boolean {
  let v = value.toLowerCase().replace(/\//g, "\\");
  if (v.endsWith("\\*.*")) v = v.slice(0, -4);
  else if (v.endsWith("\\*")) v = v.slice(0, -2);
  while (v.endsWith("\\")) v = v.slice(0, -1);
  if (/^[a-z]:$/.test(v)) return true;
  return WINDOWS_BROAD.has(v.replace(/^[a-z]:/, "c:"));
}

/** Checks one simple command. Returns the span from the delete to its broad target, or null. */
function checkCommand(words: Word[]): RawMatch | null {
  let i = 0;
  let afterPrefix = false;
  while (i < words.length) {
    const value = words[i]?.value ?? "";
    if (PREFIXES.has(value.toLowerCase())) {
      afterPrefix = true;
    } else if (afterPrefix && (value.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]{0,63}=/.test(value))) {
      if (PREFIX_OPTIONS_WITH_VALUE.has(value)) i++;
    } else {
      break;
    }
    i++;
  }
  const command = words[i];
  if (!command) return null;
  const name = programName(command.value);
  const isRm = name === "rm";
  const isCmd = CMD_DELETES.has(name);
  if (!isRm && !PS_DELETES.has(name)) return null;

  let recursive = false;
  let optionsEnded = false;
  const targets: Word[] = [];
  for (const word of words.slice(i + 1)) {
    const v = word.value;
    if (!optionsEnded && v === "--") {
      optionsEnded = true;
      continue;
    }
    if (!optionsEnded && v.startsWith("-") && v.length > 1) {
      if (v === "--recursive" || PS_RECURSE.test(v) || (isRm && UNIX_SHORT_FLAGS.test(v) && /[rR]/.test(v))) recursive = true;
      continue;
    }
    if (isCmd && CMD_SWITCH.test(v)) {
      if (v.toLowerCase() === "/s") recursive = true;
      continue;
    }
    targets.push(word);
  }
  if (!recursive) return null;
  const target = targets.find((t) => isUnixBroad(t.value) || isWindowsBroad(t.value));
  return target ? { start: command.start, end: target.end } : null;
}

function isSeparator(c: number): boolean {
  // ; & | ( ) { } ` and newline
  return c === 59 || c === 38 || c === 124 || c === 40 || c === 41 || c === 123 || c === 125 || c === 96 || c === 10;
}

export const recursiveDelete: Builtin = {
  name: "recursive-delete",
  params: {},

  find(text): RawMatch[] {
    const out: RawMatch[] = [];
    let words: Word[] = [];
    let word: Word | null = null;
    let quote = 0;

    const endWord = () => {
      if (word && words.length < MAX_WORDS) words.push(word);
      word = null;
    };
    const endCommand = () => {
      endWord();
      if (words.length > 0) {
        const match = checkCommand(words);
        if (match) out.push(match);
      }
      words = [];
    };

    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (quote !== 0) {
        if (c === quote) quote = 0;
        else if (word) word.value += text[i];
        if (word) word.end = i + 1;
        continue;
      }
      const next = continuationEnd(text, i);
      if (next !== -1) {
        endWord();
        i = next - 1;
        continue;
      }
      if (c === 13 || isBlank(c)) {
        endWord();
        continue;
      }
      if (isSeparator(c)) {
        endCommand();
        continue;
      }
      if (c === 35 && !word) {
        // A comment runs to the end of the line.
        const eol = text.indexOf("\n", i);
        endCommand();
        if (eol === -1) break;
        i = eol;
        continue;
      }
      if (!word) word = { start: i, end: i, value: "" };
      if (c === 34 || c === 39) quote = c;
      else word.value += text[i];
      word.end = i + 1;
    }
    endCommand();
    return out;
  },
};
