/**
 * The scene's render worker, from the page's side: made once for the cold open, at its bus's unlock (`coldQueue.ts`'s `sceneRunner`),
 * asked for every render of the queue at once, and ended with the scene. It is never made in play or on the title page.
 *
 * What it hands back is kept until the queue comes to it (`take`); a render it has not yet handed back is waited for (null). Where there is
 * no worker (a browser that refuses one, a test in Node), where it cannot be made, where it fails (an error, or a reply that cannot be
 * read), or for a render it could not do, the page renders it itself (undefined), a slice a frame.
 *
 * **Its deadline**: the queue waits on a render no longer than `RENDER_DEADLINE_MS` of the page's clock with no word from the worker (a
 * render done or a busy word, which a long render sends every `BUSY_WORK` samples of its work: `coldRenders.ts`). Past it, the worker is
 * taken for lost: it is ended, and that render and the rest are the page's. A reply that never comes then costs the scene's sound two
 * seconds of its queue, never the rest of it. Only the page's own time between two asks counts, at most `ASK_MOST_MS` of it: a page held
 * for seconds (a long frame, its replies still unread behind it) has not waited that long on the worker.
 */
import { renderName, type ColdRender } from "./coldQueue.js";
import type { RenderReply, RenderRequest } from "./coldRenders.js";
import { PAGE_CLOCK } from "./renderSlices.js";
import type { Stereo } from "./sound/dsp.js";

/** As much of a worker as the scene uses. */
export type RenderWorker = {
  postMessage(request: RenderRequest): void;
  terminate(): void;
  onmessage: ((e: { data: RenderReply }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onmessageerror: ((e: unknown) => void) | null;
};

/** The longest the queue waits on a render with no word from the worker (ms of the page's clock). */
export const RENDER_DEADLINE_MS = 2000;
/** The most of the page's time between two asks that counts toward the deadline (ms). */
const ASK_MOST_MS = 250;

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

/** The worker made and asked for `request`; null where it cannot be made or asked. `now` is the page's clock (ms). */
export function createRenders(request: RenderRequest, make: () => RenderWorker, now: () => number = PAGE_CLOCK.now): Renders | null {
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
  /** The render the queue waits on, how long it has waited on it with no word from the worker, and when it last asked (ms). */
  let waiting = -1, waited = 0, asked = 0;
  const end = (): void => {
    failed = true;
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
  };
  const lost = (why: string): void => {
    console.warn(`The opening's render worker ${why}: the page renders the rest.`);
    end();
  };
  worker.onmessage = (e) => {
    waited = 0;
    if (e.data.busy !== true) got.set(e.data.at, e.data.samples);
  };
  worker.onerror = () => lost("failed");
  worker.onmessageerror = () => lost("sent a reply that could not be read");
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
      if (failed) return undefined;
      const t = now();
      if (waiting !== i) {
        waiting = i;
        waited = 0;
      } else waited += Math.min(ASK_MOST_MS, Math.max(0, t - asked));
      asked = t;
      // Waited on past the deadline with no word: lost.
      if (waited > RENDER_DEADLINE_MS) {
        lost(`said nothing for ${RENDER_DEADLINE_MS / 1000} s`);
        return undefined;
      }
      return null;
    },
    drop(r) {
      const i = at.get(renderName(r));
      if (i !== undefined) got.set(i, null);
    },
    end,
  };
}
