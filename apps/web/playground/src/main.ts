// The playground page. Draws what view.ts describes and talks to the engine
// in a Web Worker through engine-client.ts. It holds the clip only while it is
// on screen: Clear, leaving the page or editing the text drops it, and nothing
// is written to storage, logged or sent anywhere.

import { EngineClient, type ClientResult } from "./engine-client.ts";
import { SAMPLES } from "./samples.ts";
import { findingViews, SAFER_LABEL, saferActions, saferStatus, segments, statusView, type CheckState, type SaferKind } from "./view.ts";
import type { ScanResult } from "../../../../packages/core/src/index.ts";

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error("E_PAGE");
  return found as T;
}

const ui = {
  status: el("status"),
  statusLabel: el("status-label"),
  statusDetail: el("status-detail"),
  editor: el<HTMLTextAreaElement>("editor"),
  checked: el("checked"),
  check: el<HTMLButtonElement>("check"),
  edit: el<HTMLButtonElement>("edit"),
  copy: {
    redact: el<HTMLButtonElement>("copy-redact"),
    defang: el<HTMLButtonElement>("copy-defang"),
    clean: el<HTMLButtonElement>("copy-clean"),
  } satisfies Record<SaferKind, HTMLButtonElement>,
  clear: el<HTMLButtonElement>("clear"),
  reveal: el<HTMLInputElement>("reveal"),
  copyStatus: el("copy-status"),
  redactedWrap: el("redacted-wrap"),
  redactedHeading: el("redacted-heading"),
  redacted: el("redacted"),
  findings: el<HTMLOListElement>("findings"),
  findingsNote: el("findings-note"),
  rules: el<HTMLUListElement>("rules"),
  rulesSummary: el("rules-summary"),
  sampleNote: el("sample-note"),
};

const engine = new EngineClient();
let ruleIds: string[] = [];
let state: CheckState = { kind: "empty" };
/** The text of the last completed check, and its result. Both dropped on Clear and on edit. */
let checkedText: string | null = null;
let result: ScanResult | null = null;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---- drawing ---------------------------------------------------------------

function setState(next: CheckState): void {
  state = next;
  const view = statusView(next);
  ui.status.dataset["tone"] = view.tone;
  ui.statusLabel.textContent = view.label;
  ui.statusDetail.textContent = view.detail;
  ui.check.disabled = next.kind === "checking";
  const offers = next.kind === "result" ? saferActions(next.result.findings) : { redact: false, defang: false, clean: false };
  for (const kind of ["redact", "defang", "clean"] as const) ui.copy[kind].disabled = !offers[kind];
}

