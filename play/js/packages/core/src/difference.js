import { HTML_RULE_ID } from "./html.js";
import { readHtml } from "./html-reader.js";
import { isBidiControl, isHidden, isInvisible, isTag } from "./hidden-chars.js";
import { WINDOW, drawer, findEdits } from "./preview.js";
import { showInvisible } from "./show-invisible.js";
import { characters } from "./mask.js";
const SHORT = 240;
const AROUND = 70;
const EXTRA_SHOWN = 150;
const FULL = 4000;
const BEFORE = 600;
const MAX_WAYS = 64;
const squeeze = (s) => s.replace(/\s+/g, "");
function claimedHost(text) {
    return /^(?:https?:\/\/)?((?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,63})(?:[/:?#]|$)/i.exec(text.trim())?.[1]?.toLowerCase() ?? null;
}
function mismatch(text, href) {
    const claimed = claimedHost(text);
    if (claimed === null || href === "" || href.startsWith("#"))
        return false;
    const real = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#]*@)?([^/:?#]+)/i.exec(href)?.[1]?.toLowerCase() ?? "";
    const bare = (h) => h.replace(/^www\./, "");
    return bare(real) !== bare(claimed);
}
function align(pieces, text) {
    const target = squeeze(text);
    let ways = new Map([[0, { held: null, sure: true }]]);
    for (const [i, piece] of pieces.entries()) {
        const want = squeeze(piece.text);
        if (want === "")
            continue;
        const next = new Map();
        const reach = (at, held, sure) => next.set(at, { held, sure: sure && !next.has(at) });
        for (const [at, way] of ways) {
            if (piece.hidden)
                reach(at, way.held, way.sure);
            if (target.startsWith(want, at))
                reach(at + want.length, piece.hidden ? { piece: i, before: way.held } : way.held, way.sure);
        }
        if (next.size === 0 || next.size > MAX_WAYS)
            return null;
        ways = next;
    }
    const end = ways.get(target.length);
    if (!end)
        return null;
    const held = new Set();
    for (let h = end.held; h; h = h.before)
        held.add(h.piece);
    return { held, sure: end.sure };
}
export function compareHtml(input, finding) {
    if (finding.ruleId !== HTML_RULE_ID)
        return { unreliable: "versions" };
    const all = [];
    let href = "";
    let linkText = "";
    let inLink = false;
    const { regions } = readHtml(input.html, (event) => {
        if (event.kind === "link") {
            href = event.href;
            linkText = "";
            inLink = true;
        }
        else if (event.kind === "link-end") {
            if (inLink && mismatch(linkText, href))
                all.push({ text: ` [goes to ${href.replace(/\s+/g, "").slice(0, 300)} ] `, hidden: true, region: -1, link: true });
            inLink = false;
        }
        else {
            const hidden = event.kind === "hidden";
            if (event.kind === "seen")
                linkText += event.text;
            const text = event.kind === "break" ? event.text : event.text.replace(/[ \t\r\n\f]+/g, " ");
            all.push({ text, hidden, region: hidden ? event.region : -1, link: false });
        }
    });
    const spans = new Set(finding.spans.map((s) => s.start));
    const flagged = regions.map((r) => spans.has(r.start));
    const kept = [];
    for (const piece of all) {
        const region = regions[piece.region];
        if (region?.onlyIfRisky && !flagged[piece.region]) {
            if (region.technique === "comment")
                continue;
            if (piece.text.trim() !== "")
                return { unreliable: "styles" };
        }
        kept.push(piece);
    }
    const text = kept.filter((p) => !p.link);
    const match = align(text, input.text);
    if (!match || (input.intoPlainField && !match.sure))
        return { unreliable: "versions" };
    if (!input.intoPlainField)
        return build(kept.map((p) => ({ text: p.text, extra: p.hidden })));
    return build(text.filter((p, i) => !p.hidden || match.held.has(i)).map((p) => ({ text: p.text, extra: p.hidden })));
}
export function compareText(text, finding) {
    const span = finding.spans[0];
    if (!span)
        return { unreliable: "versions" };
    const from = Math.max(0, span.start - BEFORE - WINDOW);
    const to = Math.min(text.length, span.start + FULL + WINDOW);
    const pieces = [];
    const isExtra = (cp, at) => isTag(cp) || isInvisible(cp) || (isHidden(cp) && at >= span.start && at < span.end);
    let i = from;
    while (i < to) {
        const start = i;
        const first = isExtra(text.codePointAt(i) ?? 0, i);
        while (i < to) {
            const cp = text.codePointAt(i) ?? 0;
            if (isBidiControl(cp))
                return { unreliable: "order" };
            if (isExtra(cp, i) !== first)
                break;
            i += cp > 0xffff ? 2 : 1;
        }
        const run = text.slice(start, i);
        if (!first)
            pieces.push({ text: run, extra: false });
        else {
            const shown = showInvisible(run).replace(/\[tag text: "([\s\S]*?)"\]/g, "$1");
            pieces.push({ text: shown.trim() === "" ? `[${characters(run)}]` : shown, extra: true });
        }
    }
    const comparison = build(pieces);
    const outside = from + (text.length - to);
    comparison.saw.notShown += outside;
    comparison.pasted.notShown += outside;
    return comparison;
}
function build(pieces) {
    let combined = "";
    let seen = "";
    let extra = "";
    let first = -1;
    let firstEnd = 0;
    let seenBefore = 0;
    const placed = [];
    const extras = [];
    const total = pieces.reduce((n, p) => n + p.text.length, 0);
    let position = 0;
    const firstExtra = pieces.findIndex((p) => p.extra && p.text.trim() !== "");
    const lead = pieces.slice(0, Math.max(0, firstExtra)).reduce((n, p) => n + p.text.length, 0);
    const low = Math.max(0, lead - BEFORE - WINDOW);
    const high = low + BEFORE + FULL + 2 * WINDOW;
    for (const [i, p] of pieces.entries()) {
        const text = p.text.slice(Math.max(0, low - position), Math.max(0, high - position));
        position += p.text.length;
        if (text === "")
            continue;
        const start = combined.length;
        combined += text;
        if (p.extra) {
            if (i === firstExtra) {
                first = start;
                firstEnd = combined.length;
                seenBefore = seen.length;
            }
            else if (first !== -1 && firstEnd === start)
                firstEnd = combined.length;
            extras.push({ start, end: combined.length, seen: null, at: extra.length });
            extra += text;
        }
        else {
            placed.push({ start, end: combined.length, seen: seen.length });
            seen += text;
        }
    }
    if (first === -1)
        first = firstEnd = combined.length;
    const carry = (edits, list) => edits.filter((e) => e.masked).flatMap((e) => {
        const out = [];
        for (const p of list) {
            const start = Math.max(e.start, p.at) - p.at + p.start;
            const end = Math.min(e.end, p.at + p.end - p.start) - p.at + p.start;
            if (start < end)
                out.push({ start, end, masked: true, text: out.length === 0 ? e.text : `[hidden, ${characters(combined.slice(start, end))}]` });
        }
        return out;
    });
    const seenList = placed.map((p) => ({ start: p.start, end: p.end, at: p.seen ?? 0 }));
    const joins = new Set(extras.flatMap((p) => [p.start, p.end]));
    const pastedEdits = findEdits(combined, [...carry(findEdits(seen), seenList), ...carry(findEdits(extra), extras)]).filter((e) => e.text !== "[.]" || !joins.has(e.end));
    const back = pastedEdits.filter((e) => e.masked).flatMap((e) => seenList.flatMap((p) => {
        const start = Math.max(e.start, p.start) - p.start + p.at;
        const end = Math.min(e.end, p.end) - p.start + p.at;
        return start < end ? [{ start, end, masked: true, text: `[hidden, ${characters(seen.slice(start, end))}]` }] : [];
    }));
    const seenEdits = findEdits(seen, [...findEdits(seen).filter((e) => e.masked), ...back]);
    const risky = extras.map((p) => [p.start, p.end]);
    return {
        pasted: view(combined, pastedEdits, risky, first, Math.min(firstEnd, first + EXTRA_SHOWN), total, total > high),
        saw: view(seen, seenEdits, [], seenBefore, seenBefore, total - pieces.reduce((n, p) => n + (p.extra ? p.text.length : 0), 0), total > high),
        anchor: seen.slice(0, seenBefore).trimEnd().split("\n").at(-1)?.slice(-30).trimStart() ?? "",
    };
}
function view(text, edits, risky, at, atEnd, total, goesOn) {
    const start = text.length - text.trimStart().length;
    const end = text.trimEnd().length;
    const draw = (from, to) => {
        const { parts, push, emit } = drawer(text, edits);
        if (from > start)
            push("text", "…");
        let cursor = from;
        for (const [a, b] of risky) {
            if (b <= from || a >= to)
                continue;
            if (a > cursor)
                emit(cursor, a, "text");
            emit(Math.max(a, from), Math.min(b, to), "risk");
            cursor = Math.min(b, to);
        }
        if (cursor < to)
            emit(cursor, to, "text");
        if (to < end || goesOn)
            push("text", "…");
        return parts;
    };
    if (start >= end)
        return { short: [], full: null, notShown: 0 };
    if (end - start <= SHORT && text.length >= total)
        return { short: draw(start, end), full: null, notShown: 0 };
    const from = Math.max(start, at - BEFORE);
    const to = Math.min(end, from + FULL);
    const edge = atEnd + AROUND;
    const across = risky.find(([a, b]) => a < edge && b > edge && a >= atEnd);
    return {
        short: draw(Math.max(start, at - AROUND), Math.min(end, across ? Math.min(across[1], edge + EXTRA_SHOWN) : edge)),
        full: draw(from, to),
        notShown: Math.max(0, total - (to - from) - start - (text.length - end)),
    };
}
export function keptView(text, anchor = "") {
    const found = anchor === "" ? -1 : text.indexOf(anchor);
    const at = found !== -1 && text.indexOf(anchor, found + 1) === -1 ? found + anchor.length : 0;
    const low = Math.max(0, at - BEFORE - WINDOW);
    const near = text.slice(low, low + BEFORE + FULL + 2 * WINDOW);
    return view(near, findEdits(near), [], at - low, at - low, text.length, low + near.length < text.length);
}
