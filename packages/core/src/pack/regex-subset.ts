// The project's own parser for the regex subset allowed in rule packs
// (architecture section 4.4). It is an allowlist: anything it does not
// recognise is an issue. It never asks whether JavaScript would accept a
// pattern, only whether the pattern is inside the subset.

const MAX_PATTERN_LENGTH = 512;
const MAX_REPEAT = 256;
const MAX_GROUP_REPEAT = 16;
const MAX_GROUP_DEPTH = 3;
const MAX_BRANCHES = 64;
const ESCAPABLE = "^$\\.*+?()[]{}|/";
const PROPERTY = /^(?:Script|Script_Extensions|sc|scx|General_Category|gc)=[A-Za-z_]{1,40}$/;

type AtomKind = "char" | "class" | "group" | "assertion";

interface Atom {
  kind: AtomKind;
  containsQuantifier: boolean;
}

class Parser {
  private i = 0;
  private readonly p: string;
  readonly issues: string[] = [];

  constructor(pattern: string) {
    this.p = pattern;
  }

  run(): string[] {
    if (this.p.length > MAX_PATTERN_LENGTH) this.issues.push(`pattern is over ${MAX_PATTERN_LENGTH} characters`);
    this.alternation(0);
    if (this.i < this.p.length) this.issues.push(`unexpected '${this.p[this.i]}' at ${this.i}`);
    return this.issues;
  }

  private peek(): string | undefined {
    return this.p[this.i];
  }

  /** Returns whether the alternation contains any quantifier. */
  private alternation(depth: number): boolean {
    let branches = 1;
    let hasQuantifier = this.sequence(depth);
    while (this.peek() === "|") {
      this.i++;
      branches++;
      hasQuantifier = this.sequence(depth) || hasQuantifier;
    }
    if (branches > MAX_BRANCHES) this.issues.push(`more than ${MAX_BRANCHES} alternatives in one group`);
    return hasQuantifier;
  }

  private sequence(depth: number): boolean {
    let hasQuantifier = false;
    while (this.i < this.p.length && this.peek() !== "|" && this.peek() !== ")") {
      const atom = this.atom(depth);
      if (atom.containsQuantifier) hasQuantifier = true;
      if (this.quantifier(atom)) hasQuantifier = true;
    }
    return hasQuantifier;
  }

  /** Parses an optional quantifier after `atom`. Returns whether there was one. */
  private quantifier(atom: Atom): boolean {
    const c = this.peek();
    if (c === "*" || c === "+") {
      this.issues.push(`unbounded quantifier '${c}' at ${this.i}; use {n,m} with m <= ${MAX_REPEAT}`);
      this.i++;
      return true;
    }
    if (c !== "?" && c !== "{") return false;

    let max: number;
    if (c === "?") {
      this.i++;
      max = 1;
    } else {
      const parsed = this.braces();
      if (parsed === null) return true;
      max = parsed;
    }
    if (this.peek() === "?") {
      this.issues.push(`lazy quantifier at ${this.i}`);
      this.i++;
    }
    if (atom.kind === "assertion") this.issues.push("quantifier on an anchor or word boundary");
    if (atom.kind === "group") {
      if (atom.containsQuantifier) this.issues.push("quantified group contains a quantifier");
      if (max > MAX_GROUP_REPEAT) this.issues.push(`quantified group repeats more than ${MAX_GROUP_REPEAT} times`);
    }
    return true;
  }

  /** Parses {n} or {n,m}. Returns m, or null after recording an issue. */
  private braces(): number | null {
    const start = this.i;
    const match = /^\{(\d{1,4})(?:(,)(\d{0,4}))?\}/.exec(this.p.slice(this.i, this.i + 12));
    if (!match) {
      this.issues.push(`malformed or unescaped '{' at ${start}`);
      this.i++;
      return null;
    }
    this.i += match[0].length;
    const n = Number(match[1]);
    if (match[2] && !match[3]) {
      this.issues.push(`open-ended quantifier at ${start}`);
      return null;
    }
    const m = match[3] ? Number(match[3]) : n;
    if (n > m) this.issues.push(`quantifier minimum is above maximum at ${start}`);
    if (m > MAX_REPEAT) this.issues.push(`quantifier maximum ${m} is over ${MAX_REPEAT}`);
    return m;
  }

