/**
 * The one queue every buffer the scene plays is rendered from while the scene loads (`coldSide.ts` runs it a frame at a time from the
 * first frame): the scene's own sounds (`coldSound.ts`), the motif's variants (`motifSound.ts`) and the title card's music
 * (`coldPageAudio.ts`), each rendered once at its context's rate.
 *
 * **Where the arithmetic runs** (`sceneRunner`): in the scene's render worker (`coldRenderWorker.ts`), made with the runner (as the scene
 * is made after Play, so its module loads while the world does), asked for the whole queue at the queue's first job (the bus unlocked)
 * and handing back each render as it is done, in this order. The page only makes each AudioBuffer and fills it, a slice a frame
 * (`renderSlices.ts`: never past `SLICE_MS`, 4 ms, of the page's clock, a large buffer made or filled first in a slice of its own).
 * The queue waits on a render the worker has not yet handed back, but never past that job's deadline with no word that the worker is on
 * its way to it (`RENDER_DEADLINE_MS`, counted from the worker's first word): past it the page renders that job, and the worker the rest.
 * A worker late to start (no first word within `WORKER_LOAD_MS` of the first ask) is kept: the page renders each job awaited until it
 * speaks, and the worker the jobs after (it renders those the page took as well, since it was asked for them all, and the page lets
 * those replies go). Where there is no worker, or it fails, sends a reply that cannot be read or goes quiet once it
 * has spoken (`coldRenderWorker.ts`), the page renders the rest itself, a slice a frame, stopped only by the clock. A beat whose sound is
 * not yet whole is skipped, as one not rendered is; the order and the worker are what keep that from happening (on the medium tier the
 * worker renders the whole queue in about half a minute).
 *
 * **The order** is what is heard first, first: at its head the joints' snaps (ready long before the first visit, at 0:20 of play), then
 * the walk's first sounds (the street's echo, the steps at both weights, the settled breath and the gutter from the first step, the
 * frightened breath and the first creak from the first visit), the motif's four phrases in visit order (a0 to a3), then the finale (the scare's tear, crackle and swell, the hit
 * and the roar and the finish's sounds, the blast held, the catch's chord and the card's music), and last what the walk does not play (the omen's creak and phrase, the fifth phrase,
 * the creaks after the first), behind everything the scene plays, so they hold up none of it. On a laptop the scene's own sounds are some tens of milliseconds of arithmetic each (the
 * gutter and the blast the dearest), a motif's variant some hundreds (12 to 17 s of stereo through a long reverb); on the medium tier
 * ten times that.
 *
 * A job runs only once the bus is unlocked; one with nothing to do (done, or a sound the bus does not wear) costs no frame. One that throws is dropped:
 * its sound is then silent, and the rest go on.
 */
import type { ColdPageAudio } from "./coldPageAudio.js";
import { COLD_RENDER_WORKER, createRenders, type MadeRenders, type RenderWorker } from "./coldRenderWorker.js";
import type { ColdJob, ColdSoundApi } from "./coldSound.js";
import type { MotifVariant } from "./motif.js";
import type { MotifSoundApi } from "./motifSound.js";

export type ColdRender =
  | { readonly kind: "scene"; readonly job: ColdJob }
  | { readonly kind: "motif"; readonly variant: MotifVariant }
  | { readonly kind: "card" };

const scene = (job: ColdJob): ColdRender => ({ kind: "scene", job });
const motif = (variant: MotifVariant): ColdRender => ({ kind: "motif", variant });

export const COLD_RENDERS: readonly ColdRender[] = Object.freeze([
  // At its head: the joints' snaps (the first visit at 0:20 of play).
  scene("snap"),
  // The walk's first sounds.
  scene("echo"),
  scene("stepsWalk"),
  scene("stepsSprint"),
  scene("breathSettled"),
  scene("gutter"),
  scene("breathFrightened"),
  scene("creak1"),
  // The motif at the four visits that play it.
  motif("a0"),
  motif("a1"),
  motif("a2"),
  motif("a3"),
  // The finale.
  scene("tear"),
  scene("crackle"),
  scene("swell"),
  scene("hit"),
  scene("roar"),
  scene("zip"),
  scene("crack"),
  scene("air"),
  scene("shriek"),
  scene("blast"),
  motif("catch"),
  { kind: "card" },
  // What the walk does not play.
  scene("creak0"),
  motif("omen"),
  motif("a4"),
  scene("creak2"),
  scene("creak3"),
  scene("creak4"),
  scene("creak5"),
]);

