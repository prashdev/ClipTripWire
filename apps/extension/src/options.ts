// The options page: the sites the user turned on, the sites they trust and the
// rules they ignore, each with Remove, when to pause a paste, and the rule
// packs, each on or off. Stored only in chrome.storage.local.

import { rulePacks } from "../../../packages/core/src/index.ts";
import { withIgnored, withTrust, withoutSite, type Exceptions } from "./exceptions.ts";
import { readMode } from "./modes.ts";
import { EXCEPTIONS_KEY, MODE_KEY, PACKS_KEY, changeExceptions, enabledPackIds, storedExceptions } from "./settings.ts";
import { titleOf } from "./titles.ts";
import { SITES_KEY, scriptId, siteName, storedSites } from "./sites.ts";

const PACK_NAMES: Record<string, { name: string; about: string }> = {
  secrets: { name: "Secrets", about: "API keys, tokens, private keys and passwords" },
  commands: { name: "Commands", about: "Downloads run straight away, hidden or encoded PowerShell, security tools turned off, whole-system deletes" },
  "hidden-text": { name: "Hidden text", about: "Invisible characters, text-direction tricks and wording aimed at AI assistants" },
};

const sitesList = document.getElementById("sites") as HTMLUListElement;
const noSites = document.getElementById("no-sites") as HTMLElement;
const trustedList = document.getElementById("trusted") as HTMLUListElement;
const noTrusted = document.getElementById("no-trusted") as HTMLElement;
const ignoredList = document.getElementById("ignored") as HTMLUListElement;
const noIgnored = document.getElementById("no-ignored") as HTMLElement;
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
  await changeExceptions((e) => withoutSite(e, pattern));
  status.textContent = removed
    ? `Removed ${siteName(pattern)} and its site access. Pages already open keep checking until they reload.`
    : `Removed ${siteName(pattern)}. Pages already open keep checking until they reload.`;
  await drawSites();
}

const modeInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="mode"]')];

async function drawMode(): Promise<void> {
  const mode = readMode((await chrome.storage.local.get(MODE_KEY))[MODE_KEY]);
  for (const input of modeInputs) input.checked = input.value === mode;
}

for (const input of modeInputs) {
  input.addEventListener("change", () => {
    if (!input.checked) return;
    const mode = readMode(input.value);
    void chrome.storage.local.set({ [MODE_KEY]: mode }).then(() => {
      status.textContent = `${mode.charAt(0).toUpperCase()}${mode.slice(1)} mode is on. Open pages pick this up straight away.`;
    });
  });
}

function exceptionRow(name: string, detail: string | null, removes: string, change: (e: Exceptions) => Exceptions, said: string): HTMLLIElement {
  const item = document.createElement("li");
  const text = document.createElement("span");
  text.className = "host";
  text.textContent = name;
  if (detail !== null) {
    const more = document.createElement("span");
    more.className = "detail";
    more.textContent = detail;
    text.append(document.createElement("br"), more);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.setAttribute("aria-label", removes);
  remove.addEventListener("click", () => void changeExceptions(change).then(() => { status.textContent = said; }));
  item.append(text, remove);
  return item;
}

/** Origins are shown whole, with http or https and any port: an exception is for exactly that address. */
async function drawExceptions(): Promise<void> {
  const { trusted, ignored } = await storedExceptions();
  trustedList.replaceChildren(...trusted.map((origin) =>
    exceptionRow(origin, null, `Stop trusting ${origin}`, (e) => withTrust(e, origin, false), `Pastes on ${origin} are checked again.`)));
  noTrusted.hidden = trusted.length > 0;
  const rules = Object.entries(ignored).flatMap(([origin, ids]) => ids.map((id) => ({ origin, id })));
  ignoredList.replaceChildren(...rules.map(({ origin, id }) =>
    exceptionRow(titleOf(id), `on ${origin}`, `Stop ignoring ${titleOf(id)} on ${origin}`, (e) => withIgnored(e, origin, id, false), `${titleOf(id)} is checked again on ${origin}.`)));
  noIgnored.hidden = rules.length > 0;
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
void drawMode();
void drawExceptions();
void drawPacks();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (EXCEPTIONS_KEY in changes) void drawExceptions();
  if (MODE_KEY in changes) void drawMode();
});
