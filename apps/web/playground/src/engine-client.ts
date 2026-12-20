// The page side of the engine: starts the worker, sends one request at a time,
// and stops the worker if a request takes longer than the time limit.

import type { EngineResponse } from "./engine-host.ts";
import type { RulePackInfo } from "../../../../packages/core/src/index.ts";
import { TIMEOUT_MS, type SaferKind } from "./view.ts";

export type ClientResult =
  | EngineResponse
  | { id: number; kind: "timeout" }
  | { id: number; kind: "cancelled" };

interface Pending {
  id: number;
  resolve: (r: ClientResult) => void;
  timer: number;
}

/** Loading the worker's modules can be slow on a phone; that is not a slow scan. */
const STARTUP_LIMIT_MS = 10_000;

export class EngineClient {
  private worker: Worker | null = null;
  private starting: Promise<RulePackInfo[]> | null = null;
  private pending: Pending | null = null;
  private nextId = 1;
  private latest = 0;

  /** Starts the worker if needed and resolves with the bundled rule packs. */
  start(): Promise<RulePackInfo[]> {
    if (this.starting) return this.starting;
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    const id = this.nextId++;
    this.worker = worker;
    this.starting = new Promise<RulePackInfo[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.reset();
        reject(new Error("E_WORKER_START"));
      }, STARTUP_LIMIT_MS);
      worker.onmessage = (event: MessageEvent<EngineResponse>) => {
        if (event.data.id !== id) return;
        clearTimeout(timer);
        worker.onmessage = (e: MessageEvent<EngineResponse>) => this.settle(e.data);
        if (event.data.kind === "ready") resolve(event.data.packs);
        else {
          this.reset();
          reject(new Error("E_WORKER_START"));
        }
      };
      worker.onerror = (event) => {
        event.preventDefault();
        clearTimeout(timer);
        this.reset();
        reject(new Error("E_WORKER_START"));
      };
      worker.postMessage({ id, kind: "ping" });
    });
    // A failed start is retried on the next request.
    this.starting.catch(() => undefined);
    return this.starting;
  }

  /**
   * Sends a scan or safer-copy request. A newer request cancels an older one. If
   * the worker does not answer within TIMEOUT_MS it is stopped and replaced,
   * and the result is "timeout".
   */
  async request(kind: "scan" | SaferKind, text: string): Promise<ClientResult> {
    const ticket = ++this.latest;
    this.cancel();
    try {
      await this.start();
    } catch {
      return { id: -1, kind: "error", code: "E_WORKER_START" };
    }
    const worker = this.worker;
    if (ticket !== this.latest) return { id: -1, kind: "cancelled" };
    if (!worker) return { id: -1, kind: "error", code: "E_WORKER" };

    worker.onerror = (event) => {
      event.preventDefault();
      this.fail("E_WORKER");
    };
    const id = this.nextId++;
    return new Promise<ClientResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending = null;
        this.reset();
        resolve({ id, kind: "timeout" });
      }, TIMEOUT_MS);
      this.pending = { id, resolve, timer };
      worker.postMessage({ id, kind, text });
    });
  }

  /** Drops the request in flight, if any. Its worker may still be busy, so it is replaced. */
  cancel(): void {
    const p = this.pending;
    if (!p) return;
    clearTimeout(p.timer);
    this.pending = null;
    this.reset();
    p.resolve({ id: p.id, kind: "cancelled" });
  }

  private settle(response: EngineResponse): void {
    const p = this.pending;
    if (!p || response.id !== p.id) return;
    clearTimeout(p.timer);
    this.pending = null;
    p.resolve(response);
  }

  private fail(code: string): void {
    const p = this.pending;
    this.pending = null;
    this.reset();
    if (!p) return;
    clearTimeout(p.timer);
    p.resolve({ id: p.id, kind: "error", code });
  }

  private reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.starting = null;
  }
}
