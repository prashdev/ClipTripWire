// The registration shared by the popup and the background worker: one content
// script per site the user turned on, keyed by its full pattern. http and https
// are separate sites, with separate access, so each has its own registration.

export const SITES_KEY = "sites";

export function hostOf(pattern: string): string {
  return pattern.replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "");
}

/** The site as the settings page names it. http is spelled out, so the two versions of a site can be told apart. */
export function siteName(pattern: string): string {
  return pattern.startsWith("http://") ? `http://${hostOf(pattern)}` : hostOf(pattern);
}

export function scriptId(pattern: string): string {
  return `site-${pattern}`;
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

/**
 * Registers the content script for every stored site that still has access and
 * is not registered, then removes registrations that match no stored site.
 * Betas 1 to 3 used IDs without the scheme; those are replaced here.
 */
export async function restoreRegistrations(): Promise<number> {
  const registered = new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
  const sites = await storedSites();
  let restored = 0;
  for (const pattern of sites) {
    if (registered.has(scriptId(pattern))) continue;
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) continue;
    await chrome.scripting.registerContentScripts([scriptFor(pattern)]);
    restored++;
  }
  const wanted = new Set(sites.map(scriptId));
  const stale = [...registered].filter((id) => !wanted.has(id));
  if (stale.length > 0) await chrome.scripting.unregisterContentScripts({ ids: stale });
  return restored;
}
