// The closed rule-pack format (architecture section 4). Validation lives in
// validate.ts; these types describe a pack that has already passed it.

import type { Category, Confidence, RemedyKind, Severity } from "../types.ts";

export const CATEGORIES: readonly Category[] = ["command", "hidden-text", "secret", "pii", "link", "swap"];
export const SEVERITIES: readonly Severity[] = ["info", "low", "medium", "high"];
export const CONFIDENCES: readonly Confidence[] = ["low", "medium", "high"];
export const REMEDIES: readonly RemedyKind[] = ["redact", "defang", "clean", "remove-lines"];

export interface RegexMatcher {
  type: "regex";
  pattern: string;
  flags: "" | "i";
}

export interface CodepointsMatcher {
  type: "codepoints";
  ranges: [string, string][];
  minRun: number;
}

export interface KeywordsMatcher {
  type: "keywords";
  words: string[];
  caseInsensitive?: boolean;
  wholeWord?: boolean;
}

export interface BuiltinMatcher {
  type: "builtin";
  name: string;
  params?: Record<string, unknown>;
}

export type Matcher = RegexMatcher | CodepointsMatcher | KeywordsMatcher | BuiltinMatcher;

export interface Boost {
  when: "nearby";
  rule: string;
  within: number;
  severity: Severity;
}

export interface Rule {
  id: string;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  title: string;
  explanation: string;
  match: Matcher;
  validators?: string[];
  boost?: Boost[];
  remedies: RemedyKind[];
  sensitive: boolean;
  targets: { recall: number };
}

export interface Pack {
  schema: 1;
  pack: string;
  version: string;
  /** Module of synthetic fixtures for this pack, relative to packages/core. */
  fixtures: string;
  rules: Rule[];
}
