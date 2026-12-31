// The content script: a capture-phase paste listener on window, registered at
// document_start in the isolated world, so it runs before any listener the
// page adds. It reads the pasted text from the event (no clipboardRead), runs
// the detector core synchronously, and either lets the paste through
// untouched or pauses it and shows the warning.
//
// Clip text stays in this script. It is not sent to the service worker (the
// only message is a fixed word asking for the toolbar badge), not written to
// the DOM outside the warning's closed shadow root (which shows only short
// excerpts, with secrets masked), not stored and not logged (architecture 7.4). The popup can ask
// this script, through chrome.scripting, for its state: whether protection
// started at page load, and the titles of the checks on a paused paste.

import { applyRemedy, rulePacks, scan, scanHtml, visibleText, withoutHidden } from "../../../packages/core/src/index.ts";
import type { Finding, HtmlResult, ScanResult } from "../../../packages/core/src/index.ts";
import { capture, insert, refocus, release, type PasteTarget } from "./insert.ts";
import { explain } from "./explain.ts";
import { titleOf } from "./titles.ts";
import { showWarning, summary, type Choice, type WarningHandle } from "./warning.ts";
import { NO_EXCEPTIONS, readExceptions, siteOrigin, withIgnored, withTrust, type Exceptions } from "./exceptions.ts";
import { DEFAULT_MODE, pausesIn, readMode, type Mode } from "./modes.ts";
import { EXCEPTIONS_KEY, MODE_KEY, PACKS_KEY, changeExceptions, enabledPackIds } from "./settings.ts";

/** Replaced with true by the test build only, to expose timings to the harness. */
const TEST_HOOKS = false;

/** Budget for the check that runs inside the paste handler (architecture section 9). */
const HANDLER_BUDGET_MS = 50;
/** Once the paste is paused anyway, the check may take longer to finish. */
const PAUSED_BUDGET_MS = 2000;
/**
 * Clips longer than this are always paused and checked in full before
 * anything is inserted. In the spike, 64 KB took 13 to 23 ms to check and
 * 256 KB took about 100 ms, over the 50 ms budget; a fixed size makes the
 * outcome the same on every machine instead of depending on the clock. A
 * large clean paste is put back by the extension, with its HTML offered to
 * editors that handle paste themselves.
 */
export const LARGE_CLIP = 64 * 1024;

/** What may be shown about a finding: never the text. */
export interface FindingView {
  title: string;
  severity: string;
  ruleId: string;
}

export interface PausedView {
  hidden: boolean;
  summary: string;
  findings: FindingView[];
  safer: string | null;
}

export interface PageState {
  /** Findings in the last paste, which went through because the mode does not pause for them. */
  noticed: FindingView[];
  /** True when this script started before any page script, at document_start. */
  full: boolean;
  paused: PausedView | null;
  /** This page's exact origin, or null when it has none, and the rules ignored on it. */
  origin: string | null;
  ignored: { ruleId: string; title: string }[];
}

interface Pending {
  target: PasteTarget;
  text: string;
  /** The formatted version, if there was one, so that Paste anyway can offer the page the original. */
  html: string | null;
  safer: { text: string; label: string } | null;
  findings: readonly Finding[];
  warning: WarningHandle | null;
  hidden: boolean;
  watcher: { stop(): void } | null;
}

interface ClipTripwireGlobal {
  __cliptripwire?: { state(): PageState; choose(choice: Choice): boolean };
  __cliptripwireTest?: { scans: number[]; inserted: string[]; types: string[][]; scan: typeof scan };
}

const g = globalThis as unknown as ClipTripwireGlobal;

/** Synthetic paste events this script dispatches, so it never checks its own. */
const ours = new WeakSet<Event>();
/** Packs to run. Null until settings load: then every bundled pack runs. */
let packs: string[] | null = null;
/** This frame's own origin. A frame that takes its parent's, such as about:blank, has the parent's here too. */
const ORIGIN = siteOrigin(window.origin);
/** What the user chose not to be warned about. None until settings load, so that a paste is never let through on a guess. */
let exceptions: Exceptions = NO_EXCEPTIONS;
const trusted = () => ORIGIN !== null && exceptions.trusted.includes(ORIGIN);
const ignoredHere = () => (ORIGIN === null ? [] : (exceptions.ignored[ORIGIN] ?? []));
/** Findings without those of rules ignored on this origin. The rules still run, so ignoring one changes nothing about the others. */
const heeded = (findings: readonly Finding[]) => findings.filter((f) => !ignoredHere().includes(f.ruleId));
let pending: Pending | null = null;
let noticed: FindingView[] = [];

