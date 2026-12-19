// Evaluates the secrets pack against its synthetic fixtures and reports
// precision and recall per rule, every false positive, every miss, and the
// false-positive risks the fixtures do not cover.
//
//   node tools/eval/secrets.ts                 print the report
//   node tools/eval/secrets.ts --write <file>  also write it to <file>
//
// Exit code 1 if any rule is below its recall target, or if any finding is a
// false positive that is not listed as a known one (architecture 10.4).
//
// The fixtures are written by the same people who wrote the rules. These
// numbers are targets checked against our own examples, not a measure of
// real-world accuracy, and must not be published as one (decision D12).

import { writeFileSync } from "node:fs";
import { scan } from "../../packages/core/src/index.ts";
import { secretFixtures, type SecretFixture } from "../../packages/core/fixtures/secrets.fixtures.ts";
import pack from "../../packages/core/rules/secrets.json" with { type: "json" };
import { UNCOVERED_RISKS } from "./secrets-risks.ts";

interface RuleStats {
  tp: number;
  fp: number;
  knownFp: number;
  fn: number;
}

interface FalsePositive {
  fixture: SecretFixture;
  ruleId: string;
  known: boolean;
}

interface Miss {
  fixture: SecretFixture;
  ruleId: string;
}

const stats = new Map<string, RuleStats>(pack.rules.map((r) => [r.id, { tp: 0, fp: 0, knownFp: 0, fn: 0 }]));
const targets = new Map<string, number>(pack.rules.map((r) => [r.id, r.targets.recall]));
const falsePositives: FalsePositive[] = [];
const misses: Miss[] = [];
const durations: number[] = [];

function statsFor(ruleId: string): RuleStats {
  let s = stats.get(ruleId);
  if (!s) {
    s = { tp: 0, fp: 0, knownFp: 0, fn: 0 };
    stats.set(ruleId, s);
  }
  return s;
}

for (const fixture of secretFixtures) {
  const result = scan({ text: fixture.text });
  durations.push(result.durationMs);
  const expected = fixture.kind === "positive" ? [...fixture.expect] : [];

  for (const finding of result.findings) {
    const span = finding.spans[0];
    const text = span ? fixture.text.slice(span.start, span.end) : "";
    const hit = expected.findIndex((e) => e.ruleId === finding.ruleId && e.secret === text);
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
const ratio = (n: number, d: number) => (d === 0 ? null : n / d);

const lines: string[] = [];
const out = (line = "") => lines.push(line);

const counts = { positive: 0, negative: 0, "known-false-positive": 0 };
for (const f of secretFixtures) counts[f.kind]++;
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

out(`# Secrets pack evaluation (pack ${pack.version})`);
out();
out("> These figures come from synthetic fixtures written by the same people who wrote the rules.");
out("> They check the rules against their targets. They are **not** a measure of real-world accuracy");
out("> and must not be quoted as one (decision D12).");
out();
out(`Fixtures: ${secretFixtures.length} (${counts.positive} positive, ${counts.negative} near-miss negative, ${counts["known-false-positive"]} known false positive).`);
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
  const recall = ratio(s.tp, s.tp + s.fn);
  let result = "meets target";
  if (recall === null) {
    result = "no positives";
    failures.push(`${ruleId} has no positive fixtures`);
  } else if (recall < target) {
    result = "BELOW TARGET";
    failures.push(`${ruleId} recall ${pct(s.tp, s.tp + s.fn)} is below its target ${(target * 100).toFixed(0)}%`);
  }
  if (s.fp > 0) {
    result += ", unexpected FP";
    failures.push(`${ruleId} has ${s.fp} unexpected false positive(s)`);
  }
  out(
    `| \`${ruleId}\` | ${s.tp} | ${s.knownFp} | ${s.fp} | ${s.fn} | ${pct(s.tp, s.tp + s.fp + s.knownFp)} | ${pct(s.tp, s.tp + s.fn)} | ${(target * 100).toFixed(0)}% | ${result} |`,
  );
}

out();
out("## False positives found in the fixtures");
out();
if (falsePositives.length === 0) {
  out("None.");
} else {
  for (const fp of falsePositives) {
    const label = fp.known ? "known, accepted" : "UNEXPECTED";
    out(`- **${fp.fixture.id}** flagged by \`${fp.ruleId}\` (${label}): ${fp.fixture.description}.`);
    if (fp.fixture.why) out(`  ${fp.fixture.why}`);
  }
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
for (const [ruleId, risks] of Object.entries(UNCOVERED_RISKS.falsePositives)) {
  for (const risk of risks) out(`- \`${ruleId}\`: ${risk}`);
}

out();
out("## Known gaps (likely misses)");
out();
for (const [ruleId, gaps] of Object.entries(UNCOVERED_RISKS.falseNegatives)) {
  for (const gap of gaps) out(`- \`${ruleId}\`: ${gap}`);
}

out();
out(failures.length === 0 ? "**Result: pass.**" : `**Result: fail.**\n\n${failures.map((f) => `- ${f}`).join("\n")}`);

const report = lines.join("\n") + "\n";
console.log(report);

const writeIndex = process.argv.indexOf("--write");
const writePath = writeIndex === -1 ? undefined : process.argv[writeIndex + 1];
if (writePath) writeFileSync(writePath, report, "utf8");

process.exitCode = failures.length === 0 ? 0 : 1;
