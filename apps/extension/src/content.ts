// The content script: a capture-phase paste listener on window, registered at
// document_start in the isolated world, so it runs before any listener the
// page adds. It reads the pasted text from the event (no clipboardRead), runs
// the detector core synchronously, and either lets the paste through
// untouched or pauses it and shows the warning.
//
// Clip text stays in this script. It is not sent to the service worker, not
// written to the DOM outside the warning's closed shadow root (which shows no
// clip text anyway), not stored and not logged (architecture 7.4).

import { applyRemedy, scan } from "../../../packages/core/src/index.ts";
import type { Finding, ScanResult } from "../../../packages/core/src/index.ts";
import { capture, insert, type PasteTarget } from "./insert.ts";
import { showWarning } from "./warning.ts";

/** Replaced with true by the spike's test build only, to expose timings to the harness. */
const TEST_HOOKS = false;

/** Budget for the check that runs inside the paste handler (architecture section 9). */
const HANDLER_BUDGET_MS = 50;
/** Once the paste is paused anyway, the check may take longer to finish. */
const PAUSED_BUDGET_MS = 2000;

interface SpikeGlobal {
  __cliptripwireSpike?: boolean;
  __cliptripwireTest?: { scans: number[]; inserted: string[]; types: string[][]; scan: typeof scan };
}

const g = globalThis as unknown as SpikeGlobal;

/** Synthetic paste events this script dispatches, so it never checks its own. */
const ours = new WeakSet<Event>();
/** The open warning's host element, if any. A page can remove it; then the paste is simply dropped. */
let openWarning: HTMLElement | null = null;

const SAFER_STEPS = ["redact", "defang", "clean"] as const;

function saferVersion(text: string, findings: readonly Finding[]): { text: string; label: string } | null {
  let current = text;
  let left: readonly Finding[] = findings;
  const done: string[] = [];
  for (const kind of SAFER_STEPS) {
    if (!left.some((f) => f.remedies.includes(kind))) continue;
    const result = applyRemedy(current, left, kind);
    current = result.text;
    left = result.rescan.findings;
    done.push({ redact: "secrets redacted", defang: "commands defanged", clean: "hidden characters removed" }[kind]);
  }
  if (current === text || done.length === 0) return null;
  return { text: current, label: `Paste safer version (${done.join(", ")})` };
}

function note(result: ScanResult): string | null {
  if (result.status === "skipped") return "This clip is too large to check, so none of it was checked.";
  if (result.status === "partial") {
    const { charsScanned, charsTotal } = result.coverage;
    return charsScanned < charsTotal
      ? `Only the first ${charsScanned.toLocaleString("en-GB")} of ${charsTotal.toLocaleString("en-GB")} characters were checked.`
      : "Some checks did not finish in time.";
  }
  return null;
}

function finishPaste(target: PasteTarget, text: string): void {
  const how = insert(target, text, ours);
  if (TEST_HOOKS) g.__cliptripwireTest?.inserted.push(how);
}

function onPaste(event: ClipboardEvent): void {
  // Pastes a page script makes up are not the user's, and insert nothing by
  // themselves; the ones this script dispatches carry the user's choice.
  if (!event.isTrusted || ours.has(event)) return;
  const data = event.clipboardData;
  const text = data ? data.getData("text/plain") : "";
  if (text.length === 0) return;
  if (TEST_HOOKS && data) g.__cliptripwireTest?.types.push(Array.from(data.types));

  const started = performance.now();
  let result = scan({ text }, { budgetMs: HANDLER_BUDGET_MS });
  let paused = false;
  if (result.coverage.rulesSkipped.some((r) => r.reason === "budget")) {
    // Out of time: hold the paste and finish the check rather than let it through unchecked.
    event.preventDefault();
    event.stopImmediatePropagation();
    paused = true;
    result = scan({ text }, { budgetMs: PAUSED_BUDGET_MS });
  }
  if (TEST_HOOKS) g.__cliptripwireTest?.scans.push(performance.now() - started);

  const clean = result.status === "complete" && result.findings.length === 0;
  if (clean && !paused) return; // untouched: the browser pastes as normal

  event.preventDefault();
  event.stopImmediatePropagation();
  const target = capture(event);
  if (clean) {
    finishPaste(target, text);
    return;
  }
  // One decision at a time: a second paste while a warning is open is dropped.
  // If the page removed the warning, the first paste was dropped with it.
  if (openWarning?.isConnected) return;
  const safer = saferVersion(text, result.findings);
  openWarning = showWarning({
    findings: result.findings,
    note: note(result),
    safer: safer?.label ?? null,
    onChoice(choice) {
      openWarning = null;
      if (choice === "anyway") finishPaste(target, text);
      else if (choice === "safer" && safer) finishPaste(target, safer.text);
      else if (target.kind !== "none") target.el.focus({ preventScroll: true });
    },
  });
}

if (!g.__cliptripwireSpike) {
  g.__cliptripwireSpike = true;
  if (TEST_HOOKS) g.__cliptripwireTest = { scans: [], inserted: [], types: [], scan };
  window.addEventListener("paste", onPaste, true);
}
