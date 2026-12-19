// Evaluates one rule pack against its synthetic fixtures and builds a report
// with precision and recall per rule, every false positive, every miss, and
// the false-positive risks the fixtures do not cover (architecture 10.4).
//
// Only the pack's own rules run, and only expectations for its own rules
// count, so each report measures one pack. The core tests check that packs
// do not fire on each other's fixtures.
//
// The fixtures are written by the same people who wrote the rules. These
// numbers are targets checked against our own examples, not a measure of
// real-world accuracy, and must not be published as one (decision D12).

import { writeFileSync } from "node:fs";
import { scan } from "../../packages/core/src/index.ts";

export interface EvalFixture {
  id: string;
  kind: "positive" | "negative" | "known-false-positive";
  description: string;
  text: string;
  /** Expected findings: rule ID and the exact text the span must cover. */
  expect: { ruleId: string; text: string }[];
  why?: string;
}

export interface EvalPack {
  pack: string;
  version: string;
  rules: { id: string; targets: { recall: number } }[];
}

export interface Risks {
  falsePositives: Record<string, readonly string[]>;
  falseNegatives: Record<string, readonly string[]>;
}

interface RuleStats {
  tp: number;
  fp: number;
  knownFp: number;
  fn: number;
}

export function evaluatePack(title: string, pack: EvalPack, fixtures: readonly EvalFixture[], risks: Risks): { report: string; failures: string[] } {
  const ruleIds = new Set(pack.rules.map((r) => r.id));
  const stats = new Map<string, RuleStats>(pack.rules.map((r) => [r.id, { tp: 0, fp: 0, knownFp: 0, fn: 0 }]));
  const targets = new Map<string, number>(pack.rules.map((r) => [r.id, r.targets.recall]));
  const falsePositives: { fixture: EvalFixture; ruleId: string; known: boolean }[] = [];
  const misses: { fixture: EvalFixture; ruleId: string }[] = [];
  const durations: number[] = [];

  const statsFor = (ruleId: string): RuleStats => {
    let s = stats.get(ruleId);
    if (!s) {
      s = { tp: 0, fp: 0, knownFp: 0, fn: 0 };
      stats.set(ruleId, s);
    }
    return s;
  };

  for (const fixture of fixtures) {
    const result = scan({ text: fixture.text }, { packs: [pack.pack] });
    durations.push(result.durationMs);
    const expected = fixture.kind === "positive" ? fixture.expect.filter((e) => ruleIds.has(e.ruleId)) : [];

    for (const finding of result.findings) {
      const span = finding.spans[0];
      const text = span ? fixture.text.slice(span.start, span.end) : "";
      const hit = expected.findIndex((e) => e.ruleId === finding.ruleId && e.text === text);
      if (hit !== -1) {
        statsFor(finding.ruleId).tp++;
        expected.splice(hit, 1);
        continue;
      }
      const known = fixture.kind === "known-false-positive" && fixture.expect.some((e) => e.ruleId === finding.ruleId);
      const s = statsFor(finding.ruleId);
      if (known) s.knownFp++;
      else s.fp++;
      falsePositives.push({ fixture, ruleId: finding.ruleId, known });
    }
    for (const e of expected) {
      statsFor(e.ruleId).fn++;
      misses.push({ fixture, ruleId: e.ruleId });
    }
  }

  const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);
  const lines: string[] = [];
  const out = (line = "") => lines.push(line);

  const counts = { positive: 0, negative: 0, "known-false-positive": 0 };
  for (const f of fixtures) counts[f.kind]++;
  let totalTp = 0;
  let totalFp = 0;
  let totalKnown = 0;
  let totalFn = 0;
  for (const s of stats.values()) {
    totalTp += s.tp;
    totalFp += s.fp;
    totalKnown += s.knownFp;
    totalFn += s.fn;
  }

  const sorted = [...durations].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? 0;

  out(`# ${title} pack evaluation (pack ${pack.version})`);
  out();
  out("> These figures come from synthetic fixtures written by the same people who wrote the rules.");
  out("> They check the rules against their targets. They are **not** a measure of real-world accuracy");
  out("> and must not be quoted as one (decision D12).");
  out();
  out(`Fixtures: ${fixtures.length} (${counts.positive} positive, ${counts.negative} near-miss negative, ${counts["known-false-positive"]} known false positive).`);
  out();
  out("## Overall");
  out();
  out("| Measure | Value |");
  out("| --- | --- |");
  out(`| True positives | ${totalTp} |`);
  out(`| False positives, known and accepted | ${totalKnown} |`);
  out(`| False positives, unexpected | ${totalFp} |`);
  out(`| Missed | ${totalFn} |`);
  out(`| Precision, counting known false positives | ${pct(totalTp, totalTp + totalFp + totalKnown)} |`);
  out(`| Precision, unexpected false positives only | ${pct(totalTp, totalTp + totalFp)} |`);
  out(`| Recall | ${pct(totalTp, totalTp + totalFn)} |`);
  out(`| Scan time per fixture, median / 99th percentile | ${median} ms / ${p99} ms |`);
  out();
  out("## Per rule");
  out();
  out("| Rule | TP | FP (known) | FP (unexpected) | Missed | Precision | Recall | Recall target | Result |");
  out("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");

  const failures: string[] = [];
  for (const [ruleId, s] of stats) {
    const target = targets.get(ruleId) ?? 0;
    const denominator = s.tp + s.fn;
    let result = "meets target";
    if (denominator === 0) {
      result = "no positives";
      failures.push(`${ruleId} has no positive fixtures`);
    } else if (s.tp / denominator < target) {
      result = "BELOW TARGET";
      failures.push(`${ruleId} recall ${pct(s.tp, denominator)} is below its target ${(target * 100).toFixed(0)}%`);
    }
    if (s.fp > 0) {
      result += ", unexpected FP";
      failures.push(`${ruleId} has ${s.fp} unexpected false positive(s)`);
    }
    out(
      `| \`${ruleId}\` | ${s.tp} | ${s.knownFp} | ${s.fp} | ${s.fn} | ${pct(s.tp, s.tp + s.fp + s.knownFp)} | ${pct(s.tp, denominator)} | ${(target * 100).toFixed(0)}% | ${result} |`,
    );
  }

  out();
  out("## False positives found in the fixtures");
  out();
  if (falsePositives.length === 0) out("None.");
  for (const fp of falsePositives) {
    const label = fp.known ? "known, accepted" : "UNEXPECTED";
    out(`- **${fp.fixture.id}** flagged by \`${fp.ruleId}\` (${label}): ${fp.fixture.description}.`);
    if (fp.fixture.why) out(`  ${fp.fixture.why}`);
  }

  out();
  out("## Missed");
  out();
  if (misses.length === 0) out("None.");
  for (const miss of misses) out(`- **${miss.fixture.id}**: expected \`${miss.ruleId}\` (${miss.fixture.description}).`);

  out();
  out("## False-positive risks the fixtures do not cover");
  out();
  out("Cases likely to be flagged wrongly in real use, which no fixture measures yet:");
  out();
  for (const [ruleId, list] of Object.entries(risks.falsePositives)) {
    for (const risk of list) out(`- \`${ruleId}\`: ${risk}`);
  }

  out();
  out("## Known gaps (likely misses)");
  out();
  for (const [ruleId, list] of Object.entries(risks.falseNegatives)) {
    for (const gap of list) out(`- \`${ruleId}\`: ${gap}`);
  }

  out();
  out(failures.length === 0 ? "**Result: pass.**" : `**Result: fail.**\n\n${failures.map((f) => `- ${f}`).join("\n")}`);

  return { report: lines.join("\n") + "\n", failures };
}

/** Prints the report, writes it if `--write <file>` was given, and sets the exit code. */
export function runEvaluation(result: { report: string; failures: string[] }): void {
  console.log(result.report);
  const writeIndex = process.argv.indexOf("--write");
  const writePath = writeIndex === -1 ? undefined : process.argv[writeIndex + 1];
  if (writePath) writeFileSync(writePath, result.report, "utf8");
  if (result.failures.length > 0) process.exitCode = 1;
}
