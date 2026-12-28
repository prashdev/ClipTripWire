// SYNTHETIC: tests over made-up HTML clips.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { scanHtml, withoutHidden, HTML_RULE_ID } from "../src/index.ts";
import { htmlFixtures } from "../fixtures/html.fixtures.ts";
import { STEADY } from "./helpers.ts";

const run = (f: (typeof htmlFixtures)[number]) => scanHtml({ text: f.text, html: f.html, intoPlainField: f.into === "plain-field" }, STEADY);

describe("hidden HTML text against synthetic fixtures", () => {
  for (const f of htmlFixtures) {
    it(`${f.kind}: ${f.id}`, () => {
      const result = run(f);
      assert.equal(result.status, "complete");
      if (f.expect === null) {
        assert.deepEqual(result.findings.map((x) => `${x.severity} ${x.facts.map((y) => y.kind)}`), []);
        return;
      }
      assert.equal(result.findings.length, 1, "one finding per paste, however many pieces are hidden");
      const finding = result.findings[0];
      assert.equal(finding?.ruleId, HTML_RULE_ID);
      assert.equal(finding?.severity, f.expect.severity);
      for (const t of f.expect.techniques) assert.ok(finding?.facts.some((x) => x.kind === `hidden-by-${t}`), `technique ${t}`);
      if (f.without !== undefined) assert.equal(withoutHidden(f.text, f.html), f.without);
    });
  }

  it("explains every known false positive, and none of them interrupts a paste", () => {
    for (const f of htmlFixtures.filter((x) => x.kind === "known-false-positive")) {
      assert.ok((f.why ?? "").length > 40, f.id);
      assert.equal(f.expect?.severity, "low", f.id);
    }
  });
});

describe("hidden HTML finding", () => {
  it("holds positions in the HTML and never the hidden text", () => {
    for (const f of htmlFixtures) {
      for (const finding of run(f).findings) {
        const json = JSON.stringify(finding).toLowerCase();
        assert.ok(!json.includes("pineapple") && !json.includes("curl") && !json.includes("harmless but"), f.id);
        for (const s of finding.spans) {
          assert.equal(s.label, "html");
          assert.ok(s.start >= 0 && s.end > s.start && s.end <= f.html.length);
        }
        assert.deepEqual(finding.remedies, [], "its positions are not in the plain text, so no text remedy may use them");
      }
    }
  });

  it("never leaves text that caused a high warning in the safer version", () => {
    for (const f of htmlFixtures.filter((x) => x.expect?.severity === "high")) {
      const safer = withoutHidden(f.text, f.html);
      assert.doesNotMatch(safer, /pineapple|curl|ignore pre/i, f.id);
      assert.deepEqual(scanHtml({ text: safer, html: f.html, intoPlainField: true }, STEADY).findings, [], f.id);
    }
  });

  it("runs only the packs that are on, and not at all when hidden text is off", () => {
    const f = htmlFixtures.find((x) => x.id === "html-page-command");
    assert.ok(f);
    const input = { text: f.text, html: f.html };
    assert.equal(scanHtml(input, { ...STEADY, packs: ["hidden-text", "commands"] }).findings[0]?.severity, "high");
    assert.notEqual(scanHtml(input, { ...STEADY, packs: ["hidden-text"] }).findings[0]?.severity, "high");
    assert.deepEqual(scanHtml(input, { ...STEADY, packs: ["commands"] }).findings, []);
  });
});

describe("HTML reader limits", () => {
  const big = (unit: string, n: number) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);

  it("reports HTML over the hard limit as skipped, never as clean", () => {
    const r = scanHtml({ text: "x", html: big("<b>x</b>", 5000) }, { ...STEADY, hardLimitChars: 4000 });
    assert.equal(r.status, "skipped");
  });

  it("stays quick on hostile markup of 1 MB", () => {
    const shapes: Record<string, string> = {
      "open tags": "<div>", "unclosed tag": "<div style=\"", "end tags": "</div>", "less-thans": "<", "comment starts": "<!--",
      "nested then text": "<b>a", "ampersands": "&", "attributes": "<a b=c d='e' ", "styles": "<i style=\"color:#fff;background:#fff\">a", "half entities": "&#x", "raw text": "<style>", "paragraphs": "<p style=\"display:none\">a",
    };
    for (const [name, unit] of Object.entries(shapes)) {
      const started = performance.now();
      scanHtml({ text: "x", html: big(unit, 1_000_000) }, { budgetMs: 60_000 });
      const ms = performance.now() - started;
      assert.ok(ms < 3000, `${name} took ${Math.round(ms)} ms`);
    }
  });

  it("does not throw on cut-off or malformed HTML", () => {
    for (const f of htmlFixtures) for (let i = 0; i < f.html.length; i += 7) scanHtml({ text: f.text, html: f.html.slice(0, i) }, STEADY);
  });
});
