# Hidden text in copied HTML: the check

Built on `feature/html-hidden-text` from the [measurements](html-hidden-text-spike.md) and decision D18. Released in 0.1.0 beta 2; beta 1 does not have it.

## What it does

When a paste carries `text/html`, the extension looks for text its inline styles hide and scans only that text with the enabled rule packs.

| Hidden text | Severity | In the extension |
| --- | --- | --- |
| Trips a high or medium rule, or wording aimed at an AI assistant | High | Paste paused, choice required |
| Eight words or more, trips nothing | Low | Paste goes through; a grey dot on the toolbar button, explained in the popup |
| Shorter, or the same sentence is also visible | None | Nothing |

- **Counted as hidden:** `display:none`, the `hidden` attribute, `visibility:hidden`, near-zero opacity or font size, far off-screen positions, clipping to nothing, and text in the colour of its stated background.
- **Reported only if the content trips a rule:** HTML comments, and white text with no stated background.
- **Never reported:** `href`, alt text, `aria-label`, differences between plain text and HTML, Windows' `StartFragment` markers and Office's conditional comments.
- **Plain text fields** receive `text/plain` only, so HTML-only text is ignored there.
- **Paste safer version** inserts plain text without the hidden part, never HTML. **Paste anyway** offers the original.
- **HTML with no plain text beside it** used to pass unchecked. Its visible text is now scanned too.
- **Same rule for every check:** low findings from any pack now let the paste through with a grey dot, and info findings show nothing (architecture section 5.2). Beta 1 paused for all of them.
- **Setting:** part of the Hidden text pack, so turning that pack off turns this off.
- **Rule ID:** `hidden-text.concealed-html`. It is not one of the 34 pack rules, because it reads HTML rather than text; the playground receives plain text and does not run it.

## Results

- **Synthetic fixtures:** 35, all as expected: 17 to report, 16 to leave alone, 2 known false positives. These were written alongside the check, so they are not a measure of accuracy.
- **Google Chrome 159, headless, with the extension:** 138 checks passed, 0 failed, including 16 new ones for this check, severity and the hand-check page.
- **By hand in ordinary Chrome on Windows (2026-12-29):** 7 of 7 samples on the hand-check page as expected, run by the maintainer.
- **Public pages, copied whole (2026-12-28):** 14 pages, among them Wikipedia, MDN, GitHub, BBC News, GOV.UK and W3C. **None was reported, high or low.** Eight contained hidden text, the longest piece 7 words. The cut-off is 8, so the margin is thin. Only counts were kept. It is a small sample of well-built sites, not a false-positive rate.
- **Speed:** 14 to 40 ms for 64 KB of text (1 MB of HTML); 24 to 63 ms on the heaviest real pages, which can exceed the 50 ms target. 1 MB of hostile markup took at most 170 ms.

## Check by hand in Chrome, about two minutes

This replaces what is on your clipboard.

1. Run `corepack pnpm build:extension` and load `dist/extension` unpacked in `chrome://extensions`. If it is already loaded from there, click its reload icon.
2. Run `node apps/extension/harness/serve.ts` and open http://127.0.0.1:4176/hidden-html.html.
3. Turn ClipTripwire on for the site and reload the page.
4. For each of the seven samples: press **Copy**, then Ctrl+V. If the paste is paused, choose **Paste safer version**.
5. The line under the box should end at "7 of 7 as expected". Samples 3 and 5 should also show a grey dot on the toolbar button.

## Known false positives

Both stay low, so neither interrupts a paste:

- **Readable white text on a gradient or picture,** where the page also sets a white background. Chrome drops the picture.
- **Long screen-reader text,** such as a table caption.

A high warning can still be wrong when harmless hidden text quotes a risky phrase or command.

## Gaps

- **Harmless-looking instructions:** hidden text that trips no rule is at most a grey dot, whatever it asks for.
- **Other hiding tricks:** text behind another element, `transform: scale(0)`, near-matching colours, `<font color>`, and hiding done by a `<style>` block in page-written HTML.
- **Hostile markup** can confuse the reader, which is a small tokeniser and not a browser's parser.
- **SVG and MathML** text is skipped.
- **HTML over 16 MB** is not checked; the paste is paused and says so.
- **Word, Google Docs, Outlook, Edge, Firefox and Safari** were not tested.
