/**
 * The scene's render worker: the arithmetic of every buffer the scene plays (`coldRenders.ts`), off the page's thread. A module worker
 * that Vite bundles from the `new Worker(new URL(...), { type: "module" })` in `coldRenderWorker.ts`; it is made once for the cold open
 * and ended with it. A ready word once its module is loaded; then one request, the whole queue; each render posted back as it is done,
 * its channels handed over, and a busy word every `BUSY_MS` of its own clock while one is under way, so the page's deadline knows it is
 * working.
 */
import { READY_WORD, serveRenders, type RenderRequest } from "./coldRenders.js";
import { PAGE_CLOCK } from "./renderSlices.js";

const scope = self as unknown as { onmessage: ((e: MessageEvent<RenderRequest>) => void) | null; postMessage(message: unknown, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  serveRenders(e.data, (reply, transfer) => scope.postMessage(reply, transfer), PAGE_CLOCK);
};
// Loaded: the page's deadlines count from this word.
scope.postMessage(READY_WORD, []);
