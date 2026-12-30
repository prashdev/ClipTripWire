// The toolbar popup. For the current tab it shows one of three states:
//
//   not enabled      "Check pastes on this site" (asks for access to that one
//                    host, registers the content script for it, and starts it
//                    in the open tab) or "Check this tab only" (activeTab).
//   enabled          the content script started at page load: full protection.
//   needs reload     the site is on, but this page was open first, so its own
//                    scripts could see a paste before ClipTripwire. "Reload
//                    page" fixes that.
//
// If a paste is paused and the page has hidden or covered the warning, in the
// page itself or in a frame inside it, the popup shows the checks that fired
// (titles only, never clip text) and offers the same choice. The page state
// comes from the content script through chrome.scripting, in the extension's
// isolated world.

import { siteOrigin, withIgnored, withTrust, withoutSite, type Exceptions } from "./exceptions.ts";
import { changeExceptions, storedExceptions } from "./settings.ts";
import { SITES_KEY, scriptFor, scriptId, storedSites } from "./sites.ts";
import type { FindingView, PageState } from "./content.ts";
import type { Choice } from "./warning.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  site: $("site"),
  mode: $("mode"),
  state: $("state"),
  paused: $("paused"),
  noticed: $("noticed"),
  noticedFindings: $<HTMLUListElement>("noticed-findings"),
  pausedWhy: $("paused-why"),
  pausedFindings: $<HTMLUListElement>("paused-findings"),
  chooseCancel: $<HTMLButtonElement>("choose-cancel"),
  chooseAnyway: $<HTMLButtonElement>("choose-anyway"),
  chooseSafer: $<HTMLButtonElement>("choose-safer"),
  reload: $<HTMLButtonElement>("reload"),
  enable: $<HTMLButtonElement>("enable"),
  once: $<HTMLButtonElement>("once"),
  disable: $<HTMLButtonElement>("disable"),
  trust: $<HTMLButtonElement>("trust"),
  exceptions: $("exceptions"),
  exceptionList: $<HTMLUListElement>("exception-list"),
  trustAsk: $("trust-ask"),
  trustQuestion: $("trust-question"),
  trustYes: $<HTMLButtonElement>("trust-yes"),
  trustNo: $<HTMLButtonElement>("trust-no"),
  options: $<HTMLButtonElement>("options"),
};

interface Site {
  tabId: number;
  /** Host permission pattern, e.g. https://example.com/* (all ports, one scheme). */
  pattern: string;
  /** The exact origin, with its port: what an exception is for. */
  origin: string;
}

let site: Site | null = null;
/** The frame holding the paused paste the popup shows; 0 is the page itself. */
let pausedFrame = 0;
/** Replaced by the test build only: the harness opens this page in a tab and names the page it stands for. */
const harnessUrl = null as string | null;

async function findTab(): Promise<chrome.tabs.Tab | undefined> {
  if (harnessUrl) return (await chrome.tabs.query({ url: harnessUrl }))[0];
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}

/** The state of every frame ClipTripwire has access to and runs in, the page itself first. */
async function frameStates(tabId: number): Promise<{ frameId: number; state: PageState }[]> {
  try {
    const frames = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => (globalThis as { __cliptripwire?: { state(): unknown } }).__cliptripwire?.state() ?? null,
    });
    return frames
      .flatMap((f) => (f.result ? [{ frameId: f.frameId, state: f.result as PageState }] : []))
      .sort((a, b) => a.frameId - b.frameId);
  } catch {
    return [];
  }
}

function show(...buttons: HTMLButtonElement[]): void {
  for (const b of [ui.reload, ui.enable, ui.once, ui.disable, ui.trust]) b.hidden = !buttons.includes(b);
}

/** The word beside the site's name. The sentence below it says the same in full. */
function setMode(mode: "on" | "off" | "tab" | "reload" | "trusted" | null): void {
  ui.mode.hidden = mode === null;
  ui.mode.dataset["mode"] = mode ?? "";
  ui.mode.textContent = mode === null ? "" : { on: "On", off: "Off", tab: "This tab", reload: "Reload", trusted: "Trusted" }[mode];
}

