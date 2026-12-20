// Draws the extension's icons, apps/extension/icons/icon-{16,32,48,128}.png:
// the site's favicon (a dark rounded square with the tripped wire in
// coral), drawn at each size rather than scaled from one image.
//
//   node tools/build/extension-icons.ts
//
// Run it again after changing this file, and commit the icons with it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Raster, type RGB } from "../site/png.ts";

export const ICON_SIZES = [16, 32, 48, 128] as const;

const INK: RGB = [0x17, 0x15, 0x0f];
const SIGNAL: RGB = [0xff, 0x6a, 0x4d];
/** The favicon's wire, on a 32-unit grid: M3 13 h10 l3 7 3-7 h10. */
const WIRE: [number, number][] = [[3, 13], [13, 13], [16, 20], [19, 13], [29, 13]];

export function drawIcon(size: number): Uint8Array {
  const r = new Raster(size, size);
  const k = size / 32;
  r.roundRect(0, 0, size, size, 6 * k, INK);
  const width = Math.max(1.6, 3 * k);
  for (let i = 1; i < WIRE.length; i++) {
    const [x1, y1] = WIRE[i - 1] ?? [0, 0];
    const [x2, y2] = WIRE[i] ?? [0, 0];
    r.line(x1 * k, y1 * k, x2 * k, y2 * k, width, SIGNAL);
  }
  return r.toPng();
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, "..", "..", "apps", "extension", "icons");
  mkdirSync(dir, { recursive: true });
  for (const size of ICON_SIZES) writeFileSync(join(dir, `icon-${size}.png`), drawIcon(size));
  console.log(`Wrote ${ICON_SIZES.length} icons to apps/extension/icons`);
}
