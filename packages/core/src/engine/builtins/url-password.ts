// Finds the password in `scheme://user:password@host` and reports the span of
// the password only. Skips placeholders and variable references such as
// `user:password@`, `:${REDIS_PASSWORD}@` and `:****@`.

import type { Builtin, RawMatch } from "./types.ts";
import { isAsciiAlnum, isAsciiLetter, isWhitespace } from "../../text.ts";
import { isPlaceholder } from "../../placeholders.ts";

const SCHEME_MAX = 20;
const USERINFO_MAX = 256;
const PASSWORD_MIN = 4;

function isSchemeChar(c: number): boolean {
  return isAsciiAlnum(c) || c === 43 || c === 45 || c === 46;
}

function endsUserinfo(c: number): boolean {
  return isWhitespace(c) || c === 47 || c === 63 || c === 35 || c === 34 || c === 39 || c === 60 || c === 62;
}

function isHostStart(c: number): boolean {
  return isAsciiAlnum(c) || c === 91; // letter, digit or '[' for IPv6
}

export const urlPassword: Builtin = {
  name: "url-password",
  params: {},

  find(text): RawMatch[] {
    const out: RawMatch[] = [];
    let from = 0;
    for (;;) {
      const marker = text.indexOf("://", from);
      if (marker === -1) break;
      from = marker + 3;

      let s = marker - 1;
      while (s >= 0 && isSchemeChar(text.charCodeAt(s)) && marker - s <= SCHEME_MAX) s--;
      s++;
      if (s === marker || !isAsciiLetter(text.charCodeAt(s))) continue;

      let colon = -1;
      let at = -1;
      for (let j = marker + 3; j < text.length && j - marker - 3 <= USERINFO_MAX; j++) {
        const c = text.charCodeAt(j);
        if (c === 64) {
          at = j;
          break;
        }
        if (endsUserinfo(c)) break;
        if (c === 58 && colon === -1) colon = j;
      }
      if (at === -1 || colon === -1) continue;
      if (!isHostStart(text.charCodeAt(at + 1))) continue;

      const password = text.slice(colon + 1, at);
      if (password.length < PASSWORD_MIN || isPlaceholder(password, "password")) continue;
      out.push({ start: colon + 1, end: at });
      from = at + 1;
    }
    return out;
  },
};
