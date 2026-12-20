// A small RGBA raster and PNG writer for the site's and the extension's
// images, with no dependencies: shapes are drawn into a pixel buffer and
// written with Node's built-in zlib.

import { deflateSync } from "node:zlib";

export type RGB = readonly [number, number, number];

export class Raster {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height * 4);
  }

  /** Paints colour `c` over pixel (x, y) with coverage `alpha` from 0 to 1. */
  blend(x: number, y: number, c: RGB, alpha = 1): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || alpha <= 0) return;
    const a = Math.min(1, alpha);
    const i = (y * this.width + x) * 4;
    const p = this.pixels;
    const under = (p[i + 3] ?? 0) / 255;
    const out = a + under * (1 - a);
    for (let k = 0; k < 3; k++) {
      const value = out === 0 ? 0 : ((c[k] ?? 0) * a + (p[i + k] ?? 0) * under * (1 - a)) / out;
      p[i + k] = Math.round(value);
    }
    p[i + 3] = Math.round(out * 255);
  }

  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.blend(i, j, c);
  }

  /** A filled rectangle with rounded corners and soft edges. */
  roundRect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
    for (let j = Math.floor(y); j < Math.ceil(y + h); j++) {
      for (let i = Math.floor(x); i < Math.ceil(x + w); i++) {
        const px = i + 0.5;
        const py = j + 0.5;
        const dx = Math.max(x + r - px, 0, px - (x + w - r));
        const dy = Math.max(y + r - py, 0, py - (y + h - r));
        const d = Math.hypot(dx, dy) - r;
        this.blend(i, j, c, 0.5 - d);
      }
    }
  }

  /** A line of the given width with soft edges, by distance to the segment. */
  line(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB): void {
    const half = width / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = Math.floor(Math.min(y1, y2) - half - 1); y <= Math.ceil(Math.max(y1, y2) + half + 1); y++) {
      for (let x = Math.floor(Math.min(x1, x2) - half - 1); x <= Math.ceil(Math.max(x1, x2) + half + 1); x++) {
        const t = Math.max(0, Math.min(1, ((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / len2));
        const d = Math.hypot(x + 0.5 - (x1 + t * dx), y + 0.5 - (y1 + t * dy));
        this.blend(x, y, c, half + 0.5 - d);
      }
    }
  }

  toPng(): Uint8Array {
    const header = new Uint8Array(13);
    const hv = new DataView(header.buffer);
    hv.setUint32(0, this.width);
    hv.setUint32(4, this.height);
    header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA, no interlace
    const row = this.width * 4;
    const raw = new Uint8Array(this.height * (1 + row));
    for (let y = 0; y < this.height; y++) raw.set(this.pixels.subarray(y * row, (y + 1) * row), y * (1 + row) + 1);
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
    return png;
  }
}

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
