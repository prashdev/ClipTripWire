// The options page: the sites the user turned on, with Remove, and the rule
// packs, each on or off. Stored only in chrome.storage.local.

import { rulePacks } from "../../../packages/core/src/index.ts";
import { PACKS_KEY, enabledPackIds } from "./settings.ts";
import { SITES_KEY, scriptId, siteName, storedSites } from "./sites.ts";

const PACK_NAMES: Record<string, { name: string; about: string }> = {
  secrets: { name: "Secrets", about: "API keys, tokens, private keys and passwords" },
  commands: { name: "Commands", about: "Downloads run straight away, hidden or encoded PowerShell, security tools turned off, whole-system deletes" },
  "hidden-text": { name: "Hidden text", about: "Invisible characters, text-direction tricks and wording aimed at AI assistants" },
};

const sitesList = document.getElementById("sites") as HTMLUListElement;
const noSites = document.getElementById("no-sites") as HTMLElement;
const packsList = document.getElementById("packs") as HTMLUListElement;
const status = document.getElementById("status") as HTMLElement;

async function drawSites(): Promise<void> {
  const sites = await storedSites();
  sitesList.replaceChildren();
  noSites.hidden = sites.length > 0;
  for (const pattern of sites) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.className = "host";
    name.textContent = siteName(pattern);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${siteName(pattern)}`);
    remove.addEventListener("click", () => void removeSite(pattern));
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) {
      const off = document.createElement("span");
      off.className = "no-access";
      off.textContent = "Not checked: access was removed in Chrome";
      name.append(document.createElement("br"), off);
    }
    item.append(name, remove);
    sitesList.append(item);
  }
}

async function removeSite(pattern: string): Promise<void> {
  await chrome.scripting.unregisterContentScripts({ ids: [scriptId(pattern)] }).catch(() => undefined);
  const removed = await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
  await chrome.storage.local.set({ [SITES_KEY]: (await storedSites()).filter((p) => p !== pattern) });
  status.textContent = removed
    ? `Removed ${siteName(pattern)} and its site access. Pages already open keep checking until they reload.`
    : `Removed ${siteName(pattern)}. Pages already open keep checking until they reload.`;
  await drawSites();
}

async function drawPacks(): Promise<void> {
  const stored = (await chrome.storage.local.get(PACKS_KEY))[PACKS_KEY];
  const on = new Set(enabledPackIds(stored, rulePacks.map((p) => p.id)));
  packsList.replaceChildren();
  for (const pack of rulePacks) {
    const info = PACK_NAMES[pack.id] ?? { name: pack.id, about: "" };
    const item = document.createElement("li");
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.id = `pack-${pack.id}`;
    box.checked = on.has(pack.id);
    box.addEventListener("change", () => void setPack(pack.id, box.checked));
    const text = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = info.name;
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = `${pack.ruleIds.length} rules`;
    const about = document.createElement("span");
    about.className = "muted";
    about.textContent = info.about;
    text.append(strong, " ", count, " ", about);
    label.append(box, text);
    item.append(label);
    packsList.append(item);
  }
}

async function setPack(id: string, value: boolean): Promise<void> {
  const stored = (await chrome.storage.local.get(PACKS_KEY))[PACKS_KEY];
  const map = typeof stored === "object" && stored !== null ? { ...(stored as Record<string, boolean>) } : {};
  map[id] = value;
  await chrome.storage.local.set({ [PACKS_KEY]: map });
  status.textContent = `${PACK_NAMES[id]?.name ?? id} ${value ? "on" : "off"}. Open pages pick this up straight away.`;
}

void drawSites();
void drawPacks();
