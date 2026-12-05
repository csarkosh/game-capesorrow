/**
 * The scene's render worker, from the page's side: made once for the cold open, with the scene's runner of the queue (`coldQueue.ts`'s
 * `sceneRunner`, as the scene is made after Play), so its module loads while the world does and a ready word it sends before it is asked
 * is heard; asked for every render of the queue at once at the queue's first job (the bus unlocked, its rate known), and ended with the
 * scene, asked or not (or with a start that fails: `coldSide.ts`). It is never made in play or on the title page.
 *
 * What it hands back is kept until the queue comes to it (`take`); a render it has not yet handed back is waited for (null). Where there is
 * no worker (a browser that refuses one, a test in Node), where it cannot be made or asked, where it fails (an error, or a reply that
 * cannot be read), or for a render it could not do, the page renders it itself (undefined), a slice a frame.
 *
 * **Its deadlines**, all counted in the page's own time between two asks (`take`), from the first ask on and never from its making, at
 * most `ASK_MOST_MS` of it an ask, so a page held for seconds (a long frame, the worker's words still unread behind it) has not waited
 * that long on the worker. A job's deadline and the worker's silence count only after its first word, its ready word once its module has
 * loaded (`coldRender.worker.ts`), since a cold load on a slow line is not silence; before that word, only a late start's:
 * - **a job's**: the job the queue waits on is the page's once it has waited `RENDER_DEADLINE_MS` with no word of the worker's that it is
 *   on its way there (the ready word, a busy word or a reply for that job or one before it; a word about a later job means the awaited
 *   one's reply was lost, and does not hide it). The page renders that job only; the worker carries on with the rest, and its own reply
 *   to that job, if it comes, is not used.
 * - **a late start's**: one that has not said its first word within `WORKER_LOAD_MS` of the first ask is kept and still listened to, but
 *   the page takes the job awaited, and each job awaited after it at once, as at a job's deadline (said once). Its first word, whenever it
 *   comes, is heard: from then on the jobs not yet taken are the worker's again, under the job's deadline and the worker's silence. It
 *   renders the jobs the page took as well (it was asked for them all, and cannot be told otherwise mid-run), on its own thread: the
 *   page lets those replies go. One that never speaks is ended with the scene.
 * - **the worker's**: one that has spoken and then said nothing at all for `WORKER_SILENT_MS` is taken for lost: it is ended, and the
 *   rest are the page's. One that errors or sends a reply that cannot be read is ended at once, at any time. The page's asks for a job
 *   it took over count toward neither: a worker done with everything else is quiet because it has nothing to say.
 * A long render says it is busy every `BUSY_MS` of the worker's own clock (`coldRenders.ts`), so a slow worker that works is never cut.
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

/** The longest the queue waits on a render with no word from the worker that it is on its way there (ms of the page's clock). */
export const RENDER_DEADLINE_MS = 2000;
/**
 * The longest the worker may say nothing at all once it has spoken (it is then ended), and the longest the page waits on its first word
 * before it renders in the worker's place until that word comes (ms of the page's clock).
 */
export const WORKER_SILENT_MS = 5000, WORKER_LOAD_MS = 10_000;
/** The most of the page's time between two asks that counts toward a deadline (ms). */
const ASK_MOST_MS = 250;

/** The page's render worker, or null where the page has no workers. */
export const COLD_RENDER_WORKER: (() => RenderWorker) | null =
  typeof Worker === "function" ? () => new Worker(new URL("./coldRender.worker.ts", import.meta.url), { type: "module", name: "cold-open-renders" }) as unknown as RenderWorker : null;

export type Renders = {
  /** A render's samples: the worker's, null while it is still to hand them back, undefined where the page is to render them itself. */
  take(r: ColdRender): readonly Stereo[] | null | undefined;
  /** A render the page is done with: let go. */
  drop(r: ColdRender): void;
  /** The worker ended (the scene's end), asked or not. */
  end(): void;
};

/** The scene's renders with their worker made and not yet asked: `ask` sends the request once (false where it cannot be sent: the worker then ended). */
export type MadeRenders = Renders & { ask(request: RenderRequest): boolean };

/**
 * The worker made, and listened to at once (a ready word before the ask is not lost); null where it cannot be made. Its renders are
 * the page's until it is asked. `now` is the page's clock (ms).
 */
export function createRenders(make: () => RenderWorker, now: () => number = PAGE_CLOCK.now): MadeRenders | null {
  let worker: RenderWorker;
  try {
    worker = make();
  } catch {
    return null;
  }
  /** Each job's place in the request, by name (empty until it is asked). */
  const at = new Map<string, number>();
  /** What it handed back, by its place in the request (null: it could not render it, or the page is done with it). */
  const got = new Map<number, readonly Stereo[] | null>();
  let failed = false, sent = false;
  /** Whether the worker has said its first word; how long (the page's own time) it has said nothing, and since its last word of the job awaited. */
  let heard = false, silent = 0, waited = 0;
  /** Whether the page has said that the worker is late to start (said once). */
  let late = false;
  /** The job the queue waits on, and when it last asked (ms; NaN before the first ask). */
  let waiting = -1, asked = Number.NaN;
  /** Jobs the page took over, at their deadline or while the worker was late to start: the worker's replies to them are not used. */
  const taken = new Set<number>();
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
    const word = e.data;
    heard = true;
    silent = 0;
    // On its way to the job awaited (or there): its wait starts again. A word about a later one does not.
    if (word.ready === true || word.at <= waiting) waited = 0;
    if (word.ready !== true && word.busy !== true && !taken.has(word.at)) got.set(word.at, word.samples);
  };
  worker.onerror = () => lost("failed");
  worker.onmessageerror = () => lost("sent a reply that could not be read");
  return {
    ask(request) {
      if (failed || sent) return false;
      sent = true;
      request.jobs.forEach(({ r }, i) => at.set(renderName(r), i));
      try {
        worker.postMessage(request);
      } catch {
        end();
        return false;
      }
      return true;
    },
    take(r) {
      const i = at.get(renderName(r));
      if (i === undefined) return undefined;
      if (got.has(i)) return got.get(i) ?? undefined;
      if (failed) return undefined;
      // A job the page took over is the page's: asking for it is no wait on the worker, which may have said all it had to say.
      if (taken.has(i)) {
        asked = Number.NaN;
        return undefined;
      }
      const t = now();
      const step = Number.isNaN(asked) ? 0 : Math.min(ASK_MOST_MS, Math.max(0, t - asked));
      asked = t;
      silent += step;
      if (!heard) {
        // Late to start: kept and listened to, but this job is the page's, as is each one awaited until it speaks.
        if (silent > WORKER_LOAD_MS) {
          if (!late) {
            late = true;
            console.warn(`The opening's render worker has not started within ${WORKER_LOAD_MS / 1000} s: the page renders until it does.`);
          }
          taken.add(i);
          return undefined;
        }
        return null;
      }
      if (silent > WORKER_SILENT_MS) {
        lost(`said nothing for ${WORKER_SILENT_MS / 1000} s`);
        return undefined;
      }
      if (waiting !== i) {
        waiting = i;
        waited = 0;
      } else waited += step;
      // Waited on past its deadline: this job is the page's, the rest still the worker's.
      if (waited > RENDER_DEADLINE_MS) {
        taken.add(i);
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
