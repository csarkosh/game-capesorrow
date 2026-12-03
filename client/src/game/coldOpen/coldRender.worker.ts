/**
 * The scene's render worker: the arithmetic of every buffer the scene plays (`coldRenders.ts`), off the page's thread. A module worker
 * that Vite bundles from the `new Worker(new URL(...), { type: "module" })` in `coldRenderWorker.ts`; it is made once for the cold open
 * and ended with it. One request, the whole queue; each render posted back as it is done, its channels handed over.
 */
import { serveRenders, type RenderRequest } from "./coldRenders.js";

const scope = self as unknown as { onmessage: ((e: MessageEvent<RenderRequest>) => void) | null; postMessage(message: unknown, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  serveRenders(e.data, (reply, transfer) => scope.postMessage(reply, transfer));
};