/** How findings interrupt (architecture section 5.2): the mode says which pause the paste, others show a badge, info shows nothing. */
let mode: Mode = DEFAULT_MODE;
const pauses = (f: Finding) => pausesIn(mode, f.severity);
const shown = (f: Finding) => f.severity !== "info";
const view = (f: Finding): FindingView => ({ title: f.title, severity: f.severity, ruleId: f.ruleId });
const FULL = document.readyState === "loading" && document.scripts.length === 0;

const SAFER_STEPS = ["redact", "defang", "clean"] as const;

function saferVersion(
  text: string,
  findings: readonly Finding[],
  options: { packs?: string[] },
  hiddenIn: string | null,
): { text: string; label: string } | null {
  let current = text;
  let left: readonly Finding[] = findings;
  const done: string[] = [];
  if (hiddenIn !== null) {
    // Start from the plain text without what the HTML hides. The HTML itself is never put back.
    current = withoutHidden(text, hiddenIn, { ...options, budgetMs: PAUSED_BUDGET_MS });
    if (current !== text) left = scan({ text: current }, { ...options, budgetMs: PAUSED_BUDGET_MS }).findings;
    left = heeded(left);
    done.push("hidden text left out");
  }
  for (const kind of SAFER_STEPS) {
    if (!left.some((f) => f.remedies.includes(kind))) continue;
    const result = applyRemedy(current, left, kind, { ...options, budgetMs: PAUSED_BUDGET_MS });
    current = result.text;
    left = heeded(result.rescan.findings);
    done.push({ redact: "secrets redacted", defang: "commands defanged", clean: "hidden characters removed" }[kind]);
  }
  if (done.length === 0 || (current === text && hiddenIn === null)) return null;
  return { text: current, label: `Paste safer version (${done.join(", ")})` };
}

/** Said when a check crashed. Fixed words: the error itself could hold clip text, so it is dropped unread. */
const CRASHED = "ClipTripwire ran into an error, so this paste was not fully checked.";

function note(result: ScanResult, htmlResult: HtmlResult): string | null {
  if (htmlResult.status === "skipped") return "The formatted version of this copy is too large to check for hidden text.";
  if (htmlResult.status === "partial") return "The formatted version of this copy could not be fully checked for hidden text.";
  if (result.status === "skipped") return "This clip is too large to check, so none of it was checked.";
  if (result.status === "partial") {
    const { charsScanned, charsTotal } = result.coverage;
    return charsScanned < charsTotal
      ? `Only the first ${charsScanned.toLocaleString("en-GB")} of ${charsTotal.toLocaleString("en-GB")} characters were checked.`
      : "Some checks did not finish in time.";
  }
  return null;
}

/** Asks the background worker to set or clear the toolbar badge. Only these three words are ever sent. */
function signal(kind: "paused-hidden" | "noticed" | "cleared"): void {
  try {
    void chrome.runtime.sendMessage({ kind }).catch(() => undefined);
  } catch {
    // The extension was reloaded or removed; nothing to tell.
  }
}

function finishPaste(target: PasteTarget, text: string, html: string | null = null): void {
  const how = insert(target, text, ours, html);
  if (TEST_HOOKS) g.__cliptripwireTest?.inserted.push(how);
}

/** Runs `fn` once this page has focus again: after a choice in the popup, the page is not focused yet. */
function whenFocused(fn: () => void): void {
  if (document.hasFocus()) {
    fn();
    return;
  }
  window.addEventListener("focus", () => fn(), { once: true });
}

function resolve(choice: Choice, fromPopup: boolean): boolean {
  const p = pending;
  if (!p) return false;
  pending = null;
  p.watcher?.stop();
  p.warning?.close();
  if (p.hidden) signal("cleared");
  const act = () => {
    if (choice === "anyway") finishPaste(p.target, p.text, p.html);
    else if (choice === "safer" && p.safer) finishPaste(p.target, p.safer.text);
    else refocus(p.target);
  };
  if (fromPopup) whenFocused(act);
  else act();
  return true;
}

