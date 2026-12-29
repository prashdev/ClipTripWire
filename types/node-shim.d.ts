// Minimal type declarations for the parts of Node.js that tests and tools
// use. This replaces @types/node so the project has no extra dependency
// (decision D2). It is deliberately NOT included when type checking
// packages/core/src or the playground's browser code, so that code cannot
// use any of these APIs.

declare module "node:test" {
  type Fn = () => void | Promise<void>;
  export function describe(name: string, fn: Fn): void;
  export function it(name: string, fn: Fn): void;
  export function test(name: string, fn: Fn): void;
  export function before(fn: Fn): void;
  export function after(fn: Fn): void;
}

declare module "node:assert/strict" {
  interface Assert {
    (value: unknown, message?: string): asserts value;
    ok(value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    notDeepEqual(actual: unknown, expected: unknown, message?: string): void;
    match(value: string, regexp: RegExp, message?: string): void;
    doesNotMatch(value: string, regexp: RegExp, message?: string): void;
    throws(fn: () => unknown, expected?: unknown, message?: string): void;
    fail(message?: string): never;
  }
  const assert: Assert;
  export default assert;
}

declare module "node:fs" {
  export function readFileSync(path: string | URL, encoding: "utf8"): string;
  export function readFileSync(path: string | URL): Uint8Array;
  export function writeFileSync(path: string | URL, data: string, encoding: "utf8"): void;
  export function writeFileSync(path: string | URL, data: Uint8Array | string): void;
  export function readdirSync(path: string | URL, options: { recursive: true }): string[];
  export function readdirSync(path: string | URL): string[];
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, options: { recursive: true }): void;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, options: { recursive: true; force: true }): void;
  export function copyFileSync(from: string, to: string): void;
  export function statSync(path: string): { isFile(): boolean; isDirectory(): boolean; size: number };
}

declare module "node:zlib" {
  export function deflateSync(data: Uint8Array, options?: { level?: number }): Uint8Array;
  export function deflateRawSync(data: Uint8Array, options?: { level?: number }): Uint8Array;
  export function inflateRawSync(data: Uint8Array): Uint8Array;
}

declare module "node:crypto" {
  interface Hash {
    update(data: Uint8Array | string): Hash;
    digest(encoding: "hex"): string;
  }
  export function createHash(algorithm: "sha256"): Hash;
}

declare module "node:path" {
  export function join(...parts: string[]): string;
  export function dirname(path: string): string;
  export function resolve(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function extname(path: string): string;
  export function normalize(path: string): string;
  export const sep: string;
}

declare module "node:child_process" {
  export function spawnSync(
    command: string,
    args: string[],
    options: { encoding: "utf8"; cwd?: string },
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
  export interface ReadableStream {
    setEncoding(encoding: "utf8"): void;
    on(event: "data", fn: (chunk: string) => void): void;
  }
  export interface WritableStream {
    write(data: string): boolean;
  }
  export interface ChildProcess {
    readonly stdio: (ReadableStream | WritableStream | null)[];
    readonly exitCode: number | null;
    on(event: "exit", fn: () => void): void;
    kill(): boolean;
  }
  export function spawn(command: string, args: string[], options: { stdio: string[] }): ChildProcess;
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:vm" {
  export function runInNewContext(code: string, context: object): unknown;
}

declare module "node:http" {
  interface IncomingMessage {
    url?: string;
    method?: string;
  }
  interface ServerResponse {
    writeHead(status: number, headers?: Record<string, string>): ServerResponse;
    end(body?: string | Uint8Array): void;
  }
  interface Server {
    listen(port: number, host: string, callback: () => void): void;
    close(): void;
  }
  export function createServer(handler: (req: IncomingMessage, res: ServerResponse) => void): Server;
}

interface ImportMeta {
  readonly url: string;
  readonly dirname: string;
  /** True when this module is the entry point, as in `node file.ts`. */
  readonly main: boolean;
}

declare var performance: { now(): number };

declare class TextEncoder {
  encode(input?: string): Uint8Array;
}
declare class TextDecoder {
  decode(input?: Uint8Array): string;
}

declare function setTimeout(fn: (...args: never[]) => void, ms?: number): number;
declare function clearTimeout(id: number | undefined): void;

declare var console: {
  log(...args: unknown[]): void;
  error(...args: unknown[]): void;
};

declare var process: {
  argv: string[];
  exitCode: number | undefined;
  execPath: string;
  env: Record<string, string | undefined>;
  cwd(): string;
};

/** Decodes base64; built into Node. */
declare function atob(data: string): string;
