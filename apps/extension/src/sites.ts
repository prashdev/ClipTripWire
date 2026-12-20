// The registration shared by the popup and the background worker: one content
// script per site the user turned on, keyed by host.

export const SITES_KEY = "sites";

export function hostOf(pattern: string): string {
  return pattern.replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "");
}

export function scriptId(pattern: string): string {
  return `site-${hostOf(pattern).replace(/[^a-z0-9.-]/gi, "_")}`;
}

export function scriptFor(pattern: string): chrome.scripting.RegisteredContentScript {
  return {
    id: scriptId(pattern),
    matches: [pattern],
    js: ["content.js"],
    runAt: "document_start",
    allFrames: true,
    matchOriginAsFallback: true,
    world: "ISOLATED",
    persistAcrossSessions: true,
  };
}

/** Site patterns the user turned on, from chrome.storage.local. */
export async function storedSites(): Promise<string[]> {
  const stored = await chrome.storage.local.get(SITES_KEY);
  const list = stored[SITES_KEY];
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}

/** Registers the content script for every stored site that still has access and is not registered. */
export async function restoreRegistrations(): Promise<number> {
  const registered = new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
  let restored = 0;
  for (const pattern of await storedSites()) {
    if (registered.has(scriptId(pattern))) continue;
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) continue;
    await chrome.scripting.registerContentScripts([scriptFor(pattern)]);
    restored++;
  }
  return restored;
}
