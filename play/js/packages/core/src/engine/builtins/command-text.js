export const LOOKAHEAD = 500;
export function isBlank(c) {
    return (c === 32 ||
        c === 9 ||
        c === 0xa0 ||
        (c >= 0x2000 && c <= 0x200b) ||
        c === 0x202f ||
        c === 0x205f ||
        c === 0x3000 ||
        c === 0x2800 ||
        c === 0x3164 ||
        c === 0xffa0);
}
export function continuationEnd(text, i) {
    const c = text.charCodeAt(i);
    if (c !== 92 && c !== 96)
        return -1;
    if (text.charCodeAt(i + 1) === 10)
        return i + 2;
    if (text.charCodeAt(i + 1) === 13 && text.charCodeAt(i + 2) === 10)
        return i + 3;
    return -1;
}
export function skipBlanks(text, i, limit) {
    while (i < limit) {
        if (isBlank(text.charCodeAt(i))) {
            i++;
            continue;
        }
        const next = continuationEnd(text, i);
        if (next === -1)
            break;
        i = next;
    }
    return i;
}
function endsWord(c) {
    return c === 59 || c === 38 || c === 124 || c === 40 || c === 41 || c === 60 || c === 62 || c === 10 || c === 13;
}
export function readWord(text, i, limit) {
    const start = skipBlanks(text, i, limit);
    let end = start;
    while (end < limit) {
        const c = text.charCodeAt(end);
        if (isBlank(c) || endsWord(c))
            break;
        end++;
    }
    return end > start ? { start, end } : null;
}
export function programName(word) {
    const slash = Math.max(word.lastIndexOf("/"), word.lastIndexOf("\\"));
    const base = word.slice(slash + 1).toLowerCase();
    return base.endsWith(".exe") ? base.slice(0, -4) : base;
}
export function closeParen(text, open, limit) {
    let depth = 0;
    let quote = 0;
    for (let i = open; i < limit; i++) {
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
        else if (c === 41 && --depth === 0)
            return i + 1;
    }
    return -1;
}
export function dropOverlaps(matches) {
    const sorted = [...matches].sort((a, b) => a.start - b.start || b.end - a.end);
    const out = [];
    for (const m of sorted) {
        const last = out[out.length - 1];
        if (last && m.start < last.end)
            continue;
        out.push(m);
    }
    return out;
}
