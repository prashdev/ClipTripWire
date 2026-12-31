import { DEFAULT_LIMITS } from "./limits.js";
import { readHtml } from "./html-reader.js";
import { scan } from "./scan.js";
export const HTML_RULE_ID = "hidden-text.concealed-html";
const SENTENCE_WORDS = 8;
const PHRASE_RULE = "hidden-text.instruction-phrase";
const squash = (text) => text.replace(/\s+/g, " ").trim();
const wordCount = (text) => (text === "" ? 0 : text.split(" ").length);
function trips(hidden, regions, options) {
    const { hardLimitChars: _limit, ...scanOptions } = options;
    const inner = scan({ text: hidden }, scanOptions);
    const risky = inner.findings.filter((f) => f.severity === "high" || f.severity === "medium" || f.ruleId === PHRASE_RULE);
    return { status: inner.status, tripped: regions.filter((r) => risky.some((f) => f.spans.some((s) => s.start < r.to && s.end > r.from))) };
}
export function scanHtml(input, options = {}) {
    if (options.packs && !options.packs.includes("hidden-text"))
        return { status: "complete", findings: [] };
    if (options.disabledRules?.includes(HTML_RULE_ID))
        return { status: "complete", findings: [] };
    if (input.html.length > (options.hardLimitChars ?? DEFAULT_LIMITS.htmlHardLimitChars))
        return { status: "skipped", findings: [] };
    const { visible, hidden, regions } = readHtml(input.html);
    if (regions.length === 0)
        return { status: "complete", findings: [] };
    const seen = squash(visible);
    const plain = input.intoPlainField ? squash(input.text) : "";
    const relevant = regions.filter((r) => {
        const text = squash(hidden.slice(r.from, r.to));
        if (text === "")
            return false;
        if (input.intoPlainField && !plain.includes(text))
            return false;
        return !(wordCount(text) >= SENTENCE_WORDS && seen.includes(text));
    });
    if (relevant.length === 0)
        return { status: "complete", findings: [] };
    const { status, tripped } = trips(hidden, relevant, options);
    if (tripped.length > 0)
        return { status, findings: [finding("high", tripped, input.html)] };
    const long = relevant.filter((r) => !r.onlyIfRisky && wordCount(squash(hidden.slice(r.from, r.to))) >= SENTENCE_WORDS);
    return { status, findings: long.length > 0 ? [finding("low", long, input.html)] : [] };
}
function finding(severity, regions, html) {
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
        return { start: r.start, end: r.end, line, column: r.start - lineStart + 1, role: "match", label: "html" };
    });
    const facts = [...new Set(regions.map((r) => r.technique))].map((t) => ({ kind: `hidden-by-${t}` }));
    return {
        ruleId: HTML_RULE_ID,
        packId: "hidden-text",
        packVersion: "0.2.0",
        category: "hidden-text",
        severity,
        confidence: severity === "high" ? "high" : "low",
        title: severity === "high" ? "Risky text hidden from view in this copy" : "Text hidden from view in this copy",
        explanation: severity === "high"
            ? "The page you copied from kept some text out of sight, for example off screen or in the colour of its background, and that text trips another check, such as a command, a secret or an instruction to an AI assistant. You would paste it without having seen it."
            : "The page you copied from kept some text out of sight. It trips no other check, and pages often do this for screen readers, so it may be harmless.",
        spans,
        facts,
        remedies: [],
        sensitive: false,
    };
}
export function concealedText(html, finding) {
    const { visible, hidden, regions } = readHtml(html);
    const spans = new Set(finding.spans.map((s) => s.start));
    let words = "";
    let last = null;
    for (const r of regions) {
        if (!spans.has(r.start))
            continue;
        if (last && r.from > last.to && hidden.slice(last.to, r.from).trim() !== "")
            words += " … ";
        else if (last)
            words += hidden.slice(last.to, r.from);
        words += hidden.slice(r.from, r.to);
        last = r;
    }
    return { hidden: squash(words), visible: squash(visible) };
}
export function visibleText(html) {
    return readHtml(html).visible.trim();
}
function occurrences(text, words) {
    const out = [];
    const first = words[0] ?? "";
    for (let start = text.indexOf(first); start !== -1 && out.length < 2; start = text.indexOf(first, start + 1)) {
        let at = start;
        const all = words.every((w, i) => {
            if (i > 0)
                while (at < text.length && /\s/.test(text.charAt(at)))
                    at++;
            if (!text.startsWith(w, at))
                return false;
            at += w.length;
            return true;
        });
        if (all)
            out.push({ start, end: at });
    }
    return out;
}
export function withoutHidden(text, html, options = {}) {
    const { visible, hidden, regions } = readHtml(html);
    const unsure = regions.filter((r) => r.onlyIfRisky);
    const risky = unsure.length > 0 ? trips(hidden, unsure, options).tripped : [];
    let out = text;
    for (const r of regions) {
        if (r.onlyIfRisky && !risky.includes(r))
            continue;
        const words = squash(hidden.slice(r.from, r.to)).split(" ").filter(Boolean);
        if (words.length === 0)
            continue;
        const found = occurrences(out, words);
        if (found.length > 1)
            return visible.trim();
        const hit = found[0];
        if (!hit)
            continue;
        const spaced = /\s$/.test(out.slice(0, hit.start)) && /^\s/.test(out.slice(hit.end));
        out = out.slice(0, hit.start) + out.slice(hit.end + (spaced ? 1 : 0));
    }
    return out;
}
