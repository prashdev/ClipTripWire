import { entropy, topCharShare } from "../text.js";
export const VALIDATORS = new Map([
    ["not-repetitive", (match) => topCharShare(match) <= 0.5],
    ["min-entropy", (match) => entropy(match) >= 3],
]);
