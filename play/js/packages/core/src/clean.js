import { isBidiControl, isHidden, isInvisible, isTag } from "./hidden-chars.js";
export function cleanChanges(text, findings) {
    const removed = new Map();
    for (const finding of findings) {
        if (!finding.remedies.includes("clean"))
            continue;
        for (const span of finding.spans) {
            const piece = text.slice(span.start, span.end);
            const allHidden = Array.from(piece).every((ch) => isHidden(ch.codePointAt(0) ?? 0));
            let i = span.start;
            while (i < span.end) {
                const cp = text.codePointAt(i) ?? 0;
                const size = cp > 0xffff ? 2 : 1;
                const remove = allHidden || isBidiControl(cp) || isTag(cp) || isInvisible(cp);
                if (remove && !removed.has(i))
                    removed.set(i, { end: i + size, ruleId: finding.ruleId });
                i += size;
            }
        }
    }
    const changes = [];
    for (const [start, { end, ruleId }] of [...removed.entries()].sort((a, b) => a[0] - b[0])) {
        const last = changes[changes.length - 1];
        if (last && last.end === start && last.ruleId === ruleId)
            last.end = end;
        else
            changes.push({ start, end, replacement: "", ruleId });
    }
    return changes;
}
export function removeLineChanges(text, findings) {
    const lines = new Map();
    for (const finding of findings) {
        if (!finding.remedies.includes("remove-lines"))
            continue;
        for (const span of finding.spans) {
            let start = text.lastIndexOf("\n", span.start - 1) + 1;
            for (;;) {
                let end = text.indexOf("\n", start);
                if (end === -1)
                    end = text.length;
                if (!lines.has(start))
                    lines.set(start, { end, ruleId: finding.ruleId });
                if (end >= span.end || end === text.length)
                    break;
                start = end + 1;
            }
        }
    }
    const ranges = [...lines.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([start, { end, ruleId }]) => end < text.length ? { start, end: end + 1, ruleId } : { start: Math.max(0, start - 1), end, ruleId });
    const changes = [];
    for (const r of ranges) {
        const last = changes[changes.length - 1];
        if (last && r.start <= last.end)
            last.end = Math.max(last.end, r.end);
        else
            changes.push({ start: r.start, end: r.end, replacement: "", ruleId: r.ruleId });
    }
    return changes;
}