function listFindings(list: HTMLUListElement, findings: readonly FindingView[]): void {
  list.replaceChildren();
  for (const f of findings) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = f.title;
    const severity = document.createElement("span");
    severity.className = "sev";
    severity.dataset["severity"] = f.severity;
    severity.textContent = f.severity;
    const code = document.createElement("code");
    code.textContent = f.ruleId;
    item.append(title, severity, code);
    list.append(item);
  }
}

function drawPaused(frames: readonly { frameId: number; state: PageState }[]): void {
  const minor = frames.flatMap((f) => f.state.noticed);
  ui.noticed.hidden = minor.length === 0;
  listFindings(ui.noticedFindings, minor);
  // A paste whose warning cannot be used on the page comes first: this is the only place to choose.
  const frame = frames.find((f) => f.state.paused?.hidden) ?? frames.find((f) => f.state.paused);
  pausedFrame = frame?.frameId ?? 0;
  const p = frame?.state.paused;
  ui.paused.hidden = !p;
  if (!p) return;
  ui.pausedWhy.textContent = p.hidden
    ? `${p.summary} ClipTripwire's warning is hidden, covered or could not be shown on the page, so the choice is here instead.`
    : `${p.summary} The warning is open on the page; you can also choose here.`;
  listFindings(ui.pausedFindings, p.findings);
  ui.chooseSafer.hidden = !p.safer;
  ui.chooseCancel.classList.toggle("primary", !p.safer);
  if (p.safer) ui.chooseSafer.textContent = p.safer;
}

/** Says which exceptions apply on this page, and in frames inside it, each with a button that undoes it. */
function drawExceptions(e: Exceptions, frames: readonly { state: PageState }[]): void {
  const rows: HTMLLIElement[] = [];
  const row = (text: string, undo: string, change: (e: Exceptions) => Exceptions) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = undo;
    button.addEventListener("click", () => void changeExceptions(change).then(render));
    item.append(document.createTextNode(text), document.createElement("br"), button);
    rows.push(item);
  };
  const titles = new Map(frames.flatMap((f) => f.state.ignored.map((r) => [r.ruleId, r.title] as const)));
  const origins = new Set([site?.origin ?? "", ...frames.map((f) => f.state.origin ?? "")].filter(Boolean));
  for (const origin of origins) {
    if (e.trusted.includes(origin)) row(`You trust ${origin}, so pastes there are not checked.`, "Check pastes there again", (x) => withTrust(x, origin, false));
    for (const id of e.ignored[origin] ?? []) row(`Ignored on ${origin}: ${titles.get(id) ?? id}.`, "Check this rule again", (x) => withIgnored(x, origin, id, false));
  }
  ui.exceptionList.replaceChildren(...rows);
  ui.exceptions.hidden = rows.length === 0;
}

async function render(): Promise<void> {
  ui.trustAsk.hidden = true;
  const tab = await findTab();
  const url = tab?.url ? new URL(tab.url) : null;
  if (!tab?.id || !url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    ui.site.textContent = "No web page";
    setMode(null);
    ui.state.textContent = "ClipTripwire can only check pastes on web pages.";
    show();
    return;
  }
  site = { tabId: tab.id, pattern: `${url.protocol}//${url.hostname}/*`, origin: url.origin };
  ui.site.textContent = url.hostname;

  const granted = await chrome.permissions.contains({ origins: [site.pattern] });
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(site.pattern)] })).length > 0;
  const frames = await frameStates(tab.id);
  const state = frames.find((f) => f.frameId === 0)?.state ?? null;
  drawPaused(frames);
  const exceptions = await storedExceptions();
  drawExceptions(exceptions, frames);
  const trusted = exceptions.trusted.includes(site.origin);

  if (granted && registered) {
    if (trusted) {
      setMode("trusted");
      ui.state.textContent = "ClipTripwire is on here, but you trust this site.";
      show(ui.disable);
    } else if (state?.full) {
      setMode("on");
      ui.state.textContent = "Checking pastes on this site.";
      show(ui.disable, ui.trust);
    } else if (!state) {
      setMode("reload");
      ui.state.textContent = "This site is turned on, but pastes on this page are not checked yet. Reload the page to start.";
      show(ui.reload, ui.disable);
    } else {
      setMode("reload");
      ui.state.textContent =
        "Checking new pastes, but this page was open before ClipTripwire started, so its own scripts could see a paste first. Reload the page for full protection.";
      show(ui.reload, ui.disable, ui.trust);
    }
  } else if (state && trusted) {
    setMode("trusted");
    ui.state.textContent = "ClipTripwire is in this tab, but you trust this site.";
    show(ui.enable);
  } else if (state) {
    setMode("tab");
    ui.state.textContent = "Checking pastes in this tab until it reloads. Other pages on this site are not checked.";
    show(ui.enable);
  } else {
    setMode("off");
    ui.state.textContent = "Pastes on this site are not checked.";
    show(ui.enable, ui.once);
  }
}

