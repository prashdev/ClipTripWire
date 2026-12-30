// scan(): the engine's entry point. Pure and synchronous. Holds the clip only
// for the duration of the call and returns offsets, never text.

import secretsPack from "../rules/secrets.json" with { type: "json" };
import commandsPack from "../rules/commands.json" with { type: "json" };
import hiddenTextPack from "../rules/hidden-text.json" with { type: "json" };
import { loadPack, type CompiledRule } from "./engine/compile.ts";
import { DEFAULT_LIMITS } from "./limits.ts";
import { isHighSurrogate, LineIndex } from "./text.ts";
import { InertLines } from "./inert-lines.ts";
import type {
  Confidence,
  Finding,
  RulePackInfo,
  ScanInput,
  ScanOptions,
  ScanResult,
  Severity,
  SkippedRule,
} from "./types.ts";
import type { RawMatch } from "./engine/builtins/index.ts";

const PACKS: ReadonlyMap<string, CompiledRule[]> = new Map([
  ["secrets", loadPack(secretsPack)],
  ["commands", loadPack(commandsPack)],
  ["hidden-text", loadPack(hiddenTextPack)],
]);

/** A rule's title, for naming it when there is no finding to hand. Null for an unknown rule. */
export function ruleTitle(ruleId: string): string | null {
  for (const rules of PACKS.values()) for (const r of rules) if (r.rule.id === ruleId) return r.rule.title;
  return null;
}

export const rulePacks: readonly RulePackInfo[] = [...PACKS.entries()].map(([id, rules]) => ({
  id,
  version: rules[0]?.packVersion ?? "0.0.0",
  ruleIds: rules.map((r) => r.rule.id),
}));

const SEVERITY_RANK: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3 };
const CONFIDENCE_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

interface Candidate {
  compiled: CompiledRule;
  match: RawMatch;
  severity: Severity;
  order: number;
}

function selectRules(options: ScanOptions): CompiledRule[] {
  const packIds = options.packs ?? [...PACKS.keys()];
  const rules = packIds.flatMap((id) => PACKS.get(id) ?? []);
  // Stable sort keeps pack order within the same cost.
  return rules.map((r, i) => ({ r, i })).sort((a, b) => a.r.cost - b.r.cost || a.i - b.i).map(({ r }) => r);
}

/** Raises severity where a rule's boost condition holds (architecture section 4.1). */
function applyBoosts(candidates: Candidate[]): void {
  const byRule = new Map<string, number[]>();
  for (const c of candidates) {
    const list = byRule.get(c.compiled.rule.id) ?? [];
    list.push(c.match.start, c.match.end);
    byRule.set(c.compiled.rule.id, list);
  }
  for (const c of candidates) {
    for (const boost of c.compiled.rule.boost ?? []) {
      const others = byRule.get(boost.rule) ?? [];
      for (let i = 0; i < others.length; i += 2) {
        const start = others[i] ?? 0;
        const end = others[i + 1] ?? 0;
        const gap = Math.max(start - c.match.end, c.match.start - end, 0);
        if (gap <= boost.within && SEVERITY_RANK[boost.severity] > SEVERITY_RANK[c.severity]) {
          c.severity = boost.severity;
        }
      }
    }
  }
}

/**
 * Where findings of the same category overlap, keeps the more specific one:
 * higher confidence, then higher severity, then the rule that comes first in
 * its pack. Findings of different categories are all kept, so a secret inside
 * a command is reported as well as the command.
 */
function resolveOverlaps(all: Candidate[]): Candidate[] {
  const byCategory = new Map<string, Candidate[]>();
  for (const c of all) {
    const list = byCategory.get(c.compiled.rule.category) ?? [];
    list.push(c);
    byCategory.set(c.compiled.rule.category, list);
  }
  const kept = [...byCategory.values()].flatMap(resolveWithin);
  return kept.sort((a, b) => a.match.start - b.match.start || a.order - b.order);
}

