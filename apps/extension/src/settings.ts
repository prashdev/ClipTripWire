// Settings shared by the content script, the popup and the options page.
// Everything lives in chrome.storage.local (decision D6) and holds no clip
// content:
//
//   sites   string[]                   host patterns the user turned on
//   packs   Record<packId, boolean>    rule packs on (true) or off (false)

export const PACKS_KEY = "packs";

/** The pack IDs that are on. A pack missing from the setting is on. */
export function enabledPackIds(setting: unknown, all: readonly string[]): string[] {
  const map = typeof setting === "object" && setting !== null ? (setting as Record<string, unknown>) : {};
  return all.filter((id) => map[id] !== false);
}
