import { TIMEOUT_MS } from "./view.js";
const STARTUP_LIMIT_MS = 10_000;
export class EngineClient {
    worker = null;
    starting = null;
    pending = null;
    nextId = 1;
    latest = 0;
    start() {
        if (this.starting)
            return this.starting;
        const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
        const id = this.nextId++;
        this.worker = worker;
        this.starting = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.reset();
                reject(new Error("E_WORKER_START"));
            }, STARTUP_LIMIT_MS);
            worker.onmessage = (event) => {
                if (event.data.id !== id)
                    return;
                clearTimeout(timer);
                worker.onmessage = (e) => this.settle(e.data);
                if (event.data.kind === "ready")
                    resolve(event.data.packs);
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
        this.starting.catch(() => undefined);
        return this.starting;
    }
    async request(kind, text) {
        const ticket = ++this.latest;
        this.cancel();
        try {
            await this.start();
        }
        catch {
            return { id: -1, kind: "error", code: "E_WORKER_START" };
        }
        const worker = this.worker;
        if (ticket !== this.latest)
            return { id: -1, kind: "cancelled" };
        if (!worker)
            return { id: -1, kind: "error", code: "E_WORKER" };
        worker.onerror = (event) => {
            event.preventDefault();
            this.fail("E_WORKER");
        };
        const id = this.nextId++;
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pending = null;
                this.reset();
                resolve({ id, kind: "timeout" });
            }, TIMEOUT_MS);
            this.pending = { id, resolve, timer };
            worker.postMessage({ id, kind, text });
        });
    }
    cancel() {
        const p = this.pending;
        if (!p)
            return;
        clearTimeout(p.timer);
        this.pending = null;
        this.reset();
        p.resolve({ id: p.id, kind: "cancelled" });
    }
    settle(response) {
        const p = this.pending;
        if (!p || response.id !== p.id)
            return;
        clearTimeout(p.timer);
        this.pending = null;
        p.resolve(response);
    }
    fail(code) {
        const p = this.pending;
        this.pending = null;
        this.reset();
        if (!p)
            return;
        clearTimeout(p.timer);
        p.resolve({ id: p.id, kind: "error", code });
    }
    reset() {
        this.worker?.terminate();
        this.worker = null;
        this.starting = null;
    }
}
