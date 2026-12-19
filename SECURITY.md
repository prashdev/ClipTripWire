# Security policy

ClipTripwire is a safety tool that reads clipboard content, so a flaw in it can do more harm than a flaw in an ordinary app. Reports are welcome and taken seriously.

## Supported versions

Nothing has been released yet. Once releases begin, this section will list which versions receive security fixes.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private vulnerability reporting on this repository (the **Security** tab, then **Report a vulnerability**). If that is unavailable to you, open a public issue that says only that you have a security report and need a private channel, with no details, and a maintainer will follow up.

A useful report includes:

- which component is affected (web playground, Chrome extension, Windows tray app, or something else);
- what an attacker can do and what they need first;
- steps to reproduce, using **synthetic data only**.

Never include a real secret, real personal data or a live malicious payload in a report, even one you believe is revoked. Describe it, or build a harmless equivalent.

## What to expect

This is a small open-source project run by volunteers. We will:

- acknowledge your report as soon as we reasonably can;
- keep you informed while we work on it;
- credit you in the release notes if you would like, or keep you anonymous if you would not.

We would rather hear about a problem early and half-formed than not at all.

## In scope

Anything that breaks a commitment in [PRIVACY.md](PRIVACY.md) or undermines what ClipTripwire is for, including:

- clip content leaving the device, by any route;
- sensitive clips being written to history, logs, crash dumps or Windows clipboard history when they should not be;
- a way to make a check pass on content it should flag, where that bypass is general rather than a single missed pattern;
- a way for a web page to read clipboard content through the extension that it could not read otherwise;
- code execution, privilege escalation or injection in any component;
- weaknesses in send-to-device encryption or pairing, once that exists.

## Out of scope

- **Missed detections of a single pattern.** A secret format we do not recognise yet is a feature request; please open a normal issue with a synthetic example.
- **False positives.** Also a normal issue.
- **Malware running as the same user.** Software with your permissions can read your clipboard directly. ClipTripwire cannot defend against that, and does not claim to.
- **Attacks that need physical access to an unlocked machine.**
- Issues in third-party dependencies that are already public, unless ClipTripwire uses them in a way that makes things worse.

## Threat model, briefly

ClipTripwire aims to help with:

- **user mistakes**, such as pasting a secret into the wrong window;
- **content-borne attacks**, where the danger is in the clip itself: pastejacking, malicious commands disguised as fixes, hidden characters and lookalike links;
- **address swapping**, where content changes between copy and paste.

It does not aim to stop a compromised operating system, a malicious browser extension with broad permissions, or someone who already controls your account. We will say so plainly in the app as well as here.

## Safe harbour

If you act in good faith, test only against your own installations, use synthetic data and give us reasonable time to fix a problem before disclosing it, we will not pursue or support any action against you.
