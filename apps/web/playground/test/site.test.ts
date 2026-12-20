// Checks that the landing page, the playground page and the README agree
// with what is live, and that both pages carry the metadata, links and
// accessibility basics they promise. The live rule counts come from the
// engine itself, so the copy cannot drift from it unnoticed.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { rulePacks } from "../../../../packages/core/src/index.ts";
import { ROOT, readText } from "./helpers.ts";

const PAGES = {
  landing: readText("ClipTripWire/index.html"),
  playground: readText("apps/web/playground/index.html"),
};
const README = readText("README.md");
const SITE = "https://prashdev.github.io/ClipTripWire/";

const count = (pack: string) => rulePacks.find((p) => p.id === pack)?.ruleIds.length ?? 0;
const LIVE = { secrets: count("secrets"), commands: count("commands"), hidden: count("hidden-text") };
const TOTAL = LIVE.secrets + LIVE.commands + LIVE.hidden;

const FOOTER_LINKS = [
  "https://github.com/prashdev/ClipTripWire",
  "https://github.com/prashdev/ClipTripWire/blob/main/PRIVACY.md",
  "https://github.com/prashdev/ClipTripWire/blob/main/SECURITY.md",
  "https://github.com/prashdev/ClipTripWire/blob/main/docs/roadmap.md",
  "https://github.com/prashdev/ClipTripWire/issues/new?template=false-positive.md",
];

function meta(html: string, attr: "name" | "property", key: string): string | undefined {
  const re = new RegExp(`<meta ${attr}="${key.replace(/[.:]/g, "\\$&")}" content="([^"]*)"`);
  return re.exec(html)?.[1];
}

function footer(html: string): string {
  return /<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? "";
}

describe("live and planned claims", () => {
  it("the engine has the packs the copy describes", () => {
    assert.deepEqual(LIVE, { secrets: 19, commands: 10, hidden: 5 });
  });

  it("the landing page's status strip gives the live counts and names what is planned", () => {
    const strip = /<aside class="strip"[\s\S]*?<\/aside>/.exec(PAGES.landing)?.[0] ?? "";
    assert.ok(strip, "there is a status strip");
    for (const n of [LIVE.secrets, LIVE.commands, LIVE.hidden]) assert.match(strip, new RegExp(`\\b${n}\\b`));
    for (const planned of ["personal data", "lookalike links", "address swaps"]) assert.match(strip.toLowerCase(), new RegExp(planned));
    assert.ok(PAGES.landing.indexOf('class="strip"') < PAGES.landing.indexOf("<h1"), "the strip comes before the headline");
  });

  it("the landing page says warns, not stops, and does not imply personal data is checked today", () => {
    const lede = /<p class="lede">([\s\S]*?)<\/p>/.exec(PAGES.landing)?.[1] ?? "";
    assert.match(lede, /warns you/);
    assert.doesNotMatch(PAGES.landing, /stops you/);
    assert.doesNotMatch(lede, /personal/);
    assert.match(PAGES.landing, new RegExp(`runs all ${TOTAL} rules`));
  });

  it("the personal-data example is labelled Planned", () => {
    const card = /<article class="card[^"]*">\s*<h3>Personal data[\s\S]*?<\/article>/.exec(PAGES.landing)?.[0] ?? "";
    assert.ok(card, "the personal-data card exists");
    assert.match(card, /Planned/);
  });

  it("no page or README says nothing exists yet", () => {
    for (const text of [PAGES.landing, PAGES.playground, README]) {
      assert.doesNotMatch(text, /none of these exist yet|nothing to install yet|no app to install yet/i);
    }
  });

  it("the README table marks secrets, commands and hidden characters live, and the rest planned", () => {
    const row = (check: string) => new RegExp(`^\\| ${check} \\| (Live|Planned)`, "m").exec(README)?.[1];
    assert.equal(row("Secrets"), "Live");
    assert.equal(row("Pasted commands"), "Live");
    assert.equal(row("Hidden characters"), "Live");
    assert.equal(row("Personal data"), "Planned");
    assert.equal(row("Lookalike links"), "Planned");
    assert.equal(row("Address swaps"), "Planned");
  });

  it("the playground counts the rules the engine has", () => {
    const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    assert.match(PAGES.playground, new RegExp(`none of the ${TOTAL === 34 ? "thirty-four" : String(TOTAL)} fired`));
    assert.match(PAGES.playground, new RegExp(`${words[LIVE.hidden] ?? LIVE.hidden} hidden-text rules`, "i"));
    assert.match(PAGES.playground, new RegExp(`${words[LIVE.commands] ?? LIVE.commands} command rules`, "i"));
  });

  it("masking is described as rule and length, with no characters shown", () => {
    assert.doesNotMatch(PAGES.landing, /first four characters/);
    assert.match(PAGES.landing, /rule's name and (its|their) length/);
  });

  it("the playground offers the safer copies the core supports and says what they leave", () => {
    for (const id of ["copy-redact", "copy-defang", "copy-clean"]) assert.match(PAGES.playground, new RegExp(`id="${id}"`));
    assert.match(PAGES.playground, /phrases aimed at AI assistants/i);
  });
});

