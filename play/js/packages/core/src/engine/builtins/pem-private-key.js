const BEGIN = "-----BEGIN ";
const END = "-----END ";
const DASHES = "-----";
const LABEL_MAX = 64;
const BLOCK_MAX = 65_536;
const HEADER_WINDOW = 200;
function isPrivateLabel(label) {
    return label.endsWith("PRIVATE KEY") || label === "PGP PRIVATE KEY BLOCK";
}
function isBodyLine(line) {
    return !line.startsWith(DASHES) && /^[A-Za-z0-9+/=:,\- ]{0,128}$/.test(line);
}
function positionsOf(text, needle) {
    const out = [];
    for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length))
        out.push(i);
    return out;
}
function firstAfter(list, after) {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((list[mid] ?? 0) > after)
            hi = mid;
        else
            lo = mid + 1;
    }
    return list[lo];
}
function unterminatedEnd(text, bodyStart) {
    const limit = Math.min(text.length, bodyStart + BLOCK_MAX);
    let end = bodyStart;
    let lineStart = bodyStart;
    while (lineStart < limit) {
        let lineEnd = text.indexOf("\n", lineStart);
        if (lineEnd === -1 || lineEnd > limit)
            lineEnd = limit;
        const line = text.slice(lineStart, lineEnd).replace(/\r$/, "");
        if (!isBodyLine(line))
            break;
        if (line.length > 0)
            end = lineStart + line.length;
        lineStart = lineEnd + 1;
    }
    return end;
}
export const pemPrivateKey = {
    name: "pem-private-key",
    params: {
        encrypted: { type: "boolean", required: true },
    },
    find(text, params) {
        const wantEncrypted = params["encrypted"] === true;
        const ends = positionsOf(text, END);
        const out = [];
        let from = 0;
        for (;;) {
            const begin = text.indexOf(BEGIN, from);
            if (begin === -1)
                break;
            from = begin + BEGIN.length;
            const labelStart = begin + BEGIN.length;
            const labelEnd = text.indexOf(DASHES, labelStart);
            if (labelEnd === -1 || labelEnd - labelStart > LABEL_MAX)
                continue;
            const label = text.slice(labelStart, labelEnd);
            if (!isPrivateLabel(label))
                continue;
            const headerEnd = labelEnd + DASHES.length;
            const endLine = END + label + DASHES;
            const endAt = firstAfter(ends, headerEnd);
            const terminated = endAt !== undefined && endAt - begin <= BLOCK_MAX && text.startsWith(endLine, endAt);
            const blockEnd = terminated ? endAt + endLine.length : unterminatedEnd(text, headerEnd + 1);
            const header = text.slice(headerEnd, Math.min(blockEnd, headerEnd + HEADER_WINDOW));
            const encrypted = label.includes("ENCRYPTED") || /Proc-Type:[ \t]{0,4}4,ENCRYPTED/.test(header);
            from = Math.max(from, blockEnd);
            if (encrypted !== wantEncrypted)
                continue;
            out.push({ start: begin, end: blockEnd, facts: terminated ? [] : [{ kind: "unterminated-block" }] });
        }
        return out;
    },
};
