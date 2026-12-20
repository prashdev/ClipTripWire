export function isTag(cp) {
    return cp >= 0xe0000 && cp <= 0xe007f;
}
export function isVariationSelector(cp) {
    return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}
export function isJoiner(cp) {
    return cp === 0x200c || cp === 0x200d;
}
export function isInvisible(cp) {
    return (cp === 0x200b ||
        (cp >= 0x2060 && cp <= 0x2064) ||
        (cp >= 0x206a && cp <= 0x206f) ||
        cp === 0xfeff ||
        cp === 0x180e ||
        cp === 0x115f ||
        cp === 0x1160 ||
        cp === 0x3164 ||
        cp === 0xffa0 ||
        cp === 0x17b4 ||
        cp === 0x17b5);
}
export const BIDI_CONTROLS = new Map([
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
export function isBidiControl(cp) {
    return BIDI_CONTROLS.has(cp);
}
export function isHidden(cp) {
    return isTag(cp) || isVariationSelector(cp) || isJoiner(cp) || isInvisible(cp) || isBidiControl(cp);
}
const JOINABLE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}\p{Script=Khmer}]/u;
export function isJoinable(cp) {
    return cp >= 0 && JOINABLE.test(String.fromCodePoint(cp));
}
export const SHORT_NAMES = new Map([
    [0x200b, "ZWSP"],
    [0x200c, "ZWNJ"],
    [0x200d, "ZWJ"],
    [0x2060, "WJ"],
    [0xfeff, "BOM"],
    [0x180e, "MVS"],
    ...BIDI_CONTROLS,
]);
