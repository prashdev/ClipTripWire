import { CoreError } from "./errors.js";
import { scan } from "./scan.js";
import { defangChanges } from "./defang.js";
import { cleanChanges, removeLineChanges } from "./clean.js";
export function applyRemedy(text, findings, remedy, options = {}) {
    const build = BUILDERS[remedy];
    if (!build)
        throw new CoreError("E_REMEDY_UNSUPPORTED");
    for (const finding of findings) {
        for (const span of finding.spans) {
            if (span.start < 0 || span.end > text.length || span.start > span.end)
                throw new CoreError("E_INPUT");
        }
    }
    const changes = build(text, findings);
    changes.sort((a, b) => a.start - b.start || a.end - b.end);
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
const BUILDERS = {
    redact: (text, findings) => redactChanges(text, findings),
    defang: defangChanges,
    clean: cleanChanges,
    "remove-lines": removeLineChanges,
};
function redactChanges(text, findings) {
    const changes = [];
    for (const finding of findings) {
        const r = finding.redaction;
        if (!r)
            continue;
        if (r.start < 0 || r.end > text.length || r.start >= r.end)
            throw new CoreError("E_INPUT");
        changes.push({ start: r.start, end: r.end, replacement: r.replacement, ruleId: finding.ruleId });
    }
    return changes;
}
