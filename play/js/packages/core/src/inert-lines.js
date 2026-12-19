import { isBlank } from "./engine/builtins/command-text.js";
import { LineIndex } from "./text.js";
const ACTIVE = new Set([124, 59, 38, 60, 62, 96]);
export function isInertLine(text, start, end) {
    let i = start;
    while (i < end && isBlank(text.charCodeAt(i)))
        i++;
    if (text.charCodeAt(i) !== 35)
        return false;
    for (let k = i + 1; k < end; k++) {
        const c = text.charCodeAt(k);
        const bracketed = text.charCodeAt(k - 1) === 91 && text.charCodeAt(k + 1) === 93;
        if (ACTIVE.has(c) && !bracketed)
            return false;
        if (c === 40 && text.charCodeAt(k - 1) === 36)
            return false;
    }
    return true;
}
export class InertLines {
    text;
    lines = null;
    cache = new Map();
    constructor(text) {
        this.text = text;
    }
    covers(offset) {
        this.lines ??= new LineIndex(this.text);
        const { column } = this.lines.at(offset);
        const start = offset - column + 1;
        let inert = this.cache.get(start);
        if (inert === undefined) {
            let end = this.text.indexOf("\n", start);
            if (end === -1)
                end = this.text.length;
            inert = isInertLine(this.text, start, end);
            this.cache.set(start, inert);
        }
        return inert;
    }
}
