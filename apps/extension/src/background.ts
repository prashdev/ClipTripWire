// The background service worker. Two jobs, neither of which sees clip content:
//
// 1. Chrome clears registered content scripts when the extension is updated,
//    while the site access the user granted is kept. On install, update and
//    browser start, register the content script again for every site the
//    user turned on that still has access.
// 2. Set or clear the toolbar badge for a tab when its content script says a
//    paste is paused behind a warning the page hid or covered. The message is one of three
//    fixed words; anything else is ignored.

import { restoreRegistrations } from "./sites.ts";

chrome.runtime.onInstalled.addListener(() => void restoreRegistrations());
chrome.runtime.onStartup.addListener(() => void restoreRegistrations());

chrome.runtime.onMessage.addListener((message, sender) => {
  const tabId = sender.tab?.id;
  if (tabId === undefined || typeof message !== "object" || message === null) return;
  const kind = (message as { kind?: unknown }).kind;
  if (kind === "paused-hidden") {
    void chrome.action.setBadgeBackgroundColor({ tabId, color: "#c61624" });
    void chrome.action.setBadgeText({ tabId, text: "!" });
    void chrome.action.setTitle({ tabId, title: "ClipTripwire: a paste is paused on this page. Open to choose." });
  } else if (kind === "noticed") {
    void chrome.action.setBadgeBackgroundColor({ tabId, color: "#525252" });
    void chrome.action.setBadgeText({ tabId, text: "·" });
    void chrome.action.setTitle({ tabId, title: "ClipTripwire: your last paste went through, with something minor to note." });
  } else if (kind === "cleared") {
    void chrome.action.setBadgeText({ tabId, text: "" });
    void chrome.action.setTitle({ tabId, title: "ClipTripwire" });
  }
});
