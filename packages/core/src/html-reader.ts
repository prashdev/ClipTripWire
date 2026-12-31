// Splits copied HTML into the text a reader would see and the text hidden by
// inline styles or comments. One pass, no DOM, linear in the input. It copes
// with broken markup the way browsers roughly do, but it is not a full HTML
// parser: a page that works at it can still confuse it.

import { readStyle, type Rgb, type StyleFacts, type Technique } from "./html-style.ts";

export interface HiddenRegion {
  technique: Technique;
  /** Offsets into the HTML. */
  start: number;
  end: number;
  /** Offsets into `HtmlText.hidden`. */
  from: number;
  to: number;
  /** Too common to mention unless its content trips a rule: comments, and white text with no background stated. */
  onlyIfRisky: boolean;
}

export interface HtmlText {
  visible: string;
  /** All hidden text. Pieces separated only by markup are joined, so a split sentence still reads as one. */
  hidden: string;
  regions: HiddenRegion[];
}

/** What readHtml() met, in order, for showing a copy piece by piece. */
export type HtmlEvent =
  | { kind: "seen"; text: string }
  | { kind: "break"; text: string }
  | { kind: "hidden"; text: string; region: number }
  | { kind: "link"; href: string }
  | { kind: "link-end" };

interface Context {
  hides: Technique | null;
  invisible: boolean;
  tinyFont: boolean;
  colour: Rgb | "clear" | null;
  background: Rgb | "unknown" | null;
  clipsToText: boolean;
}

const ROOT: Context = { hides: null, invisible: false, tinyFont: false, colour: null, background: null, clipsToText: false };
const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const RAW = new Set("style script title textarea template noscript iframe xmp".split(" "));
const BLOCK = new Set("address article aside blockquote caption dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tr ul".split(" "));
const REOPENS: Record<string, readonly string[]> = { li: ["ul", "ol"], td: ["tr", "table"], th: ["tr", "table"], tr: ["table"], dt: ["dl"], dd: ["dl"], option: ["select"] };
const SAME_AS: Record<string, readonly string[]> = { td: ["td", "th"], th: ["td", "th"], dt: ["dt", "dd"], dd: ["dt", "dd"] };
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", zwnj: "\u200c", zwj: "\u200d", shy: "\u00ad" };

function decode(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z]{2,5}));?/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const cp = hex ? parseInt(hex, 16) : Number(dec);
    return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : "";
  });
}

/** Index of the `>` that ends the tag starting at `i`, or -1. Quotes count only as attribute values. */
function tagEnd(html: string, i: number): number {
  let afterEquals = false;
  for (; i < html.length; i++) {
    const c = html.charAt(i);
    if (c === ">") return i;
    if (afterEquals && (c === '"' || c === "'")) {
      i = html.indexOf(c, i + 1);
      if (i === -1) return -1;
      afterEquals = false;
    } else if (c === "=") afterEquals = true;
    else if (!/\s/.test(c)) afterEquals = false;
  }
  return -1;
}

