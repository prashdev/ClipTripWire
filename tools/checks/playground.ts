// Build-time guards for the web playground (docs/architecture.md section 6.3,
// decision D3). Used by tools/build/playground.ts, which fails the build on
// any issue, and by the playground tests.
//
// These are deliberately simple text checks over our own small files. They
// are a tripwire for a change that weakens the page, not a general HTML or
// JavaScript parser.

/** The policy from architecture section 6.3. The page may be stricter, never looser. */
export const REQUIRED_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** For each directive the page must have: the sources it may list. */
const REQUIRED_DIRECTIVES: Record<string, readonly string[]> = {
  "default-src": ["'none'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "img-src": ["'self'", "data:"],
  "connect-src": ["'none'"],
  "form-action": ["'none'"],
  "base-uri": ["'none'"],
};

/** Directives that may be added to make the policy stricter, and the sources each may list. */
const OPTIONAL_DIRECTIVES: Record<string, readonly string[]> = {
  "worker-src": ["'self'", "'none'"],
  "child-src": ["'self'", "'none'"],
  "frame-src": ["'none'"],
  "frame-ancestors": ["'none'"],
  "font-src": ["'none'"],
  "media-src": ["'none'"],
  "object-src": ["'none'"],
  "manifest-src": ["'none'"],
  "prefetch-src": ["'none'"],
  "upgrade-insecure-requests": [],
  "block-all-mixed-content": [],
};

function parsePolicy(policy: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    const name = tokens.shift()?.toLowerCase();
    if (name && !out.has(name)) out.set(name, tokens);
  }
  return out;
}

/** Returns issues with the page's CSP; empty means it is the required policy or stricter. */
export function checkCsp(html: string): string[] {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1];
  if (head === undefined) return ["no <head> element"];
  const first = /<([a-z]+)\b[^>]*>/i.exec(head);
  const metaCsp = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/i.exec(head);
  if (!metaCsp) return ["no Content-Security-Policy meta element in <head>"];
  const issues: string[] = [];
  if (!first || first.index !== metaCsp.index) {
    issues.push("the Content-Security-Policy meta element must be the first element in <head>");
  }

  const policy = parsePolicy(metaCsp[1] ?? "");
  for (const [name, allowed] of Object.entries(REQUIRED_DIRECTIVES)) {
    const sources = policy.get(name);
    if (!sources) {
      issues.push(`${name} is missing`);
      continue;
    }
    if (sources.length === 0) issues.push(`${name} lists no sources`);
    for (const s of sources) {
      if (!allowed.includes(s)) issues.push(`${name} must not allow ${s}`);
    }
    if (sources.includes("'none'") && sources.length > 1) issues.push(`${name} mixes 'none' with other sources`);
  }
  for (const [name, sources] of policy) {
    if (name in REQUIRED_DIRECTIVES) continue;
    const allowed = OPTIONAL_DIRECTIVES[name];
    if (!allowed) {
      issues.push(`${name} is not an allowed directive`);
      continue;
    }
    for (const s of sources) {
      if (!allowed.includes(s)) issues.push(`${name} must not allow ${s}`);
    }
  }
  return issues;
}

const ALLOWED_ABSOLUTE_URL = /^https:\/\/(?:github\.com\/prashdev\/ClipTripWire(?:[/#][^"\s]*)?|cliptripwire\.pages\.dev\/(?:privacy\/|play\/)?)$/;

/** ClipTripwire's own page in the Chrome Web Store: the only store address a link may point to. */
export const STORE_URL = "https://chromewebstore.google.com/detail/iloflgelfkjibpeoljnnhdhknlbilkgk";

/** Inline code, external resources and other things the playground page must not have. */
export function checkHtml(html: string): string[] {
  const issues: string[] = [];
  if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(html)) issues.push("inline <script>");
  if (/<style\b/i.test(html)) issues.push("inline <style> element");
  if (/\sstyle\s*=/i.test(html)) issues.push("style attribute");
  if (/\son[a-z]+\s*=/i.test(html)) issues.push("event handler attribute");
  if (/<(?:form|iframe|frame|object|embed|base|audio|video|source|track|portal)\b/i.test(html)) {
    issues.push("form, frame, embed, base or media element");
  }
  for (const m of html.matchAll(/<(script|img|link)\b[^>]*\b(?:src|href)="([^"]*)"/gi)) {
    const tag = (m[1] ?? "").toLowerCase();
    const url = m[2] ?? "";
    const isCanonical = tag === "link" && /\brel="canonical"/i.test(m[0]) && ALLOWED_ABSOLUTE_URL.test(url);
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) && !isCanonical) issues.push(`<${tag}> loads ${url}`);
  }
  for (const m of html.matchAll(/<link\b[^>]*\brel="([^"]*)"/gi)) {
    const rel = (m[1] ?? "").toLowerCase();
    if (/preconnect|dns-prefetch|prefetch|preload|prerender|modulepreload|manifest/.test(rel)) issues.push(`<link rel="${rel}">`);
  }
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi)) {
    const url = m[1] ?? "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !ALLOWED_ABSOLUTE_URL.test(url) && url !== STORE_URL) issues.push(`link to ${url}`);
  }
  return issues;
}

/**
 * Patterns that must not appear in playground source or in any shipped
 * script: network calls, storage, logging, navigation built from page data,
 * and ways to inject markup or code. Each is a tripwire, so one false alarm
 * costs a rename; one miss could send a clip away.
 */
const FORBIDDEN: readonly [RegExp, string][] = [
  [/\bfetch\s*\(/, "fetch"],
  [/\bXMLHttpRequest\b/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bsendBeacon\b/, "sendBeacon"],
  [/\bimportScripts\b/, "importScripts"],
  [/\bimport\s*\(/, "dynamic import()"],
  [/\bconsole\s*\./, "console"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bsessionStorage\b/, "sessionStorage"],
  [/\bindexedDB\b/, "indexedDB"],
  [/\bcaches\s*\./, "Cache Storage"],
  [/\bcookie\b/, "cookies"],
  [/\bserviceWorker\b/, "service workers"],
  [/\bRTCPeerConnection\b/, "WebRTC"],
  [/\blocation\b/, "location"],
  [/\bwindow\s*\.\s*open\b|\bopen\s*\(\s*["'`]?https?:/, "window.open"],
  [/\.\s*href\s*=|setAttribute\s*\(\s*["'](?:href|src|action|formaction|style)["']/, "computed href, src or style"],
  [/\.\s*src\s*=/, "computed src"],
  [/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b|\bdocument\s*\.\s*write\b/, "markup injection"],
  [/\beval\s*\(|\bnew\s+Function\b/, "eval"],
  [/\.\s*style\s*[.=[]/, "inline style"],
  [/\bpostMessage\s*\([^)]*,\s*["'`]\*/, "postMessage to any origin"],
];

/** Returns issues found in one file's text. */
export function checkSource(source: string, file: string): string[] {
  const issues: string[] = [];
  const lines = source.split("\n");
  lines.forEach((line, i) => {
    for (const [pattern, name] of FORBIDDEN) {
      if (pattern.test(line)) issues.push(`${file}:${i + 1}: ${name}`);
    }
  });
  return issues;
}
