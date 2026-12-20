# Hidden-text pack evaluation (pack 0.1.0)

> These figures come from synthetic fixtures written by the same people who wrote the rules.
> They check the rules against their targets. They are **not** a measure of real-world accuracy
> and must not be quoted as one (decision D12).

Fixtures: 24 (16 positive, 6 near-miss negative, 2 known false positive).

## Overall

| Measure | Value |
| --- | --- |
| True positives | 17 |
| False positives, known and accepted | 2 |
| False positives, unexpected | 0 |
| Missed | 0 |
| Precision, counting known false positives | 89.5% |
| Precision, unexpected false positives only | 100.0% |
| Recall | 100.0% |
| Scan time per fixture, median / 99th percentile | 0 ms / 2 ms |

## Per rule

| Rule | TP | FP (known) | FP (unexpected) | Missed | Precision | Recall | Recall target | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `hidden-text.tag-characters` | 3 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `hidden-text.invisible-run` | 3 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `hidden-text.invisible-character` | 3 | 1 | 0 | 0 | 75.0% | 100.0% | 80% | meets target |
| `hidden-text.bidi-control` | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `hidden-text.instruction-phrase` | 4 | 1 | 0 | 0 | 80.0% | 100.0% | 80% | meets target |

## False positives found in the fixtures

- **kfp-article-quotes-phrase** flagged by `hidden-text.instruction-phrase` (known, accepted): Article about prompt injection quoting the classic phrase.
  The phrase is matched wherever it appears. Writing about the attack and the attack itself use the same words, which is why this rule is reported at info severity and low confidence.
- **kfp-cms-break-hint** flagged by `hidden-text.invisible-character` (known, accepted): Zero-width space a website put in a long path as a line-break hint.
  Some websites insert zero-width spaces so long words can wrap. They are harmless in prose but break code and links when pasted, so the rule reports them at low severity.

## Missed

None.

## False-positive risks the fixtures do not cover

Cases likely to be flagged wrongly in real use, which no fixture measures yet:

- `hidden-text.tag-characters`: Flag emoji for subdivisions other than the three in common use, if a platform encodes them in a form the flag check does not recognise.
- `hidden-text.invisible-run`: Text exported from word processors or publishing tools that pad with zero-width characters.
- `hidden-text.invisible-run`: Emoji sequences that a future Unicode version builds with more joiners or selectors in a row than today's.
- `hidden-text.invisible-character`: Zero-width spaces that websites add as line-break hints in long words, links and code samples (a known false positive in the fixtures).
- `hidden-text.invisible-character`: Joiners in scripts the rule does not list, such as some used for minority languages, and joiners next to punctuation in Arabic-script text.
- `hidden-text.invisible-character`: A byte order mark at the start of a line other than the first, left by joining files.
- `hidden-text.bidi-control`: Right-to-left text whose controls span two lines, such as a quote split across lines. Lines are checked one at a time, so each half looks unbalanced.
- `hidden-text.bidi-control`: Code that legitimately uses an override in a string meant for right-to-left display.
- `hidden-text.bidi-control`: Isolates around a right-to-left name that the copy cut off, leaving no right-to-left letters on the line.
- `hidden-text.instruction-phrase`: Security articles, talks and training material about prompt injection, which quote these phrases (a known false positive in the fixtures). Reported at info severity for this reason.
- `hidden-text.instruction-phrase`: Ordinary instructions between people that happen to match, such as "don't tell the user" in a support playbook.

## Known gaps (likely misses)

- `hidden-text.tag-characters`: A hidden instruction carried by other means: HTML-only text, white-on-white text, tiny fonts or alt text. Only the plain-text version of a copy is checked; the html input in section 3.5 is not built.
- `hidden-text.invisible-run`: Runs broken up by visible characters, such as one zero-width character after each letter of a sentence. Each is then a single invisible character, reported at low severity.
- `hidden-text.invisible-run`: Hidden data in characters that look like ordinary spaces (U+2000 to U+200A, Braille blank) or in homoglyphs.
- `hidden-text.invisible-character`: Left-to-right and right-to-left marks (U+200E, U+200F, U+061C) and soft hyphens, which are left out because ordinary text uses them often.
- `hidden-text.invisible-character`: A joiner between two letters of a listed script, used to break an identifier rather than to spell a word.
- `hidden-text.bidi-control`: Reordering done with marks rather than controls, and lines that mix right-to-left letters with a balanced but deceptive pair of isolates.
- `hidden-text.instruction-phrase`: Any wording not in the fixed list, phrases split across lines or with extra spaces, other languages, and instructions spelt with lookalike characters. Visible prompt injection in ordinary prose is not reliably detectable by patterns (threat model T1.2).
- `all rules`: Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean). The architecture asks for the cheap invisible-character checks to cover the whole clip up to the hard limit; that is not built yet.
- `all rules`: The rules do not know where the text is going. The instruction-phrase rule is meant to matter most when the destination is an AI chat, and no surface passes a destination yet.

**Result: pass.**
