# Chrome Web Store listing

The text to paste into the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole), field by field. Submitted with beta 7 on 2027-01-01. The item is at https://chromewebstore.google.com/detail/iloflgelfkjibpeoljnnhdhknlbilkgk. Store descriptions are plain text, so no Markdown inside the blocks.

If the extension changes what it reads, stores or sends, change this file, the [privacy page](../../ClipTripWire/privacy/index.html) and [PRIVACY.md](../../PRIVACY.md) together. The store can remove an extension whose listing, privacy fields and behaviour disagree.

## Store listing

**Name** (from the manifest): `ClipTripwire`

**Summary** (from the manifest's `description`, 132 characters at most):

```
Warns before you paste a secret, a risky command or hidden text into a site you choose. Checks run on your device.
```

**Category:** Privacy & Security. **Language:** English (United Kingdom).

**Description:**

```
ClipTripwire checks what you paste, on your device, and pauses the paste when it finds something risky.

It is easy to paste an API key into an AI chat, or copy a command that does more than it says. ClipTripwire steps in before the website receives the text, tells you what it found and why it matters, and lets you decide.

WHAT IT CHECKS FOR
• Secrets: private keys, passwords in web addresses, and keys and tokens from services such as AWS, GitHub, Stripe and OpenAI.
• Risky commands: downloads that run straight away, hidden or encoded PowerShell, turning off security tools, and wiping a disk or home folder.
• Hidden text: invisible characters, characters that change the order you read text in, and risky words a web page hid in what you copied.

WHAT HAPPENS WHEN IT FINDS SOMETHING
The paste stops and a warning opens. It shows the risky part, with secrets masked, and what the safer version would change. For hidden text, it compares what you saw with what would be pasted. You can:
• paste a safer version, for example with the secret removed;
• cancel;
• paste it anyway.
Low findings do not interrupt you. They put a small dot on the toolbar button, and the popup says why. Everything else pastes as normal. Want more warnings, or fewer? Choose Strict, Balanced or Quiet in settings.

YOU CHOOSE THE SITES
ClipTripwire does nothing until you turn it on for a site. Open the site, click the ClipTripwire button and choose "Check pastes on this site". Chrome asks you to allow that one site. If the page was already open, reload it.

Had a false alarm? Ignore that rule on that site, or trust the site. Both can be undone at any time.

PRIVATE BY DESIGN
• What you paste never leaves your device through ClipTripwire. It makes no network requests.
• It never stores what you paste.
• No account, no analytics and no adverts.
• The code is open source: https://github.com/prashdev/ClipTripWire

WHAT IT CANNOT DO
• It works from a fixed set of rules. No warning means no rule matched, not that a paste is safe. It can also warn about something harmless.
• It does not look for card numbers, addresses or other personal details.
• It cannot see drag and drop, sites you have not turned on, or editors that read the clipboard themselves.
```

**Images:** in [images/](images/), made by `node apps/extension/harness/store-shots.ts` from the real extension. Every clip and site in them is made up.

| Order | File | Shows |
| --- | --- | --- |
| Screenshot 1 | `1-secret.png` | A paused paste holding a secret |
| Screenshot 2 | `2-command.png` | A paused paste holding a risky command |
| Screenshot 3 | `3-hidden-text.png` | A paused paste with text the page had hidden |
| Screenshot 4 | `4-popup.png` | The popup, turned on for one site |
| Screenshot 5 | `5-settings.png` | Settings |
| Small promo tile | `promo-440x280.png` | Name and tagline |

**Store icon:** `apps/extension/icons/icon-128.png`.

**Homepage URL:** `https://cliptripwire.pages.dev/`

**Support URL:** `https://github.com/prashdev/ClipTripWire/issues`

**Mature content:** no.

## Privacy practices

**Single purpose:**

```
ClipTripwire checks text at the moment you paste it into a site you have chosen, and warns you before the site receives it if the text contains a secret, a risky command or hidden text.
```

**Why it needs `storage`:**

```
Saves the user's settings on the device: the sites where they turned checking on, which rule packs are on or off, how serious a finding must be to pause a paste, and any exceptions they made (a site they trust, or a rule they ignore on one site). Pasted text and results are never stored. chrome.storage.sync is not used.
```

**Why it needs `activeTab`:**

```
When the user opens the popup, shows the name of the current site so they can turn checking on for it, and lets them check pastes in the current tab only, until it reloads, without granting lasting access to the site.
```

**Why it needs `scripting`:**

```
Registers the bundled content script that checks pastes, only on sites the user has turned on, and starts it in the current tab when the user asks. The popup also uses it to show whether a paste is paused and to pass on the user's choice. All scripts are in the package. Site access is optional and none is granted at install: when the user clicks "Check pastes on this site", the extension asks Chrome for that one site only.
```

**Why it needs host permissions** (the form for beta 7 showed no box for this, so the `scripting` answer covers it in short):

```
Host access is optional and nothing is granted at install. When the user clicks "Check pastes on this site", the extension asks Chrome for that one site. It needs the access to see a paste before the page does and to show the warning there. The optional pattern covers all http and https sites only because users can choose any site; the extension never asks for all of them at once.
```

**Remote code:** No, I am not using remote code.

**Data usage.** Google's [FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) says data must be disclosed even when it is handled only on the device, so the draft answer is to tick these two:

| Tick | Because |
| --- | --- |
| Authentication information | Pasted text can hold passwords and keys, and finding them is the point of the extension |
| Website content | It reads the text the user pastes into a page |

Leave the rest unticked. "Web history" does not apply: it keeps only the list of sites the user turned on, not the pages they visit. "Personally identifiable information" is a judgement call: a paste can hold it, but the extension does not look for it. Read the wording on the form before deciding, because the account holder certifies these answers.

All three certifications are true of the extension: data is not sold or passed to third parties, is not used for anything but the single purpose, and is not used for credit or lending.

**Privacy policy URL:** `https://cliptripwire.pages.dev/privacy/`. The page must be live before submitting.

## Distribution

- **Payments:** free, with no in-app purchases.
- **Visibility:** public.
- **Regions:** all.

## Notes for the reviewer

```
To test: open any https page with a text box, click the ClipTripwire toolbar button, choose "Check pastes on this site", allow the site, and reload the page. Copy AKIAIOSFODNN7EXAMPLE (the example key from AWS's documentation, not a real one) and paste it into the text box. A warning opens and nothing is pasted until you choose. No account is needed.
```

## Before submitting

- [ ] Release the version to be uploaded, and upload that release's zip.
- [ ] Check the privacy page is live at the address above.
- [ ] Create the developer account, pay the fee, verify the contact email and turn on 2-step verification. Only the account holder can do this, and the account's email cannot be changed later.
- [ ] Fill in the trader declaration, which depends on the account holder's own situation.