function hidingAttributes(tag: string): { style: string; hidden: boolean } {
  let style: string | null = null;
  let hidden = false;
  if (!/style|hidden/i.test(tag)) return { style: "", hidden };
  for (const m of tag.matchAll(/([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const name = (m[1] ?? "").toLowerCase();
    if (name === "style") style ??= decode(m[2] ?? m[3] ?? m[4] ?? "");
    else if (name === "hidden") hidden = true;
  }
  return { style: style ?? "", hidden };
}

function linkTarget(tag: string): string | null {
  const m = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
}

const near = (a: Rgb, b: Rgb) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 8);

function hiddenAs(c: Context): { technique: Technique; onlyIfRisky: boolean } | null {
  if (c.hides) return { technique: c.hides, onlyIfRisky: false };
  if (c.invisible) return { technique: "visibility", onlyIfRisky: false };
  if (c.tinyFont) return { technique: "font-size", onlyIfRisky: false };
  if (c.colour === "clear") return c.clipsToText ? null : { technique: "colour", onlyIfRisky: false };
  if (c.colour && c.background && c.background !== "unknown" && near(c.colour, c.background)) return { technique: "colour", onlyIfRisky: false };
  if (c.colour && c.background === null && c.colour.every((v) => v >= 248)) return { technique: "colour", onlyIfRisky: true };
  return null;
}

export function readHtml(html: string, tell?: (event: HtmlEvent) => void): HtmlText {
  let visible = "";
  let hidden = "";
  const regions: HiddenRegion[] = [];
  let joined = false; // no visible text since the last hidden text
  const stack: { name: string; context: Context }[] = [];
  const open = new Map<string, number>();
  const styles = new Map<string, StyleFacts>();
  let context = ROOT;

  const addHidden = (text: string, technique: Technique, onlyIfRisky: boolean, start: number, end: number) => {
    if (!joined && hidden !== "") hidden += "\n";
    const last = regions[regions.length - 1];
    const from = hidden.length;
    hidden += text;
    if (joined && last && last.technique === technique && last.onlyIfRisky === onlyIfRisky) {
      last.end = end;
      last.to = hidden.length;
    } else regions.push({ technique, start, end, from, to: hidden.length, onlyIfRisky });
    joined = true;
    tell?.({ kind: "hidden", text, region: regions.length - 1 });
  };
  const addText = (start: number, end: number) => {
    if (end <= start) return;
    const text = decode(html.slice(start, end));
    const how = hiddenAs(context);
    const blank = text.trim() === "";
    if (how && !blank) addHidden(text, how.technique, how.onlyIfRisky, start, end);
    else if (how) {
      hidden += joined ? " " : "";
      if (joined) tell?.({ kind: "hidden", text: " ", region: regions.length - 1 });
    } else {
      visible += text;
      tell?.({ kind: "seen", text });
      if (!blank) joined = false;
    }
  };
  const breakLine = (mark: string) => {
    if (hiddenAs(context)) {
      if (joined) hidden += mark;
    } else if (visible !== "" && !visible.endsWith("\n")) {
      visible += mark;
      tell?.({ kind: "break", text: mark });
    }
  };
  const popTo = (index: number) => {
    while (stack.length > index) {
      const f = stack.pop();
      if (f) open.set(f.name, (open.get(f.name) ?? 1) - 1);
      if (f?.name === "a") tell?.({ kind: "link-end" });
    }
    context = stack[stack.length - 1]?.context ?? ROOT;
  };
  const closeNearest = (names: readonly string[], stops: readonly string[], reach: number) => {
    if (!names.some((n) => (open.get(n) ?? 0) > 0)) return;
    for (let i = stack.length - 1; i >= 0 && i >= stack.length - reach; i--) {
      const name = stack[i]?.name ?? "";
      if (names.includes(name)) return popTo(i);
      if (stops.includes(name)) return;
    }
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      addText(i, html.length);
      break;
    }
    const next = html.charAt(lt + 1);
    if (next === "!" || next === "?") {
      addText(i, lt);
      const isComment = html.startsWith("<!--", lt);
      const close = html.indexOf(isComment ? "-->" : ">", lt + (isComment ? 4 : 2));
      const end = close === -1 ? html.length : close;
      if (isComment) {
        const body = html.slice(lt + 4, end);
        // Windows' clipboard markers, and Office's conditional comments.
        if (body.trim() !== "" && !/^\s*(?:Start|End)Fragment\s*$/.test(body) && !/^\s*\[(?:if|endif)/i.test(body)) {
          addHidden(` ${body} `, "comment", true, lt, Math.min(html.length, end + 3));
        }
      }
      i = close === -1 ? html.length : close + (isComment ? 3 : 1);
      continue;
    }
    const nameAt = next === "/" ? lt + 2 : lt + 1;
    const name = /^[a-z][a-z0-9:-]{0,40}/i.exec(html.slice(nameAt, nameAt + 41))?.[0].toLowerCase();
    if (!name) {
      addText(i, lt + 1); // a stray "<" is text
      i = lt + 1;
      continue;
    }
    addText(i, lt);
    const end = tagEnd(html, nameAt + name.length);
    if (end === -1) break; // cut off inside a tag: browsers drop it too
    i = end + 1;

    if (next === "/") {
      if (BLOCK.has(name)) breakLine("\n");
      closeNearest([name], [], stack.length);
      continue;
    }
    if (RAW.has(name)) {
      if (html.charAt(end - 1) === "/") continue;
      const closing = new RegExp(`</${name}[\\s/>]`, "gi");
      closing.lastIndex = i;
      const m = closing.exec(html);
      if (!m) break;
      const after = html.indexOf(">", m.index);
      i = after === -1 ? html.length : after + 1;
      continue;
    }
    if (BLOCK.has(name)) {
      closeNearest(["p"], ["table", "td", "th", "button"], 50);
      breakLine("\n");
    } else if (name === "br") breakLine("\n");
    else if (name === "td" || name === "th") breakLine("\t");
    const parents = REOPENS[name];
    if (parents) closeNearest(SAME_AS[name] ?? [name], parents, 50);
    if (VOID.has(name)) continue;
    // Only drawings and formulas have elements that close themselves; elsewhere browsers ignore the slash.
    const foreign = name === "svg" || name === "math" || (open.get("svg") ?? 0) > 0 || (open.get("math") ?? 0) > 0;
    if (foreign && html.charAt(end - 1) === "/") continue;

    if (tell && name === "a") tell({ kind: "link", href: linkTarget(html.slice(nameAt + name.length, end)) ?? "" });
    const { style, hidden: attribute } = hidingAttributes(html.slice(nameAt + name.length, end));
    let own = context;
    if (style !== "" || attribute) {
      let facts = styles.get(style);
      if (!facts) {
        facts = readStyle(style);
        if (styles.size < 500) styles.set(style, facts);
      }
      own = {
        hides: context.hides ?? facts.hides ?? (attribute ? "display" : null),
        invisible: facts.visibility === null ? context.invisible : facts.visibility === "hidden",
        tinyFont: facts.tinyFont ?? context.tinyFont,
        colour: facts.colour ?? context.colour,
        background: facts.background ?? context.background,
        clipsToText: facts.clipsToText || context.clipsToText,
      };
    }
    stack.push({ name, context: own });
    open.set(name, (open.get(name) ?? 0) + 1);
    context = own;
  }
  return { visible, hidden, regions };
}
