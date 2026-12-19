// Local preview of the site as GitHub Pages lays it out: the landing page at
// /ClipTripWire/ and a fresh playground build at /ClipTripWire/play/.
//
//   node tools/dev/serve.ts [port]     default 4173, bound to 127.0.0.1 only
//
// Development only. It serves files and nothing else, and logs no request
// paths or bodies.

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { buildPlayground } from "../build/playground.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PLAY_OUT = join(ROOT, "dist", "play");
const PORT = Number(process.argv[2] ?? 4173);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function resolveFile(urlPath: string): string | null {
  const path = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const mounts: [string, string][] = [
    ["/ClipTripWire/play/", PLAY_OUT],
    ["/ClipTripWire/", join(ROOT, "ClipTripWire")],
  ];
  for (const [prefix, dir] of mounts) {
    if (!path.startsWith(prefix)) continue;
    const file = normalize(join(dir, path.slice(prefix.length)));
    if (!file.startsWith(dir + sep) && file !== dir) return null;
    const candidate = existsSync(file) && statSync(file).isDirectory() ? join(file, "index.html") : file;
    return existsSync(candidate) && statSync(candidate).isFile() ? candidate : null;
  }
  return null;
}

buildPlayground(PLAY_OUT);

createServer((req, res) => {
  if (req.url === "/" || req.url === "/ClipTripWire" || req.url === "/ClipTripWire/play") {
    res.writeHead(302, { location: req.url === "/ClipTripWire/play" ? "/ClipTripWire/play/" : "/ClipTripWire/" });
    res.end();
    return;
  }
  const file = req.method === "GET" ? resolveFile(req.url ?? "/") : null;
  if (!file) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Playground preview: http://127.0.0.1:${PORT}/ClipTripWire/play/`);
});
