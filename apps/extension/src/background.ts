// The background service worker. Its only job: Chrome clears registered
// content scripts when the extension is updated, while the site access the
// user granted is kept. So on install, update and browser start it registers
// the content script again for every site the user turned on that still has
// access. It never sees clip content.

import { restoreRegistrations } from "./sites.ts";

chrome.runtime.onInstalled.addListener(() => void restoreRegistrations());
chrome.runtime.onStartup.addListener(() => void restoreRegistrations());
