// Draws the social preview image, ClipTripWire/og.png (1200 x 630), in the
// landing page's style: the name in a pixel version of the page's monospace
// type, the call to action, and the tripwire with its notch and tag. It uses
// no dependencies: shapes are drawn into a pixel buffer and written as a PNG
// with Node's built-in zlib.
//
//   node tools/site/og-image.ts            write ClipTripWire/og.png
//   node tools/site/og-image.ts <file>     write somewhere else
//
// Run it again after changing this file, and commit the image with it.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1200;
const H = 630;

type RGB = readonly [number, number, number];
const PAPER: RGB = [0x13, 0x12, 0x0e];
const INK: RGB = [0xec, 0xe6, 0xd8];
const MUTED: RGB = [0xa6, 0x9d, 0x8a];
const SIGNAL: RGB = [0xff, 0x6a, 0x4d];

const pixels = new Uint8Array(W * H * 3);

function blend(x: number, y: number, c: RGB, alpha = 1): void {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const a = Math.min(1, alpha);
  const i = (y * W + x) * 3;
  for (let k = 0; k < 3; k++) pixels[i + k] = Math.round((pixels[i + k] ?? 0) * (1 - a) + (c[k] ?? 0) * a);
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) blend(i, j, c);
}

/** A line of the given width with soft edges, by distance to the segment. */
function line(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB): void {
  const half = width / 2;
  const minX = Math.floor(Math.min(x1, x2) - half - 1);
  const maxX = Math.ceil(Math.max(x1, x2) + half + 1);
  const minY = Math.floor(Math.min(y1, y2) - half - 1);
  const maxY = Math.ceil(Math.max(y1, y2) + half + 1);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / len2));
      const d = Math.hypot(x + 0.5 - (x1 + t * dx), y + 0.5 - (y1 + t * dy));
      blend(x, y, c, half + 0.5 - d);
    }
  }
}

// 5 x 7 pixel glyphs for the letters the image needs.
const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  ".": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
  "·": [".....", ".....", ".....", "..#..", ".....", ".....", "....."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

function text(s: string, x: number, y: number, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`no glyph for ${ch}`);
    glyph.forEach((row, r) => {
      for (let col = 0; col < 5; col++) if (row[col] === "#") rect(cx + col * scale, y + r * scale, scale, scale, c);
    });
    cx += 6 * scale;
  }
  return cx;
}

// --- the picture --------------------------------------------------------------

rect(0, 0, W, H, PAPER);

// The mark: a rounded square with the tripped wire, as in the favicon.
rect(80, 70, 64, 64, INK);
line(86, 96, 106, 96, 6, SIGNAL);
line(106, 96, 112, 110, 6, SIGNAL);
line(112, 110, 118, 96, 6, SIGNAL);
line(118, 96, 138, 96, 6, SIGNAL);

text("CLIPTRIPWIRE", 80, 180, 11, INK);
const after = text("CHECK IT BEFORE YOU PASTE IT.", 80, 290, 5, SIGNAL);
rect(after + 6, 288, 20, 38, SIGNAL); // the blinking cursor

// The wire.
const wireY = 440;
rect(70, wireY - 14, 8, 40, INK);
rect(W - 78, wireY - 14, 8, 40, INK);
line(78, wireY, 560, wireY, 3, INK);
line(560, wireY, 600, wireY + 46, 3, INK);
line(600, wireY + 46, 640, wireY, 3, INK);
line(640, wireY, W - 78, wireY, 3, INK);
rect(540, wireY + 62, 120, 36, SIGNAL);
text("TRIPPED", 559, wireY + 73, 2, PAPER);

text("LOCAL · OPEN SOURCE · NO ACCOUNT", 80, 560, 3, MUTED);

// --- PNG encoding ---------------------------------------------------------------

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

const header = new Uint8Array(13);
const hv = new DataView(header.buffer);
hv.setUint32(0, W);
hv.setUint32(4, H);
header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace

const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) raw.set(pixels.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);

const parts = [
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
];
const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
let offset = 0;
for (const p of parts) {
  png.set(p, offset);
  offset += p.length;
}

const target = process.argv[2] ?? join(import.meta.dirname, "..", "..", "ClipTripWire", "og.png");
writeFileSync(target, png);
console.log(`Wrote ${png.length} bytes to ${target}`);
