// The engine side of the playground: runs inside the Web Worker. Kept free of
// worker and DOM APIs so the tests can call it directly in Node.
//
// Responses carry findings (offsets only) and, for the safer copies, the
// safer text. Every safer copy has its secrets redacted first, so Copy
// defanged and Copy cleaned never put a secret back on the clipboard. Errors
// carry a fixed code and nothing else (architecture 3.4).

import { applyRemedy, CoreError, rulePacks, scan } from "../../../../packages/core/src/index.ts";
import type { RulePackInfo, ScanResult } from "../../../../packages/core/src/index.ts";
import { TIMEOUT_MS, type SaferKind } from "./view.ts";

const SAFER: readonly string[] = ["redact", "defang", "clean"];

/**
 * The engine's own default budget (50 ms) is for the extension's synchronous
 * paste handler. Here the engine runs in a worker that the page stops after
 * TIMEOUT_MS, so it may use most of that time; a cold first scan on a slow
 * machine would otherwise skip rules and report "Cut short" needlessly.
 */
const OPTIONS = { budgetMs: TIMEOUT_MS - 50 };

export type EngineRequest =
  | { id: number; kind: "ping" }
  | { id: number; kind: "scan"; text: string }
  | { id: number; kind: SaferKind; text: string };

export type EngineResponse =
  | { id: number; kind: "ready"; packs: RulePackInfo[] }
  | { id: number; kind: "scan"; result: ScanResult }
  | { id: number; kind: SaferKind; text: string; changes: number; rescan: ScanResult }
  | { id: number; kind: "error"; code: string };

const CONTEXT = { surface: "playground" } as const;

function parse(data: unknown): EngineRequest | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  if (typeof d["id"] !== "number" || !Number.isInteger(d["id"])) return null;
  const id = d["id"];
  if (d["kind"] === "ping") return { id, kind: "ping" };
  if (d["kind"] === "scan" && typeof d["text"] === "string") return { id, kind: "scan", text: d["text"] };
  if (typeof d["kind"] === "string" && SAFER.includes(d["kind"]) && typeof d["text"] === "string") {
    return { id, kind: d["kind"] as SaferKind, text: d["text"] };
  }
  return null;
}

function idOf(data: unknown): number {
  const id = typeof data === "object" && data !== null ? (data as Record<string, unknown>)["id"] : undefined;
  return typeof id === "number" && Number.isInteger(id) ? id : -1;
}

export function handleRequest(data: unknown): EngineResponse {
  const req = parse(data);
  if (!req) return { id: idOf(data), kind: "error", code: "E_REQUEST" };
  try {
    switch (req.kind) {
      case "ping":
        return { id: req.id, kind: "ready", packs: rulePacks.map((p) => ({ ...p, ruleIds: [...p.ruleIds] })) };
      case "scan":
        return { id: req.id, kind: "scan", result: scan({ text: req.text, context: CONTEXT }, OPTIONS) };
      case "redact":
      case "defang":
      case "clean": {
        // Scan again here rather than trusting findings sent from the page,
        // so a remedy always matches the text it is applied to.
        const { findings } = scan({ text: req.text, context: CONTEXT }, OPTIONS);
        const redacted = applyRemedy(req.text, findings, "redact", OPTIONS);
        if (req.kind === "redact") {
          return { id: req.id, kind: "redact", text: redacted.text, changes: redacted.changes.length, rescan: redacted.rescan };
        }
        const safer = applyRemedy(redacted.text, redacted.rescan.findings, req.kind, OPTIONS);
        const changes = redacted.changes.length + safer.changes.length;
        return { id: req.id, kind: req.kind, text: safer.text, changes, rescan: safer.rescan };
      }
    }
  } catch (error) {
    return { id: req.id, kind: "error", code: error instanceof CoreError ? error.code : "E_INTERNAL" };
  }
}
