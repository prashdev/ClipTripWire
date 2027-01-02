# Privacy

ClipTripwire reads one of the most sensitive streams on your computer: everything you copy. This document says exactly what happens to it. It applies to every part of the project, including ones that are only planned.

If the software ever behaves differently from what is written here, that is a bug. Please report it through [SECURITY.md](SECURITY.md).

## The short version

- Clipboard content is checked on your device and never leaves it.
- There is no account, no sign-in and no ClipTripwire server holding your data.
- We collect no telemetry about clip content.
- Clips that trip a sensitive-content check are not kept in history unless you say so.

## What ClipTripwire reads

To check a clip, ClipTripwire has to read it. Depending on the component, that happens:

- **Web playground:** only when you paste or type text into the page yourself.
- **Chrome extension:** when you paste into a web page on a site you turned it on for. It reads the plain text of that paste and, if there is one, its formatted (HTML) version, to find text the page you copied from kept out of sight. Both are held in memory for the check, and while a paste is paused. Browsers do not let an extension watch the system clipboard in the background, and the extension will not try to work around that.
- **Windows tray app:** when the clipboard changes, using the standard Windows clipboard notification. It respects the formats other apps use to say "do not monitor this", such as `ExcludeClipboardContentFromMonitorProcessing`, which password managers set.

## Where it is processed

All checks run locally, in the browser tab, the extension or the desktop process. No check calls a remote API, a language model or a lookup service with clip content, a fragment of it, or a hash of it.

Where a check needs reference data (for example a list of confusable characters), that data ships with the app or is downloaded as a whole file. It is never queried with your content.

## What is stored

**By default, nothing about clip content is written to disk.**

If you turn on clip history in a later version:

- History is stored only on your device.
- Any clip that trips a sensitive-content check (secrets, private keys, personal data patterns) is **excluded from history by default**. You can choose to keep a specific clip, and you can change the default, but you have to do it deliberately.
- You can clear history at any time, and clearing it deletes it rather than hiding it.

When ClipTripwire itself places content on the clipboard (for example a cleaned-up version of a clip), it marks sensitive content so that Windows clipboard history and cloud clipboard do not keep it, using `CanIncludeInClipboardHistory` and `CanUploadToCloudClipboard`.

Settings, such as which checks are on, are stored locally. They contain no clip content.

The Chrome extension stores these settings in the browser's local storage for the extension (`chrome.storage.local`, never the synced storage): the sites where you turned paste checking on, which rule packs you turned off, when to pause a paste (Strict, Balanced or Quiet), and any exceptions you make. An exception is a site you chose to trust, or a rule you chose to ignore on one site, stored as the site's address (such as `https://example.com`) and the rule's name. It is stored only when you ask for it, never because you pasted something anyway. An ignored rule does suggest that something like it was once pasted there, so you can remove it in settings, and turning a site off removes its exceptions. The extension stores nothing about what you paste. While a paste is paused it keeps the text in memory in that tab only, until you choose. The warning on the page says what was found and shows a short excerpt of it, with secrets masked to their type and length and links broken. The excerpt is made for that warning and goes when it closes. The toolbar badge and the popup show which checks fired, never the text.

The web playground stores nothing: no settings, no cookies, no browser storage. The text you paste stays in the page until you press Clear or leave it. The playground writes to your clipboard only when you press **Copy redacted**, **Copy defanged** or **Copy cleaned**, and then only that version of the text. All three have secrets redacted first, so none of them puts a secret it found back on your clipboard. A web page cannot set the Windows flags above, so Windows clipboard history may keep that copy if you have history turned on.

## What is sent over the network

| Component | Network use |
| --- | --- |
| Web playground | Loading the page itself. After that the page cannot make requests at all: its Content Security Policy blocks every outgoing connection. |
| Chrome extension | None. Chrome itself installs and updates the Chrome Web Store version, under Google's own privacy policy, and no such request carries clip content. A copy installed by hand from a GitHub release does not check for updates. |
| Windows tray app | Optional update checks, which send the app version only. |
| Send-to-device (planned) | Encrypted content sent between your own devices. See below. |

The web playground is a static page. Whoever hosts it will see ordinary web server logs (IP address, user agent, time of request), as with any website. Those logs never contain clip content, because the page never sends it.

## Telemetry

There is no telemetry today.

If we ever add crash reporting or usage counts, they will be:

- off unless you turn them on;
- free of clip content, fragments, hashes, lengths or anything else derived from what you copied;
- documented here, field by field, before the release that adds them.

## Send-to-device (planned)

Sending a clip to another of your devices is the only feature that moves clip content off a device, and it does so only when you ask it to. It will be designed so that:

- content is end-to-end encrypted between your devices, with keys that exist only on those devices;
- direct or local-network transfer is preferred;
- if a relay is ever needed to get past a network, it sees only ciphertext and does not store it beyond the moment of transfer;
- pairing devices does not require an account.

None of this is built. The design will be published for review before any code ships.

## Children

ClipTripwire does not collect personal data from anyone, so it collects none from children.

## Changes to this document

Changes are made in the open, through commits to this repository. Any change that weakens a commitment above will be called out in the release notes, not slipped in.

## Contact

Open an issue on this repository for questions. For anything that looks like a privacy or security failure, use the private route in [SECURITY.md](SECURITY.md).
