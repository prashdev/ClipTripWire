# Roadmap

This is the order of work, not a schedule. There are no dates, because a date we cannot keep is worse than none. Each stage has exit criteria; the next stage starts when they are met, or when we decide openly that they cannot be and change the plan.

Every stage is bound by the rules in [PRIVACY.md](../PRIVACY.md) and [AGENTS.md](../AGENTS.md). Nothing below overrides them.

| Stage | What | Status |
| --- | --- | --- |
| 0 | Validate | In progress |
| 1 | ClipTripwire Lite: web playground and Chrome extension | Started early (playground) |
| 2 | Windows tray app | Not started |
| 3 | Send-to-device | Not started |
| 4 | Secure Agent Clipboard | Idea |
| 5 | Copy-to-Action Router | Idea |

---

## Stage 0: Validate

**Goal:** find out whether the checks we have in mind catch real problems without crying wolf, before writing an app around them.

**Work:**

- Write down each proposed check: what it catches, a synthetic example, and the obvious false positives.
- Collect publicly documented clipboard attacks (fake "verify you are human" prompts, address-swapping clippers, Trojan Source style hidden characters) and describe each in our own words.
- Build a synthetic test corpus: risky clips and ordinary ones, such as code, prose, URLs, spreadsheets and log output.
- Prototype the detection rules as a plain library with no user interface, and run them against the corpus.
- Talk to people who would use this (developers, support staff, people who handle crypto) and write down what they say, without quoting anyone who has not agreed to it.

**Progress:**

- Secrets checks prototyped in `packages/core` with no user interface: 19 rules covering provider API keys and tokens, private keys, JWTs, passwords in URLs and config, and long random values assigned to secret-sounding names. Tested against synthetic fixtures only; the corpus does not exist yet, so no false-positive rate has been measured. See `eval/reports/secrets.md` for what the fixtures do and do not cover.
- Dangerous-command checks prototyped in the same library: 10 rules for downloads piped into a shell or PowerShell, hidden-window and encoded PowerShell, commands disguised with a reassuring comment (the fake "verify you are human" shape), turning off Defender, the firewall or the execution policy, and deletes or disk formats aimed at the whole system or home folder. Each finding offers a defang remedy. Tested against synthetic fixtures only; see `eval/reports/commands.md`, which lists the false-positive risks and gaps.
- Hidden-text checks prototyped in the same library: 5 rules for text written in invisible tag characters, runs of zero-width characters, single invisible characters, text-direction controls that reorder a line (Trojan Source, reversed file names), and stock phrases aimed at AI assistants (info only). Findings offer a clean remedy, or remove-lines for the phrases. Tested against synthetic fixtures only; see `eval/reports/hidden-text.md`. HTML-only hidden text is not checked, because no surface passes the HTML version of a copy yet.

**Exit criteria:**

- A short list of checks that fire on the risky part of the corpus and stay quiet on the ordinary part, with the false-positive rate measured and written down.
- A decision, recorded in this file, on which checks go into Lite and which wait.

**Open questions:**

- How noisy can a warning be before people switch it off?
- Is warning on paste enough, or does copy-time checking matter for some cases?

## Stage 1: ClipTripwire Lite

**Goal:** put the detection library in front of people with no install friction, so we learn from use rather than guesswork.

### Web playground

A single static page. Paste text into it and see what each check finds, with the matching part highlighted and an explanation.

- Runs entirely in the browser. No request carries clip content.
- Works offline once loaded.
- Explains each finding in plain words, and says plainly when nothing matched that this is not a guarantee.
- Doubles as a demonstration of the privacy model: anyone can open the browser's network tools and see that nothing is sent.

**Progress:** a first version is built in `apps/web/playground`, and the Pages workflow publishes it at `/ClipTripWire/play/`. It was started before Stage 0's exit criteria were met, by the maintainer's decision, so the secrets rules can be tried in a browser while the corpus is written. It has the secrets, command and hidden-text rules; link and personal-data checks follow with their packs. It offers redacted, defanged and cleaned copies, each with secrets redacted. "Works offline once loaded" is not done: there is no service worker, and adding one needs its own decision because it is a form of storage.

### Chrome extension

Checks content when you paste into a web page, before the page receives it.

- Manifest V3, with the narrowest permissions that work. Every permission is explained in the listing and in the README.
- Browsers do not let an extension watch the system clipboard in the background. The extension checks on paste and on request, and says so.
- Warns inline with the option to paste anyway, cancel, or paste a cleaned version (for example with hidden characters stripped).
- Per-site off switch.

