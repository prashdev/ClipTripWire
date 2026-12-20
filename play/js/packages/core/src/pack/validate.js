import { BUILTINS } from "../engine/builtins/index.js";
import { VALIDATORS } from "../engine/validators.js";
import { checkRegexSubset } from "./regex-subset.js";
import { CATEGORIES, CONFIDENCES, REMEDIES, SEVERITIES } from "./schema.js";
const PACK_FIELDS = ["schema", "pack", "version", "fixtures", "rules"];
const RULE_FIELDS = [
    "id", "category", "severity", "confidence", "title", "explanation", "match",
    "validators", "boost", "remedies", "sensitive", "targets",
];
const REQUIRED_RULE_FIELDS = RULE_FIELDS.filter((f) => f !== "validators" && f !== "boost");
const MATCHER_FIELDS = {
    regex: ["type", "pattern", "flags"],
    codepoints: ["type", "ranges", "minRun"],
    keywords: ["type", "words", "caseInsensitive", "wholeWord"],
    builtin: ["type", "name", "params"],
};
const RULE_ID = /^[a-z][a-z-]{0,15}\.[a-z0-9-]{1,60}$/;
const PACK_ID = /^[a-z-]{1,32}$/;
const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const FIXTURE_PATH = /^fixtures\/[a-z0-9-]{1,40}\.fixtures\.ts$/;
const HEX_CODEPOINT = /^[0-9A-Fa-f]{1,6}$/;
function isObj(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isStringIn(value, allowed) {
    return typeof value === "string" && allowed.includes(value);
}
function isIntIn(value, min, max) {
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
function isNumIn(value, min, max) {
    return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}
function isPlainText(value, max) {
    return typeof value === "string" && value.length > 0 && value.length <= max && !/[<>\n\r]|https?:/i.test(value);
}
function checkParam(spec, value) {
    switch (spec.type) {
        case "string-list":
            if (!Array.isArray(value) || value.length < spec.minItems || value.length > spec.maxItems) {
                return `must be a list of ${spec.minItems} to ${spec.maxItems} strings`;
            }
            return value.every((item) => typeof item === "string" && spec.itemPattern.test(item))
                ? null
                : `items must match ${spec.itemPattern}`;
        case "enum":
            return isStringIn(value, spec.values) ? null : `must be one of ${spec.values.join(", ")}`;
        case "integer":
            return isIntIn(value, spec.min, spec.max) ? null : `must be an integer from ${spec.min} to ${spec.max}`;
        case "number":
            return isNumIn(value, spec.min, spec.max) ? null : `must be a number from ${spec.min} to ${spec.max}`;
        case "boolean":
            return typeof value === "boolean" ? null : "must be true or false";
    }
}
function checkMatcher(match, issue) {
    if (!isObj(match))
        return issue("match", "must be an object");
    const type = match["type"];
    if (typeof type !== "string" || !(type in MATCHER_FIELDS)) {
        return issue("match.type", "must be regex, codepoints, keywords or builtin");
    }
    const allowed = MATCHER_FIELDS[type] ?? [];
    for (const key of Object.keys(match)) {
        if (!allowed.includes(key))
            issue(`match.${key}`, "is not a field of this matcher type");
    }
    if (type === "regex") {
        const pattern = match["pattern"];
        if (typeof pattern !== "string")
            return issue("match.pattern", "must be a string");
        for (const problem of checkRegexSubset(pattern))
            issue("match.pattern", problem);
        if (match["flags"] !== "" && match["flags"] !== "i")
            issue("match.flags", 'must be "" or "i"');
    }
    else if (type === "codepoints") {
        const ranges = match["ranges"];
        if (!Array.isArray(ranges) || ranges.length < 1 || ranges.length > 64) {
            issue("match.ranges", "must have 1 to 64 ranges");
        }
        else {
            for (const range of ranges) {
                const ok = Array.isArray(range) &&
                    range.length === 2 &&
                    range.every((x) => typeof x === "string" && HEX_CODEPOINT.test(x)) &&
                    parseInt(range[0], 16) <= parseInt(range[1], 16) &&
                    parseInt(range[1], 16) <= 0x10ffff;
                if (!ok)
                    issue("match.ranges", "each range must be [start, end] hex code points with start <= end <= 10FFFF");
            }
        }
        if (!isIntIn(match["minRun"], 1, 1000))
            issue("match.minRun", "must be an integer from 1 to 1000");
    }
    else if (type === "keywords") {
        const words = match["words"];
        if (!Array.isArray(words) ||
            words.length < 1 ||
            words.length > 256 ||
            !words.every((w) => typeof w === "string" && w.length >= 1 && w.length <= 128)) {
            issue("match.words", "must be 1 to 256 strings of 1 to 128 characters");
        }
        for (const flag of ["caseInsensitive", "wholeWord"]) {
            if (flag in match && typeof match[flag] !== "boolean")
                issue(`match.${flag}`, "must be true or false");
        }
    }
    else {
        const name = match["name"];
        const builtin = typeof name === "string" ? BUILTINS.get(name) : undefined;
        if (!builtin)
            return issue("match.name", `must be one of ${[...BUILTINS.keys()].join(", ")}`);
        const params = match["params"] ?? {};
        if (!isObj(params))
            return issue("match.params", "must be an object");
        for (const key of Object.keys(params)) {
            if (!(key in builtin.params))
                issue(`match.params.${key}`, `is not a parameter of ${builtin.name}`);
        }
        for (const [key, spec] of Object.entries(builtin.params)) {
            if (!(key in params)) {
                if (spec.required)
                    issue(`match.params.${key}`, "is required");
                continue;
            }
            const problem = checkParam(spec, params[key]);
            if (problem)
                issue(`match.params.${key}`, problem);
        }
    }
}
export function validatePack(input) {
    const issues = [];
    if (!isObj(input))
        return [{ field: "(root)", message: "a pack must be an object" }];
    const packId = typeof input["pack"] === "string" ? input["pack"] : undefined;
    const packIssue = (field, message) => issues.push(packId === undefined ? { field, message } : { pack: packId, field, message });
    for (const key of Object.keys(input)) {
        if (!PACK_FIELDS.includes(key))
            packIssue(key, "is not a pack field");
    }
    if (input["schema"] !== 1)
        packIssue("schema", "must be 1");
    if (typeof packId !== "string" || !PACK_ID.test(packId))
        packIssue("pack", "must be lower-case letters and hyphens");
    if (typeof input["version"] !== "string" || !SEMVER.test(input["version"]))
        packIssue("version", "must be a semantic version");
    if (typeof input["fixtures"] !== "string" || !FIXTURE_PATH.test(input["fixtures"])) {
        packIssue("fixtures", "must be fixtures/<name>.fixtures.ts");
    }
    const rules = input["rules"];
    if (!Array.isArray(rules) || rules.length < 1 || rules.length > 200) {
        packIssue("rules", "must be a list of 1 to 200 rules");
        return issues;
    }
    const ids = new Set();
    for (const rule of rules) {
        if (!isObj(rule)) {
            packIssue("rules", "each rule must be an object");
            continue;
        }
        const ruleId = typeof rule["id"] === "string" ? rule["id"] : "(no id)";
        const issue = (field, message) => issues.push(packId === undefined ? { rule: ruleId, field, message } : { pack: packId, rule: ruleId, field, message });
        for (const key of Object.keys(rule)) {
            if (!RULE_FIELDS.includes(key))
                issue(key, "is not a rule field");
        }
        for (const key of REQUIRED_RULE_FIELDS) {
            if (!(key in rule))
                issue(key, "is required");
        }
        if (!RULE_ID.test(ruleId) || ruleId.length > 64)
            issue("id", "must be category.name in lower case, at most 64 characters");
        if (typeof rule["category"] === "string" && !ruleId.startsWith(`${rule["category"]}.`)) {
            issue("id", "must start with the rule's category and a dot");
        }
        if (ids.has(ruleId))
            issue("id", "is not unique");
        ids.add(ruleId);
        if ("category" in rule && !isStringIn(rule["category"], CATEGORIES))
            issue("category", `must be one of ${CATEGORIES.join(", ")}`);
        if ("severity" in rule && !isStringIn(rule["severity"], SEVERITIES))
            issue("severity", `must be one of ${SEVERITIES.join(", ")}`);
        if ("confidence" in rule && !isStringIn(rule["confidence"], CONFIDENCES))
            issue("confidence", `must be one of ${CONFIDENCES.join(", ")}`);
        if ("title" in rule && !isPlainText(rule["title"], 80))
            issue("title", "must be plain text of at most 80 characters");
        if ("explanation" in rule && !isPlainText(rule["explanation"], 400)) {
            issue("explanation", "must be plain text of at most 400 characters, with no markup or links");
        }
        if ("match" in rule)
            checkMatcher(rule["match"], issue);
        if ("validators" in rule) {
            const validators = rule["validators"];
            if (!Array.isArray(validators) || validators.length > 4 || !validators.every((v) => typeof v === "string" && VALIDATORS.has(v))) {
                issue("validators", `must be up to 4 of ${[...VALIDATORS.keys()].join(", ")}`);
            }
        }
        const remedies = rule["remedies"];
        if ("remedies" in rule && (!Array.isArray(remedies) || remedies.length < 1 || !remedies.every((r) => isStringIn(r, REMEDIES)))) {
            issue("remedies", `must be one or more of ${REMEDIES.join(", ")}`);
        }
        if ("sensitive" in rule && typeof rule["sensitive"] !== "boolean")
            issue("sensitive", "must be true or false");
        if ((rule["category"] === "secret" || rule["category"] === "pii") && rule["sensitive"] !== true) {
            issue("sensitive", "must be true for secret and pii rules");
        }
        const targets = rule["targets"];
        if ("targets" in rule && (!isObj(targets) || Object.keys(targets).join() !== "recall" || !isNumIn(targets["recall"], 0, 1))) {
            issue("targets", "must be { recall: 0 to 1 }");
        }
    }
    for (const rule of rules) {
        if (!isObj(rule) || !("boost" in rule))
            continue;
        const ruleId = typeof rule["id"] === "string" ? rule["id"] : "(no id)";
        const boost = rule["boost"];
        const ok = Array.isArray(boost) &&
            boost.length <= 4 &&
            boost.every((b) => isObj(b) &&
                Object.keys(b).sort().join() === "rule,severity,when,within" &&
                b["when"] === "nearby" &&
                typeof b["rule"] === "string" &&
                ids.has(b["rule"]) &&
                isIntIn(b["within"], 1, 2000) &&
                isStringIn(b["severity"], SEVERITIES));
        if (!ok) {
            issues.push({
                ...(packId === undefined ? {} : { pack: packId }),
                rule: ruleId,
                field: "boost",
                message: "each boost must be { when: nearby, rule: <id in this pack>, within: 1-2000, severity }",
            });
        }
    }
    return issues;
}
export function checkJsonText(raw) {
    try {
        JSON.parse(raw);
    }
    catch {
        return [{ field: "(file)", message: "is not valid JSON" }];
    }
    const issues = [];
    const stack = [];
    for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        const top = stack[stack.length - 1];
        if (c === "{")
            stack.push({ keys: new Set(), expectKey: true });
        else if (c === "[")
            stack.push({ keys: null, expectKey: false });
        else if (c === "}" || c === "]")
            stack.pop();
        else if (c === "," && top?.keys)
            top.expectKey = true;
        else if (c === ":" && top?.keys)
            top.expectKey = false;
        else if (c === '"') {
            let j = i + 1;
            let value = "";
            while (j < raw.length && raw[j] !== '"') {
                if (raw[j] === "\\") {
                    value += raw.slice(j, j + 2);
                    j += 2;
                }
                else {
                    value += raw[j];
                    j++;
                }
            }
            if (top?.keys && top.expectKey) {
                if (top.keys.has(value))
                    issues.push({ field: value, message: "is a duplicate key" });
                top.keys.add(value);
            }
            i = j;
        }
    }
    return issues;
}
