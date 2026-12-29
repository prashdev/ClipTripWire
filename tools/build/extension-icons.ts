// Draws the extension's icons, apps/extension/icons/icon-{16,32,48,128}.png:
// the pause mark from the website's logo (docs/assets/logo.svg), white on a dark
// rounded square. Every edge falls on a whole pixel at each size, so it stays
// sharp at 16 px; the logo's tilt is left out for the same reason. The 128 px
// icon is drawn at 96 px with a clear margin, as the Chrome Web Store asks.
//
//   node tools/build/extension-icons.ts
//
// Run it again after changing this file, and commit the icons with it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Raster, type RGB } from "../site/png.ts";

export const ICON_SIZES = [16, 32, 48, 128] as const;

const INK: RGB = [0x17, 0x17, 0x17];
const WHITE: RGB = [0xff, 0xff, 0xff];
/** The mark's bars as [x, y, width, height] on a 16-unit grid. */
const BARS: [number, number, number, number][] = [[3, 3, 10, 1], [3, 12, 10, 1], [5, 4, 2, 8], [9, 4, 2, 8]];

export function drawIcon(size: number): Uint8Array {
  const r = new Raster(size, size);
  const margin = size === 128 ? 16 : 0;
  const art = size - 2 * margin;
  const k = art / 16;
  r.roundRect(margin, margin, art, art, 3.5 * k, INK);
  for (const [x, y, w, h] of BARS) r.rect(margin + x * k, margin + y * k, w * k, h * k, WHITE);
  return r.toPng();
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, "..", "..", "apps", "extension", "icons");
  mkdirSync(dir, { recursive: true });
  for (const size of ICON_SIZES) writeFileSync(join(dir, `icon-${size}.png`), drawIcon(size));
  console.log(`Wrote ${ICON_SIZES.length} icons to apps/extension/icons`);
}