/** A job's name, for a test or a log: `scene:<job>`, `motif:<variant>`, or `card`. */
export function renderName(r: ColdRender): string {
  return r.kind === "scene" ? `scene:${r.job}` : r.kind === "motif" ? `motif:${r.variant}` : "card";
}

export type RenderRunner = {
  /** Whether jobs can run: the bus is unlocked. */
  ready(): boolean;
  /**
   * Runs a job, or a slice of one, now: true where it did work and is done, `"again"` where it did a slice and more is to come (the next
   * frame runs it again), false where it had nothing to do (it then costs no frame).
   */
  run(r: ColdRender): boolean | "again";
};

export type RenderQueue = {
  /** One frame: the job run, or null. */
  step(): ColdRender | null;
  done(): boolean;
};

export function createRenderQueue(runner: RenderRunner, list: readonly ColdRender[] = COLD_RENDERS): RenderQueue {
  let at = 0;
  return {
    step() {
      if (at >= list.length || !runner.ready()) return null;
      while (at < list.length) {
        const r = list[at] as ColdRender;
        let did: boolean | "again";
        try {
          did = runner.run(r);
        } catch (error) {
          // Its sound is silent, as one not rendered is; run again it would throw again, every frame.
          console.warn(`The opening's ${renderName(r)} could not be rendered.`, error);
          did = true;
        }
        if (did !== "again") at++;
        if (did !== false) return r;
      }
      return null;
    },
    done: () => at >= list.length,
  };
}

/** The scene's three sound parts, as the runner asks them, and how it makes its render worker (null: none, the page renders it all). */
export type SceneRenderParts = {
  readonly sound: Pick<ColdSoundApi, "coldUnlocked" | "coldPrepare" | "coldRate"> | null;
  readonly motif: Pick<MotifSoundApi, "prepareMotif">;
  readonly page: Pick<ColdPageAudio, "prepareCard" | "cardRate"> | null;
  readonly worker?: (() => RenderWorker) | null;
  readonly list?: readonly ColdRender[];
  /** The page's clock the worker's deadline is kept by (ms): the page's own, or a test's. */
  readonly now?: () => number;
};

/**
 * The scene's runner of the queue: the render worker made with it (where there is a worker and the bus wears the scene's sound), and at
 * its first job (the bus unlocked) asked for every render at its context's rate; each job then waits for the worker's samples, or is
 * rendered on the page where it has none, and the samples are made into buffers a slice a call. `end` ends the worker with the scene,
 * asked or not.
 */
export function sceneRunner(parts: SceneRenderParts): RenderRunner & { holds(): boolean; end(): void } {
  const { sound, motif, page } = parts;
  const worker = parts.worker === undefined ? COLD_RENDER_WORKER : parts.worker;
  const list = parts.list ?? COLD_RENDERS;
  // Made now, so that its module loads while the world does; asked once the rate is known.
  let renders: MadeRenders | null = worker === null || sound === null ? null : createRenders(worker, parts.now);
  let asked = false;
  const ask = (): void => {
    asked = true;
    if (renders === null || sound === null) return;
    const rate = sound.coldRate();
    const cardRate = page?.cardRate() ?? null;
    const jobs: { r: ColdRender; rate: number }[] = [];
    if (rate !== null) {
      for (const r of list) {
        if (r.kind !== "card") jobs.push({ r, rate });
        else if (cardRate !== null) jobs.push({ r, rate: cardRate });
      }
    }
    // No rate, or a request it cannot be sent: the worker is no use, and the page renders it all.
    if (rate === null || !renders.ask({ jobs })) {
      renders.end();
      renders = null;
    }
  };
  return {
    ready: () => sound === null || sound.coldUnlocked(),
    /** Whether it holds a render worker, asked or not, that `end` would end. */
    holds: () => renders !== null,
    run(r) {
      if (!asked) ask();
      const given = renders?.take(r);
      // Still in the worker: waited for, at no cost.
      if (given === null) return "again";
      const did = r.kind === "scene" ? (sound?.coldPrepare(r.job, given) ?? false) : r.kind === "card" ? (page?.prepareCard(given) ?? false) : motif.prepareMotif(r.variant, given);
      if (did !== "again") renders?.drop(r);
      return did;
    },
    /** Ends the worker, asked or not; once ended, a second call does nothing. */
    end() {
      renders?.end();
      renders = null;
    },
  };
}
