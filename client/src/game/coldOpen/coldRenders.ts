/**
 * The arithmetic of every buffer the scene plays, as one table: a render of the queue (`coldQueue.ts`) at a rate in, its samples out
 * (`renderWork`), the same samples wherever it runs. No Web Audio: it runs in the scene's render worker (`coldRender.worker.ts`, through
 * `serveRenders`), or, where there is none, on the page a slice a frame (`coldSound.ts`, `motifSound.ts`, `coldPageAudio.ts`).
 *
 * A job's samples are a list of stereo renders, in the order its sounds use them: one for most; for the steps, the left foot's
 * `STEP_VARIANTS` then the right's; for the snaps, each dry one (those before `SNAP_WET`); for a visit's swell, none where its hit has none.
 */
import { CATCH_SWELL_MS } from "./coldCatch.js";
import type { ColdRender } from "./coldQueue.js";
import { DIRECTOR } from "./director.js";
import { VISITS } from "./visits.js";
import { PAGE_CLOCK, type SliceClock } from "./renderSlices.js";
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
import { hitFLead, hitFSwellWork, hitFWork } from "./sound/hitF.js";
import { hitGWork } from "./sound/hitG.js";
import { roarWork } from "./sound/roar.js";
import { shriekWork } from "./sound/shriek.js";
import { SNAP_WET, snapWork } from "./sound/snap.js";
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

/**
 * The visits' hits, from the finale's own instruments made small (`sound/beat.ts`), neither the finale's own sound; each a variant of its
 * own for each visit (1 to `VISITS_HIT`): F the finale's shape in little (`sound/hitF.ts`: a swell through the view's turn, a short
 * silence, then the beat: the crack, a high layer and a falling shriek), G no warning (`sound/hitG.ts`: the crack, a burst of the roar and
 * the shriek at once). `VISIT_HITS` are their beats; `VISIT_SWELLS` the swells before them (none for G). Each visit's beat and swell is a
 * job of its own (`visitHit1`, `visitSwell1` ...), so the queue renders each before its visit.
 */
export const VISIT_HITS: Readonly<Record<"F" | "G", (visit: number, rate: number) => Work<Stereo>>> = { F: hitFWork, G: hitGWork };
export const VISIT_SWELLS: Readonly<Record<"F" | "G", ((visit: number, rate: number) => Work<Stereo>) | null>> = {
  F: (visit, rate) => hitFSwellWork(visit, turnOf(visit), rate),
  G: null,
};
/** The hit every visit plays: the one rendered (`visitSwellN` and `visitHitN`, a variant a visit). */
export const VISIT_HIT: keyof typeof VISIT_HITS = "F";
/** How many visits, each its own variant of the hit. */
export const VISITS_HIT = 7;

/** The view's turn to visit `visit` (s, from the visits' timetable). */
function turnOf(visit: number): number {
  return (VISITS[Math.min(VISITS.length, Math.max(1, Math.round(visit))) - 1] as { turn: number }).turn;
}

/**
 * The seconds from visit `visit`'s swell's start to its beat: the swell is to start this long before the view reaches the head, so the
 * beat (the crack) lands as it does. The turn's length for F; none for G, which has no swell.
 */
export function visitHitLead(visit: number): number {
  return VISIT_HIT === "F" ? hitFLead(visit, turnOf(visit)) : 0;
}

/** A render's samples at a rate, as work. */
export function* renderWork(r: ColdRender, rate: number): Work<Stereo[]> {
  if (r.kind === "motif") return [yield* motifWork(motifScore(r.variant), rate)];
  if (r.kind === "card") return [yield* stringsWork(rate)];
  switch (r.job) {

    case "snap": {
      const out: Stereo[] = [];
      // The dry snaps the rattle plays; the wet creak is not played.
      for (let v = 0; v < SNAP_WET; v++) out.push(yield* snapWork(v, rate));
      return out;
    }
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
      // A visit's hit, or the swell before it (none where the hit has none): the visit's own.
      if (r.job.startsWith("visitHit")) return [yield* VISIT_HITS[VISIT_HIT](Number(r.job.slice(8)), rate)];
      if (r.job.startsWith("visitSwell")) {
        const swell = VISIT_SWELLS[VISIT_HIT];
        return swell === null ? [] : [yield* swell(Number(r.job.slice(10)), rate)];
      }
      const rung = CREAK_RUNGS[Number(r.job.slice(5))] as { variant: number; at: number };
      return [yield* creakWork({ variant: rung.variant, nearness: creakNearness(rung.at) }, rate)];
    }
  }
}

/** What the scene asks its render worker for: every render it will play, in the queue's order, each at its context's rate. */
export type RenderRequest = { readonly jobs: readonly { readonly r: ColdRender; readonly rate: number }[] };
/**
 * A word from the render worker: `ready`, its module loaded (sent once, before anything else; `at` -1); a render done (its place in the
 * request and its samples, null where it threw); or, `busy`, a render still under way (no samples: a sign that the worker is working);
 * and the samples of work it reported since its last word.
 */
export type RenderReply = { readonly at: number; readonly samples: readonly Stereo[] | null; readonly work: number; readonly busy?: true; readonly ready?: true };

/** The ready word the worker sends once its module is loaded. */
export const READY_WORD: RenderReply = { at: -1, samples: null, work: 0, ready: true };

/**
 * The most of the worker's own clock between two of its words while it works (ms): a long render (a motif's variant is seconds on a slow
 * machine) says it is busy this often, a grain at most later, so the page's deadline (`coldRenderWorker.ts`) waits on a worker that
 * works however slow it is, and gives up only on one that has gone quiet.
 */
export const BUSY_MS = 250;

/**
 * Renders a request's jobs in order, each whole, and posts each as it is done, its channels handed over (`transfer`) rather than copied;
 * and, while one is under way, a busy word every `BUSY_MS` of the worker's own clock (`clock`: the page's, `performance.now()`, in the
 * worker; a test's, charged for each grain's samples). The render worker's whole work; a test runs it as a stand-in worker does.
 */
export function serveRenders(request: RenderRequest, post: (reply: RenderReply, transfer: ArrayBuffer[]) => void, clock: SliceClock = PAGE_CLOCK): void {
  let said = clock.now();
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
        if (next.value > 0) {
          work += next.value;
          clock.charge(next.value);
        }
        if (clock.now() - said >= BUSY_MS) {
          post({ at, samples: null, work, busy: true }, []);
          work = 0;
          said = clock.now();
        }
      }
    } catch {
      // Not rendered here: the page renders it.
      samples = null;
    }
    post({ at, samples, work }, samples === null ? [] : samples.flatMap((s) => [s.left.buffer, s.right.buffer]));
    said = clock.now();
  });
}
