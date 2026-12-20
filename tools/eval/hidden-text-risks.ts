// Risks the synthetic hidden-text fixtures do not measure. Reviewed by hand
// whenever a hidden-text rule changes. When a risk gets a fixture, move it
// into packages/core/fixtures/hidden-text.fixtures.ts and delete it here.

export const UNCOVERED_RISKS = {
  falsePositives: {
    "hidden-text.tag-characters": [
      "Flag emoji for subdivisions other than the three in common use, if a platform encodes them in a form the flag check does not recognise.",
    ],
    "hidden-text.invisible-run": [
      "Text exported from word processors or publishing tools that pad with zero-width characters.",
      "Emoji sequences that a future Unicode version builds with more joiners or selectors in a row than today's.",
    ],
    "hidden-text.invisible-character": [
      "Zero-width spaces that websites add as line-break hints in long words, links and code samples (a known false positive in the fixtures).",
      "Joiners in scripts the rule does not list, such as some used for minority languages, and joiners next to punctuation in Arabic-script text.",
      "A byte order mark at the start of a line other than the first, left by joining files.",
    ],
    "hidden-text.bidi-control": [
      "Right-to-left text whose controls span two lines, such as a quote split across lines. Lines are checked one at a time, so each half looks unbalanced.",
      "Code that legitimately uses an override in a string meant for right-to-left display.",
      "Isolates around a right-to-left name that the copy cut off, leaving no right-to-left letters on the line.",
    ],
    "hidden-text.instruction-phrase": [
      "Security articles, talks and training material about prompt injection, which quote these phrases (a known false positive in the fixtures). Reported at info severity for this reason.",
      "Ordinary instructions between people that happen to match, such as \"don't tell the user\" in a support playbook.",
    ],
  },
  falseNegatives: {
    "hidden-text.tag-characters": [
      "A hidden instruction carried by other means: HTML-only text, white-on-white text, tiny fonts or alt text. Only the plain-text version of a copy is checked; the html input in section 3.5 is not built.",
    ],
    "hidden-text.invisible-run": [
      "Runs broken up by visible characters, such as one zero-width character after each letter of a sentence. Each is then a single invisible character, reported at low severity.",
      "Hidden data in characters that look like ordinary spaces (U+2000 to U+200A, Braille blank) or in homoglyphs.",
    ],
    "hidden-text.invisible-character": [
      "Left-to-right and right-to-left marks (U+200E, U+200F, U+061C) and soft hyphens, which are left out because ordinary text uses them often.",
      "A joiner between two letters of a listed script, used to break an identifier rather than to spell a word.",
    ],
    "hidden-text.bidi-control": [
      "Reordering done with marks rather than controls, and lines that mix right-to-left letters with a balanced but deceptive pair of isolates.",
    ],
    "hidden-text.instruction-phrase": [
      "Any wording not in the fixed list, phrases split across lines or with extra spaces, other languages, and instructions spelt with lookalike characters. Visible prompt injection in ordinary prose is not reliably detectable by patterns (threat model T1.2).",
    ],
    "all rules": [
      "Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean). The architecture asks for the cheap invisible-character checks to cover the whole clip up to the hard limit; that is not built yet.",
      "The rules do not know where the text is going. The instruction-phrase rule is meant to matter most when the destination is an AI chat, and no surface passes a destination yet.",
    ],
  },
} as const;
