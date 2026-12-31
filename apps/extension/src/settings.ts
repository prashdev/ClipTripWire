// Settings shared by the content script, the popup and the options page.
// Everything lives in chrome.storage.local (decision D6) and holds no clip
// content:
//
//   sites   string[]                   host patterns the user turned on
//   packs   Record<packId, boolean>    rule packs on (true) or off (false)
//   mode    string                     how serious a finding must be to pause (modes.ts)
//   exceptions                         made only when the user asks for one:
//     trusted  string[]                origins whose pastes are not checked
//     ignored  Record<origin, ruleId[]>  rules not to warn about, per origin

import { readExceptions, type Exceptions } from "./exceptions.ts";

export const PACKS_KEY = "packs";
export const MODE_KEY = "mode";
export const EXCEPTIONS_KEY = "exceptions";

export async function storedExceptions(): Promise<Exceptions> {
  return readExceptions((await chrome.storage.local.get(EXCEPTIONS_KEY))[EXCEPTIONS_KEY]);
}

/** Changes the stored exceptions and returns them as they now are. */
export async function changeExceptions(change: (e: Exceptions) => Exceptions): Promise<Exceptions> {
  const next = change(await storedExceptions());
  await chrome.storage.local.set({ [EXCEPTIONS_KEY]: next });
  return next;
}

/** The pack IDs that are on. A pack missing from the setting is on. */
export function enabledPackIds(setting: unknown, all: readonly string[]): string[] {
  const map = typeof setting === "object" && setting !== null ? (setting as Record<string, unknown>) : {};
  return all.filter((id) => map[id] !== false);
}
