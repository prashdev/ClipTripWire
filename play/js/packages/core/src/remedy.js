import { CoreError } from "./errors.js";
import { scan } from "./scan.js";
export function applyRemedy(text, findings, remedy, options = {}) {
    if (remedy !== "redact")
        throw new CoreError("E_REMEDY_UNSUPPORTED");
    const changes = [];
    for (const finding of findings) {
        const r = finding.redaction;
        if (!r)
            continue;
        if (r.start < 0 || r.end > text.length || r.start >= r.end)
            throw new CoreError("E_INPUT");
        changes.push({ start: r.start, end: r.end, replacement: r.replacement, ruleId: finding.ruleId });
    }
    changes.sort((a, b) => a.start - b.start);
    for (let i = 1; i < changes.length; i++) {
        const prev = changes[i - 1];
        const cur = changes[i];
        if (prev && cur && cur.start < prev.end)
            throw new CoreError("E_INPUT");
    }
    let out = "";
    let cursor = 0;
    for (const change of changes) {
        out += text.slice(cursor, change.start) + change.replacement;
        cursor = change.end;
    }
    out += text.slice(cursor);
    return { text: out, changes, rescan: scan({ text: out }, options) };
}
