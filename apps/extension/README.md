# ClipTripwire for Chrome (beta)

Version 0.1.0. ClipTripwire checks what you paste into the sites you turn it on for, on your device, and pauses a paste when it spots a secret, a risky command or hidden text. It is not in the Chrome Web Store yet, so you build it and load it yourself.

## Install

You need [Node.js 24](https://nodejs.org/) or later and a copy of this repository.

1. In the repository folder, run:

   ```
   corepack pnpm install
   corepack pnpm build:extension
   ```

   This writes the extension to `dist/extension`.

2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist/extension` folder.
4. Pin ClipTripwire to the toolbar if you like. On a site where you want pastes checked, click it and choose **Check pastes on this site**. Chrome asks for access to that one site.

To update, pull the latest code, build again, and click the reload icon on the extension's card in `chrome://extensions`.

## What it asks for

- `storage`, `activeTab` and `scripting`.
- Access to a site only when you turn it on for that site.
- Not `clipboardRead`: it reads only what you paste, at the moment you paste it.

Nothing you paste leaves your device, and the settings it keeps (your sites and rule packs) stay in the browser's local storage. See [PRIVACY.md](../../PRIVACY.md).

## Known limits

- **Pages already open:** after you turn a site on, reload pages that were already open. Until then, the page's own scripts could see a paste first; the extension says so and offers **Reload page**.
- **What it can't see:** drag and drop, pages on sites you have not turned on, and editors that read the clipboard themselves instead of receiving a paste.

How it was built and tested: [docs/extension-mvp.md](../../docs/extension-mvp.md).
