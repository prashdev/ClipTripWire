import { EngineClient } from "./engine-client.js";
import { SAMPLES } from "./samples.js";
import { findingViews, SAFER_LABEL, saferActions, saferStatus, segments, statusView } from "./view.js";
function el(id) {
    const found = document.getElementById(id);
    if (!found)
        throw new Error("E_PAGE");
    return found;
}
const ui = {
    status: el("status"),
    statusLabel: el("status-label"),
    statusDetail: el("status-detail"),
    editor: el("editor"),
    checked: el("checked"),
    check: el("check"),
    edit: el("edit"),
    copy: {
        redact: el("copy-redact"),
        defang: el("copy-defang"),
        clean: el("copy-clean"),
    },
    clear: el("clear"),
    reveal: el("reveal"),
    copyStatus: el("copy-status"),
    redactedWrap: el("redacted-wrap"),
    redactedHeading: el("redacted-heading"),
    redacted: el("redacted"),
    findings: el("findings"),
    findingsNote: el("findings-note"),
    rules: el("rules"),
    rulesSummary: el("rules-summary"),
    sampleNote: el("sample-note"),
};
const engine = new EngineClient();
let ruleIds = [];
let state = { kind: "empty" };
let checkedText = null;
let result = null;
function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className)
        node.className = className;
    if (text !== undefined)
        node.textContent = text;
    return node;
}
function setState(next) {
    state = next;
    const view = statusView(next);
    ui.status.dataset["tone"] = view.tone;
    ui.statusLabel.textContent = view.label;
    ui.statusDetail.textContent = view.detail;
    ui.check.disabled = next.kind === "checking";
    const offers = next.kind === "result" ? saferActions(next.result.findings) : { redact: false, defang: false, clean: false };
    for (const kind of ["redact", "defang", "clean"])
        ui.copy[kind].disabled = !offers[kind];
}
function drawFindings() {
    ui.findings.replaceChildren();
    const notes = {
        empty: "Nothing checked yet.",
        unchecked: "Nothing checked yet.",
        stale: "The text changed, so the last findings no longer apply.",
        checking: "Checking.",
        timeout: "No findings are shown for a check that was stopped.",
        error: "No findings: the text was not checked.",
    };
    if (state.kind !== "result" || !result) {
        ui.findingsNote.textContent = notes[state.kind] ?? "";
        ui.findingsNote.hidden = false;
        return;
    }
    ui.findingsNote.hidden = result.findings.length > 0;
    ui.findingsNote.textContent = result.findings.length === 0 ? "No rule matched." : "";
    for (const view of findingViews(result.findings)) {
        const item = make("li", "finding");
        item.dataset["severity"] = view.severity;
        const meta = make("p", "finding-meta");
        meta.append(make("span", "sev", view.severityLabel), make("code", "rule-id", view.ruleId));
        const jump = make("button", "where");
        jump.type = "button";
        jump.dataset["index"] = String(view.index);
        jump.id = `finding-${view.index}`;
        jump.append(view.where, make("span", "sr", ": show it in the text"));
        item.append(meta, make("h3", "finding-title", view.title), make("p", "finding-why", view.explanation), jump);
        ui.findings.append(item);
    }
}
function drawChecked() {
    ui.checked.replaceChildren();
    if (checkedText === null || !result)
        return;
    const fragment = document.createDocumentFragment();
    for (const part of segments(checkedText, result.findings, ui.reveal.checked)) {
        if (part.kind === "text") {
            fragment.append(part.text);
            continue;
        }
        const mark = make("mark", part.masked ? "hit masked" : "hit");
        mark.id = `match-${part.index}`;
        mark.tabIndex = -1;
        mark.dataset["severity"] = part.severity;
        mark.dataset["index"] = String(part.index);
        mark.append(make("span", "sr", `Finding ${part.index + 1}: `), part.display);
        fragment.append(mark);
    }
    ui.checked.append(fragment);
}
function drawRules() {
    ui.rules.replaceChildren();
    if (state.kind === "result" && result) {
        const { rulesRun, rulesSkipped } = result.coverage;
        const total = rulesRun.length + rulesSkipped.length;
        ui.rulesSummary.textContent = `Rules: ${rulesRun.length} of ${total} ran`;
        for (const id of rulesRun)
            ui.rules.append(make("li", "ran", id));
        for (const skipped of rulesSkipped) {
            const reason = { budget: "ran out of time", size: "text too large", disabled: "turned off" }[skipped.reason];
            ui.rules.append(make("li", "not-run", `${skipped.ruleId}: not run, ${reason}`));
        }
        return;
    }
    ui.rulesSummary.textContent = ruleIds.length > 0 ? `The ${ruleIds.length} rules in this playground` : "Rules";
    for (const id of ruleIds)
        ui.rules.append(make("li", "", id));
}
function draw() {
    drawFindings();
    drawChecked();
    drawRules();
}
function showEditor() {
    ui.checked.hidden = true;
    ui.editor.hidden = false;
    ui.edit.hidden = true;
    ui.check.hidden = false;
    ui.reveal.disabled = true;
}
function showChecked() {
    ui.editor.hidden = true;
    ui.checked.hidden = false;
    ui.edit.hidden = false;
    ui.check.hidden = true;
    ui.reveal.disabled = false;
}
function hideRedacted() {
    ui.redacted.textContent = "";
    ui.redactedWrap.hidden = true;
    ui.copyStatus.textContent = "";
}
function forget(next) {
    engine.cancel();
    checkedText = null;
    result = null;
    ui.reveal.checked = false;
    hideRedacted();
    setState(next);
    draw();
}
async function runCheck() {
    const text = ui.editor.value;
    if (text.length === 0) {
        forget({ kind: "empty" });
        return;
    }
    forget({ kind: "checking" });
    const response = await engine.request("scan", text);
    if (response.kind === "cancelled" || ui.editor.value !== text)
        return;
    if (response.kind === "scan") {
        checkedText = text;
        result = response.result;
        const { rulesRun, rulesSkipped } = result.coverage;
        setState({ kind: "result", result, ruleCount: rulesRun.length + rulesSkipped.length });
        draw();
        showChecked();
        ui.checked.focus();
    }
    else if (response.kind === "timeout") {
        forget({ kind: "timeout" });
    }
    else {
        forget({ kind: "error", code: response.kind === "error" ? response.code : "E_RESPONSE" });
    }
}
async function copySafer(kind) {
    if (checkedText === null || !result)
        return;
    const text = checkedText;
    const original = result;
    const name = SAFER_LABEL[kind].toLowerCase();
    ui.copyStatus.textContent = `Building the ${name}.`;
    const response = await engine.request(kind, text);
    if (checkedText !== text)
        return;
    if (response.kind !== kind || !("text" in response)) {
        ui.copyStatus.textContent =
            response.kind === "timeout"
                ? `Building the ${name} took too long and was stopped. Nothing was copied.`
                : response.kind === "error"
                    ? `The ${name} could not be built (error ${response.code}). Nothing was copied.`
                    : "";
        return;
    }
    ui.redactedHeading.textContent = SAFER_LABEL[kind];
    ui.redacted.textContent = response.text;
    ui.redactedWrap.hidden = false;
    const summary = saferStatus(kind, response.changes, response.rescan, original);
    try {
        await navigator.clipboard.writeText(response.text);
        ui.copyStatus.textContent = `Copied the ${name}. ${summary}`;
    }
    catch {
        ui.copyStatus.textContent = `This browser did not let the page copy. The ${name} is below: select it and copy it yourself. ${summary}`;
    }
}
function clearAll() {
    ui.editor.value = "";
    ui.sampleNote.textContent = "";
    forget({ kind: "empty" });
    showEditor();
    ui.editor.focus();
}
function jumpTo(index) {
    if (ui.checked.hidden && result)
        showChecked();
    const mark = document.getElementById(`match-${index}`);
    if (!mark)
        return;
    mark.scrollIntoView({ block: "center" });
    mark.focus();
}
ui.editor.addEventListener("input", (event) => {
    if (event.inputType === "insertFromPaste") {
        void runCheck();
        return;
    }
    const hadCheck = result !== null || state.kind === "timeout" || state.kind === "error";
    forget(ui.editor.value.length === 0 ? { kind: "empty" } : hadCheck || state.kind === "stale" ? { kind: "stale" } : { kind: "unchecked" });
});
ui.editor.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void runCheck();
    }
});
ui.check.addEventListener("click", () => void runCheck());
for (const kind of ["redact", "defang", "clean"]) {
    ui.copy[kind].addEventListener("click", () => void copySafer(kind));
}
ui.clear.addEventListener("click", clearAll);
ui.reveal.addEventListener("change", drawChecked);
ui.edit.addEventListener("click", () => {
    showEditor();
    ui.editor.focus();
});
ui.findings.addEventListener("click", (event) => {
    const button = event.target.closest("button.where");
    if (button)
        jumpTo(Number(button.dataset["index"]));
});
ui.checked.addEventListener("click", (event) => {
    const mark = event.target.closest("mark");
    if (mark)
        document.getElementById(`finding-${mark.dataset["index"] ?? ""}`)?.focus();
});
for (const button of document.querySelectorAll("button[data-sample]")) {
    button.addEventListener("click", () => {
        const sample = SAMPLES.find((s) => s.id === button.dataset["sample"]);
        if (!sample)
            return;
        ui.editor.value = sample.text;
        ui.sampleNote.textContent = sample.note;
        showEditor();
        void runCheck();
    });
}
window.addEventListener("pagehide", () => {
    ui.editor.value = "";
    forget({ kind: "empty" });
});
window.addEventListener("error", (event) => {
    event.preventDefault();
    forget({ kind: "error", code: "E_PAGE" });
});
window.addEventListener("unhandledrejection", (event) => {
    event.preventDefault();
    forget({ kind: "error", code: "E_PAGE" });
});
setState({ kind: "empty" });
draw();
showEditor();
engine
    .start()
    .then((packs) => {
    ruleIds = packs.flatMap((p) => p.ruleIds);
    drawRules();
})
    .catch(() => forget({ kind: "error", code: "E_WORKER_START" }));
