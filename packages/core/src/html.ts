// The hidden-HTML check (architecture section 3.5, decision D18). Finds text
// in the HTML version of a copy that its inline styles hide, and scans that
// text with the enabled packs. What the hidden text says decides how serious
// it is, because harmless accessibility text is styled exactly like an attack.
//
//   high   the hidden text trips a rule, including wording aimed at an AI
//   low    a sentence or more that trips nothing
//   none   short text; text that is also visible; comments and white text
//          with no stated background, unless they trip a rule
//
// Differences between the two versions, links, alt text and aria labels are
// never findings. Like scan(), it returns positions and never text.

import { DEFAULT_LIMITS } from "./limits.ts";
import { readHtml, type HiddenRegion } from "./html-reader.ts";
import { scan } from "./scan.ts";
import type { Fact, Finding, ScanOptions, ScanStatus } from "./types.ts";

export const HTML_RULE_ID = "hidden-text.concealed-html";
const SENTENCE_WORDS = 8;
const PHRASE_RULE = "hidden-text.instruction-phrase";

export interface HtmlInput {
  /** The paste's text/plain and text/html. Held only for the call. */
  text: string;
  html: string;
  /** True when pasting into a plain text field, which receives text/plain only. */
  intoPlainField?: boolean;
}

export interface HtmlResult {
  /** Never treat "no findings" as checked unless this is "complete". */
  status: ScanStatus;
  /** None or one. Its spans are offsets into the HTML, labelled "html". */
  findings: Finding[];
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
const wordCount = (text: string) => (text === "" ? 0 : text.split(" ").length);

/** Says when the time for a piece of work is up. A copy with very many hidden pieces would otherwise freeze the page. */
function deadline(options: ScanOptions): () => boolean {
  const clock = options.clock ?? Date.now;
  const end = clock() + (options.budgetMs ?? DEFAULT_LIMITS.budgetMs);
  return () => clock() > end;
}

/** The regions whose text trips a rule, out of the hidden text scanned as a whole. */
function trips(hidden: string, regions: readonly HiddenRegion[], options: ScanOptions): { status: ScanStatus; tripped: HiddenRegion[] } {
  const { hardLimitChars: _limit, ...scanOptions } = options;
  const inner = scan({ text: hidden }, scanOptions);
  const risky = inner.findings.filter((f) => f.severity === "high" || f.severity === "medium" || f.ruleId === PHRASE_RULE);
  const spans = risky.flatMap((f) => f.spans).sort((a, b) => a.start - b.start);
  // Both lists are in order, so one pass is enough: `reached` is how far the spans that start before a region ends go.
  let next = 0;
  let reached = 0;
  const tripped = regions.filter((r) => {
    for (; next < spans.length && (spans[next]?.start ?? 0) < r.to; next++) reached = Math.max(reached, spans[next]?.end ?? 0);
    return reached > r.from;
  });
  return { status: inner.status, tripped };
}

export function scanHtml(input: HtmlInput, options: ScanOptions = {}): HtmlResult {
  if (options.packs && !options.packs.includes("hidden-text")) return { status: "complete", findings: [] };
  if (options.disabledRules?.includes(HTML_RULE_ID)) return { status: "complete", findings: [] };
  if (input.html.length > (options.hardLimitChars ?? DEFAULT_LIMITS.htmlHardLimitChars)) return { status: "skipped", findings: [] };

  const { visible, hidden, regions } = readHtml(input.html);
  if (regions.length === 0) return { status: "complete", findings: [] };
  const seen = squash(visible);
  const plain = input.intoPlainField ? squash(input.text) : "";
  const late = deadline(options);
  let unchecked = false;
  const relevant = regions.filter((r) => {
    if ((unchecked ||= late())) return false;
    const text = squash(hidden.slice(r.from, r.to));
    if (text === "") return false;
    if (input.intoPlainField && !plain.includes(text)) return false;
    // A sentence that is also visible is not concealed. Short pieces are kept: they may be parts of a split sentence.
    return !(wordCount(text) >= SENTENCE_WORDS && seen.includes(text));
  });
  if (relevant.length === 0) return { status: unchecked ? "partial" : "complete", findings: [] };

  const { status: scanned, tripped } = trips(hidden, relevant, options);
  const status = unchecked && scanned === "complete" ? "partial" : scanned;
  if (tripped.length > 0) return { status, findings: [finding("high", tripped, input.html)] };

  const long = relevant.filter((r) => !r.onlyIfRisky && wordCount(squash(hidden.slice(r.from, r.to))) >= SENTENCE_WORDS);
  return { status, findings: long.length > 0 ? [finding("low", long, input.html)] : [] };
}

function finding(severity: "high" | "low", regions: readonly HiddenRegion[], html: string): Finding {
  let line = 1;
  let lineStart = 0;
  let at = 0;
  const spans = regions.map((r) => {
    for (; at < r.start; at++) {
      if (html.charCodeAt(at) === 10) {
        line++;
        lineStart = at + 1;
      }
    }
    return { start: r.start, end: r.end, line, column: r.start - lineStart + 1, role: "match" as const, label: "html" };
  });
  const facts: Fact[] = [...new Set(regions.map((r) => r.technique))].map((t) => ({ kind: `hidden-by-${t}` as const }));
  return {
    ruleId: HTML_RULE_ID,
    packId: "hidden-text",
    packVersion: "0.2.0",
    category: "hidden-text",
    severity,
    confidence: severity === "high" ? "high" : "low",
    title: severity === "high" ? "Risky text hidden from view in this copy" : "Text hidden from view in this copy",
    explanation:
      severity === "high"
        ? "The page you copied from kept some text out of sight, for example off screen or in the colour of its background, and that text trips another check, such as a command, a secret or an instruction to an AI assistant. You would paste it without having seen it."
        : "The page you copied from kept some text out of sight. It trips no other check, and pages often do this for screen readers, so it may be harmless.",
    spans,
    facts,
    remedies: [],
    sensitive: false,
  };
}

/** The words a finding from scanHtml() is about, and the text a reader would have seen. Both are clip text: never log or store them. */
export function concealedText(html: string, finding: Finding): { hidden: string; visible: string } {
  const { visible, hidden, regions } = readHtml(html);
  const spans = new Set(finding.spans.map((s) => s.start));
  let words = "";
  let last: HiddenRegion | null = null;
  for (const r of regions) {
    if (!spans.has(r.start)) continue;
    if (last && r.from > last.to && hidden.slice(last.to, r.from).trim() !== "") words += " … ";
    else if (last) words += hidden.slice(last.to, r.from);
    words += hidden.slice(r.from, r.to);
    last = r;
  }
  return { hidden: squash(words), visible: squash(visible) };
}

/** The text of an HTML copy that its styles do not hide, for a paste that carries no plain text. */
export function visibleText(html: string): string {
  return readHtml(html).visible.trim();
}

/** The first two places `words` appears in `text`, allowing any white space between words. Null when time runs out. */
function occurrences(text: string, words: readonly string[], late: () => boolean): { start: number; end: number }[] | null {
  const out: { start: number; end: number }[] = [];
  const first = words[0] ?? "";
  for (let start = text.indexOf(first); start !== -1 && out.length < 2; start = text.indexOf(first, start + 1)) {
    if (late()) return null;
    let at = start;
    const all = words.every((w, i) => {
      if (i > 0) while (at < text.length && /\s/.test(text.charAt(at))) at++;
      if (!text.startsWith(w, at)) return false;
      at += w.length;
      return true;
    });
    if (all) out.push({ start, end: at });
  }
  return out;
}

/**
 * The plain text without what the HTML hides. Where a hidden piece appears
 * more than once in the plain text, so that it is unclear which copy is
 * hidden, or there is too much to match in the time allowed, it falls back to
 * the visible text of the HTML. White text with no
 * stated background is dropped only if it trips a rule: it may be readable.
 */
export function withoutHidden(text: string, html: string, options: ScanOptions = {}): string {
  const { visible, hidden, regions } = readHtml(html);
  const unsure = regions.filter((r) => r.onlyIfRisky);
  const risky = unsure.length > 0 ? trips(hidden, unsure, options).tripped : [];
  const late = deadline(options);
  let out = text;
  for (const r of regions) {
    if (r.onlyIfRisky && !risky.includes(r)) continue;
    const words = squash(hidden.slice(r.from, r.to)).split(" ").filter(Boolean);
    if (words.length === 0) continue;
    const found = occurrences(out, words, late);
    if (found === null || found.length > 1) return visible.trim();
    const hit = found[0];
    if (!hit) continue; // only in the HTML, so the plain text never had it
    const spaced = /\s$/.test(out.slice(0, hit.start)) && /^\s/.test(out.slice(hit.end));
    out = out.slice(0, hit.start) + out.slice(hit.end + (spaced ? 1 : 0));
  }
  return out;
}