  private atom(depth: number): Atom {
    const c = this.peek();
    switch (c) {
      case "(":
        return this.group(depth);
      case "[":
        this.characterClass();
        return { kind: "class", containsQuantifier: false };
      case "\\":
        return { kind: this.escape(false), containsQuantifier: false };
      case "^":
      case "$":
        this.i++;
        return { kind: "assertion", containsQuantifier: false };
      case ".":
        this.issues.push("'.' is not allowed; write the character class you mean");
        break;
      case "*":
      case "+":
      case "?":
        this.issues.push(`nothing to repeat at ${this.i}`);
        break;
      case "{":
      case "}":
      case "]":
        this.issues.push(`unescaped '${c}' at ${this.i}`);
        break;
      default:
        break;
    }
    this.i++;
    return { kind: "char", containsQuantifier: false };
  }

  private group(depth: number): Atom {
    const start = this.i;
    if (this.p.startsWith("(?:", this.i)) {
      this.i += 3;
    } else {
      this.issues.push(`only non-capturing groups '(?:' are allowed (at ${start})`);
      this.i++;
      if (this.peek() === "?") this.i += this.p[this.i + 1] === "<" ? 3 : 2;
    }
    if (depth + 1 > MAX_GROUP_DEPTH) this.issues.push(`groups nested more than ${MAX_GROUP_DEPTH} deep`);
    const containsQuantifier = this.alternation(depth + 1);
    if (this.peek() === ")") this.i++;
    else this.issues.push(`unterminated group starting at ${start}`);
    return { kind: "group", containsQuantifier };
  }

  private characterClass(): void {
    const start = this.i;
    this.i++;
    if (this.peek() === "^") this.i++;
    let items = 0;
    while (this.i < this.p.length && this.peek() !== "]") {
      if (this.peek() === "[") {
        this.issues.push(`nested '[' in character class at ${this.i}`);
        this.i++;
      } else if (this.peek() === "\\") {
        this.escape(true);
      } else {
        this.i++;
      }
      items++;
    }
    if (this.peek() !== "]") {
      this.issues.push(`unterminated character class starting at ${start}`);
      return;
    }
    if (items === 0) this.issues.push(`empty character class at ${start}`);
    this.i++;
  }

  private escape(inClass: boolean): AtomKind {
    const at = this.i;
    this.i++;
    const c = this.peek();
    if (c === undefined) {
      this.issues.push("trailing backslash");
      return "char";
    }
    this.i++;
    if ("dDwWsS".includes(c)) return "class";
    if ((c === "b" || c === "B") && !inClass) return "assertion";
    if (c === "n" || c === "r" || c === "t") return "char";
    if (ESCAPABLE.includes(c) || (c === "-" && inClass)) return "char";
    if (c === "p" || c === "P") {
      const close = this.p.indexOf("}", this.i);
      const name = this.peek() === "{" && close !== -1 ? this.p.slice(this.i + 1, close) : "";
      if (!PROPERTY.test(name)) {
        this.issues.push(`property escape at ${at} must be Script, Script_Extensions or General_Category`);
        return "class";
      }
      this.i = close + 1;
      return "class";
    }
    this.issues.push(`escape '\\${c}' at ${at} is not allowed`);
    return "char";
  }
}

/** Returns a list of issues; empty means the pattern is inside the subset. */
export function checkRegexSubset(pattern: string): string[] {
  const issues = new Parser(pattern).run();
  if (issues.length === 0) {
    try {
      new RegExp(pattern, "u");
    } catch {
      issues.push("pattern does not compile with the u flag");
    }
  }
  return issues;
}
