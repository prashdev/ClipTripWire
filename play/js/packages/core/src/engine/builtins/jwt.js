import { decodeBase64Url, isBase64UrlChar } from "../../text.js";
const MIN_SEGMENT = 10;
const MIN_SIGNATURE = 16;
const MAX_TOKEN = 16_384;
function segmentEnd(text, from) {
    let i = from;
    while (i < text.length && isBase64UrlChar(text.charCodeAt(i)) && i - from < MAX_TOKEN)
        i++;
    return i;
}
export const jwt = {
    name: "jwt",
    params: {},
    find(text) {
        const out = [];
        let i = text.indexOf("eyJ");
        while (i !== -1) {
            if (i > 0 && isBase64UrlChar(text.charCodeAt(i - 1))) {
                i = text.indexOf("eyJ", segmentEnd(text, i));
                continue;
            }
            const headerEnd = segmentEnd(text, i);
            let next = headerEnd;
            const ok = headerEnd - i >= MIN_SEGMENT &&
                text.charCodeAt(headerEnd) === 46 &&
                text.startsWith("eyJ", headerEnd + 1);
            if (ok) {
                const payloadEnd = segmentEnd(text, headerEnd + 1);
                if (payloadEnd - headerEnd - 1 >= MIN_SEGMENT && text.charCodeAt(payloadEnd) === 46) {
                    const signatureEnd = segmentEnd(text, payloadEnd + 1);
                    const header = decodeBase64Url(text.slice(i, headerEnd));
                    if (signatureEnd - payloadEnd - 1 >= MIN_SIGNATURE && header !== null && /"alg"\s{0,4}:/.test(header)) {
                        out.push({ start: i, end: signatureEnd });
                        next = signatureEnd;
                    }
                }
            }
            i = text.indexOf("eyJ", next);
        }
        return out;
    },
};
