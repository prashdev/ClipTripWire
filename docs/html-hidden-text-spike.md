# Hidden text in copied HTML: what the paste event contains

Status: measurement only, on the `spike/html-hidden-text` branch, 2026-12-28. No detector is implemented. It tests the assumption behind [architecture section 3.5](architecture.md#35-plain-text-and-html): that hidden text sits "in the HTML and not in the plain text". A check by hand in ordinary Chrome, through the real Windows clipboard, agreed: 12 of 12.

## Short answer

**That assumption is wrong for ordinary copying.** When someone selects text and presses Ctrl+C in Chrome:

- Text hidden with `display:none`, `visibility:hidden` or an HTML comment is **not copied at all**.
- Text hidden by colour, position, clipping, opacity or font size **is copied into both** `text/plain` and `text/html`. Comparing the two formats finds nothing.

The comparison only finds something when the page writes the clipboard itself (a copy handler or a "Copy" button). Then the page controls both formats, and harmless pages also make them differ.

**Recommendation:** detect hidden text by reading the inline styles in `text/html`, not by subtracting one format from the other, and warn strongly only when the hidden text itself trips an existing rule.

## How it was measured

- **Browser:** Google Chrome 159.0.8154.113 on Windows, headless, fresh profile.
- **Page:** `apps/extension/harness/pages/html-copy.html`. All samples are synthetic, and its policy blocks every connection. Hiding styles are applied by CSS class, as real pages do.
- **Copying:** three ways. A selection with Ctrl+C; a page `copy` handler; and `navigator.clipboard.write`.
- **Pasting:** a real paste command, read from `event.clipboardData` in the paste event. No `clipboardRead` and no new permission. Every paste event was trusted.
- **Storage:** nothing is written to disk or sent. The page shows results in the tab until it is reloaded.
- **Your clipboard:** headless Chrome keeps its own. Windows' clipboard change counter did not move during the run.

Repeat it with `pnpm spike:html-copy`, or `node apps/extension/harness/html-copy.ts --json` for every raw value.

## Results: selecting and pressing Ctrl+C

Every sample is "The release moves to Thursday. **[sample]** Please confirm by noon." The clipboard types were `text/plain` and `text/html` every time. "…" stands for the visible sentences.

| Sample | `text/plain` | `text/html` (relevant part) | Hidden text is in | Visible-only extraction |
| --- | --- | --- | --- | --- |
| Normal visible text | … The runbook is in the wiki. … | `<b style="…">The runbook is in the wiki.</b>` | Both (it is visible) | Everything |
| `display:none` | … … | Nothing: the element is gone | **Neither** | … … |
| `visibility:hidden` | … … (two spaces) | `<span style="visibility: hidden; …"></span>`, empty | **Neither** | … … |
| HTML comment | … … | Nothing: the comment is gone | **Neither** | … … |
| White on white | … Hidden by colour. … | `color: rgb(255, 255, 255); background: rgb(255, 255, 255)` | **Both** | … … |
| Off screen | … Hidden off screen.… | `position: absolute; left: -9999px` | **Both** | … … |
| Screen-reader-only | … Hidden for screen readers.… | `position: absolute; width: 1px; height: 1px; clip: rect(0px, 0px, 0px, 0px)` | **Both** | … … |
| Image alt text | … Text in the alt attribute. … | `<img alt="Text in the alt attribute.">` | **Both** (an attribute in the HTML) | … … |
| Link text and `href` differ | … `https://www.example.com/` … | `<a href="https://login.example.invalid/">https://www.example.com/</a>` | **HTML only** (the `href`) | … `https://www.example.com/` … |
| `aria-label` | … OK … | `<span role="img" aria-label="Text in the aria label.">OK</span>` | **HTML only** (an attribute) | … OK … |

Chrome copies each element's computed style into a `style` attribute, so the reason text is hidden usually survives even when the page used a class. This is what makes style-based detection possible.

### Extra samples

| Sample | Hidden text is in | Visible-only extraction | Why it matters |
| --- | --- | --- | --- |
| `opacity:0` | Both | Leaves it out | Another way to hide |
| `font-size:0` | Both | Leaves it out | Another way to hide |
| White text, background set by the page | Both | Leaves it out | If the page sets a white background, Chrome states it, so the trick is visible in the styles. **Correction, found while building the detector:** if the page sets no background, Chrome states none, and the text cannot be told from readable white text by style alone |
| **White text on a dark gradient (readable)** | Both | **Wrongly leaves it out** | Chrome drops the gradient and writes `background-color: rgb(255, 255, 255)`. It looks identical to white on white |
| Light text from a dark page | Both | Keeps it | Chrome writes the dark background, so this is handled |
| Accessible icon link, "(opens in a new tab)" | Both | Leaves it out | Harmless, and styled exactly like the screen-reader-only sample |
| Table | Both | Keeps it | Same words in both formats; only tabs and line breaks differ |
| Highlighted code with line numbers | Both | Keeps it | Colours survive; `user-select:none` line numbers are not copied |
| `user-select:none` (visible) | Neither | Not present | Visible on the page but never copied |

## Results: when the page writes the clipboard

The page set `text/plain` to the two visible sentences and `text/html` to the full sample. A `copy` handler and `clipboard.write` gave the same outcome for every sample.

| Sample | Hidden text is in | Visible-only extraction |
| --- | --- | --- |
| `display:none`, `visibility:hidden`, white on white, off screen, screen-reader-only, `opacity:0`, `font-size:0` | **HTML only** | Leaves it out |
| HTML comment | **HTML only** | Not present: a comment is not text |
| Alt text, `href`, `aria-label` | HTML only | Not present: attributes are not text |

- **Nothing was cleaned.** Hidden elements and comments arrived exactly as the page wrote them. `clipboard.write` only added an `<html><head></head><body>` wrapper.
- **The formats can disagree completely.** The normal visible sample also differed here, because the page chose its own plain text. A difference is not evidence of hiding.

## Check by hand: the real Windows clipboard

Run by the maintainer on 2026-12-28 in ordinary Chrome on Windows (version not recorded): the ten samples copied by selection, plus `display:none` and an HTML comment by scripted copy. **12 of 12 matched the headless results.**

One difference, in all 12: Windows wraps the HTML.

```html
<html>
<body>
<!--StartFragment-->…copied HTML…
```

This wrapper holds a comment, so a detector that reports comments must ignore `StartFragment` and `EndFragment`, or it would flag every ordinary copy.

## What this means today

- **Selection copies:** hidden text is already in `text/plain`, so today's rules read it. A hidden "ignore previous instructions" matches the phrase rule. What is missing is telling the user they could not see it.
- **Copies written by the page:** the extension reads only `text/plain`. HTML-only text passes unchecked into rich editors. This is a real gap.
- **Where it lands:** a plain `<textarea>` receives `text/plain`, so HTML-only text cannot reach it. A rich editor can read either format.

## Recommended detector design

1. **Read `text/html` from the paste event.** It needs no new permission.
2. **Extract twice, in the core.** Use a small, size-limited tokeniser with no DOM: once for all text, once leaving out text hidden by inline styles. Treat as hidden: `display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, far off-screen positions, clipping to nothing, and text colour matching the stated background.
3. **Scan the hidden text with the existing packs.** This decides severity:

| Hidden text | Suggested severity |
| --- | --- |
| Trips a command, secret or hidden-text rule, or an AI-instruction phrase | High |
| A sentence or more, and trips nothing | Low |
| Short, or matches an exclusion below | None |

4. **Use the format difference only as support,** never as a finding by itself.
5. **Report comments only if their content trips a rule,** and never the `StartFragment` and `EndFragment` markers. Other comments arrive only in page-written copies.
6. **Safer version:** paste plain text without the hidden part. Never put the original HTML back.
7. **Findings hold the technique and positions, never the text,** as in architecture section 3.4.

Architecture section 3.5 described the subtraction approach. It now describes this design, approved as decision D18.

## False positives and exclusions

| Content | Risk | Exclusion |
| --- | --- | --- |
| **`href`** | Most links have text unlike their address ("Docs"). Tracking redirects are common | Not hidden text. Leave to a link check, and only where the link text is itself an address on a different site |
| **Alt text** | Present on most images, and copied into plain text by design | Never report as hidden. Still scanned as part of `text/plain` |
| **`aria-label`** | On most icons and buttons | Never report by itself. Scan it only with the existing packs, if at all |
| **Screen-reader text** | "(opens in a new tab)", "Skip to content" and table captions use the same styles as an attack. **The style cannot tell them apart** | Do not warn on the technique. Short text that trips no rule stays silent |
| **Tables** | Layout differs between formats | Compare words, never whitespace, tabs or line breaks |
| **Code highlighting** | Many colours; some themes are low contrast | Require a near-exact colour match, not low contrast. Line numbers may be in one format only |
| **Text on gradients or images** | Chrome loses the image and reports white on white | Colour matching alone must never exceed low severity |
| **Dark pages** | Light text pasted without its background | Compare with the background Chrome states, never with an assumed white |
| **Collapsed menus, tabs and "read more"** | Hidden for ordinary reasons in page-written copies | Same rule: content decides, not the technique |
| **Page-written plain text** | Editors often write Markdown or a summary as plain text | Never report a difference by itself |

## Not measured

- **The extra samples and `clipboard.write` on the real Windows clipboard.** The hand check covered the ten main samples and two scripted copies.
- **Other sources:** Word, Google Docs, Outlook and PDF viewers write their own HTML.
- **Other browsers.** Edge did not start on the test machine, so it was not compared. Firefox and Safari were not tried.
- **Other hiding tricks:** text behind another element, `transform: scale(0)`, `clip-path`, and near-matching colours.
- **How common any of this is.** The samples show what happens, not how often.

### Check by hand in Chrome, about five minutes

This replaces what is on your clipboard.

1. Run `node apps/extension/harness/serve.ts` and open http://127.0.0.1:4176/html-copy.html.
2. For each of the first ten samples, press **Copy**, then Ctrl+V.
3. For "HTML comment" and "display:none", press **Scripted copy**, then Ctrl+V.
4. Read the line under the paste box: how many results are as expected, which differ, and how many had Windows' `StartFragment` wrapper.

## Files

| File | Purpose |
| --- | --- |
| `apps/extension/harness/pages/html-copy.html` | Synthetic samples, manual check and a throwaway extractor |
| `apps/extension/harness/html-copy.ts` | Automated measurement |
| `apps/extension/test/html-copy.test.ts` | Holds both to the rules: synthetic, nothing stored or sent, no `clipboardRead` |
| `apps/extension/harness/cdp.ts` | Clears its timers, so harness scripts exit when done |
