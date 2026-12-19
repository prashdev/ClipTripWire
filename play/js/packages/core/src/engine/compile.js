import { CoreError } from "../errors.js";
import { validatePack } from "../pack/validate.js";
import { BUILTINS } from "./builtins/index.js";
import { VALIDATORS } from "./validators.js";
import { isAsciiAlnum } from "../text.js";
const COST = { codepoints: 0, keywords: 1, regex: 2, builtin: 3 };
function regexFinder(pattern, flags) {
    const re = new RegExp(pattern, `gu${flags}`);
    return (text) => {
        const out = [];
        re.lastIndex = 0;
        for (let m = re.exec(text); m !== null; m = re.exec(text)) {
            if (m[0].length === 0) {
                re.lastIndex++;
                continue;
            }
            out.push({ start: m.index, end: m.index + m[0].length });
        }
        return out;
    };
}
function codepointsFinder(matcher) {
    const ranges = matcher.ranges.map(([a, b]) => [parseInt(a, 16), parseInt(b, 16)]);
    const inRange = (cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
    return (text) => {
        const out = [];
        let runStart = -1;
        let runLength = 0;
        let i = 0;
        while (i <= text.length) {
            const cp = i < text.length ? (text.codePointAt(i) ?? 0) : -1;
            const width = cp > 0xffff ? 2 : 1;
            if (cp >= 0 && inRange(cp)) {
                if (runStart === -1)
                    runStart = i;
                runLength++;
            }
            else {
                if (runStart !== -1 && runLength >= matcher.minRun)
                    out.push({ start: runStart, end: i });
                runStart = -1;
                runLength = 0;
            }
            i += width;
        }
        return out;
    };
}
function keywordsFinder(matcher) {
    const flags = matcher.caseInsensitive ? "giu" : "gu";
    const res = matcher.words.map((w) => new RegExp(w.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"), flags));
    const boundary = (c) => Number.isNaN(c) || !(isAsciiAlnum(c) || c === 95);
    return (text) => {
        const out = [];
        for (const re of res) {
            re.lastIndex = 0;
            for (let m = re.exec(text); m !== null; m = re.exec(text)) {
                const end = m.index + m[0].length;
                if (matcher.wholeWord && !(boundary(text.charCodeAt(m.index - 1)) && boundary(text.charCodeAt(end))))
                    continue;
                out.push({ start: m.index, end });
            }
        }
        return out.sort((a, b) => a.start - b.start);
    };
}
function compileRule(rule, pack) {
    const m = rule.match;
    let find;
    switch (m.type) {
        case "regex":
            find = regexFinder(m.pattern, m.flags);
            break;
        case "codepoints":
            find = codepointsFinder(m);
            break;
        case "keywords":
            find = keywordsFinder(m);
            break;
        case "builtin": {
            const builtin = BUILTINS.get(m.name);
            if (!builtin)
                throw new CoreError("E_PACK_INVALID");
            const params = m.params ?? {};
            find = (text) => builtin.find(text, params);
            break;
        }
    }
    const validators = (rule.validators ?? []).map((name) => {
        const v = VALIDATORS.get(name);
        if (!v)
            throw new CoreError("E_PACK_INVALID");
        return v;
    });
    return {
        rule,
        packId: pack.pack,
        packVersion: pack.version,
        cost: COST[m.type],
        find: validators.length === 0
            ? find
            : (text) => find(text).filter((r) => validators.every((v) => v(text.slice(r.start, r.end)))),
    };
}
export function loadPack(input) {
    if (validatePack(input).length > 0)
        throw new CoreError("E_PACK_INVALID");
    const pack = input;
    return pack.rules.map((rule) => compileRule(rule, pack));
}
