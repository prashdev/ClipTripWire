# ClipTripwire for Chrome (beta)

ClipTripwire checks what you paste into the sites you turn it on for, on your device, and pauses a paste when it spots a secret, a risky command or hidden text. The warning says what was found, why it matters and what a safer version would change, with secrets masked. You choose: paste the safer version, cancel, or paste anyway. A low finding does not pause the paste: a grey dot appears on the toolbar button, and the popup says why. You can change that in settings.

This is a beta, free from the [Chrome Web Store](https://chromewebstore.google.com/detail/iloflgelfkjibpeoljnnhdhknlbilkgk). It is built for Google Chrome, where it was checked by hand; it should also work in other Chromium browsers such as Microsoft Edge.

## Install

1. Open [ClipTripwire in the Chrome Web Store](https://chromewebstore.google.com/detail/iloflgelfkjibpeoljnnhdhknlbilkgk) and click **Add to Chrome**.
2. Optional: pin ClipTripwire from the puzzle-piece menu so its button stays in the toolbar.

Nothing is checked yet. On a site where you want pastes checked, click the ClipTripwire button and choose **Check pastes on this site**. Chrome asks for access to that one site. If the page was already open, choose **Reload page** when asked.

Did you install an earlier beta by hand? Chrome treats the store version as a separate extension, so your sites and settings do not carry over. Install the store version, turn on your sites again, then remove the hand-installed copy so that pastes are not checked twice.

### Install by hand instead

You can still install from a GitHub release, for example to check the file first. This copy does not update itself.

1. From the [latest release](https://github.com/prashdev/ClipTripWire/releases), download `cliptripwire-extension-0.1.0-beta.7.zip` and `cliptripwire-extension-0.1.0-beta.7.zip.sha256`.
2. Check the download is intact (optional, recommended). In the folder you downloaded to:
   - **Windows (PowerShell):** `Get-FileHash .\cliptripwire-extension-0.1.0-beta.7.zip -Algorithm SHA256`, then compare the hash with the one in the `.sha256` file and in the release notes. Case does not matter.
   - **macOS:** `shasum -a 256 -c cliptripwire-extension-0.1.0-beta.7.zip.sha256`
   - **Linux:** `sha256sum -c cliptripwire-extension-0.1.0-beta.7.zip.sha256`

   If they do not match, delete the zip and do not install it.
3. Unzip it into a folder you will keep, for example `Documents\ClipTripwire`. Chrome runs the extension from this folder, so do not delete or move it later.
4. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
5. Click **Load unpacked** and choose the folder that holds `manifest.json`.

Then pin it and turn it on for your sites, as above.

## When it pauses

Choose a mode in **Settings**:

| Mode | High | Medium | Low |
| --- | --- | --- | --- |
| Strict | Pauses | Pauses | Pauses |
| Balanced (default) | Pauses | Pauses | Grey dot |
| Quiet | Pauses | Grey dot | Grey dot |

With a grey dot, the text has already been pasted. In every mode, a paste that could not be fully checked is paused, trusted sites are not checked, and ignored rules stay ignored.

## False alarms and trusted sites

From a warning you can choose:

- **Ignore this rule on this site:** that one rule stops warning there. Every other rule still runs.
- **Trust this site:** pastes there are not checked at all. ClipTripwire asks you to confirm first. You can also do this from the popup.

Both are for one exact address. `http` and `https`, other ports and other subdomains are separate. Neither pastes anything: the paused paste still waits for your choice. **Undo** appears straight away, the popup shows what applies on the current page, and **Settings** lists everything with **Remove**. Turning ClipTripwire off for a site forgets its exceptions. Choosing **Paste anyway** never creates one.

## Update

Chrome updates the store version for you. If you installed it by hand, do this when a new release comes out:

1. Download and check the new zip as above.
2. Delete the old files from your ClipTripwire folder, then unzip the new ones into the **same folder**.
3. In `chrome://extensions`, click the reload icon on the ClipTripwire card.
4. Reload pages where you use it.

Chrome shows beta 7 of 0.1.0 as version `0.1.0.7`, because it allows only digits and dots.

Keeping the same folder keeps your sites and settings. Chrome identifies a hand-installed extension by its folder, so loading it from a different folder installs it again as a new extension, without your sites and settings.

## Uninstall

1. In `chrome://extensions`, click **Remove** on the ClipTripwire card.
2. If you installed it by hand, delete the ClipTripwire folder.

Removing it also removes everything it stored (your list of sites and rule-pack settings) and the site access you gave it. It never stored anything you pasted.

## What it asks for

- `storage`, `activeTab` and `scripting`.
- Access to a site only when you turn ClipTripwire on for that site, one site at a time.
- Not `clipboardRead`: it sees only what you paste, at the moment you paste it.

Nothing you paste leaves your device, it makes no network requests, and its settings stay in the browser's local storage. See [PRIVACY.md](../../PRIVACY.md).

## Known limits

- **Pages already open:** after you turn a site on, reload pages that were already open. Until then, the page's own scripts could see a paste first; ClipTripwire says so and offers **Reload page**.
- **Undo:** it may not remove a paste of more than 32 KB that ClipTripwire put into a plain text box.
- **Pages that rewrite themselves** with `document.write` are checked, but a script written that way could see a paste first.
- **What it can't see:** drag and drop, sites you have not turned on, and editors that read the clipboard themselves instead of receiving a paste.
- **Large clips:** a clean clip over 64 KB is checked in full and then put back by ClipTripwire; in a page without its own paste handling it arrives as plain text, without formatting.

- **Personal data and links:** it does not look for card numbers, addresses or other personal details, and does not warn about a misleading link on its own.
- **Excerpts:** secrets are masked, but one in a form no rule or pattern recognises could show in an excerpt of a command or hidden text.
- **Hidden text in formatted copies:** found in styles written on the text itself and in comments. "What you saw" goes by those styles, so words hidden another way can be listed as seen.
- **Paste anyway:** an editor that does not handle pastes itself gets the text without its formatting. Copies from Word, Google Docs and Outlook have not been tested.

## Report a problem

Please never paste a real secret, real personal data or a live malicious command into an issue. Make up an example that shows the same thing.

- [Something is broken](https://github.com/prashdev/ClipTripWire/issues/new?template=bug.md)
- [A check fired on something harmless](https://github.com/prashdev/ClipTripWire/issues/new?template=false-positive.md)
- [Something risky was not flagged](https://github.com/prashdev/ClipTripWire/issues/new?template=missed-detection.md)
- Security vulnerabilities: follow [SECURITY.md](../../SECURITY.md) instead of opening an issue.

## Build it yourself

With [Node.js 24](https://nodejs.org/) and this repository:

```
corepack pnpm install
corepack pnpm package:extension
```

This writes the same zip and checksum to `dist/release`. The build is reproducible: the same commit gives byte-for-byte the same zip, so your checksum should match the release's. Use Node.js 24, because compression comes from Node's built-in zlib. `corepack pnpm build:extension` writes the unzipped extension to `dist/extension` instead.

How it was built and tested: [docs/extension-mvp.md](../../docs/extension-mvp.md).
