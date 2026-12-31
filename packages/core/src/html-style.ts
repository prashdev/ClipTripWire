// Reads the few inline CSS properties that can hide text. Not a CSS engine:
// style sheets and class names are ignored, because Chrome writes each copied
// element's computed style inline (docs/html-hidden-text-spike.md).

export type Technique = "display" | "visibility" | "opacity" | "font-size" | "position" | "clipped" | "colour" | "comment";
export type Rgb = readonly [number, number, number];

export interface StyleFacts {
  /** Hides this element and everything in it, whatever its children say. */
  hides: Technique | null;
  visibility: "hidden" | "visible" | null;
  tinyFont: boolean | null;
  /** null: not stated. "clear": fully transparent. */
  colour: Rgb | "clear" | null;
  /** "unknown": a picture, gradient or see-through colour, so nothing can be concluded. */
  background: Rgb | "unknown" | null;
  clipsToText: boolean;
}

const NAMED: Record<string, Rgb> = {
  white: [255, 255, 255], black: [0, 0, 0], snow: [255, 250, 250], ivory: [255, 255, 240], whitesmoke: [245, 245, 245],
  gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0],
};

function parseColour(value: string): Rgb | "clear" | "partial" | null {
  const v = value.trim();
  if (v === "transparent") return "clear";
  if (Object.hasOwn(NAMED, v)) return NAMED[v] ?? null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(v)?.[1];
  if (hex) {
    const wide = hex.length <= 4 ? Array.from(hex, (c) => c + c).join("") : hex;
    if (wide.length !== 6 && wide.length !== 8) return null;
    const n = (i: number) => parseInt(wide.slice(i, i + 2), 16);
    if (wide.length === 8 && n(6) < 255) return n(6) === 0 ? "clear" : "partial";
    return [n(0), n(2), n(4)];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})(?:\.\d{1,6})?[\s,]{1,8}(\d{1,3})(?:\.\d{1,6})?[\s,]{1,8}(\d{1,3})(?:\.\d{1,6})?\s{0,8}(?:[,/]\s{0,8}([\d.]{1,8}%?)\s{0,8})?\)$/.exec(v);
  if (!rgb) return null;
  const alpha = rgb[4] === undefined ? 1 : parseFloat(rgb[4]) / (rgb[4].endsWith("%") ? 100 : 1);
  if (alpha === 0) return "clear";
  if (alpha < 1) return "partial";
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
}

/** A length in rough pixels; good enough to tell -9999px or -999em from a small nudge. */
function length(value: string | undefined): number {
  const m = /^(-?[\d.]{1,12})(px|em|rem|pt|vw|vh|%)?$/.exec(value ?? "");
  if (!m) return NaN;
  const scale: Record<string, number> = { em: 16, rem: 16, vw: 10, vh: 10, "%": 10 };
  return parseFloat(m[1] ?? "") * (scale[m[2] ?? ""] ?? 1);
}

/** Splits declarations at semicolons outside quotes and brackets. A later one wins, unless an earlier one is !important. */
function declarations(written: string): Map<string, string> {
  // Comments can stand anywhere, even between a property and its value.
  const style = written.includes("/*") ? written.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ") : written;
  const out = new Map<string, string>();
  const important = new Set<string>();
  let start = 0;
  let depth = 0;
  let quote = "";
  for (let i = 0; i <= style.length; i++) {
    const c = i < style.length ? style.charAt(i) : ";";
    if (i < style.length) {
      if (quote) {
        if (c === quote) quote = "";
        continue;
      }
      if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth = Math.max(0, depth - 1);
      if (c !== ";" || depth > 0) continue;
    }
    const part = style.slice(start, i);
    start = i + 1;
    const colon = part.indexOf(":");
    if (colon < 1) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    let value = part.slice(colon + 1).trim().toLowerCase();
    const strong = value.endsWith("important") && value.includes("!");
    if (strong) value = value.slice(0, value.lastIndexOf("!")).trim();
    if (important.has(name) && !strong) continue;
    if (strong) important.add(name);
    out.set(name, value);
  }
  return out;
}

function clippedAway(d: Map<string, string>): boolean {
  const placed = d.get("position") === "absolute" || d.get("position") === "fixed";
  const hiddenOverflow = /^(?:hidden|clip)/.test(d.get("overflow") ?? d.get("overflow-y") ?? "");
  const tiny = (p: string) => length(d.get(p)) <= 1;
  if (hiddenOverflow && (tiny("height") || tiny("width") || tiny("max-height"))) return true;
  const rect = /^rect\(([^)]{1,80})\)$/.exec(d.get("clip") ?? "")?.[1];
  if (placed && rect) {
    const [top = NaN, right = NaN, bottom = NaN, left = NaN] = rect.split(/[\s,]+/).filter(Boolean).map((x) => length(x));
    if (bottom - top <= 1 || right - left <= 1) return true;
  }
  const inset = /^inset\((\d{1,3})%\)$/.exec(d.get("clip-path") ?? "")?.[1];
  return inset !== undefined && Number(inset) >= 50;
}

function offScreen(d: Map<string, string>): boolean {
  const placed = d.get("position") === "absolute" || d.get("position") === "fixed";
  const far = (p: string) => length(d.get(p)) <= -500;
  return (placed && ["left", "top", "right", "bottom"].some(far)) || ["text-indent", "margin-left", "margin-top"].some(far);
}

export function readStyle(style: string): StyleFacts {
  const d = declarations(style);
  const facts: StyleFacts = { hides: null, visibility: null, tinyFont: null, colour: null, background: null, clipsToText: false };

  const opacity = d.get("opacity");
  if (d.get("display") === "none") facts.hides = "display";
  else if (opacity !== undefined && parseFloat(opacity) / (opacity.endsWith("%") ? 100 : 1) < 0.02) facts.hides = "opacity";
  else if (offScreen(d)) facts.hides = "position";
  else if (clippedAway(d)) facts.hides = "clipped";

  const visibility = d.get("visibility");
  if (visibility === "hidden" || visibility === "collapse") facts.visibility = "hidden";
  else if (visibility === "visible") facts.visibility = "visible";

  const size = length(d.get("font-size"));
  if (!Number.isNaN(size)) facts.tinyFont = size <= 1;

  const text = parseColour(d.get("-webkit-text-fill-color") ?? "") ?? parseColour(d.get("color") ?? "");
  if (text !== "partial") facts.colour = text;

  const shorthand = d.get("background") ?? "";
  const picture = /url\(|gradient\(/.test(shorthand + (d.get("background-image") ?? ""));
  if (picture) facts.background = "unknown";
  else {
    const stated = parseColour(d.get("background-color") ?? "") ?? parseColour(/#[0-9a-f]{3,8}\b|rgba?\([^)]{1,60}\)|^[a-z]{3,12}\b/.exec(shorthand)?.[0] ?? "");
    if (stated === "partial") facts.background = "unknown";
    else if (stated !== "clear") facts.background = stated;
  }
  facts.clipsToText = (d.get("-webkit-background-clip") ?? d.get("background-clip")) === "text";
  return facts;
}
