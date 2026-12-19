import { continuationEnd, isBlank, LOOKAHEAD, skipBlanks } from "./command-text.js";
const DOWNLOAD = /(?<![\w-])(?:iwr|irm|invoke-webrequest|invoke-restmethod|curl|wget|(?:system\.)?net\.webclient)(?![\w-])|\.download(?:string|data)(?![\w-])/gi;
const HAS_DOWNLOAD = new RegExp(DOWNLOAD.source, "i");
const EXEC = /(?<![\w-])(?:iex|invoke-expression)(?![\w-])|\[scriptblock\]::create(?![\w-])/gi;
const EXEC_WORD = /^(?:iex|invoke-expression)$/i;
const NEW_OBJECT = /new-object$/i;
function isWordChar(c) {
    return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 95;
}
function extendLeft(text, start) {
    let s = start;
    let i = s - 1;
    while (i >= 0 && isBlank(text.charCodeAt(i)))
        i--;
    if (i >= 9 && NEW_OBJECT.test(text.slice(i - 9, i + 1)) && !isWordChar(text.charCodeAt(i - 10)))
        s = i - 9;
    while (s > 0 && text.charCodeAt(s - 1) === 40)
        s--;
    return s;
}
function pipedIntoExec(text, from) {
    const limit = Math.min(text.length, from + LOOKAHEAD);
    let quote = 0;
    for (let i = from; i < limit; i++) {
        const c = text.charCodeAt(i);
        if (quote !== 0) {
            if (c === quote)
                quote = 0;
            continue;
        }
        if (c === 39) {
            quote = c;
            continue;
        }
        const next = continuationEnd(text, i);
        if (next !== -1) {
            i = next - 1;
            continue;
        }
        if (c === 10 || c === 59)
            return -1;
        if (c !== 124)
            continue;
        if (text.charCodeAt(i + 1) === 124)
            return -1;
        const start = skipBlanks(text, i + 1, limit);
        let end = start;
        while (end < limit && isWordChar(text.charCodeAt(end)))
            end++;
        if (EXEC_WORD.test(text.slice(start, end)))
            return end;
        i = end > start ? end - 1 : i;
    }
    return -1;
}
function argumentEnd(text, from, limit) {
    let depth = 0;
    let quote = 0;
    let i = from;
    for (; i < limit; i++) {
        const c = text.charCodeAt(i);
        if (quote !== 0) {
            if (c === quote)
                quote = 0;
            continue;
        }
        if (c === 34 || c === 39)
            quote = c;
        else if (c === 40)
            depth++;
        else if (c === 41) {
            if (depth === 0)
                break;
            depth--;
        }
        else if (depth === 0 && (isBlank(c) || c === 59 || c === 124 || c === 10 || c === 13))
            break;
    }
    return i;
}
function execOfDownload(text, from) {
    const limit = Math.min(text.length, from + LOOKAHEAD);
    let i = skipBlanks(text, from, limit);
    for (let n = 0; n < 2 && text.charCodeAt(i) === 45; n++) {
        let j = i + 1;
        while (j < limit && isWordChar(text.charCodeAt(j)))
            j++;
        i = skipBlanks(text, j, limit);
    }
    if (i >= limit)
        return -1;
    const end = argumentEnd(text, i, limit);
    if (end <= i)
        return -1;
    return HAS_DOWNLOAD.test(text.slice(i, end)) ? end : -1;
}
export const powershellDownload = {
    name: "powershell-download",
    params: {},
    find(text) {
        const found = [];
        let reached = 0;
        for (const m of text.matchAll(DOWNLOAD)) {
            if (m.index < reached)
                continue;
            const end = pipedIntoExec(text, m.index + m[0].length);
            if (end === -1)
                continue;
            found.push({ start: extendLeft(text, m.index), end });
            reached = end;
        }
        reached = 0;
        for (const m of text.matchAll(EXEC)) {
            if (m.index < reached)
                continue;
            const end = execOfDownload(text, m.index + m[0].length);
            if (end === -1)
                continue;
            found.push({ start: m.index, end });
            reached = end;
        }
        found.sort((a, b) => a.start - b.start);
        const out = [];
        for (const m of found) {
            const last = out[out.length - 1];
            if (last && m.start < last.end)
                last.end = Math.max(last.end, m.end);
            else
                out.push({ start: m.start, end: m.end });
        }
        return out;
    },
};
