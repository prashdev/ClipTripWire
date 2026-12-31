// Draws the extension's icons, apps/extension/icons/icon-{16,32,48,128}.png:
// the website's logo, a red wire with a notch in it, on a dark rounded square.
// The line is drawn a little thicker at the small sizes, so that it still
// reads in the toolbar. The 128 px icon is drawn at 96 px with a clear margin,
// as the Chrome Web Store asks.
//
//   node tools/build/extension-icons.ts
//
// Run it again after changing this file, and commit the icons with it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Raster, type RGB } from "../site/png.ts";

export const ICON_SIZES = [16, 32, 48, 128] as const;

const INK: RGB = [0x17, 0x17, 0x17];
const WIRE: RGB = [0xff, 0x33, 0x42];
/** The wire's corners on a 32-unit grid, as in the website's logo. */
const CORNERS: [number, number][] = [[4, 12.5], [12.5, 12.5], [16, 20.5], [19.5, 12.5], [28, 12.5]];

export function drawIcon(size: number): Uint8Array {
  const r = new Raster(size, size);
  const margin = size === 128 ? 16 : 0;
  const art = size - 2 * margin;
  const k = art / 32;
  const width = (size <= 32 ? 4 : 3.4) * k;
  r.roundRect(margin, margin, art, art, 7 * k, INK);
  for (const [i, [x, y]] of CORNERS.slice(1).entries()) {
    const [px, py] = CORNERS[i] ?? [0, 0];
    r.line(margin + px * k, margin + py * k, margin + x * k, margin + y * k, width, WIRE);
  }
  return r.toPng();
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, "..", "..", "apps", "extension", "icons");
  mkdirSync(dir, { recursive: true });
  for (const size of ICON_SIZES) writeFileSync(join(dir, `icon-${size}.png`), drawIcon(size));
  console.log(`Wrote ${ICON_SIZES.length} icons to apps/extension/icons`);
}
