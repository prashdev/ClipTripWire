// What the playground says and shows, as plain data. No DOM here, so the
// wording and the masking can be tested in Node.
//
// Two rules shape this file:
// - Never say a clip is safe. "No rule matched" plus what was checked.
// - Finding views hold no matched text. Only highlight segments, which are
//   built from the caller's text on demand and drawn straight away, contain
//   clip text, and sensitive matches are masked unless the user reveals them.

import { DEFAULT_LIMITS } from "../../../../packages/core/src/limits.ts";
import { showInvisible } from "../../../../packages/core/src/show-invisible.ts";
import type { Finding, ScanResult, Severity } from "../../../../packages/core/src/index.ts";

/** Hard stop for one scan in the worker (architecture section 9). */
export const TIMEOUT_MS = 250;

const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low", info: "Info" };

const n = (value: number) => value.toLocaleString("en-GB");
const plural = (count: number, one: string, many: string) => `${n(count)} ${count === 1 ? one : many}`;

export interface FindingView {
  index: number;
  ruleId: string;
  title: string;
  severity: Severity;
  severityLabel: string;
  explanation: string;
  /** "Line 3, column 31". */
  where: string;
}

export function findingViews(findings: readonly Finding[]): FindingView[] {
  return findings.map((f, index) => {
    const span = f.spans[0];
    return {
      index,
      ruleId: f.ruleId,
      title: f.title,
      severity: f.severity,
      severityLabel: SEVERITY_LABEL[f.severity],
      explanation: f.explanation,
      where: span ? `Line ${n(span.line)}, column ${n(span.column)}` : "",
    };
  });
}

/**
 * The rule's short name and the length, e.g. `[aws-secret-access-key, 40 characters]`.
 * No character of the secret is shown, so a masked highlight is safe on a
 * shared screen. The length counts characters, not UTF-16 units.
 */
export function maskSpan(value: string, ruleId: string): string {
  const name = ruleId.slice(ruleId.indexOf(".") + 1);
  return `[${name}, ${plural(Array.from(value).length, "character", "characters")}]`;
}

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "mark"; index: number; display: string; masked: boolean; severity: Severity };

/**
 * Splits `text` into plain runs and highlighted matches. Sensitive matches are
 * masked unless `reveal` is true. A finding that does not fit the text (the
 * text changed since the scan) is left out rather than drawn in the wrong place.
 * Hidden-text matches draw as nothing, so they are shown spelt out instead:
 * tag characters as the text they encode, other characters by name.
 *
 * Findings of different kinds can overlap, such as a password inside a
 * command. Where they do, the outer highlight is drawn and any sensitive
 * match inside it is masked within it, so masking never depends on which
 * highlight wins. An outer highlight that would cut a sensitive match in two
 * is not drawn; the sensitive match is drawn instead.
 */
export function segments(text: string, findings: readonly Finding[], reveal: boolean): Segment[] {
  const fits = (span: { start: number; end: number } | undefined): span is { start: number; end: number } =>
    !!span && span.start >= 0 && span.end <= text.length && span.start < span.end;
  const sensitive = findings.flatMap((f) => {
    const span = f.spans[0];
    return f.sensitive && fits(span) ? [{ start: span.start, end: span.end, ruleId: f.ruleId }] : [];
  });
  const cutsSensitive = (span: { start: number; end: number }) =>
    sensitive.some((s) => s.start < span.end && span.start < s.end && (s.start < span.start || s.end > span.end));

  const marks = findings
    .map((f, index) => ({ f, index, span: f.spans[0] }))
    .filter((m) => fits(m.span) && (m.f.sensitive || !cutsSensitive(m.span as { start: number; end: number })))
    .sort((a, b) => (a.span?.start ?? 0) - (b.span?.start ?? 0));

  const out: Segment[] = [];
  let cursor = 0;
  for (const { f, index, span } of marks) {
    if (!span || span.start < cursor) continue;
    if (span.start > cursor) out.push({ kind: "text", text: text.slice(cursor, span.start) });
    if (f.category === "hidden-text") {
      // Hidden text draws as nothing, so show what it is instead.
      out.push({ kind: "mark", index, display: showInvisible(text.slice(span.start, span.end)), masked: false, severity: f.severity });
    } else if (f.sensitive || reveal) {
      const matched = text.slice(span.start, span.end);
      const masked = f.sensitive && !reveal;
      out.push({ kind: "mark", index, display: masked ? maskSpan(matched, f.ruleId) : matched, masked, severity: f.severity });
    } else {
      const inside = sensitive.filter((s) => s.start >= span.start && s.end <= span.end).sort((a, b) => a.start - b.start);
      let display = "";
      let at = span.start;
      for (const s of inside) {
        if (s.start < at) continue;
        display += text.slice(at, s.start) + maskSpan(text.slice(s.start, s.end), s.ruleId);
        at = s.end;
      }
      display += text.slice(at, span.end);
      out.push({ kind: "mark", index, display, masked: inside.length > 0, severity: f.severity });
    }
    cursor = span.end;
  }
  if (cursor < text.length || out.length === 0) out.push({ kind: "text", text: text.slice(cursor) });
  return out;
}

