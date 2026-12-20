import { isBidiControl, isInvisible, isJoinable, isJoiner, isTag, isVariationSelector } from "../../hidden-chars.js";
const WAVING_BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;
function cpAt(text, i) {
    return i >= 0 && i < text.length ? (text.codePointAt(i) ?? -1) : -1;
}
function cpBefore(text, i) {
    if (i <= 0)
        return -1;
    const low = text.charCodeAt(i - 1);
    if (low >= 0xdc00 && low <= 0xdfff && i >= 2) {
        const high = text.charCodeAt(i - 2);
        if (high >= 0xd800 && high <= 0xdbff)
            return text.codePointAt(i - 2) ?? -1;
    }
    return low;
}
const width = (cp) => (cp > 0xffff ? 2 : 1);
function isFlagSequence(text, start, cps) {
    if (cpBefore(text, start) !== WAVING_BLACK_FLAG)
        return false;
    if (cps.length < 3 || cps.length > 8 || cps[cps.length - 1] !== CANCEL_TAG)
        return false;
    return cps.slice(0, -1).every((cp) => (cp >= 0xe0061 && cp <= 0xe007a) || (cp >= 0xe0030 && cp <= 0xe0039));
}
export const tagText = {
    name: "tag-text",
    params: { minRun: { type: "integer", min: 1, max: 1000 } },
    find(text, params) {
        const minRun = params["minRun"] ?? 1;
        const out = [];
        let i = 0;
        while (i < text.length) {
            const cp = cpAt(text, i);
            if (!isTag(cp)) {
                i += width(cp);
                continue;
            }
            const start = i;
            const cps = [];
            while (i < text.length && isTag(cpAt(text, i))) {
                const c = cpAt(text, i);
                if (cps.length < 9)
                    cps.push(c);
                i += 2;
            }
            const count = (i - start) / 2;
            if (count >= minRun && !(count <= 8 && isFlagSequence(text, start, cps)))
                out.push({ start, end: i });
        }
        return out;
    },
};
function isLegitimateRun(text, start, end, cps) {
    const before = cpBefore(text, start);
    if (cps.length === 1 && cps[0] === 0xfeff && start === 0)
        return true;
    if (cps.length === 1 && isVariationSelector(cps[0] ?? 0))
        return before !== -1;
    const last = cps[cps.length - 1] ?? 0;
    const first = cps[0] ?? 0;
    const shapeOk = (cps.length === 1 && isJoiner(first)) || (cps.length === 2 && isVariationSelector(first) && isJoiner(last));
    return shapeOk && isJoinable(before) && isJoinable(cpAt(text, end));
}
export const invisibleChars = {
    name: "invisible-chars",
    params: {
        minRun: { type: "integer", min: 1, max: 1000, required: true },
        maxRun: { type: "integer", min: 1, max: 100000 },
    },
    find(text, params) {
        const minRun = params["minRun"];
        const maxRun = params["maxRun"] ?? Number.POSITIVE_INFINITY;
        const out = [];
        let i = 0;
        while (i < text.length) {
            let cp = cpAt(text, i);
            if (!(isInvisible(cp) || isJoiner(cp) || isVariationSelector(cp))) {
                i += width(cp);
                continue;
            }
            const start = i;
            const head = [];
            let count = 0;
            while (i < text.length && (isInvisible(cp) || isJoiner(cp) || isVariationSelector(cp))) {
                if (head.length < 3)
                    head.push(cp);
                count++;
                i += width(cp);
                cp = cpAt(text, i);
            }
            if (count <= 2 && isLegitimateRun(text, start, i, head))
                continue;
            if (count >= minRun && count <= maxRun)
                out.push({ start, end: i });
        }
        return out;
    },
};
const RIGHT_TO_LEFT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
const OPENS_EMBEDDING = new Set([0x202a, 0x202b, 0x202d, 0x202e]);
const OPENS_ISOLATE = new Set([0x2066, 0x2067, 0x2068]);
const OVERRIDES = new Set([0x202d, 0x202e]);
function checkLine(text, start, end) {
    let first = -1;
    let last = -1;
    let override = false;
    let broken = false;
    const stack = [];
    for (let i = start; i < end; i++) {
        const c = text.charCodeAt(i);
        if (!isBidiControl(c))
            continue;
        if (first === -1)
            first = i;
        last = i + 1;
        if (OVERRIDES.has(c))
            override = true;
        if (OPENS_EMBEDDING.has(c) || OPENS_ISOLATE.has(c))
            stack.push(c);
        else if (c === 0x202c) {
            if (stack.length > 0 && OPENS_EMBEDDING.has(stack[stack.length - 1] ?? 0))
                stack.pop();
            else
                broken = true;
        }
        else if (c === 0x2069) {
            while (stack.length > 0 && !OPENS_ISOLATE.has(stack[stack.length - 1] ?? 0))
                stack.pop();
            if (stack.length > 0)
                stack.pop();
            else
                broken = true;
        }
    }
    if (first === -1)
        return null;
    const unterminated = stack.length > 0;
    if (!override && !unterminated && !broken && RIGHT_TO_LEFT.test(text.slice(start, end)))
        return null;
    return unterminated ? { start: first, end: last, facts: [{ kind: "unterminated-block" }] } : { start: first, end: last };
}
export const bidiControls = {
    name: "bidi-controls",
    params: {},
    find(text) {
        const out = [];
        let start = 0;
        while (start <= text.length) {
            let end = text.indexOf("\n", start);
            if (end === -1)
                end = text.length;
            const match = checkLine(text, start, end);
            if (match)
                out.push(match);
            start = end + 1;
        }
        return out;
    },
};
