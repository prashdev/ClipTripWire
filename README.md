<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img src="docs/assets/logo.svg" alt="ClipTripwire" width="340">
  </picture>
</p>

<h1 align="center">Check it before you paste it.</h1>

<p align="center">
  ClipTripwire is a Chrome extension that pauses a paste when it spots secrets, risky commands or hidden text. Free and open source.
</p>

<p align="center">
  <a href="https://cliptripwire.pages.dev/"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="https://cliptripwire.pages.dev/play/"><b>Try it in your browser</b></a> &nbsp;·&nbsp;
  <a href="apps/extension/README.md"><b>Install guide</b></a> &nbsp;·&nbsp;
  <a href="PRIVACY.md"><b>Privacy</b></a>
</p>

<!-- The demo video. GitHub shows a player for this link when it is alone on its line. -->

https://github.com/user-attachments/assets/0f2f02b7-cd5b-4168-af21-15f3e81b6d90

## What it catches

| | For example |
| --- | --- |
| **Secrets** | An API key or password in the log you are about to share |
| **Risky commands** | A "quick fix" that downloads a stranger's script and runs it |
| **Hidden text** | Instructions for your AI assistant, tucked into a harmless sentence |

## How it works

1. **Paste** as usual, on any site you have turned it on for.
2. **It checks** the text on your device, before the page gets it. Clean pastes go straight through.
3. **You decide.** Paste a safer version, cancel, or paste anyway.

<p align="center">
  <img src="docs/store/images/3-hidden-text.png" width="720" alt="A ClipTripwire warning over a chat page. It shows what you saw, what would be pasted with a hidden instruction highlighted, and three buttons: Paste safer version, Cancel and Paste anyway.">
</p>

## Private by design

- **Nothing you paste leaves your device** through ClipTripwire.
- **No account,** no tracking and no adverts.
- **Nothing you paste is stored.**
- **Every line is open** for you to read.

[PRIVACY.md](PRIVACY.md) says exactly what it reads and what it keeps.

## Good to know

- **It is a beta,** for Chrome. Install it from the Chrome Web Store: the [install guide](apps/extension/README.md) has the link and shows how to turn it on.
- **A clean result is not a promise.** It means no rule matched, not that a paste is safe.
- **It does not look for** card numbers or other personal details, lookalike links or swapped wallet addresses.

## Help out

- **Like it?** A star helps other people find it.
- **Something wrong?** [Open an issue](https://github.com/prashdev/ClipTripWire/issues). Please use made-up examples, never a real secret.
- **Found a security problem?** Report it privately, as [SECURITY.md](SECURITY.md) explains.

More detail: [how it is built](docs/architecture.md) · [what it defends against](docs/threat-model.md) · [roadmap](docs/roadmap.md)

## Licence

[Apache 2.0](LICENSE)