for (const [name, html] of Object.entries(PAGES)) {
  describe(`${name} page`, () => {
    it("has social preview metadata pointing at the site's own image", () => {
      assert.ok(meta(html, "property", "og:title"));
      assert.ok((meta(html, "property", "og:description") ?? "").length > 40);
      assert.equal(meta(html, "property", "og:image"), `${SITE}og.png`);
      assert.ok(meta(html, "property", "og:image:alt"));
      assert.match(meta(html, "property", "og:url") ?? "", /^https:\/\/prashdev\.github\.io\/ClipTripWire\//);
      assert.equal(meta(html, "name", "twitter:card"), "summary_large_image");
      assert.ok(meta(html, "name", "theme-color"));
    });

    it("has a favicon, a viewport and en-GB language", () => {
      assert.match(html, /<link rel="icon" href="data:image\/svg\+xml,/);
      assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
      assert.match(html, /<html lang="en-GB">/);
    });

    it("loads nothing from another origin and has no analytics or forms", () => {
      for (const m of html.matchAll(/\b(?:src|href)="([^"]*)"/g)) {
        const url = m[1] ?? "";
        const tag = html.slice(html.lastIndexOf("<", m.index), m.index);
        if (tag.startsWith("<a ")) continue; // navigation, not a resource
        if (/rel="canonical"/.test(tag)) continue;
        assert.doesNotMatch(url, /^(https?:)?\/\//, `${name} loads ${url}`);
      }
      assert.doesNotMatch(html, /<form\b|<iframe\b|gtag|google-analytics|plausible|umami|matomo/i);
    });

    it("has one h1 and never skips a heading level", () => {
      const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
      assert.equal(levels.filter((l) => l === 1).length, 1);
      for (let i = 1; i < levels.length; i++) {
        assert.ok((levels[i] ?? 0) <= (levels[i - 1] ?? 0) + 1, `h${levels[i - 1]} is followed by h${levels[i]}`);
      }
    });

    it("gives every button a type and every link some text", () => {
      for (const m of html.matchAll(/<button\b([^>]*)>/g)) assert.match(m[1] ?? "", /type="button"/);
      for (const m of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
        const label = (m[1] ?? "").replace(/<[^>]*>/g, "").trim();
        assert.ok(label.length > 0 || /aria-label="/.test(m[0]), `empty link: ${m[0].slice(0, 60)}`);
      }
    });

    it("has a skip link and a visible keyboard focus style", () => {
      assert.match(html, /<a class="skip" href="#/);
      const css = name === "landing" ? html : readText("apps/web/playground/play.css");
      assert.match(css, /:focus-visible\{outline:3px solid/);
    });

    it("links to GitHub, privacy, security, the roadmap and false-positive reports in the footer", () => {
      const foot = footer(html);
      for (const href of FOOTER_LINKS) assert.ok(foot.includes(`href="${href}"`), `${name} footer lacks ${href}`);
      assert.match(foot, /Report a false positive/);
    });
  });
}

describe("site assets", () => {
  it("has a 1200 by 630 PNG preview image", () => {
    const png = readFileSync(join(ROOT, "ClipTripWire", "og.png"));
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    assert.equal(view.getUint32(16), 1200);
    assert.equal(view.getUint32(20), 630);
  });

  it("has the false-positive issue template the footer links to", () => {
    const path = join(ROOT, ".github", "ISSUE_TEMPLATE", "false-positive.md");
    assert.ok(existsSync(path));
    const template = readFileSync(path, "utf8");
    assert.match(template, /synthetic/i);
    assert.match(template, /never paste a real secret/i);
  });
});
