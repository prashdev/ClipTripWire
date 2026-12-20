// Serves the spike's test pages on http://127.0.0.1:4176 for a manual run.
//   node apps/extension/harness/serve.ts
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PAGES = join(import.meta.dirname, "pages");
const PORT = 4176;

createServer((req, res) => {
  const name = (req.url ?? "/").split("?")[0]?.replace(/^\/+/, "") || "fields.html";
  const file = join(PAGES, name);
  if (!/^[a-z-]+\.html$/.test(name) || !existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(readFileSync(file));
}).listen(PORT, "127.0.0.1", () => console.log(`Test pages at http://127.0.0.1:${PORT}/fields.html`));
