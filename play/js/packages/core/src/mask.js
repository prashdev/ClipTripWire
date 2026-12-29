export function maskSpan(value, ruleId) {
    return `[${ruleId.slice(ruleId.indexOf(".") + 1)}, ${characters(value)}]`;
}
export function characters(value) {
    const count = Array.from(value).length;
    return `${count.toLocaleString("en-GB")} ${count === 1 ? "character" : "characters"}`;
}