function resolveWithin(candidates: Candidate[]): Candidate[] {
  const ranked = [...candidates].sort(
    (a, b) =>
      CONFIDENCE_RANK[b.compiled.rule.confidence] - CONFIDENCE_RANK[a.compiled.rule.confidence] ||
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      a.order - b.order ||
      a.match.start - b.match.start,
  );
  const kept: Candidate[] = []; // sorted by start, non-overlapping
  for (const c of ranked) {
    let lo = 0;
    let hi = kept.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((kept[mid]?.match.start ?? 0) < c.match.start) lo = mid + 1;
      else hi = mid;
    }
    const before = kept[lo - 1];
    const after = kept[lo];
    if (before && before.match.end > c.match.start) continue;
    if (after && after.match.start < c.match.end) continue;
    kept.splice(lo, 0, c);
  }
  return kept;
}

function shortName(ruleId: string): string {
  return ruleId.slice(ruleId.indexOf(".") + 1);
}

function toFinding(c: Candidate, lines: LineIndex): Finding {
  const { rule, packId, packVersion } = c.compiled;
  const { line, column } = lines.at(c.match.start);
  const finding: Finding = {
    ruleId: rule.id,
    packId,
    packVersion,
    category: rule.category,
    severity: c.severity,
    confidence: rule.confidence,
    title: rule.title,
    explanation: rule.explanation,
    spans: [{ start: c.match.start, end: c.match.end, line, column, role: "match" }],
    facts: c.match.facts ?? [],
    remedies: [...rule.remedies],
    sensitive: rule.sensitive,
  };
  if (rule.remedies.includes("redact")) {
    finding.redaction = { start: c.match.start, end: c.match.end, replacement: `[redacted: ${shortName(rule.id)}]` };
  }
  return finding;
}

export function scan(input: ScanInput, options: ScanOptions = {}): ScanResult {
  const clock = options.clock ?? Date.now;
  const started = clock();
  const budgetMs = options.budgetMs ?? DEFAULT_LIMITS.budgetMs;
  const maxChars = options.maxChars ?? DEFAULT_LIMITS.maxChars;
  const hardLimit = options.hardLimitChars ?? DEFAULT_LIMITS.hardLimitChars;
  const disabled = new Set(options.disabledRules ?? []);
  const rules = selectRules(options);
  const text = input.text;
  const total = text.length;

  if (total > hardLimit) {
    return {
      status: "skipped",
      findings: [],
      coverage: {
        charsScanned: 0,
        charsTotal: total,
        rulesRun: [],
        rulesSkipped: rules.map((r) => ({ ruleId: r.rule.id, reason: "size" })),
      },
      durationMs: clock() - started,
    };
  }

  let scanLength = Math.min(total, maxChars);
  if (scanLength < total && isHighSurrogate(text.charCodeAt(scanLength - 1))) scanLength--;
  const scanned = scanLength < total ? text.slice(0, scanLength) : text;
  let status: ScanResult["status"] = scanLength < total ? "partial" : "complete";

  const rulesRun: string[] = [];
  const rulesSkipped: SkippedRule[] = [];
  const candidates: Candidate[] = [];
  const inert = new InertLines(scanned);

  rules.forEach((compiled, order) => {
    const id = compiled.rule.id;
    if (disabled.has(id)) {
      rulesSkipped.push({ ruleId: id, reason: "disabled" });
      return;
    }
    if (clock() - started > budgetMs) {
      rulesSkipped.push({ ruleId: id, reason: "budget" });
      status = "partial";
      return;
    }
    const isCommand = compiled.rule.category === "command";
    for (const match of compiled.find(scanned)) {
      if (isCommand && inert.covers(match.start)) continue;
      candidates.push({ compiled, match, severity: compiled.rule.severity, order });
    }
    rulesRun.push(id);
  });

  applyBoosts(candidates);
  const kept = resolveOverlaps(candidates);
  const lines = kept.length > 0 ? new LineIndex(scanned) : null;
  const findings = lines ? kept.map((c) => toFinding(c, lines)) : [];

  return {
    status,
    findings,
    coverage: { charsScanned: scanLength, charsTotal: total, rulesRun, rulesSkipped },
    durationMs: clock() - started,
  };
}
