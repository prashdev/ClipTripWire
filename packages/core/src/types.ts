// Public types for the detector core. See docs/architecture.md section 3.

export type Category = "command" | "hidden-text" | "secret" | "pii" | "link" | "swap";
export type Severity = "info" | "low" | "medium" | "high";
export type Confidence = "low" | "medium" | "high";
export type RemedyKind = "redact" | "defang" | "clean" | "remove-lines";

export interface ScanContext {
  surface?: "playground" | "extension" | "desktop";
  destination?: "terminal" | "ai-chat" | "issue-tracker" | "chat" | "unknown";
}

export interface ScanInput {
  /** The clip as plain text. Held only by the caller; never copied into results. */
  text: string;
  context?: ScanContext;
}

export interface ScanOptions {
  /** Pack IDs to run. Default: every bundled pack. */
  packs?: string[];
  disabledRules?: string[];
  /** Time budget in milliseconds, checked between rules. */
  budgetMs?: number;
  /** Regex and built-in rules stop after this many UTF-16 code units. */
  maxChars?: number;
  /** Clips longer than this are not scanned at all. */
  hardLimitChars?: number;
  /** Clock in milliseconds. Injectable for tests. */
  clock?: () => number;
}

/**
 * Where a finding is. Offsets are UTF-16 code units, `end` exclusive.
 * Line and column are 1-based; column counts UTF-16 code units.
 */
export interface Span {
  start: number;
  end: number;
  line: number;
  column: number;
  role: "match" | "context";
  label?: string;
}

/** Non-sensitive evidence. Never quotes the clip. */
export interface Fact {
  kind:
    | "high-entropy"
    | "unterminated-block"
    | "near-related-secret"
    | `hidden-by-${"display" | "visibility" | "opacity" | "font-size" | "position" | "clipped" | "colour" | "comment"}`;
}

/** What `redact` would put in place of the span. Contains no clip text. */
export interface Redaction {
  start: number;
  end: number;
  replacement: string;
}

/**
 * A finding holds offsets into the caller's text, never the text itself.
 * Everything here is still sensitive (architecture section 3.4): do not log
 * or store it.
 */
export interface Finding {
  /** The finding's type, e.g. "secret.aws-access-key-id". */
  ruleId: string;
  packId: string;
  packVersion: string;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  title: string;
  explanation: string;
  spans: Span[];
  facts: Fact[];
  remedies: RemedyKind[];
  sensitive: boolean;
  /** Present when the rule offers the `redact` remedy. */
  redaction?: Redaction;
}

export type ScanStatus = "complete" | "partial" | "skipped";

export interface SkippedRule {
  ruleId: string;
  reason: "budget" | "size" | "disabled";
}

export interface ScanResult {
  /** Never show "no findings" unless this is "complete". */
  status: ScanStatus;
  findings: Finding[];
  coverage: {
    charsScanned: number;
    charsTotal: number;
    rulesRun: string[];
    rulesSkipped: SkippedRule[];
  };
  durationMs: number;
}

export interface RemedyChange {
  start: number;
  end: number;
  replacement: string;
  ruleId: string;
}

export interface RemedyResult {
  text: string;
  changes: RemedyChange[];
  /** The remedied text, scanned again, so the caller can show whether it is clean. */
  rescan: ScanResult;
}

export interface RulePackInfo {
  id: string;
  version: string;
  ruleIds: string[];
}
