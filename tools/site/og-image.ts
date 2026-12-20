// Draws the social preview image, ClipTripWire/og.png (1200 x 630, the size
// LinkedIn, X and most chat apps show for summary_large_image), in the
// landing page's style: a light base, the headline in a pixel version of the
// page's type, and a dark card showing a paused paste as the extension draws
// it. No dependencies: shapes go into a pixel buffer (tools/site/png.ts).
//
//   node tools/site/og-image.ts            write ClipTripWire/og.png
//   node tools/site/og-image.ts <file>     write somewhere else
//
// Run it again after changing this file, and commit the image with it.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Raster, type RGB } from "./png.ts";

const W = 1200;
const H = 630;

const PAPER: RGB = [0xf6, 0xf4, 0xef];
const INK: RGB = [0x15, 0x13, 0x0f];
const MUTED: RGB = [0x5d, 0x58, 0x4e];
const CORAL: RGB = [0xff, 0x6a, 0x4d];
const CORAL_DEEP: RGB = [0xd9, 0x47, 0x2a];
const CARD: RGB = [0x13, 0x12, 0x0e];
const CARD_INK: RGB = [0xec, 0xe6, 0xd8];
const CARD_LINE: RGB = [0x3a, 0x35, 0x2c];
const CARD_MUTED: RGB = [0x6f, 0x68, 0x5c];

// 5 x 7 pixel glyphs for the letters the image needs.
const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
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
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  ".": [".....", ".....", ".....", ".....", ".....", ".....", "..#.."],
  "·": [".....", ".....", ".....", "..#..", ".....", ".....", "....."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

const r = new Raster(W, H);

function text(s: string, x: number, y: number, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`no glyph for ${ch}`);
    glyph.forEach((row, ry) => {
      for (let col = 0; col < 5; col++) if (row[col] === "#") r.rect(cx + col * scale, y + ry * scale, scale, scale, c);
    });
    cx += 6 * scale;
  }
  return cx;
}

/** A rounded outline: the border colour, then the fill inset by `w`. */
function outline(x: number, y: number, w: number, h: number, radius: number, width: number, border: RGB, fill: RGB): void {
  r.roundRect(x, y, w, h, radius, border);
  r.roundRect(x + width, y + width, w - 2 * width, h - 2 * width, Math.max(0, radius - width), fill);
}

// --- background and brand -----------------------------------------------------
r.rect(0, 0, W, H, PAPER);
r.roundRect(80, 72, 52, 52, 12, INK);
const wire: [number, number][] = [[85, 93], [101, 93], [106, 104], [111, 93], [127, 93]];
for (let i = 1; i < wire.length; i++) {
  const [x1, y1] = wire[i - 1] ?? [0, 0];
  const [x2, y2] = wire[i] ?? [0, 0];
  r.line(x1, y1, x2, y2, 5, CORAL);
}
text("CLIPTRIPWIRE", 150, 84, 4, INK);

// --- headline -----------------------------------------------------------------
text("CHECK IT", 80, 190, 8, INK);
text("BEFORE YOU", 80, 284, 8, INK);
text("PASTE IT.", 80, 378, 8, CORAL_DEEP);
text("LOCAL · OPEN SOURCE · NO ACCOUNT", 80, 526, 2, MUTED);

// --- the paused paste, as the extension draws it --------------------------------------
const cx = 640;
const cy = 128;
const cw = 480;
const ch = 380;
r.roundRect(cx + 14, cy + 14, cw, ch, 10, CORAL);
outline(cx, cy, cw, ch, 10, 3, CARD_INK, CARD);
text("PAUSED THIS PASTE", cx + 32, cy + 32, 3, CORAL);
text("2 CHECKS FIRED.", cx + 32, cy + 78, 2, CARD_INK);
for (const [i, width] of [[0, 230], [1, 270]] as const) {
  const y = cy + 122 + i * 66;
  r.rect(cx + 32, y, cw - 64, 2, CARD_LINE);
  text("HIGH", cx + 32, y + 22, 2, CORAL);
  r.roundRect(cx + 110, y + 18, width, 12, 6, CARD_INK);
  r.roundRect(cx + 110, y + 38, width - 60, 8, 4, CARD_MUTED);
}
r.rect(cx + 32, cy + 254, cw - 64, 2, CARD_LINE);
r.roundRect(cx + 32, cy + 286, 120, 46, 6, CARD_INK);
text("CANCEL", cx + 56, cy + 302, 2, CARD);
outline(cx + 168, cy + 286, 132, 46, 6, 3, CARD_INK, CARD);
outline(cx + 316, cy + 286, 132, 46, 6, 3, CARD_INK, CARD);
r.roundRect(cx + 196, cy + 305, 76, 8, 4, CARD_MUTED);
r.roundRect(cx + 344, cy + 305, 76, 8, 4, CARD_MUTED);

const target = process.argv[2] ?? join(import.meta.dirname, "..", "..", "ClipTripWire", "og.png");
const png = r.toPng();
writeFileSync(target, png);
console.log(`Wrote ${png.length} bytes to ${target}`);
