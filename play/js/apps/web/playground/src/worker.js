import { handleRequest } from "./engine-host.js";
const scope = self;
scope.onmessage = (event) => {
    scope.postMessage(handleRequest(event.data));
};
scope.onerror = (event) => {
    event.preventDefault();
};
