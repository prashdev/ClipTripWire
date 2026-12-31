<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img src="docs/assets/logo.svg" alt="ClipTripwire" width="380">
  </picture>
</p>

# ClipTripwire

**A local tripwire for your clipboard.**

Check it before you paste it.

Website: <https://prashdev.github.io/ClipTripWire/>

> **Status: pre-alpha.** The secrets, dangerous-command and hidden-text detectors exist in [`packages/core`](packages/core), tested against synthetic fixtures only. The [web playground](https://prashdev.github.io/ClipTripWire/play/) runs all 34 rules in your browser tab. A Chrome extension that checks what you paste into sites you turn it on for is in [`apps/extension`](apps/extension), version 0.1.0 beta 5. It is not in the Chrome Web Store yet: download [the beta](https://github.com/prashdev/ClipTripWire/releases/tag/v0.1.0-beta.5) and load it unpacked, as [its README](apps/extension/README.md) explains. The Windows tray app is planned: see the [roadmap](docs/roadmap.md).

---

## The problem

Copy and paste is the most trusted path between two apps, and nothing checks what goes down it. That makes several everyday mistakes and attacks easy:

- An API key, session token or private key copied out of a terminal ends up pasted into a chat, a ticket or a public issue.
- A web page tells you to "verify you are human" by pressing Win+R and pasting a command it has already put on your clipboard.
- A copied cryptocurrency address is quietly swapped for a different one between copy and paste.
- A snippet from a forum or a pull request carries invisible characters: zero-width spaces, or bidirectional overrides that make code read differently from how it runs.
- A link that looks like your bank's domain is a lookalike built from characters in another script.

Clipboard managers make some of this worse: they keep a searchable history, so a password copied once sits in plain view for weeks.

## What ClipTripwire does

ClipTripwire sits between copy and paste and checks the content **on your device**. When something looks risky it tells you what it found and why, and you decide what happens next. It does not block silently and it does not phone home.

Live checks run in the [web playground](https://prashdev.github.io/ClipTripWire/play/) today: 34 rules in three packs. The rest are planned.

| Check | Status | Example of what it catches |
| --- | --- | --- |
| Secrets | Live, 19 rules | Cloud provider keys, personal access tokens, private key blocks, connection strings with passwords |
| Pasted commands | Live, 10 rules | Shell or PowerShell one-liners that download and run code, encoded commands, commands that disable security tools, deletes aimed at the whole system |
| Hidden characters | Live, 5 rules | Text in invisible Unicode tag characters, zero-width characters, bidirectional controls that reorder a line, phrases aimed at AI assistants |
| Personal data | Planned | Patterns such as card numbers (with a Luhn check) and national identifiers, where they can be detected reliably |
| Lookalike links | Planned | Punycode and mixed-script domains, links whose visible text and target disagree, homoglyphs in identifiers |
| Address swaps | Planned | A wallet address or IBAN that changed between the moment you copied it and the moment you paste it |

### The Chrome extension

[<img src="docs/store/images/3-hidden-text.png" alt="A ClipTripwire warning for hidden text, showing what you saw, what would be pasted and what the safer version keeps" width="640">](apps/extension/README.md)

On the sites you turn it on for, the [extension](apps/extension/README.md) pauses a risky paste before the page receives it:

- **It explains the finding:** what was found, why it matters, a short excerpt with secrets masked, and what the safer version would change.
- **It compares hidden text** with what you saw. If the two cannot be compared reliably, it says so.
- **You choose:** paste the safer version, cancel, or paste anyway.
- **You set how often it interrupts:** Strict, Balanced or Quiet mode, ignoring one rule on one site, or trusting a site. Each can be undone.

It does not check for personal data, lookalike links or swapped addresses. A link whose text names another site is shown with its real address, but only inside a hidden-text warning.

Every check says which rule fired and shows the part of the clip that triggered it, so you can judge it yourself. Secrets are masked to the rule's name and their length. "No rule matched" is not the same as safe.

## Principles

These are rules, not aspirations. A change that breaks one will not be merged.

1. **Clipboard content never leaves the device.** No check sends clip content anywhere: not to an API, not to a model, not to a "reputation" service.
2. **No account.** You will never need to sign up to use any part of ClipTripwire.
3. **No content telemetry.** We do not collect clip content, fragments of it, hashes of it or anything derived from it.
4. **No server storing clips.** There is no backend that holds clipboard data, now or later.
5. **Sensitive clips stay out of history by default.** If a clip trips a sensitive-content check, it is not written to any history ClipTripwire keeps unless you choose to keep it.
6. **Test data is synthetic.** Every secret, address and personal detail in this repository is made up. See [AGENTS.md](AGENTS.md#test-fixtures).

Full details are in [PRIVACY.md](PRIVACY.md).

## What it will not do

- It will not protect you from malware already running with your user's permissions. Anything that can run as you can read your clipboard too.
- It will not guarantee that a clip is safe. A clean result means no rule matched, nothing more.
- It will not replace a password manager, a secrets scanner in CI, or your own judgement.

## Roadmap

In short: validate the idea, ship **ClipTripwire Lite** (a web playground and a Chrome extension), then a **Windows tray app**, then **send-to-device**, then the **Secure Agent Clipboard** and the **Copy-to-Action Router**. Each stage has exit criteria before the next one starts. The full plan is in [docs/roadmap.md](docs/roadmap.md).

## Contributing

The most useful contributions right now are:

- **Detection ideas**, with a synthetic example and a note on likely false positives.
- **Real-world reports** of clipboard-based attacks, described in your own words with any secrets removed.
- **Challenges** to anything in these documents that looks wrong or over-promised.

Open an issue to discuss. Please never paste a real secret, real personal data or a live malicious command into an issue, even a revoked or defanged one; describe it or build a synthetic equivalent instead.

Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Licence

Apache License 2.0. See [LICENSE](LICENSE).
