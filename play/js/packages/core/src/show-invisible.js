import { isHidden, isTag, SHORT_NAMES } from "./hidden-chars.js";
const LONG_RUN = 4;
function name(cp) {
    return SHORT_NAMES.get(cp) ?? `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}
export function showInvisible(segment) {
    let out = "";
    const cps = Array.from(segment, (ch) => ch.codePointAt(0) ?? 0);
    let i = 0;
    while (i < cps.length) {
        const cp = cps[i] ?? 0;
        if (isTag(cp)) {
            let spelt = "";
            let count = 0;
            while (i < cps.length && isTag(cps[i] ?? 0)) {
                const t = cps[i] ?? 0;
                if (t >= 0xe0020 && t <= 0xe007e)
                    spelt += String.fromCharCode(t - 0xe0000);
                count++;
                i++;
            }
            out += spelt.length > 0 ? `[tag text: "${spelt}"]` : `[${count} tag characters]`;
            continue;
        }
        if (isHidden(cp)) {
            const run = [];
            while (i < cps.length && isHidden(cps[i] ?? 0) && !isTag(cps[i] ?? 0))
                run.push(cps[i++] ?? 0);
            out += run.length >= LONG_RUN ? `[${run.length} invisible characters]` : run.map((c) => `[${name(c)}]`).join("");
            continue;
        }
        out += String.fromCodePoint(cp);
        i++;
    }
    return out;
}