/** Watches the warning; if the page hides, covers or removes it, the paste stays paused and the popup offers the choice. */
function watch(p: Pending): { stop(): void } {
  const check = () => {
    if (pending !== p || p.hidden || !p.warning || p.warning.visible()) return;
    p.hidden = true;
    signal("paused-hidden");
  };
  const observer = new MutationObserver(check);
  if (p.warning) observer.observe(p.warning.host, { attributes: true });
  observer.observe(document.documentElement, { childList: true, attributes: true });
  const timer = setInterval(check, 1000);
  queueMicrotask(check);
  return {
    stop() {
      observer.disconnect();
      clearInterval(timer);
    },
  };
}

function pause(target: PasteTarget, text: string, html: string, result: ScanResult, htmlResult: HtmlResult, options: { packs?: string[] }): void {
  const hiddenIn = htmlResult.findings.length > 0 ? html : null;
  hold({
    target,
    text,
    html: html || null,
    safer: saferVersion(text, result.findings, options, hiddenIn),
    findings: [...htmlResult.findings, ...result.findings].filter(shown),
  }, note(result, htmlResult));
}

/** Keeps a stopped paste and asks what to do with it. Runs no checks, so it still works when a check has crashed. */
function hold(paste: Pick<Pending, "target" | "text" | "html" | "safer" | "findings">, said: string | null): void {
  // One decision at a time. A second paste while a visible warning is open is
  // dropped; if the earlier warning was hidden or removed by the page, the
  // new paste replaces it.
  if (pending && !pending.hidden && pending.warning?.visible()) return;
  if (pending) resolve("cancel", false);

  const p: Pending = { ...paste, warning: null, hidden: false, watcher: null };
  pending = p;
  try {
    release(p.target);
    p.warning = openWarning(p, said);
    p.watcher = watch(p);
  } catch {
    // The warning cannot be shown on this page: the paste stays paused and the popup offers the choice.
    p.hidden = true;
    signal("paused-hidden");
  }
}

function openWarning(p: Pending, said: string | null): WarningHandle {
  return showWarning({
    count: p.findings.length,
    cards: explain(p.findings, { text: p.text, html: p.html, intoPlainField: p.target.kind === "field", safer: p.safer?.text ?? null }),
    note: said,
    safer: p.safer?.label ?? null,
    formatted: p.html !== null && p.target.kind === "editable",
    site: ORIGIN === null ? null : {
      origin: ORIGIN,
      ignore: (ruleId, on) => save((e) => withIgnored(e, ORIGIN, ruleId, on)),
      trust: (on) => save((e) => withTrust(e, ORIGIN, on)),
    },
    onChoice: (choice) => {
      if (pending === p) resolve(choice, false);
    },
  });
}

/** Stores an exception the user made or undid. It applies from the next paste; the paused one still waits for a choice. */
async function save(change: (e: Exceptions) => Exceptions): Promise<boolean> {
  try {
    exceptions = await changeExceptions(change);
    return true;
  } catch {
    return false; // the extension was reloaded or removed
  }
}

function forgetNoticed(): void {
  if (noticed.length === 0) return;
  noticed = [];
  signal("cleared");
}

function onPaste(event: ClipboardEvent): void {
  // Pastes a page script makes up are not the user's, and insert nothing by
  // themselves; the ones this script dispatches carry the user's choice.
  if (!event.isTrusted || ours.has(event)) return;
  // On a site the user trusts, the paste is not even read.
  if (trusted()) return forgetNoticed();
  try {
    check(event);
  } catch {
    // Whatever went wrong, an unchecked paste must not go through by itself.
    event.preventDefault();
    event.stopImmediatePropagation();
    holdUnchecked(event);
  }
}

/** Pauses a paste whose check crashed, with whatever can still be read of it. */
function holdUnchecked(event: ClipboardEvent): void {
  const paste = { target: { kind: "none" } as PasteTarget, text: "", html: null as string | null, safer: null, findings: [] };
  try {
    paste.text = event.clipboardData?.getData("text/plain") ?? "";
    paste.html = event.clipboardData?.getData("text/html") || null;
    paste.target = capture(event);
    if (paste.text === "" && paste.html) paste.text = visibleText(paste.html);
  } catch {
    // Offer what was read before this failed.
  }
  hold(paste, CRASHED);
}

