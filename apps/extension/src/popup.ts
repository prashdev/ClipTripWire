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
  options: $<HTMLButtonElement>("options"),
};

interface Site {
  tabId: number;
  /** Host permission pattern, e.g. https://example.com/* (all ports, one scheme). */
  pattern: string;
}

let site: Site | null = null;
/** The frame holding the paused paste the popup shows; 0 is the page itself. */
let pausedFrame = 0;
/** When the test harness opens this page in a tab, it names the page it stands for. */
const harnessUrl = new URLSearchParams(location.search).get("tabUrl");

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
  for (const b of [ui.reload, ui.enable, ui.once, ui.disable]) b.hidden = !buttons.includes(b);
}

/** The word beside the site's name. The sentence below it says the same in full. */
function setMode(mode: "on" | "off" | "tab" | "reload" | null): void {
  ui.mode.hidden = mode === null;
  ui.mode.dataset["mode"] = mode ?? "";
  ui.mode.textContent = mode === null ? "" : { on: "On", off: "Off", tab: "This tab", reload: "Reload" }[mode];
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

async function render(): Promise<void> {
  const tab = await findTab();
  const url = tab?.url ? new URL(tab.url) : null;
  if (!tab?.id || !url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    ui.site.textContent = "No web page";
    setMode(null);
    ui.state.textContent = "ClipTripwire can only check pastes on web pages.";
    show();
    return;
  }
  site = { tabId: tab.id, pattern: `${url.protocol}//${url.hostname}/*` };
  ui.site.textContent = url.hostname;

  const granted = await chrome.permissions.contains({ origins: [site.pattern] });
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(site.pattern)] })).length > 0;
  const frames = await frameStates(tab.id);
  const state = frames.find((f) => f.frameId === 0)?.state ?? null;
  drawPaused(frames);

  if (granted && registered) {
    if (state?.full) {
      setMode("on");
      ui.state.textContent = "Checking pastes on this site.";
      show(ui.disable);
    } else if (!state) {
      setMode("reload");
      ui.state.textContent = "This site is turned on, but pastes on this page are not checked yet. Reload the page to start.";
      show(ui.reload, ui.disable);
    } else {
      setMode("reload");
      ui.state.textContent =
        "Checking new pastes, but this page was open before ClipTripwire started, so its own scripts could see a paste first. Reload the page for full protection.";
      show(ui.reload, ui.disable);
    }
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
ui.once.addEventListener("click", () => void once());
ui.reload.addEventListener("click", () => void reload());
ui.chooseCancel.addEventListener("click", () => void choose("cancel"));
ui.chooseAnyway.addEventListener("click", () => void choose("anyway"));
ui.chooseSafer.addEventListener("click", () => void choose("safer"));
ui.options.addEventListener("click", () => void chrome.runtime.openOptionsPage());
void render();
