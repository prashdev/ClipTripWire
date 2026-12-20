// Which code points the hidden-text rules treat as hidden, shared by the
// built-ins, the clean remedy and showInvisible. Written as numbers so no
// raw hidden character appears in source.

/** Unicode tag characters, U+E0000 to U+E007F. */
export function isTag(cp: number): boolean {
  return cp >= 0xe0000 && cp <= 0xe007f;
}

/** Variation selectors VS1 to VS256. One after a character is normal; a run is not. */
export function isVariationSelector(cp: number): boolean {
  return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

/** Zero-width non-joiner and zero-width joiner, which some scripts and emoji need. */
export function isJoiner(cp: number): boolean {
  return cp === 0x200c || cp === 0x200d;
}

/** Characters that draw nothing and have no use between ordinary words. */
export function isInvisible(cp: number): boolean {
  return (
    cp === 0x200b || // zero-width space
    (cp >= 0x2060 && cp <= 0x2064) || // word joiner, invisible maths operators
    (cp >= 0x206a && cp <= 0x206f) || // deprecated format characters
    cp === 0xfeff || // byte order mark, zero-width no-break space
    cp === 0x180e || // Mongolian vowel separator
    cp === 0x115f ||
    cp === 0x1160 ||
    cp === 0x3164 ||
    cp === 0xffa0 || // Hangul fillers
    cp === 0x17b4 ||
    cp === 0x17b5 // Khmer inherent vowels
  );
}

/** Bidirectional embedding, override and isolate controls, by short name. */
export const BIDI_CONTROLS: ReadonlyMap<number, string> = new Map([
  [0x202a, "LRE"],
  [0x202b, "RLE"],
  [0x202c, "PDF"],
  [0x202d, "LRO"],
  [0x202e, "RLO"],
  [0x2066, "LRI"],
  [0x2067, "RLI"],
  [0x2068, "FSI"],
  [0x2069, "PDI"],
]);

export function isBidiControl(cp: number): boolean {
  return BIDI_CONTROLS.has(cp);
}

/** Any code point the clean remedy may remove. */
export function isHidden(cp: number): boolean {
  return isTag(cp) || isVariationSelector(cp) || isJoiner(cp) || isInvisible(cp) || isBidiControl(cp);
}

/**
 * Characters a joiner may legitimately sit between: emoji, and letters of
 * scripts whose spelling uses ZWJ or ZWNJ (Arabic-script languages such as
 * Persian, Syriac, and the Indic and South-East Asian scripts).
 */
const JOINABLE =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}\p{Script=Khmer}]/u;

export function isJoinable(cp: number): boolean {
  return cp >= 0 && JOINABLE.test(String.fromCodePoint(cp));
}

/** Human-readable names for the characters showInvisible names. */
export const SHORT_NAMES: ReadonlyMap<number, string> = new Map([
  [0x200b, "ZWSP"],
  [0x200c, "ZWNJ"],
  [0x200d, "ZWJ"],
  [0x2060, "WJ"],
  [0xfeff, "BOM"],
  [0x180e, "MVS"],
  ...BIDI_CONTROLS,
]);