function drawFindings(): void {
  ui.findings.replaceChildren();
  const notes: Partial<Record<CheckState["kind"], string>> = {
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

function drawChecked(): void {
  ui.checked.replaceChildren();
  if (checkedText === null || !result) return;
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

function drawRules(): void {
  ui.rules.replaceChildren();
  if (state.kind === "result" && result) {
    const { rulesRun, rulesSkipped } = result.coverage;
    const total = rulesRun.length + rulesSkipped.length;
    ui.rulesSummary.textContent = `Rules: ${rulesRun.length} of ${total} ran`;
    for (const id of rulesRun) ui.rules.append(make("li", "ran", id));
    for (const skipped of rulesSkipped) {
      const reason = { budget: "ran out of time", size: "text too large", disabled: "turned off" }[skipped.reason];
      ui.rules.append(make("li", "not-run", `${skipped.ruleId}: not run, ${reason}`));
    }
    return;
  }
  ui.rulesSummary.textContent = ruleIds.length > 0 ? `The ${ruleIds.length} rules in this playground` : "Rules";
  for (const id of ruleIds) ui.rules.append(make("li", "", id));
}

function draw(): void {
  drawFindings();
  drawChecked();
  drawRules();
}

function showEditor(): void {
  ui.checked.hidden = true;
  ui.editor.hidden = false;
  ui.edit.hidden = true;
  ui.check.hidden = false;
  ui.reveal.disabled = true;
}

function showChecked(): void {
  ui.editor.hidden = true;
  ui.checked.hidden = false;
  ui.edit.hidden = false;
  ui.check.hidden = true;
  ui.reveal.disabled = false;
}

function hideRedacted(): void {
  ui.redacted.textContent = "";
  ui.redactedWrap.hidden = true;
  ui.copyStatus.textContent = "";
}

function forget(next: CheckState): void {
  engine.cancel();
  checkedText = null;
  result = null;
  ui.reveal.checked = false;
  hideRedacted();
  setState(next);
  draw();
}

// ---- actions ---------------------------------------------------------------

async function runCheck(): Promise<void> {
  const text = ui.editor.value;
  if (text.length === 0) {
    forget({ kind: "empty" });
    return;
  }
  forget({ kind: "checking" });
  const response: ClientResult = await engine.request("scan", text);
  if (response.kind === "cancelled" || ui.editor.value !== text) return;

  if (response.kind === "scan") {
    checkedText = text;
    result = response.result;
    const { rulesRun, rulesSkipped } = result.coverage;
    setState({ kind: "result", result, ruleCount: rulesRun.length + rulesSkipped.length });
    draw();
    showChecked();
    ui.checked.focus();
  } else if (response.kind === "timeout") {
    forget({ kind: "timeout" });
  } else {
    forget({ kind: "error", code: response.kind === "error" ? response.code : "E_RESPONSE" });
  }
}

async function copySafer(kind: SaferKind): Promise<void> {
  if (checkedText === null || !result) return;
  const text = checkedText;
  const original = result;
  const name = SAFER_LABEL[kind].toLowerCase();
  ui.copyStatus.textContent = `Building the ${name}.`;
  const response = await engine.request(kind, text);
  if (checkedText !== text) return;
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
  } catch {
    ui.copyStatus.textContent = `This browser did not let the page copy. The ${name} is below: select it and copy it yourself. ${summary}`;
  }
}

function clearAll(): void {
  ui.editor.value = "";
  ui.sampleNote.textContent = "";
  forget({ kind: "empty" });
  showEditor();
  ui.editor.focus();
}

function jumpTo(index: number): void {
  if (ui.checked.hidden && result) showChecked();
  const mark = document.getElementById(`match-${index}`);
  if (!mark) return;
  mark.scrollIntoView({ block: "center" });
  mark.focus();
}

// ---- wiring ----------------------------------------------------------------

ui.editor.addEventListener("input", (event) => {
  if ((event as InputEvent).inputType === "insertFromPaste") {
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
for (const kind of ["redact", "defang", "clean"] as const) {
  ui.copy[kind].addEventListener("click", () => void copySafer(kind));
}
ui.clear.addEventListener("click", clearAll);
ui.reveal.addEventListener("change", drawChecked);

ui.edit.addEventListener("click", () => {
  showEditor();
  ui.editor.focus();
});

ui.findings.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button.where");
  if (button) jumpTo(Number(button.dataset["index"]));
});

ui.checked.addEventListener("click", (event) => {
  const mark = (event.target as Element).closest<HTMLElement>("mark");
  if (mark) document.getElementById(`finding-${mark.dataset["index"] ?? ""}`)?.focus();
});

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-sample]")) {
  button.addEventListener("click", () => {
    const sample = SAMPLES.find((s) => s.id === button.dataset["sample"]);
    if (!sample) return;
    ui.editor.value = sample.text;
    ui.sampleNote.textContent = sample.note;
    showEditor();
    void runCheck();
  });
}

// Leaving the page drops the clip, so the back/forward cache does not keep it.
window.addEventListener("pagehide", () => {
  ui.editor.value = "";
  forget({ kind: "empty" });
});

// Errors stop at this boundary with a fixed code. preventDefault keeps them
// out of the console, where a browser could quote text that was passed in.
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
