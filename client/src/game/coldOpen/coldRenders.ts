/**
 * The arithmetic of every buffer the scene plays, as one table: a render of the queue (`coldQueue.ts`) at a rate in, its samples out
 * (`renderWork`), the same samples wherever it runs. No Web Audio: it runs in the scene's render worker (`coldRender.worker.ts`, through
 * `serveRenders`), or, where there is none, on the page a slice a frame (`coldSound.ts`, `motifSound.ts`, `coldPageAudio.ts`).
 *
 * A job's samples are a list of stereo renders, in the order its sounds use them: one for most; for the steps, the left foot's
 * `STEP_VARIANTS` then the right's.
 */
import { CATCH_SWELL_MS } from "./coldCatch.js";
import type { ColdRender } from "./coldQueue.js";
import { DIRECTOR } from "./director.js";
import { motifScore } from "./motif.js";
import { motifWork } from "./motifVoice.js";
import { airWork } from "./sound/air.js";
import { blastWork } from "./sound/blast.js";
import { breathWork } from "./sound/breath.js";
import { crackWork } from "./sound/crack.js";
import { crackleWork } from "./sound/crackle.js";
import { CREAK_VARIANTS, creakNearness, creakWork } from "./sound/creak.js";
import type { Stereo, Work } from "./sound/dsp.js";
import { echoIRWork } from "./sound/echo.js";
import { gutterWork } from "./sound/gutter.js";
import { roarWork } from "./sound/roar.js";
import { shriekWork } from "./sound/shriek.js";
import { hitWork } from "./sound/sting.js";
import { STEP_VARIANTS, stepWork, type Foot } from "./sound/steps.js";
import { stringsWork } from "./sound/strings.js";
import { swellWork } from "./sound/swell.js";
import { tearWork } from "./sound/tear.js";
import { zipWork } from "./sound/zip.js";

/** How far off the omen's creak is rendered as heard (m): far and dark, "unplaceable". */
export const OMEN_CREAK_AT = 160;

/** The creaks rendered: the omen's, then one for each rung of the ladder (110, 80, 60, 45 and 32 m), each at its rung's nearness. */
export const CREAK_RUNGS: readonly { readonly variant: number; readonly at: number }[] = [
  { variant: 0, at: OMEN_CREAK_AT },
  ...DIRECTOR.ladder.map((at, i) => ({ variant: (i + 1) % CREAK_VARIANTS, at })),
];

const FEET: readonly Foot[] = ["left", "right"];

/** A render's samples at a rate, as work. */
export function* renderWork(r: ColdRender, rate: number): Work<Stereo[]> {
  if (r.kind === "motif") return [yield* motifWork(motifScore(r.variant), rate)];
  if (r.kind === "card") return [yield* stringsWork(rate)];
  switch (r.job) {
    case "echo":
      return [yield* echoIRWork(rate)];
    case "stepsWalk":
    case "stepsSprint": {
      const weight = r.job === "stepsWalk" ? 0 : 1;
      const out: Stereo[] = [];
      for (const foot of FEET) for (let variant = 0; variant < STEP_VARIANTS; variant++) out.push(yield* stepWork({ variant, foot, weight }, rate));
      return out;
    }
    case "breathSettled":
      return [yield* breathWork("settled", rate)];
    case "breathFrightened":
      return [yield* breathWork("frightened", rate)];
    case "gutter":
      return [yield* gutterWork(rate)];
    case "hit":
      return [yield* hitWork(rate)];
    case "tear":
      return [yield* tearWork(rate)];
    case "crackle":
      return [yield* crackleWork(rate)];
    case "swell":
      return [yield* swellWork(rate)];
    case "roar":
      return [yield* roarWork(rate)];
    case "zip":
      return [yield* zipWork(rate, CATCH_SWELL_MS / 1000)];
    case "crack":
      return [yield* crackWork(rate)];
    case "air":
      return [yield* airWork(rate)];
    case "shriek":
      return [yield* shriekWork(rate)];
    case "blast":
      return [yield* blastWork(rate)];
    default: {
      const rung = CREAK_RUNGS[Number(r.job.slice(5))] as { variant: number; at: number };
      return [yield* creakWork({ variant: rung.variant, nearness: creakNearness(rung.at) }, rate)];
    }
  }
}

/** What the scene asks its render worker for: every render it will play, in the queue's order, each at its context's rate. */
export type RenderRequest = { readonly jobs: readonly { readonly r: ColdRender; readonly rate: number }[] };
/** A render done: its place in the request, its samples (null where it threw), and the samples of work it reported. */
export type RenderReply = { readonly at: number; readonly samples: readonly Stereo[] | null; readonly work: number };

/**
 * Renders a request's jobs in order, each whole, and posts each as it is done, its channels handed over (`transfer`) rather than copied.
 * The render worker's whole work; a test runs it as a stand-in worker does.
 */
export function serveRenders(request: RenderRequest, post: (reply: RenderReply, transfer: ArrayBuffer[]) => void): void {
  request.jobs.forEach(({ r, rate }, at) => {
    let samples: Stereo[] | null = null, work = 0;
    try {
      const w = renderWork(r, rate);
      for (;;) {
        const next = w.next();
        if (next.done === true) {
          samples = next.value;
          break;
        }
        if (next.value > 0) work += next.value;
      }
    } catch {
      // Not rendered here: the page renders it.
      samples = null;
    }
    post({ at, samples, work }, samples === null ? [] : samples.flatMap((s) => [s.left.buffer, s.right.buffer]));
  });
}
