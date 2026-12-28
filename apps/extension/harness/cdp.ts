// A minimal Chrome DevTools Protocol client over --remote-debugging-pipe:
// the browser reads commands from file descriptor 3 and writes replies to
// file descriptor 4, as NUL-terminated JSON. No port is opened and no
// dependency is needed.

import { spawn, type ChildProcess, type ReadableStream, type WritableStream } from "node:child_process";

// Protocol replies are loosely typed on purpose: this is a test harness.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
interface Pending {
  resolve(value: Json): void;
  reject(error: Error): void;
}

export class Browser {
  private readonly child: ChildProcess;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Set<(method: string, params: Json, sessionId?: string) => void>();
  private buffer = "";
  readonly exited: Promise<void>;

  constructor(executable: string, args: string[]) {
    this.child = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
    const out = this.child.stdio[4] as ReadableStream;
    out.setEncoding("utf8");
    out.on("data", (chunk: string) => this.receive(chunk));
    this.exited = new Promise((resolve) => this.child.on("exit", () => resolve()));
  }

  private receive(chunk: string): void {
    this.buffer += chunk;
    let end: number;
    while ((end = this.buffer.indexOf("\0")) !== -1) {
      const message = JSON.parse(this.buffer.slice(0, end)) as Json;
      this.buffer = this.buffer.slice(end + 1);
      const id = message["id"];
      if (typeof id === "number") {
        const p = this.pending.get(id);
        this.pending.delete(id);
        const error = message["error"] as Json | undefined;
        if (error) p?.reject(new Error(String(error["message"])));
        else p?.resolve((message["result"] as Json) ?? {});
      } else {
        for (const l of this.listeners) l(String(message["method"]), (message["params"] as Json) ?? {}, message["sessionId"] as string | undefined);
      }
    }
  }

  send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    const id = this.nextId++;
    const message: Json = { id, method, params };
    if (sessionId) message["sessionId"] = sessionId;
    (this.child.stdio[3] as WritableStream).write(JSON.stringify(message) + "\0");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`timeout: ${method}`));
      }, 20_000);
      // Clear the timer on a reply, or it keeps the process alive after the work is done.
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  on(listener: (method: string, params: Json, sessionId?: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  waitFor(predicate: (method: string, params: Json, sessionId?: string) => boolean, ms = 10_000): Promise<Json> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error("timeout waiting for event"));
      }, ms);
      const off = this.on((method, params, sessionId) => {
        if (predicate(method, params, sessionId)) {
          clearTimeout(timer);
          off();
          resolve(params);
        }
      });
    });
  }

  async close(): Promise<void> {
    await this.send("Browser.close").catch(() => undefined);
    await Promise.race([this.exited, new Promise((r) => setTimeout(r, 5000))]);
    if (this.child.exitCode === null) this.child.kill();
  }
}
