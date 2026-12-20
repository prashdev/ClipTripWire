# Extension permission spike

Status: throwaway prototype, run on 2026-12-20 on the `spike/extension-paste` branch. Not the extension MVP and not for release. It answers the prototype check in [architecture section 7.3](architecture.md#73-prototype-check-before-stage-1-is-built).

## The question

Can ClipTripwire intercept a paste before it lands in a web page, using only `storage`, `activeTab`, `scripting` and per-site access the user grants at runtime? No `clipboardRead`, no broad host permissions granted at install, no telemetry, no network calls.

## Verdict: partial pass

**The permission model works.** On a site the user has turned on, a content script registered at `document_start` ran before every paste listener the page had. It read the pasted text from the paste event without `clipboardRead`, ran the detector core synchronously, and stopped risky pastes before anything was inserted, in every field type tested. Clean pastes went through untouched. No permission beyond `storage`, `activeTab`, `scripting` and one runtime-granted site was needed.

**It is a partial pass, not a pass,** for three reasons:

1. Right after a site is turned on, until the page reloads, an earlier page listener could read the pasted text.
2. Clips of 256 KB took twice the time budget.
3. A page script can hide the warning.

None of these lets a risky paste land in a field. The first does let the page's own script see the text.

**It was run in Microsoft Edge only.** Chrome is not installed on the test machine. Chrome-specific behaviour, the site-access prompt and real editors still need the manual check below.

## Exact manifest permissions

```json
{
  "manifest_version": 3,
  "permissions": ["storage", "activeTab", "scripting"],
  "optional_host_permissions": ["https://*/*", "http://*/*"],
  "background": { "service_worker": "background.js" },
  "action": { "default_title": "ClipTripwire", "default_popup": "popup.html" }
}
```

- Nothing is granted at install. `optional_host_permissions` lists every site only so that the user can be asked for one. "Check pastes on this site" calls `chrome.permissions.request` for that one host (for example `https://example.com/*`: one scheme, all ports).
- Not used: `host_permissions`, manifest `content_scripts`, `web_accessible_resources`, `clipboardRead`, `clipboardWrite`, `tabs`, `storage.sync`.
- The content script is registered at runtime with `chrome.scripting.registerContentScripts` for that host:
  - `runAt: "document_start"`
  - `world: "ISOLATED"`
  - `allFrames: true`
  - `matchOriginAsFallback: true`, for `about:blank` and `srcdoc` frames
- The only stored data is the list of sites turned on, in `chrome.storage.local`.
- The background service worker adds no permission. It was not in section 7.2's design; it is needed because an update clears registered content scripts (P9 below).
- The build fails if the manifest differs from this, or if shipped code uses network APIs, messaging, `navigator.clipboard`, `storage.sync`, page storage, `eval` or `console`.
- The **test build only** adds `"host_permissions": ["http://granted.test/*"]`, because a headless browser cannot click the site-access prompt.

## How it was tested

- **Browser:** Microsoft Edge 159.0.4402.72 (Chromium), headless, fresh profile each run, driven over the DevTools protocol through a pipe (`--remote-debugging-pipe`), with no open port.
- **Pages:** local pages served from 127.0.0.1 at `http://granted.test` (turned on) and `http://other.test` (never granted). Every other hostname was mapped to "not found", so the test browser could not reach the internet.
- **Pastes:** real clipboard commands (`copy`, `paste`, `pasteAndMatchStyle`) sent as key events, so pages receive trusted paste events. Choices were made with real mouse clicks on the warning's buttons.
- **Clips:** all synthetic. AWS's documentation key pair (102 characters), `curl -fsSL https://get.example.invalid/install.sh | sudo bash`, ordinary prose, and filler text for timing.
- **Site access:** the popup's own "Check pastes on this site" button was clicked. Because the test build already had access, `permissions.request` returned at once without showing the prompt.

Run it again with `pnpm spike:extension`. Set `SPIKE_BROWSER` to use another Chromium-based browser.

Totals: **116 browser checks: 105 passed, 9 failed, 2 not tested.** 13 unit tests passed, including one confirming that the bundled engine finds exactly what `packages/core` finds on every fixture.

## Results per field type

Each field was tested in the open tab right after turning the site on ("no reload"), and again after a reload.

| Field | Clean paste | Secret paste | Command paste | Paste anyway / safer version | Page listener saw a paused paste |
| --- | --- | --- | --- | --- | --- |
| `<input>` | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked, by `execCommand("insertText")`, with an `input` event | No reload: **yes**. After reload: no |
| `<textarea>` | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked, by `execCommand("insertText")`, with an `input` event | No reload: **yes**. After reload: no |
| `contenteditable` | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked, by `execCommand("insertText")`, with an `input` event | No reload: **yes**. After reload: no |
| AI-chat-style editor (handles paste itself) | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked: the editor's own paste handler took a synthetic paste event carrying the chosen text | No reload: **yes**. After reload: no |
| Input in an open shadow root | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked, by `execCommand("insertText")` | No reload: **yes**. After reload: no |
| Code-editor-style hidden textarea | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked, by `execCommand("insertText")` | No reload: **yes**. After reload: no |
| Framework-style controlled input | Untouched | Paused, nothing inserted | Paused, nothing inserted | Worked; the page's state updated from the `input` event | No reload: **yes**. After reload: no |

- **Untouched** means the extension did not call `preventDefault`, the browser inserted the text, and the page's own listener received the original trusted paste event.
- **Paste safer version** inserted the text with both keys replaced by `[redacted: …]`.
- Cancel left the field empty and returned focus to it. Escape cancelled.

The AI-chat-style editor is a stand-in, not a real product's composer. Real editors were not tested (see the manual check below).

## The 9 failed checks

Seven of the nine are one issue, repeated for each field type.

| # | Check | Severity | Did risky text land in the page before the warning? | Reason for the severity |
| --- | --- | --- | --- | --- |
| 1–7 | P1, no reload: a page listener ran before ours, for each of the 7 field types | **Major** | **Not in the field, but the page's script could read it.** The page's capture-phase `paste` listener on `window`, added by an inline `<head>` script before the extension was turned on, ran first and could read all 102 characters of the secret. Nothing was inserted. | Only the open tab, only until it reloads, and only pages that listen for paste before the extension starts. After a reload no page listener saw a paused paste. It still means the extension cannot promise "the page never saw it" in that window, so the UI must not claim protection until reload. |
| 8 | P10: checking a 256 KB clip took 101 to 114 ms, over the 50 ms budget (1 KB: about 1 ms; 64 KB: 13 to 23 ms) | **Minor** | **No.** When the budget ran out the paste was paused, the check finished, and the clean text was re-inserted. | Fails safe. The cost is that a large clean paste is re-inserted as plain text and loses formatting, and the pause is noticeable. Large clips are uncommon in a paste. |
| 9 | Tampering: a page script setting the warning element's `style` to `display:none` hides the warning | **Minor** | **No.** The paste stayed paused and nothing was inserted. | Only a hostile page can do it, and it gains nothing: it cannot make a risky paste go through, only make the user think pasting is broken. Style sheets, overlays, scripted clicks and patched browser functions did not defeat the warning. |

No failure is a blocker: in no case did a risky paste end up inserted in a field without the user choosing it.

## The 2 checks that could not be tested

| Check | Why |
| --- | --- |
| P9, survival of a browser restart | An extension loaded through the DevTools protocol (`Extensions.loadUnpacked`) is kept only for that browser session, so after a restart it was not loaded at all. This needs the extension loaded from the browser's extensions page. The other half of P9, an update, was tested and passes. |
| Whether the test runs wrote to the computer's own clipboard | Windows refused clipboard access to the test process, so the check could not read it. If headless Edge did write there, the clipboard holds synthetic test text such as AWS's documentation keys. |

## Other gaps in the automated run

- **Google Chrome:** only Edge was run.
- **The site-access prompt:** the test build was granted the test site at install.
- **P8, `activeTab` only ("Check this tab only"):** needs a real click on the toolbar button.
- **P4, right-click Paste:** keyboard paste and paste as plain text passed.
- **Real editors:** CodeMirror, Monaco, ProseMirror, Lexical, Google Docs, and the ChatGPT, Claude and Gemini composers. Editors that read the clipboard themselves with `navigator.clipboard.read()` on Ctrl+V fire no paste event and would not be checked.
- **React itself:** a framework-style stand-in passed.
- **Drag and drop:** out of scope (section 7.1).

## Verify manually in Chrome before Step 9

About fifteen minutes, in current Chrome stable on Windows:

1. Run `pnpm build:extension`, open `chrome://extensions`, turn on Developer mode, and load `dist/extension` unpacked.
2. Run `node apps/extension/harness/serve.ts` and open http://127.0.0.1:4176/fields.html.
3. **Prompt:** click the toolbar button, then **Check pastes on this site**. Chrome must show a site-access prompt naming only `127.0.0.1`. Grant it. The popup must say checking has started.
4. **Fields:** copy `AKIAIOSFODNN7EXAMPLE` from any text editor. Paste into the input, textarea, contenteditable and chat editor with **Ctrl+V** and with **right-click Paste**. Each must show the warning and insert nothing until you choose.
5. **Choices:** check that Cancel, Paste anyway and Paste safer version behave as in the table above.
6. **Reload (P1):** reload, paste again, and check the warning appears.
7. **Restart (P9):** quit Chrome completely, start it again, open the page and paste. The warning must appear without turning the site on again.
8. **Update (P9):** click the reload icon on the extension's card in `chrome://extensions`, reload the page and paste. The warning must appear.
9. **`activeTab` only (P8):** on a second site never granted, choose **Check this tab only** and paste (warning expected). Reload and paste again (no warning expected).
10. **Real editors:** paste into at least one code editor and one rich-text or AI-chat composer you use. Note for each whether the warning appears, and whether the chosen text is inserted correctly.
11. **Not granted:** on a site never turned on, paste. It must go through, with no prompt and no warning.

Record the results in this file before Step 9 starts.

## Recommendation: fix first, then proceed to Step 9; keep the permission model

The core question is answered yes. There is no reason to change the permission model: no `clipboardRead`, no install-time host access, and no new permission was needed. But Step 9 should not start until:

1. **The manual Chrome check above passes,** especially the site-access prompt, restart, right-click Paste and at least two real editors.
2. **The no-reload gap is handled in the UI** (failures 1–7). After turning a site on, the popup should say that pages already open are fully protected only after a reload, and offer to reload.
3. **The fixes found here are kept:**
   - the background service worker that registers content scripts again after updates, added to architecture section 7.2;
   - inline `!important` styles on the warning;
   - recovery when a page removes the warning.
4. **The large-clip budget is decided** (failure 8): speed up the slowest rules on large clips, or check the first 64 KB in the handler and pause only for the rest.
5. **A fallback for a hidden warning is designed** (failure 9): if the dialog is not visible after it is shown, keep the paste paused and offer the choice in the extension's own popup, with a badge on the toolbar button.

## What was built

| File | What it does |
| --- | --- |
| `apps/extension/manifest.json` | Manifest V3, permissions above |
| `apps/extension/src/popup.ts`, `popup.html` | Toolbar popup: "Check pastes on this site", "Stop checking pastes on this site", "Check this tab only, until it reloads" |
| `apps/extension/src/content.ts` | Capture-phase `paste` listener on `window`; runs `scan()` in the handler; pauses or lets through |
| `apps/extension/src/warning.ts` | The warning: a modal `<dialog>` in a closed shadow root under a randomly named element. Shows how many checks fired and their titles, severities and rule IDs; no clip text |
| `apps/extension/src/insert.ts` | Puts the chosen text where the paste was going |
| `apps/extension/src/sites.ts`, `background.ts` | Per-site registration, and the service worker that restores it after an update |
| `tools/build/extension.ts`, `tools/build/classic-bundle.ts` | Build and checks. Content scripts cannot load ES modules, so the core is joined into one classic script by a small bundler for this repository's own code; no new dependency |
| `apps/extension/test/extension.test.ts` | Unit tests |
| `apps/extension/harness/` | Browser test harness, test pages and a page server for the manual check |

No settings page, allowlist, icons or store assets.

## Differences from section 7.3

- Section 7.3 named the write-up `docs/prototypes/extension-paste.md`; it is here, as the task asked, and section 7.3 now links to it.
- The prototype was built on the `spike/extension-paste` branch. It was not merged on its own; its code became the base of the [Step 9 MVP](extension-mvp.md) and reached `main` with it. The spike branch is kept as a record.
- A background service worker was added (see P9).
