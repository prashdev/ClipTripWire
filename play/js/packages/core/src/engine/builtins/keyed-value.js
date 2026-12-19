import { entropy, isAsciiAlnum, isAsciiDigit, isAsciiLetter, isAsciiUpper, isWhitespace } from "../../text.js";
import { isPlaceholder, looksLikeCode } from "../../placeholders.js";
const KEY_MAX = 64;
const SPACE_MAX = 4;
const LINE_PREFIX_MAX = 200;
const MID_LINE_MIN_LENGTH = 16;
const MID_LINE_MIN_ENTROPY = 3.5;
const HIGH_ENTROPY = 3.5;
const CONFIG_PREFIXES = new Set(["", "export", "set", "SET", "-"]);
function isKeyChar(c) {
    return isAsciiAlnum(c) || c === 95 || c === 45 || c === 46;
}
function isQuote(c) {
    return c === 34 || c === 39 || c === 96;
}
function isUnquotedTerminator(c) {
    return (isWhitespace(c) ||
        c === 59 ||
        c === 44 ||
        c === 38 ||
        isQuote(c) ||
        c === 60 ||
        c === 62 ||
        c === 41 ||
        c === 125 ||
        c === 93);
}
function inValueClass(value, valueClass) {
    for (let i = 0; i < value.length; i++) {
        const c = value.charCodeAt(i);
        if (isWhitespace(c))
            return false;
        switch (valueClass) {
            case "base64":
                if (!(isAsciiAlnum(c) || c === 43 || c === 47 || c === 61))
                    return false;
                break;
            case "hex":
                if (!(isAsciiDigit(c) || (c >= 97 && c <= 102) || (c >= 65 && c <= 70)))
                    return false;
                break;
            case "token":
                if (!(isAsciiAlnum(c) || c === 45 || c === 95 || c === 43 || c === 47 || c === 61 || c === 46 || c === 126)) {
                    return false;
                }
                break;
            case "any":
                break;
        }
    }
    return true;
}
function normaliseKey(key) {
    return key.toLowerCase().replace(/[-_.]/g, "");
}
function matchKey(rawKey, keys) {
    const norm = normaliseKey(rawKey);
    for (const key of keys) {
        if (norm === key)
            return key;
        if (!norm.endsWith(key))
            continue;
        let counted = 0;
        let pos = rawKey.length;
        while (pos > 0 && counted < key.length) {
            pos--;
            const c = rawKey.charCodeAt(pos);
            if (c !== 45 && c !== 95 && c !== 46)
                counted++;
        }
        const before = rawKey.charCodeAt(pos - 1);
        const first = rawKey.charCodeAt(pos);
        const separated = before === 95 || before === 45 || before === 46;
        const camelCase = isAsciiUpper(first) && (isAsciiLetter(before) || isAsciiDigit(before)) && !isAsciiUpper(before);
        if (separated || camelCase)
            return key;
    }
    return null;
}
function isConfigStyle(text, keyStart) {
    let j = keyStart - 1;
    if (j >= 0 && isQuote(text.charCodeAt(j)))
        j--;
    if (j >= 0 && text.charCodeAt(j) === 59)
        return true;
    let lineStart = j;
    while (lineStart >= 0 && text.charCodeAt(lineStart) !== 10) {
        if (j - lineStart > LINE_PREFIX_MAX)
            return false;
        lineStart--;
    }
    return CONFIG_PREFIXES.has(text.slice(lineStart + 1, j + 1).trim());
}
function separatorAt(text, i) {
    const c = text.charCodeAt(i);
    const prev = text.charCodeAt(i - 1);
    const next = text.charCodeAt(i + 1);
    if (c === 61) {
        if (prev === 61 || prev === 33 || prev === 60 || prev === 62)
            return null;
        if (next === 61)
            return null;
        if (next === 62)
            return { start: i, end: i + 2 };
        if (prev === 58)
            return { start: i - 1, end: i + 1 };
        return { start: i, end: i + 1 };
    }
    if (c === 58) {
        if (next === 58 || prev === 58)
            return null;
        if (next === 61)
            return null;
        if (next === 47 && text.charCodeAt(i + 2) === 47)
            return null;
        return { start: i, end: i + 1 };
    }
    return null;
}
export const keyedValue = {
    name: "keyed-value",
    params: {
        keys: { type: "string-list", minItems: 1, maxItems: 64, itemPattern: /^[a-z0-9_-]{2,40}$/, required: true },
        valueClass: { type: "enum", values: ["base64", "hex", "token", "any"], required: true },
        minLength: { type: "integer", min: 1, max: 256, required: true },
        maxLength: { type: "integer", min: 1, max: 256, required: true },
        minEntropy: { type: "number", min: 0, max: 8, required: true },
    },
    find(text, params) {
        const keys = params["keys"].map(normaliseKey);
        const valueClass = params["valueClass"];
        const minLength = params["minLength"];
        const maxLength = params["maxLength"];
        const minEntropy = params["minEntropy"];
        const out = [];
        const length = text.length;
        for (let i = 0; i < length; i++) {
            const c = text.charCodeAt(i);
            if (c !== 61 && c !== 58)
                continue;
            const sep = separatorAt(text, i);
            if (!sep)
                continue;
            let k = sep.start - 1;
            let spaces = 0;
            while (k >= 0 && (text.charCodeAt(k) === 32 || text.charCodeAt(k) === 9) && spaces < SPACE_MAX) {
                k--;
                spaces++;
            }
            let keyQuote = 0;
            if (k >= 0 && isQuote(text.charCodeAt(k))) {
                keyQuote = text.charCodeAt(k);
                k--;
            }
            const keyEnd = k + 1;
            while (k >= 0 && isKeyChar(text.charCodeAt(k)) && keyEnd - k <= KEY_MAX)
                k--;
            const keyStart = k + 1;
            if (keyStart === keyEnd || keyEnd - keyStart > KEY_MAX)
                continue;
            if (keyQuote && text.charCodeAt(keyStart - 1) !== keyQuote)
                continue;
            const matchedKey = matchKey(text.slice(keyStart, keyEnd), keys);
            if (!matchedKey)
                continue;
            let v = sep.end;
            spaces = 0;
            while (v < length && (text.charCodeAt(v) === 32 || text.charCodeAt(v) === 9) && spaces < SPACE_MAX) {
                v++;
                spaces++;
            }
            let quote = 0;
            if (isQuote(text.charCodeAt(v))) {
                quote = text.charCodeAt(v);
                v++;
            }
            const valueStart = v;
            const limit = Math.min(length, valueStart + maxLength + 1);
            let valueEnd = valueStart;
            if (quote) {
                while (valueEnd < limit && text.charCodeAt(valueEnd) !== quote && text.charCodeAt(valueEnd) !== 10)
                    valueEnd++;
                if (text.charCodeAt(valueEnd) !== quote)
                    continue;
            }
            else {
                while (valueEnd < limit && !isUnquotedTerminator(text.charCodeAt(valueEnd)))
                    valueEnd++;
                if (valueEnd < length && !isUnquotedTerminator(text.charCodeAt(valueEnd)))
                    continue;
            }
            const valueLength = valueEnd - valueStart;
            if (valueLength < minLength || valueLength > maxLength)
                continue;
            const value = text.slice(valueStart, valueEnd);
            if (!inValueClass(value, valueClass))
                continue;
            if (isPlaceholder(value, matchedKey))
                continue;
            const bits = entropy(value);
            if (bits < minEntropy)
                continue;
            if (!quote) {
                if (looksLikeCode(value))
                    continue;
                if (!isConfigStyle(text, keyStart) && (valueLength < MID_LINE_MIN_LENGTH || bits < MID_LINE_MIN_ENTROPY))
                    continue;
            }
            const facts = bits >= HIGH_ENTROPY ? [{ kind: "high-entropy" }] : [];
            out.push({ start: valueStart, end: valueEnd, facts });
        }
        return out;
    },
};
