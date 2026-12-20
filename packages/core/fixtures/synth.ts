// SYNTHETIC: helpers that build made-up test values at run time.
//
// Secret-shaped strings are assembled from parts and random characters when
// the tests run, so no complete token ever appears in the repository. That
// keeps GitHub push protection and other secret scanners quiet, and means a
// real credential cannot be committed by copying a fixture. See AGENTS.md.

export const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const LOWER = "abcdefghijklmnopqrstuvwxyz";
export const DIGITS = "0123456789";
export const ALNUM = UPPER + LOWER + DIGITS;
export const HEX = "0123456789abcdef";
export const BASE64 = ALNUM + "+/";
export const BASE64URL = ALNUM + "-_";

/** Deterministic pseudo-random generator (mulberry32), so fixtures are stable. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` random characters from `chars`, fixed by `seed`. */
export function synth(chars: string, n: number, seed: number): string {
  const next = rng(seed);
  let out = "";
  for (let i = 0; i < n; i++) out += chars[Math.floor(next() * chars.length)];
  return out;
}

/** Joins parts. Used so that token prefixes never appear whole in source. */
export function p(...parts: string[]): string {
  return parts.join("");
}

/** Base64url without padding, for building synthetic JWTs. ASCII input only. */
export function base64url(ascii: string): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < ascii.length; i++) {
    value = (value << 8) | ascii.charCodeAt(i);
    bits += 8;
    while (bits >= 6) {
      out += BASE64URL[(value >>> (bits - 6)) & 63];
      bits -= 6;
    }
  }
  if (bits > 0) out += BASE64URL[(value << (6 - bits)) & 63];
  return out;
}

/** A PEM block with a synthetic base64 body. `label` is assembled by the caller. */
export function pem(label: string, seed: number, lines = 8, headers = ""): string {
  const body: string[] = [];
  for (let i = 0; i < lines; i++) body.push(synth(BASE64, 64, seed + i));
  return p("-----BEGIN ", label, "-----\n", headers, body.join("\n"), "\n-----END ", label, "-----");
}

/**
 * Base64 of `text` as UTF-16LE, the form PowerShell's -EncodedCommand takes.
 * Used to build harmless encoded commands at run time. ASCII input only.
 */
export function utf16leBase64(text: string): string {
  const table = ALNUM + "+/";
  let out = "";
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0xff, 0);
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += table[(n >>> 18) & 63];
    out += table[(n >>> 12) & 63];
    out += b === undefined ? "=" : table[(n >>> 6) & 63];
    out += c === undefined ? "=" : table[n & 63];
  }
  return out;
}

/** Base64 of `text` as UTF-8 bytes (ASCII input only), for near misses. */
export function asciiBase64(text: string): string {
  const table = ALNUM + "+/";
  let out = "";
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i);
    const b = i + 1 < text.length ? text.charCodeAt(i + 1) : undefined;
    const c = i + 2 < text.length ? text.charCodeAt(i + 2) : undefined;
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += table[(n >>> 18) & 63];
    out += table[(n >>> 12) & 63];
    out += b === undefined ? "=" : table[(n >>> 6) & 63];
    out += c === undefined ? "=" : table[n & 63];
  }
  return out;
}

/**
 * Spells `ascii` in Unicode tag characters (U+E0020 to U+E007E), which most
 * software draws as nothing at all. Used to build hidden-text fixtures.
 */
export function tags(ascii: string): string {
  let out = "";
  for (let i = 0; i < ascii.length; i++) out += String.fromCodePoint(0xe0000 + ascii.charCodeAt(i));
  return out;
}
