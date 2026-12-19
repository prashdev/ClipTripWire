// Web Worker entry point. The engine runs here so a slow scan never freezes
// the page, and the page can stop it with terminate() (architecture 9).

import { handleRequest } from "./engine-host.ts";

interface WorkerScope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: Event) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  scope.postMessage(handleRequest(event.data));
};

// Keep uncaught errors out of the console: they could quote what was passed in.
scope.onerror = (event) => {
  event.preventDefault();
};
