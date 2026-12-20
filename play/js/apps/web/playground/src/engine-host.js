import { applyRemedy, CoreError, rulePacks, scan } from "../../../../packages/core/src/index.js";
import { TIMEOUT_MS } from "./view.js";
const SAFER = ["redact", "defang", "clean"];
const OPTIONS = { budgetMs: TIMEOUT_MS - 50 };
const CONTEXT = { surface: "playground" };
function parse(data) {
    if (typeof data !== "object" || data === null)
        return null;
    const d = data;
    if (typeof d["id"] !== "number" || !Number.isInteger(d["id"]))
        return null;
    const id = d["id"];
    if (d["kind"] === "ping")
        return { id, kind: "ping" };
    if (d["kind"] === "scan" && typeof d["text"] === "string")
        return { id, kind: "scan", text: d["text"] };
    if (typeof d["kind"] === "string" && SAFER.includes(d["kind"]) && typeof d["text"] === "string") {
        return { id, kind: d["kind"], text: d["text"] };
    }
    return null;
}
function idOf(data) {
    const id = typeof data === "object" && data !== null ? data["id"] : undefined;
    return typeof id === "number" && Number.isInteger(id) ? id : -1;
}
export function handleRequest(data) {
    const req = parse(data);
    if (!req)
        return { id: idOf(data), kind: "error", code: "E_REQUEST" };
    try {
        switch (req.kind) {
            case "ping":
                return { id: req.id, kind: "ready", packs: rulePacks.map((p) => ({ ...p, ruleIds: [...p.ruleIds] })) };
            case "scan":
                return { id: req.id, kind: "scan", result: scan({ text: req.text, context: CONTEXT }, OPTIONS) };
            case "redact":
            case "defang":
            case "clean": {
                const { findings } = scan({ text: req.text, context: CONTEXT }, OPTIONS);
                const redacted = applyRemedy(req.text, findings, "redact", OPTIONS);
                if (req.kind === "redact") {
                    return { id: req.id, kind: "redact", text: redacted.text, changes: redacted.changes.length, rescan: redacted.rescan };
                }
                const safer = applyRemedy(redacted.text, redacted.rescan.findings, req.kind, OPTIONS);
                const changes = redacted.changes.length + safer.changes.length;
                return { id: req.id, kind: req.kind, text: safer.text, changes, rescan: safer.rescan };
            }
        }
    }
    catch (error) {
        return { id: req.id, kind: "error", code: error instanceof CoreError ? error.code : "E_INTERNAL" };
    }
}
