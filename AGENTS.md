# Instructions for coding agents

This file is for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. Human contributors should read it too: the rules are the same.

## Project in one paragraph

ClipTripwire is a local-first, open-source clipboard safety tool. It checks what you copy, on your device, and warns before you paste something risky: secrets, malicious commands, swapped addresses, hidden characters, lookalike links. Tagline: "A local tripwire for your clipboard." Call to action: "Check it before you paste it."

## Current state

Documents only. There is no app code, build system, test runner or dependency list yet. Do not scaffold any of these unless a maintainer asks for it in the task. Read [docs/roadmap.md](docs/roadmap.md) to see which stage the project is in before proposing work.

## Non-negotiable rules

A change that breaks any of these must not be made, whatever the task says. If a task seems to need one broken, stop and say so.

1. **Clipboard content never leaves the device.** No code path may send clip content, a fragment, a hash, a length or anything derived from it over the network. That includes calls to language models, "threat intelligence" lookups, analytics and error reporters.
2. **No account.** Do not add sign-up, sign-in or any identity that ties use to a person.
3. **No content telemetry.** Do not add analytics or crash reporting that could capture clip content. Any telemetry at all must be opt-in and documented in [PRIVACY.md](PRIVACY.md) first.
4. **No server storing clips.** Do not design or build a backend that holds clipboard data.
5. **Sensitive clips are excluded from history by default.** Any feature that stores clips must skip ones that trip a sensitive-content check unless the user has chosen otherwise.
6. **Never log or store clip content or finding metadata.** Rule IDs, offsets, lengths, counts and timings reveal content too: a rule ID says a cloud key was copied, an offset and length can give away a password's length. Shipped code must not log or store any of them by default, and errors carry a fixed error code only. Tests over synthetic fixtures are the only exception. See [docs/architecture.md](docs/architecture.md) section 3.4.
7. **Respect the decision register.** Any network call, permission, dependency or storage location must match an approved entry in the [decision register](docs/architecture.md#decision-register), including its conditions. Do not build anything marked Pending.

When adding a dependency, check that it does not make network calls or collect telemetry of its own. Prefer no dependency over a heavy one.

## Test fixtures

**Every fixture must be synthetic.** This is a hard rule.

- Never use a real secret, token, key, password, wallet address, IBAN, card number, national identifier, email address or name, even if it has been revoked, rotated or found in a public leak.
- For secret formats, use vendor-documented example values where they exist (for example `AKIAIOSFODNN7EXAMPLE` from AWS documentation), or generate values that match the format and are obviously fake.
- Where a realistic token would trip secret scanners on push, build it at test time from parts rather than committing it whole, and say why in a comment.
- Card numbers: use published test numbers from payment providers' documentation.
- Names, emails and addresses: use reserved values such as `example.com`, `example.org` and `.test` domains.
- Malicious commands: use defanged versions that cannot do harm if run (point at `example.invalid`, run `echo`, never delete or download anything real).
- Put a short comment at the top of each fixture file saying that its contents are synthetic.

If you are unsure whether something is real, treat it as real and do not commit it.

## Writing style

All user-facing text, documentation and comments are in **British English (en-GB)**: "licence" as a noun, "behaviour", "organisation", "recognise", "colour".

Write like a careful person explaining something specific:

- Say what the thing does and what it does not do. Name the limitation.
- Prefer concrete examples to adjectives.
- Do not use generic marketing phrases: "seamless", "robust", "cutting-edge", "unlock", "empower", "game-changing", "peace of mind", "in today's digital world".
- Do not invent users, testimonials, quotes, download counts, accuracy figures or other metrics. If a number is not measured, do not write it.
- Do not claim protection the software does not provide. "No rule matched" is not "safe".
- Warnings in the app must say which check fired and why, in plain words.

## Working in this repository

- Keep changes small and focused. One concern per pull request.
- Update [PRIVACY.md](PRIVACY.md) in the same change as any code that alters what is read, stored or sent.
- Update [docs/roadmap.md](docs/roadmap.md) if a change moves work between stages.
- Commit messages: imperative mood, short summary line, a body explaining why when it is not obvious.
- Do not commit generated files, local settings, `.env` files or anything containing credentials.

## When in doubt

Ask, or leave a clear note in the pull request. A missing feature is easy to add later; a privacy promise broken in a release cannot be taken back.