**Progress:** a [permission spike](extension-spike.md) showed the D5 permission model can stop a paste before the page receives it. An MVP built on it ([Step 9](extension-mvp.md)) is in `apps/extension`. It has popup states, a fallback when a page hides the warning, a fixed rule for large clips, an options page and keyboard and screen-reader support. Automated tests ran in headless Edge, and a manual check in Chrome passed on 2026-12-20, including Monaco and ChatGPT. Seven betas are published as [GitHub pre-releases](https://github.com/prashdev/ClipTripWire/releases) that can be installed by hand. The second, `v0.1.0-beta.2`, adds the check for text hidden in copied HTML and pauses only for medium and high findings. The third, `v0.1.0-beta.3`, gives the extension the website's look. The fourth, `v0.1.0-beta.4`, fixes five bugs, two of which could let a secret through ([list](extension-mvp.md#fixed-after-beta-3)). The fifth, `v0.1.0-beta.5`, explains each finding, compares hidden text with what you saw, and adds warning modes and trust controls. The sixth, `v0.1.0-beta.6`, fixes six bugs, two of which could let something risky through ([list](extension-mvp.md#fixed-after-beta-5)). The seventh, `v0.1.0-beta.7`, gives the extension the website's new look and fixes long pastes that froze the page. The seventh is also in the [Chrome Web Store](https://chromewebstore.google.com/detail/iloflgelfkjibpeoljnnhdhknlbilkgk).

**Exit criteria:**

- Both published, with source in this repository and reproducible builds.
- An issue template for false positives and missed detections, and a record of what came in.
- No open issue that breaks a privacy rule.

## Stage 2: Windows tray app

**Goal:** check every clip on the system, not just in the browser.

- Listens for clipboard changes using the standard Windows notification, not by polling.
- Respects formats other apps set to opt out of monitoring, such as `ExcludeClipboardContentFromMonitorProcessing`.
- Optional local history, with sensitive clips excluded by default.
- When it places sensitive content on the clipboard, marks it with `CanIncludeInClipboardHistory` and `CanUploadToCloudClipboard` so Windows does not keep or sync it.
- Detects address swaps: if a clip that looked like a wallet address or IBAN is replaced by a different one of the same kind within a short window, without a matching user action, it warns.
- Quiet by default. A notification only when a check fires.
- Signed installer, and no administrator rights needed to run.

**Exit criteria:**

- Runs for a week on a contributor's everyday machine without crashes or a noticeable effect on copy and paste.
- Memory and CPU use measured and published.

**Open questions:**

- Which runtime gives a small, auditable binary? To be decided with a written comparison.
- How to warn before paste on the desktop, where there is no paste event to intercept in other apps.

## Stage 3: Send-to-device

**Goal:** move a clip between your own devices without handing it to anyone else.

- End-to-end encrypted, with keys that exist only on your devices.
- Pairing without an account, for example by scanning a code shown on the other device.
- Direct or local-network transfer first.
- If a relay is needed to cross networks, it sees only ciphertext and keeps nothing after delivery. This is the one place ClipTripwire might run infrastructure, and it must never become "a server storing clips".
- Clips are checked before sending; a sensitive clip asks for confirmation.

**Exit criteria:**

- Design document, including the threat model and the cryptography, published for review before any code is merged.
- Independent review of the protocol, or a clear statement in the README that it has not had one.

## Stage 4: Secure Agent Clipboard

**Goal:** a safer way to move text between people and AI agents.

People paste logs, configuration and stack traces into AI tools, and agents increasingly read from and write to the clipboard themselves. Both directions can carry secrets out, or carry instructions in.

Ideas to test:

- A clipboard channel for agents that redacts secrets before content reaches the agent, and shows the user what was removed.
- Flagging clips that look like they contain instructions aimed at an agent (prompt injection hidden in copied text).
- Checking what an agent puts on the clipboard before the user pastes it into a terminal.
- Exposing checks to local agents through a local-only interface, so an agent can ask "is this safe to paste?" without content leaving the machine.

**Before starting:** write up the threat model and talk to people who use coding agents daily. This stage may change shape or be dropped.

## Stage 5: Copy-to-Action Router

**Goal:** once ClipTripwire understands what a clip is, offer useful next steps, not just warnings.

Examples of what it might recognise and offer:

- an error message: search your own local notes or project for it;
- a parcel tracking number: open the carrier's page, but only when you click;
- a hex colour: show a swatch;
- a file path: open the folder.

Constraints:

- Recognition is local, under the same rules as every other check.
- Nothing is opened, sent or looked up until you choose the action.
- Actions are plain and inspectable; no action sends clip content to a third party without showing you exactly what will be sent and where.

**Before starting:** decide whether this belongs in ClipTripwire at all, or would dilute a safety tool. That decision will be recorded here.

---

## How this file changes

Changes go through pull requests like any other. When a stage finishes, its status changes and a short note on what was learnt is added to that stage's section.
