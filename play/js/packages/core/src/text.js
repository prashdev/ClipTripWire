export function entropy(value) {
    if (value.length === 0)
        return 0;
    const counts = new Map();
    for (let i = 0; i < value.length; i++) {
        const c = value.charCodeAt(i);
        counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    let bits = 0;
    for (const count of counts.values()) {
        const share = count / value.length;
        bits -= share * Math.log2(share);
    }
    return bits;
}
export function topCharShare(value) {
    if (value.length === 0)
        return 1;
    const counts = new Map();
    let top = 0;
    for (let i = 0; i < value.length; i++) {
        const c = value.charCodeAt(i);
        const n = (counts.get(c) ?? 0) + 1;
        counts.set(c, n);
        if (n > top)
            top = n;
    }
    return top / value.length;
}
export function isAsciiLetter(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}
export function isAsciiUpper(c) {
    return c >= 65 && c <= 90;
}
export function isAsciiDigit(c) {
    return c >= 48 && c <= 57;
}
export function isAsciiAlnum(c) {
    return isAsciiLetter(c) || isAsciiDigit(c);
}
export function isWhitespace(c) {
    return c === 32 || c === 9 || c === 10 || c === 13 || c === 11 || c === 12 || c === 0xa0;
}
export function isBase64UrlChar(c) {
    return isAsciiAlnum(c) || c === 45 || c === 95;
}
export function isHighSurrogate(c) {
    return c >= 0xd800 && c <= 0xdbff;
}
export function decodeBase64Url(input) {
    let bits = 0;
    let value = 0;
    let out = "";
    for (let i = 0; i < input.length; i++) {
        const c = input.charCodeAt(i);
        let v;
        if (c >= 65 && c <= 90)
            v = c - 65;
        else if (c >= 97 && c <= 122)
            v = c - 71;
        else if (c >= 48 && c <= 57)
            v = c + 4;
        else if (c === 45 || c === 43)
            v = 62;
        else if (c === 95 || c === 47)
            v = 63;
        else if (c === 61)
            break;
        else
            return null;
        value = ((value << 6) | v) & 0xffffff;
        bits += 6;
        if (bits >= 8) {
            out += String.fromCharCode((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return input.length % 4 === 1 ? null : out;
}
export class LineIndex {
    starts = [0];
    constructor(text) {
        for (let i = 0; i < text.length; i++) {
            if (text.charCodeAt(i) === 10)
                this.starts.push(i + 1);
        }
    }
    at(offset) {
        let lo = 0;
        let hi = this.starts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if ((this.starts[mid] ?? 0) <= offset)
                lo = mid;
            else
                hi = mid - 1;
        }
        return { line: lo + 1, column: offset - (this.starts[lo] ?? 0) + 1 };
    }
}
