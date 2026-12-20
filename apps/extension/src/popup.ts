// The toolbar popup: turns paste checking on or off for the current site.
//
// "Check pastes on this site" asks Chrome for access to that one host
// (optional_host_permissions, granted at runtime), registers the content
// script for it at document_start so it runs on every later load, and injects
// it into the open tab so protection starts without a reload.
//
// "Check this tab only" uses activeTab alone: no host permission, no
// registration. It lasts until the tab navigates or reloads.
//
// The only thing stored is the list of sites turned on, in
// chrome.storage.local (decision D6). The background worker uses it to
// register the content script again after an update.

import { SITES_KEY, scriptFor, scriptId, storedSites } from "./sites.ts";

const status = document.getElementById("status") as HTMLElement;
const siteLabel = document.getElementById("site") as HTMLElement;
const enableButton = document.getElementById("enable") as HTMLButtonElement;
const disableButton = document.getElementById("disable") as HTMLButtonElement;
const onceButton = document.getElementById("once") as HTMLButtonElement;

interface Site {
  tabId: number;
  /** Host permission pattern, e.g. https://example.com/* (all ports, one scheme). */
  pattern: string;
  host: string;
}

let site: Site | null = null;

async function findTab(): Promise<chrome.tabs.Tab | undefined> {
  // The spike's test harness opens this page in a tab and names the page it
  // stands for; the real popup always acts on the active tab.
  const wanted = new URLSearchParams(location.search).get("tabUrl");
  if (wanted) return (await chrome.tabs.query({ url: wanted }))[0];
  return (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
}

async function render(): Promise<void> {
  const tab = await findTab();
  const url = tab?.url ? new URL(tab.url) : null;
  if (!tab?.id || !url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    siteLabel.textContent = "none";
    status.textContent = "ClipTripwire can only check pastes on web pages.";
    return;
  }
  site = { tabId: tab.id, pattern: `${url.protocol}//${url.hostname}/*`, host: url.hostname };
  siteLabel.textContent = url.hostname;
  const granted = await chrome.permissions.contains({ origins: [site.pattern] });
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(site.pattern)] })).length > 0;
  const on = granted && registered;
  enableButton.hidden = on;
  disableButton.hidden = !on;
  onceButton.hidden = on;
  status.textContent = on ? "Checking pastes on this site." : "Pastes on this site are not checked.";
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
    status.textContent = "Not turned on: site access was not granted.";
    return;
  }
  if ((await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(pattern)] })).length === 0) {
    await chrome.scripting.registerContentScripts([scriptFor(pattern)]);
  }
  const sites = await storedSites();
  if (!sites.includes(pattern)) await chrome.storage.local.set({ [SITES_KEY]: [...sites, pattern] });
  const now = await inject(tabId);
  await render();
  status.textContent = now
    ? "Checking pastes on this site, starting now. Other open tabs on this site start after a reload."
    : "Checking pastes on this site after the page reloads.";
}

async function disable(): Promise<void> {
  if (!site) return;
  const { pattern } = site;
  await chrome.scripting.unregisterContentScripts({ ids: [scriptId(pattern)] }).catch(() => undefined);
  await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
  await chrome.storage.local.set({ [SITES_KEY]: (await storedSites()).filter((p) => p !== pattern) });
  await render();
  status.textContent = "Stopped. Pages already open keep checking until they reload.";
}

async function once(): Promise<void> {
  if (!site) return;
  const ok = await inject(site.tabId);
  status.textContent = ok
    ? "Checking pastes in this tab until it reloads or navigates."
    : "Could not start in this tab.";
}

enableButton.addEventListener("click", () => void enable());
disableButton.addEventListener("click", () => void disable());
onceButton.addEventListener("click", () => void once());
void render();
