# Security policy

ClipTripwire is a safety tool that reads clipboard content, so a flaw in it can do more harm than a flaw in an ordinary app. Reports are welcome and taken seriously.

## Supported versions

| Component | Version | Security fixes |
| --- | --- | --- |
| Chrome extension | 0.1.0 beta 7 (`v0.1.0-beta.7`) | Yes, in a new beta release |
| Web playground | The live page | Yes, as soon as they are deployed |

Only the latest extension release receives fixes.

## Hearing about security fixes

ClipTripwire does not check for updates by itself, so it cannot tell you when a fix is out. To hear about fixes:

- **Watch this repository for security advisories and releases only.** On GitHub, choose **Watch**, then **Custom**, then tick **Releases** and **Security alerts**. GitHub sends the notifications; the project never learns who is watching.
- Every security fix is published as a **GitHub Security Advisory** on this repository, saying which versions are affected and what to do.
- **Release notes** list security fixes first.

Each part updates like this:

- **Web playground:** each visit loads the current version.
- **Chrome extension (beta):** Chrome updates the Chrome Web Store version automatically, once Google has reviewed the new version. A copy installed by hand from a GitHub release does not update itself: watch releases as above, then follow the update steps in [apps/extension/README.md](apps/extension/README.md).
- **Windows tray app:** you download the new version yourself. The app's About panel will show its version and build date, and it will remind you when it is more than three months old.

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