async function inject(tabId: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
    return true;
  } catch {
    return false;
  }
}

async function enable(): Promise<void> {
  if (!site) return;
  const { tabId, pattern } = site;
  // permissions.request must be the first call in the click handler, while
  // Chrome still counts it as a user gesture.
  const granted = await chrome.permissions.request({ origins: [pattern] });
  if (!granted) {
    ui.state.textContent = "Not turned on: site access was not granted.";
    return;
  }
  if ((await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(pattern)] })).length === 0) {
    await chrome.scripting.registerContentScripts([scriptFor(pattern)]);
  }
  const sites = await storedSites();
  if (!sites.includes(pattern)) await chrome.storage.local.set({ [SITES_KEY]: [...sites, pattern] });
  await inject(tabId);
  await render();
}

async function disable(): Promise<void> {
  if (!site) return;
  const { pattern } = site;
  await chrome.scripting.unregisterContentScripts({ ids: [scriptId(pattern)] }).catch(() => undefined);
  await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
  await chrome.storage.local.set({ [SITES_KEY]: (await storedSites()).filter((p) => p !== pattern) });
  await changeExceptions((e) => withoutSite(e, pattern));
  await render();
  ui.state.textContent = "Stopped. Pages already open keep checking until they reload.";
}

async function once(): Promise<void> {
  if (!site) return;
  const ok = await inject(site.tabId);
  if (ok) await render();
  else ui.state.textContent = "Could not start in this tab.";
}

async function reload(): Promise<void> {
  if (!site) return;
  await chrome.tabs.reload(site.tabId);
  if (harnessUrl) setTimeout(() => void render(), 800);
  else window.close();
}

async function choose(choice: Choice): Promise<void> {
  if (!site) return;
  const tabId = site.tabId;
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [pausedFrame] },
    func: (c: Choice) => (globalThis as { __cliptripwire?: { choose(c: Choice): boolean } }).__cliptripwire?.choose(c) ?? false,
    args: [choice],
  });
  await chrome.action.setBadgeText({ tabId, text: "" });
  if (harnessUrl) await render();
  else window.close(); // the page gets focus back, and the content script finishes the paste
}

ui.enable.addEventListener("click", () => void enable());
ui.disable.addEventListener("click", () => void disable());
ui.trust.addEventListener("click", () => {
  if (!site || !siteOrigin(site.origin)) return;
  ui.trustQuestion.textContent = `Trust ${site.origin}? ClipTripwire will stop checking pastes on this exact address until you undo it here or in Settings.`;
  ui.trustAsk.hidden = false;
  ui.trust.hidden = true;
  ui.trustNo.focus();
});
ui.trustNo.addEventListener("click", () => void render().then(() => ui.trust.focus()));
ui.trustYes.addEventListener("click", () => {
  if (!site) return;
  const { origin } = site;
  void changeExceptions((e) => withTrust(e, origin, true)).then(render).then(() => ui.exceptionList.querySelector("button")?.focus());
});
ui.once.addEventListener("click", () => void once());
ui.reload.addEventListener("click", () => void reload());
ui.chooseCancel.addEventListener("click", () => void choose("cancel"));
ui.chooseAnyway.addEventListener("click", () => void choose("anyway"));
ui.chooseSafer.addEventListener("click", () => void choose("safer"));
ui.options.addEventListener("click", () => void chrome.runtime.openOptionsPage());
void render();
