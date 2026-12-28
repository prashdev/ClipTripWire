// SYNTHETIC: measures what the browser puts in a paste event when copied HTML
// holds hidden text (docs/html-hidden-text-spike.md). A measurement, not a
// detector and not part of the extension.
//
//   node apps/extension/harness/html-copy.ts            summary tables
//   node apps/extension/harness/html-copy.ts --json     every raw value
//
// Runs Google Chrome headless with a fresh profile (SPIKE_BROWSER picks
// another Chromium browser) on pages/html-copy.html, served from 127.0.0.1
// with every other host mapped to "not found". Copies and pastes use the
// browser's own clipboard commands. Nothing is written to disk: the results
// go to standard output, and all of them are made-up samples.

import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Browser } from "./cdp.ts";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EXECUTABLE = process.env["SPIKE_BROWSER"] ?? CHROME;
const PORT = Number(process.env["SPIKE_PORT"] ?? 4177);
const PAGE = join(import.meta.dirname, "pages", "html-copy.html");

interface Row {
  id: string;
  label: string;
  how: string;
  trusted: boolean;
  types: string[];
  plain: string;
  html: string;
  where: string;
  inHtmlText: boolean;
  allText: string;
  visibleText: string;
  probeInVisible: boolean;
  reasons: string[];
  htmlWordsNotInPlain: string[];
  plainWordsNotVisible: string[];
  ok: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Windows counts every clipboard change. Comparing the count shows whether the run touched the real clipboard, without reading it. */
function clipboardChanges(): string {
  const script =
    "Add-Type -Name C -Namespace W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern uint GetClipboardSequenceNumber();'; [W.C]::GetClipboardSequenceNumber()";
  return spawnSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).stdout.trim();
}

const server = createServer((req, res) => {
  if (req.url !== "/html-copy.html") {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(readFileSync(PAGE));
});

async function main(): Promise<void> {
  if (!existsSync(EXECUTABLE)) throw new Error("browser not found; set SPIKE_BROWSER");
  await new Promise<void>((r) => server.listen(PORT, "127.0.0.1", () => r()));
  const before = clipboardChanges();
  const profile = mkdtempSync(join(tmpdir(), "ctw-html-copy-"));
  const browser = new Browser(EXECUTABLE, [
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--remote-debugging-pipe",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "about:blank",
  ]);
  const rows: Row[] = [];
  let product = "";
  try {
    product = String((await browser.send("Browser.getVersion"))["product"]);
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const page = async (expression: string): Promise<any> => {
      const r = await browser.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true }, sessionId);
      if (r["exceptionDetails"]) throw new Error(String(r["exceptionDetails"].exception?.description ?? r["exceptionDetails"].text));
      return r["result"]?.value;
    };
    const key = async (letter: "c" | "v", command: string) => {
      const base = { key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter === "c" ? 67 : 86, modifiers: 2 };
      await browser.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base, commands: [command] }, sessionId);
      await browser.send("Input.dispatchKeyEvent", { type: "keyUp", ...base }, sessionId);
    };
    const errors: string[] = [];
    browser.on((m, p) => {
      if (m === "Runtime.exceptionThrown") errors.push(String(p["exceptionDetails"].exception?.description ?? p["exceptionDetails"].text).slice(0, 300));
    });
    await browser.send("Runtime.enable", {}, sessionId);
    await browser.send("Page.enable", {}, sessionId);
    const loaded = browser.waitFor((m, _p, s) => m === "Page.loadEventFired" && s === sessionId);
    await browser.send("Page.navigate", { url: `http://127.0.0.1:${PORT}/html-copy.html` }, sessionId);
    await loaded;
    await browser.send("Page.bringToFront", {}, sessionId);
    await browser.send("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId);

    const ids = (await page("__ids")) as { id: string }[];
    for (const how of ["selection", "copy handler", "clipboard.write"] as const) {
      for (const { id } of ids) {
        const arg = JSON.stringify(id);
        if (how === "selection") {
          await page(`__select(${arg})`);
          await key("c", "copy");
        } else await page(how === "copy handler" ? `__scriptedCopy(${arg})` : `__asyncCopy(${arg})`);
        await page("__last = null; __focusTarget()");
        await key("v", "paste");
        let row: Row | null = null;
        for (let i = 0; i < 40 && !row; i++) {
          row = (await page("__last")) as Row | null;
          if (!row) await sleep(25);
        }
        if (!row) throw new Error(`no paste event for ${id} (${how}); page errors: ${errors.join(" | ") || "none"}`);
        rows.push(row);
      }
    }
  } finally {
    await browser.close();
    server.close();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
  }

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ product, rows }, null, 2));
    return;
  }
  const changed = rows.filter((r) => !r.ok).map((r) => `${r.id} (${r.how})`);
  console.log(`As recorded in the spike: ${rows.length - changed.length} of ${rows.length}${changed.length ? `; different: ${changed.join(", ")}` : ""}.`);
  console.log(`Browser: ${product}. System clipboard changed during the run: ${before === clipboardChanges() ? "no" : "yes"}.`);
  for (const how of ["selection", "copy handler", "clipboard.write"]) {
    console.log(`\n### Copied by ${how}\n`);
    console.log("| Sample | Types | Probe is in | In the HTML's text nodes | Visible-only extraction keeps it | Left out because | HTML words not in plain text |");
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
    for (const r of rows.filter((x) => x.how === how)) {
      const yes = (b: boolean) => (b ? "yes" : "no");
      console.log(`| ${r.label} | ${r.types.join(", ")} | ${r.where} | ${yes(r.inHtmlText)} | ${yes(r.probeInVisible)} | ${r.reasons.join(", ") || "-"} | ${r.htmlWordsNotInPlain.join(" ") || "-"} |`);
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
  server.close();
});