export type CheckState =
  | { kind: "empty" }
  | { kind: "unchecked" }
  | { kind: "stale" }
  | { kind: "checking" }
  | { kind: "result"; result: ScanResult; ruleCount: number }
  | { kind: "timeout" }
  | { kind: "error"; code: string };

export type Tone = "idle" | "busy" | "complete" | "partial" | "skipped" | "error";

export interface StatusView {
  tone: Tone;
  /** One of: Not checked, Checking, Fully checked, Cut short, Skipped. */
  label: string;
  detail: string;
}

function resultStatus(result: ScanResult, ruleCount: number): StatusView {
  const found = result.findings.length;
  const foundText = found === 0 ? "No rule matched in the part that was checked." : `${plural(found, "finding", "findings")} in the part that was checked.`;
  const { charsScanned, charsTotal, rulesSkipped } = result.coverage;

  if (result.status === "skipped") {
    return {
      tone: "skipped",
      label: "Skipped",
      detail: `This text is ${n(charsTotal)} characters long. Anything over ${n(DEFAULT_LIMITS.hardLimitChars)} characters is too large to check, so none of it was checked.`,
    };
  }

  if (result.status === "partial") {
    const parts: string[] = [];
    if (charsScanned < charsTotal) {
      parts.push(`Only the first ${n(charsScanned)} of ${n(charsTotal)} characters were checked. Anything after that point was not checked.`);
    }
    const outOfTime = rulesSkipped.filter((r) => r.reason === "budget").length;
    if (outOfTime > 0) {
      parts.push(`The check ran out of time before ${plural(outOfTime, "rule", "rules")} of ${n(ruleCount)} could run.`);
    }
    parts.push(foundText);
    return { tone: "partial", label: "Cut short", detail: parts.join(" ") };
  }

  if (found === 0) {
    return {
      tone: "complete",
      label: "Fully checked",
      detail: `No rule matched. All ${n(ruleCount)} rules ran over the whole text. They look for specific formats, command shapes and hidden characters, so anything they do not know about would not be found.`,
    };
  }
  return {
    tone: "complete",
    label: "Fully checked",
    detail: `${plural(found, "finding", "findings")}. All ${n(ruleCount)} rules ran over the whole text.`,
  };
}

export function statusView(state: CheckState): StatusView {
  switch (state.kind) {
    case "empty":
      return { tone: "idle", label: "Not checked", detail: "Paste or type some text, or try one of the made-up clips." };
    case "unchecked":
      return { tone: "idle", label: "Not checked", detail: "Press Check, or Ctrl+Enter, to check this text. Pasting checks it straight away." };
    case "stale":
      return {
        tone: "idle",
        label: "Not checked",
        detail: "The text has changed since the last check. Press Check, or Ctrl+Enter, to check it again.",
      };
    case "checking":
      return { tone: "busy", label: "Checking", detail: "Checking in this tab." };
    case "result":
      return resultStatus(state.result, state.ruleCount);
    case "timeout":
      return {
        tone: "partial",
        label: "Cut short",
        detail: `The check took longer than ${n(TIMEOUT_MS)} ms and was stopped. No findings are shown, because rules that did not finish might have found something.`,
      };
    case "error":
      return {
        tone: "error",
        label: "Not checked",
        detail: `The checker stopped with error ${state.code}. Nothing was checked, and nothing was sent anywhere.`,
      };
  }
}

export type SaferKind = "redact" | "defang" | "clean";

/** Which safer copies would change something: one per remedy that a finding offers. */
export function saferActions(findings: readonly Finding[]): Record<SaferKind, boolean> {
  const offers = (kind: SaferKind) => findings.some((f) => f.remedies.includes(kind));
  return { redact: offers("redact"), defang: offers("defang"), clean: offers("clean") };
}

export const SAFER_LABEL: Record<SaferKind, string> = {
  redact: "Redacted version",
  defang: "Defanged version",
  clean: "Cleaned version",
};

/** What to say after a safer version is built. Every safer version has its secrets redacted first. */
export function saferStatus(kind: SaferKind, changes: number, rescan: ScanResult, original: ScanResult | null): string {
  const parts = [`${plural(changes, "change", "changes")} made.`];
  if (kind !== "redact") parts.push("Secrets are redacted in this version too.");
  if (original && original.status !== "complete") {
    parts.push("The original was not fully checked, so anything in the unchecked part was copied as it was.");
  }
  const name = SAFER_LABEL[kind].toLowerCase();
  if (rescan.status !== "complete") parts.push(`The ${name} could not be fully checked again.`);
  else if (rescan.findings.length === 0) parts.push(`Checked again: no rule matched in the ${name}.`);
  else parts.push(`Checked again: ${plural(rescan.findings.length, "rule still matches", "rules still match")}.`);
  return parts.join(" ");
}
