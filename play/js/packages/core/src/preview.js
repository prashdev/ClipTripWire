import { scan } from "./scan.js";
import { characters, maskSpan } from "./mask.js";
import { isHidden, isTag } from "./hidden-chars.js";
import { showInvisible } from "./show-invisible.js";
import { CoreError } from "./errors.js";
const CONTEXT = 40;
const HEAD = 150;
const TAIL = 60;
export const WINDOW = 2000;
const MAX_MATCH = 4000;
const BUDGET_MS = 250;
const CREDENTIALS = [
    /(?:^|\s)(?:-H|--header|-u|--user|--proxy-user|--password|--token|-b|-d|--data(?:-[a-z]{1,12})?)(?:\s{1,9}|=)("[^"\n]*"|'[^'\n]*'|[^\s|;&]+)/g,
    /(?:^|\s)--[a-z][a-z-]{0,40}(?:\s{1,9}|=)("[^"\n]*=[^"\n]*"|'[^'\n]*=[^'\n]*'|[^\s|;&"'=]{1,200}=[^\s|;&]+)/g,
    /\b[\w-]{0,40}(?:passw(?:or)?d|pwd|secret|token|api[_-]?key|auth)[\w-]{0,40}\s{0,4}[=:]\s{0,4}("[^"\n]*"|'[^'\n]*'|[^\s|;&"']+)/gi,
    /\b(?:bearer|basic)\s{1,4}([\w.~+/=-]{6,})/gi,
];
const LINK = /\b(https?|ftp):\/\/([^\s"'<>|;`\\]{1,1000})/gi;
const BARE_HOST = /(?<![\w./\\@-])(?:[a-z0-9-]{1,63}\.){1,8}[a-z0-9-]{2,63}(?=[/:\s"'|;]|$)/gi;
const whole = (s) => s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
export function findEdits(text, already = []) {
    let edits = [];
    const add = (edit) => {
        if (edit.start >= edit.end)
            return;
        const crossing = edits.filter((e) => e.start < edit.end && edit.start < e.end);
        if (crossing.some((e) => e.start <= edit.start && e.end >= edit.end))
            return;
        const start = Math.min(edit.start, ...crossing.map((e) => e.start));
        const end = Math.max(edit.end, ...crossing.map((e) => e.end));
        const swallows = start === edit.start && end === edit.end;
        edits = edits.filter((e) => !crossing.includes(e));
        edits.push(swallows ? edit : { start, end, text: `[hidden, ${characters(text.slice(start, end))}]`, masked: true });
    };
    for (const e of already)
        add({ ...e });
    const secrets = scan({ text }, { packs: ["secrets"], budgetMs: BUDGET_MS });
    if (secrets.status !== "complete")
        throw new CoreError("E_INPUT");
    for (const f of secrets.findings) {
        for (const s of f.spans)
            add({ start: s.start, end: s.end, text: maskSpan(text.slice(s.start, s.end), f.ruleId), masked: true });
    }
    const hide = (start, end) => add({ start, end, text: `[hidden, ${characters(text.slice(start, end))}]`, masked: true });
    for (const re of CREDENTIALS) {
        for (const m of text.matchAll(re))
            hide(m.index + m[0].length - (m[1] ?? "").length, m.index + m[0].length);
    }
    for (const m of text.matchAll(/[\w+=-]{20,}/g))
        if (/\d/.test(m[0]) && /[a-z]/i.test(m[0]))
            hide(m.index, m.index + m[0].length);
    for (const m of text.matchAll(/[a-z0-9+/]{40,}={0,2}/gi))
        if (/\d/.test(m[0]) && /[a-z]/.test(m[0]) && /[A-Z]/.test(m[0]))
            hide(m.index, m.index + m[0].length);
    const plain = (start, end, to) => add({ start, end, text: to, masked: false });
    const dots = (start, end) => {
        for (let i = start; i < end; i++)
            if (text[i] === ".")
                plain(i, i + 1, "[.]");
    };
    for (const m of text.matchAll(LINK)) {
        const scheme = m[1] ?? "";
        const rest = m[2] ?? "";
        const at = m.index + scheme.length + 3;
        plain(m.index, m.index + scheme.length, scheme.toLowerCase() === "ftp" ? "fxp" : scheme.toLowerCase().replace("tt", "xx"));
        const authority = /^[^/?#]*/.exec(rest)?.[0] ?? "";
        const user = authority.lastIndexOf("@") + 1;
        if (user > 0)
            hide(at, at + user);
        dots(at + user, at + authority.length);
        const query = rest.search(/[?#]/);
        if (query !== -1 && query + 1 < rest.length)
            add({ start: at + query + 1, end: at + rest.length, text: "…", masked: true });
    }
    for (const m of text.matchAll(BARE_HOST))
        dots(m.index, m.index + m[0].length);
    for (const m of text.matchAll(/[ \t\u00a0]{4,}/g))
        plain(m.index, m.index + m[0].length, ` [${m[0].length} spaces] `);
    for (const m of text.matchAll(/\s*[\r\n\u2028\u2029]\s*/g))
        plain(m.index, m.index + m[0].length, " ⏎ ");
    for (let i = 0; i < text.length;) {
        let end = i;
        let tags = true;
        for (let cp = text.codePointAt(end); cp !== undefined && isHidden(cp); cp = text.codePointAt(end)) {
            tags &&= isTag(cp);
            end += cp > 0xffff ? 2 : 1;
        }
        if (end === i) {
            i++;
            continue;
        }
        const run = text.slice(i, end);
        plain(i, end, tags || Array.from(run).some((ch) => isTag(ch.codePointAt(0) ?? 0)) ? `[${characters(run).replace("character", "invisible character")}]` : showInvisible(run));
        i = end;
    }
    return edits.sort((a, b) => a.start - b.start);
}
export function drawer(text, edits) {
    const parts = [];
    const push = (kind, piece) => {
        if (piece === "")
            return;
        const prev = parts.at(-1);
        if (prev && prev.kind === kind)
            prev.text += piece;
        else
            parts.push({ kind, text: piece });
    };
    let cursor = 0;
    const emit = (a, b, kind) => {
        const cut = edits.find((e) => e.start < a && e.end > a);
        cursor = Math.max(cursor, cut ? cut.end : a);
        for (const e of edits) {
            if (e.end <= cursor || e.start >= b)
                continue;
            if (e.start > cursor)
                push(kind, whole(text.slice(cursor, e.start)));
            push(e.masked ? "masked" : kind, e.text);
            cursor = e.end;
        }
        if (cursor < b)
            push(kind, whole(text.slice(cursor, b)));
        cursor = Math.max(cursor, b);
    };
    return { parts, push, emit };
}
export function previewAround(text, start, end, context = CONTEXT) {
    if (start < 0 || end > text.length || start >= end)
        throw new CoreError("E_INPUT");
    const base = Math.max(0, start - WINDOW);
    const last = Math.min(end, start + MAX_MATCH);
    const near = text.slice(base, Math.min(text.length, last + WINDOW));
    const edits = findEdits(near);
    const from = start - base;
    const to = last - base;
    const { parts, push, emit } = drawer(near, edits);
    const lineStart = near.lastIndexOf("\n", from - 1) + 1;
    const nextLine = near.indexOf("\n", to);
    const lineEnd = nextLine === -1 ? near.length : nextLine;
    const before = Math.max(lineStart, from - context);
    const after = Math.min(lineEnd, to + context);
    if (before > lineStart)
        push("text", "…");
    emit(before, from, "text");
    const drawn = edits.reduce((n, e) => (e.start >= from && e.end <= to ? n - (e.end - e.start) + e.text.length : n), to - from);
    if (drawn > HEAD + TAIL) {
        emit(from, from + HEAD, "risk");
        push("text", " … ");
        if (last === end)
            emit(to - TAIL, to, "risk");
    }
    else
        emit(from, to, "risk");
    if (last === end) {
        emit(to, after, "text");
        if (after < lineEnd)
            push("text", "…");
    }
    return parts;
}
export function previewStart(text, kind, limit = HEAD + TAIL) {
    const words = text.trim();
    if (words === "")
        return [];
    const end = Math.min(words.length, limit);
    const parts = previewAround(words.slice(0, MAX_MATCH), 0, end, 0);
    return parts.map((p) => (p.kind === "risk" ? { ...p, kind } : p));
}
