/**
 * The scene's render worker, from the page's side: made once for the cold open, at its bus's unlock (`coldQueue.ts`'s `sceneRunner`),
 * asked for every render of the queue at once, and ended with the scene. It is never made in play or on the title page.
 *
 * What it hands back is kept until the queue comes to it (`take`); a render it has not yet handed back is waited for (null). Where there is
 * no worker (a browser that refuses one, a test in Node), where it cannot be made, where it fails, or for a render it could not do, the
 * page renders it itself (undefined), a slice a frame.
 */
import { renderName, type ColdRender } from "./coldQueue.js";
import type { RenderReply, RenderRequest } from "./coldRenders.js";
import type { Stereo } from "./sound/dsp.js";

/** As much of a worker as the scene uses. */
export type RenderWorker = {
  postMessage(request: RenderRequest): void;
  terminate(): void;
  onmessage: ((e: { data: RenderReply }) => void) | null;
  onerror: ((e: unknown) => void) | null;
};

/** The page's render worker, or null where the page has no workers. */
export const COLD_RENDER_WORKER: (() => RenderWorker) | null =
  typeof Worker === "function" ? () => new Worker(new URL("./coldRender.worker.ts", import.meta.url), { type: "module", name: "cold-open-renders" }) as unknown as RenderWorker : null;

export type Renders = {
  /** A render's samples: the worker's, null while it is still to hand them back, undefined where the page is to render them itself. */
  take(r: ColdRender): readonly Stereo[] | null | undefined;
  /** A render the page is done with: let go. */
  drop(r: ColdRender): void;
  /** The worker ended (the scene's end). */
  end(): void;
};

/** The worker made and asked for `request`; null where it cannot be made or asked. */
export function createRenders(request: RenderRequest, make: () => RenderWorker): Renders | null {
  let worker: RenderWorker;
  try {
    worker = make();
  } catch {
    return null;
  }
  const at = new Map<string, number>();
  request.jobs.forEach(({ r }, i) => at.set(renderName(r), i));
  /** What it handed back, by its place in the request (null: it could not render it, or the page is done with it). */
  const got = new Map<number, readonly Stereo[] | null>();
  let failed = false;
  const end = (): void => {
    failed = true;
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
  };
  worker.onmessage = (e) => void got.set(e.data.at, e.data.samples);
  worker.onerror = () => {
    console.warn("The opening's render worker failed: the page renders the rest.");
    end();
  };
  try {
    worker.postMessage(request);
  } catch {
    end();
    return null;
  }
  return {
    take(r) {
      const i = at.get(renderName(r));
      if (i === undefined) return undefined;
      if (got.has(i)) return got.get(i) ?? undefined;
      return failed ? undefined : null;
    },
    drop(r) {
      const i = at.get(renderName(r));
      if (i !== undefined) got.set(i, null);
    },
    end,
  };
}
