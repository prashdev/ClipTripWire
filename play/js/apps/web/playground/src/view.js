import { DEFAULT_LIMITS } from "../../../../packages/core/src/limits.js";
import { showInvisible } from "../../../../packages/core/src/show-invisible.js";
export const TIMEOUT_MS = 250;
const SEVERITY_LABEL = { high: "High", medium: "Medium", low: "Low", info: "Info" };
const n = (value) => value.toLocaleString("en-GB");
const plural = (count, one, many) => `${n(count)} ${count === 1 ? one : many}`;
export function findingViews(findings) {
    return findings.map((f, index) => {
        const span = f.spans[0];
        return {
            index,
            ruleId: f.ruleId,
            title: f.title,
            severity: f.severity,
            severityLabel: SEVERITY_LABEL[f.severity],
            explanation: f.explanation,
            where: span ? `Line ${n(span.line)}, column ${n(span.column)}` : "",
        };
    });
}
export function maskSpan(value, ruleId) {
    const name = ruleId.slice(ruleId.indexOf(".") + 1);
    return `[${name}, ${plural(Array.from(value).length, "character", "characters")}]`;
}
export function segments(text, findings, reveal) {
    const fits = (span) => !!span && span.start >= 0 && span.end <= text.length && span.start < span.end;
    const sensitive = findings.flatMap((f) => {
        const span = f.spans[0];
        return f.sensitive && fits(span) ? [{ start: span.start, end: span.end, ruleId: f.ruleId }] : [];
    });
    const cutsSensitive = (span) => sensitive.some((s) => s.start < span.end && span.start < s.end && (s.start < span.start || s.end > span.end));
    const marks = findings
        .map((f, index) => ({ f, index, span: f.spans[0] }))
        .filter((m) => fits(m.span) && (m.f.sensitive || !cutsSensitive(m.span)))
        .sort((a, b) => (a.span?.start ?? 0) - (b.span?.start ?? 0));
    const out = [];
    let cursor = 0;
    for (const { f, index, span } of marks) {
        if (!span || span.start < cursor)
            continue;
        if (span.start > cursor)
            out.push({ kind: "text", text: text.slice(cursor, span.start) });
        if (f.category === "hidden-text") {
            out.push({ kind: "mark", index, display: showInvisible(text.slice(span.start, span.end)), masked: false, severity: f.severity });
        }
        else if (f.sensitive || reveal) {
            const matched = text.slice(span.start, span.end);
            const masked = f.sensitive && !reveal;
            out.push({ kind: "mark", index, display: masked ? maskSpan(matched, f.ruleId) : matched, masked, severity: f.severity });
        }
        else {
            const inside = sensitive.filter((s) => s.start >= span.start && s.end <= span.end).sort((a, b) => a.start - b.start);
            let display = "";
            let at = span.start;
            for (const s of inside) {
                if (s.start < at)
                    continue;
                display += text.slice(at, s.start) + maskSpan(text.slice(s.start, s.end), s.ruleId);
                at = s.end;
            }
            display += text.slice(at, span.end);
            out.push({ kind: "mark", index, display, masked: inside.length > 0, severity: f.severity });
        }
        cursor = span.end;
    }
    if (cursor < text.length || out.length === 0)
        out.push({ kind: "text", text: text.slice(cursor) });
    return out;
}
function resultStatus(result, ruleCount) {
    const found = result.findings.length;
    const foundText = found === 0 ? "No rule matched in the part that was checked." : `${plural(found, "finding", "findings")} in the part that was checked.`;
    const { charsScanned, charsTotal, rulesSkipped } = result.coverage;
    if (result.status === "skipped") {
        return {
            tone: "skipped",
            label: "Skipped",
            detail: `This text is ${n(charsTotal)} characters long. Anything over ${n(DEFAULT_LIMITS.hardLimitChars)} characters is too large to check, so none of it was checked.`,
        };
    }
    if (result.status === "partial") {
        const parts = [];
        if (charsScanned < charsTotal) {
            parts.push(`Only the first ${n(charsScanned)} of ${n(charsTotal)} characters were checked. Anything after that point was not checked.`);
        }
        const outOfTime = rulesSkipped.filter((r) => r.reason === "budget").length;
        if (outOfTime > 0) {
            parts.push(`The check ran out of time before ${plural(outOfTime, "rule", "rules")} of ${n(ruleCount)} could run.`);
        }
        parts.push(foundText);
        return { tone: "partial", label: "Cut short", detail: parts.join(" ") };
    }
    if (found === 0) {
        return {
            tone: "complete",
            label: "Fully checked",
            detail: `No rule matched. All ${n(ruleCount)} rules ran over the whole text. They look for specific formats, command shapes and hidden characters, so anything they do not know about would not be found.`,
        };
    }
    return {
        tone: "complete",
        label: "Fully checked",
        detail: `${plural(found, "finding", "findings")}. All ${n(ruleCount)} rules ran over the whole text.`,
    };
}
export function statusView(state) {
    switch (state.kind) {
        case "empty":
            return { tone: "idle", label: "Not checked", detail: "Paste or type some text, or try one of the made-up clips." };
        case "unchecked":
            return { tone: "idle", label: "Not checked", detail: "Press Check, or Ctrl+Enter, to check this text. Pasting checks it straight away." };
        case "stale":
            return {
                tone: "idle",
                label: "Not checked",
                detail: "The text has changed since the last check. Press Check, or Ctrl+Enter, to check it again.",
            };
        case "checking":
            return { tone: "busy", label: "Checking", detail: "Checking in this tab." };
        case "result":
            return resultStatus(state.result, state.ruleCount);
        case "timeout":
            return {
                tone: "partial",
                label: "Cut short",
                detail: `The check took longer than ${n(TIMEOUT_MS)} ms and was stopped. No findings are shown, because rules that did not finish might have found something.`,
            };
        case "error":
            return {
                tone: "error",
                label: "Not checked",
                detail: `The checker stopped with error ${state.code}. Nothing was checked, and nothing was sent anywhere.`,
            };
    }
}
export function saferActions(findings) {
    const offers = (kind) => findings.some((f) => f.remedies.includes(kind));
    return { redact: offers("redact"), defang: offers("defang"), clean: offers("clean") };
}
export const SAFER_LABEL = {
    redact: "Redacted version",
    defang: "Defanged version",
    clean: "Cleaned version",
};
export function saferStatus(kind, changes, rescan, original) {
    const parts = [`${plural(changes, "change", "changes")} made.`];
    if (kind !== "redact")
        parts.push("Secrets are redacted in this version too.");
    if (original && original.status !== "complete") {
        parts.push("The original was not fully checked, so anything in the unchecked part was copied as it was.");
    }
    const name = SAFER_LABEL[kind].toLowerCase();
    if (rescan.status !== "complete")
        parts.push(`The ${name} could not be fully checked again.`);
    else if (rescan.findings.length === 0)
        parts.push(`Checked again: no rule matched in the ${name}.`);
    else
        parts.push(`Checked again: ${plural(rescan.findings.length, "rule still matches", "rules still match")}.`);
    return parts.join(" ");
}