function check(event: ClipboardEvent): void {
  const data = event.clipboardData;
  const html = data ? data.getData("text/html") : "";
  // A page can put HTML on the clipboard with no plain text beside it.
  const text = (data ? data.getData("text/plain") : "") || (html === "" ? "" : visibleText(html));
  if (text.length === 0 && html.length === 0) return;
  if (TEST_HOOKS && data) g.__cliptripwireTest?.types.push(Array.from(data.types));
  const options = packs === null ? {} : { packs };
  if (packs !== null && packs.length === 0) return; // every pack turned off in the options page

  const stop = () => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const started = performance.now();
  const target = capture(event);
  const htmlInput = { text, html, intoPlainField: target.kind === "field" };
  let paused = false;
  let result: ScanResult;
  if (text.length > LARGE_CLIP) {
    stop();
    paused = true;
    result = scan({ text }, { ...options, budgetMs: PAUSED_BUDGET_MS });
  } else {
    result = scan({ text }, { ...options, budgetMs: HANDLER_BUDGET_MS });
    if (result.coverage.rulesSkipped.some((r) => r.reason === "budget")) {
      // Out of time on a slow machine: hold the paste and finish the check.
      stop();
      paused = true;
      result = scan({ text }, { ...options, budgetMs: PAUSED_BUDGET_MS });
    }
  }
  // The formatted version: text hidden by its styles (decision D18).
  const none: HtmlResult = { status: "complete", findings: [] };
  let htmlResult = html === "" ? none : scanHtml(htmlInput, { ...options, budgetMs: paused ? PAUSED_BUDGET_MS : HANDLER_BUDGET_MS });
  if (htmlResult.status === "partial" && !paused) {
    stop();
    paused = true;
    htmlResult = scanHtml(htmlInput, { ...options, budgetMs: PAUSED_BUDGET_MS });
  }
  if (TEST_HOOKS) g.__cliptripwireTest?.scans.push(performance.now() - started);

  forgetNoticed();
  result = { ...result, findings: heeded(result.findings) };
  htmlResult = { ...htmlResult, findings: heeded(htmlResult.findings) };
  const findings = [...htmlResult.findings, ...result.findings];
  // A paste that could not be fully checked always asks, whatever was found.
  const interrupts = result.status !== "complete" || htmlResult.status !== "complete" || findings.some(pauses);
  if (!interrupts) {
    noticed = findings.filter(shown).map(view);
    if (noticed.length > 0) signal("noticed");
    if (paused) finishPaste(target, text, html || null);
    return; // when not paused, untouched: the browser pastes as normal
  }

  stop();
  pause(target, text, html, result, htmlResult, options);
}

function state(): PageState {
  const p = pending;
  return {
    noticed,
    full: FULL,
    origin: ORIGIN,
    ignored: ignoredHere().map((ruleId) => ({ ruleId, title: titleOf(ruleId) })),
    paused: p
      ? {
          hidden: p.hidden,
          summary: summary(p.findings.length),
          findings: p.findings.map(view),
          safer: p.safer?.label ?? null,
        }
      : null,
  };
}

function applySettings(value: unknown): void {
  packs = enabledPackIds(value, rulePacks.map((p) => p.id));
}

if (!g.__cliptripwire) {
  g.__cliptripwire = { state, choose: (choice) => resolve(choice, true) };
  if (TEST_HOOKS) g.__cliptripwireTest = { scans: [], inserted: [], types: [], scan };
  const onLeave = () => {
    if (pending?.hidden || noticed.length > 0) signal("cleared");
  };
  const listen = () => {
    window.addEventListener("paste", onPaste, true);
    window.addEventListener("pagehide", onLeave);
  };
  listen();
  // A page that rewrites itself with document.open or document.write, as some
  // editors do with the frame they type in, removes every listener on the
  // window, this script's included. That also replaces the document's root
  // element, so listen again whenever it changes. Adding a listener that is
  // still there does nothing.
  new MutationObserver(listen).observe(document, { childList: true });
  void chrome.storage.local.get([PACKS_KEY, MODE_KEY, EXCEPTIONS_KEY]).then((stored) => {
    applySettings(stored[PACKS_KEY]);
    mode = readMode(stored[MODE_KEY]);
    exceptions = readExceptions(stored[EXCEPTIONS_KEY]);
  }, () => undefined);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (PACKS_KEY in changes) applySettings(changes[PACKS_KEY]?.newValue);
    if (MODE_KEY in changes) mode = readMode(changes[MODE_KEY]?.newValue);
    if (EXCEPTIONS_KEY in changes) exceptions = readExceptions(changes[EXCEPTIONS_KEY]?.newValue);
  });
}
