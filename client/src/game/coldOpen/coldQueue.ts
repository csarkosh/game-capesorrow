/**
 * The one queue every buffer the scene plays is rendered from while the scene loads (`coldSide.ts` runs it, a slice a frame from the
 * first frame): the scene's own sounds (`coldSound.ts`), the motif's variants (`motifSound.ts`) and the title card's music
 * (`coldPageAudio.ts`), each rendered once at its context's rate.
 *
 * **A slice a frame**: every job is work a grain at a time (`renderSlices.ts`), and each frame runs a slice of the job it is on, stopped
 * before it would pass `SLICE_MS` (4 ms) by the page's clock or `SLICE_SAMPLES`; the queue stays on a job until it says it is done, and a
 * beat whose sound is not yet whole is skipped, as one not rendered is. A job takes from a few frames (a creak) to some hundreds (a motif's
 * variant, on a slow machine), so the queue's last jobs may come whole only after their beats on a slow machine, and those beats are then
 * silent.
 *
 * **The order** is what the scene needs first, first, and the cheap before the dear where they are needed together: the street's echo, the
 * steps at both weights, the settled breath and the gutter (all heard from the first step), the omen's creak and the omen's phrase (0:15),
 * the frightened breath, the first appearance's creak and phrase (0:25), then each later appearance's creak before its phrase, the scare's
 * tear, crackle and swell (heard from the lull), the hit and the scare's roar and its finish's sounds and the blast held after it, the
 * catch's chord, and last the card's music, which is not needed until the scene's end, about two minutes in. On a laptop the scene's
 * own sounds are some tens of milliseconds of arithmetic each (the gutter and the blast the dearest), a motif's variant some hundreds (12
 * to 17 s of stereo through a long reverb); on a slow machine ten times that.
 *
 * A job runs only once the bus is unlocked; one with nothing to do (done, or a sound the bus does not wear) costs no frame. One that throws is dropped:
 * its sound is then silent, and the rest go on.
 */
import type { MotifVariant } from "./motif.js";
import type { ColdJob } from "./coldSound.js";

export type ColdRender =
  | { readonly kind: "scene"; readonly job: ColdJob }
  | { readonly kind: "motif"; readonly variant: MotifVariant }
  | { readonly kind: "card" };

const scene = (job: ColdJob): ColdRender => ({ kind: "scene", job });
const motif = (variant: MotifVariant): ColdRender => ({ kind: "motif", variant });

export const COLD_RENDERS: readonly ColdRender[] = Object.freeze([
  scene("echo"),
  scene("stepsWalk"),
  scene("stepsSprint"),
  scene("breathSettled"),
  scene("gutter"),
  scene("creak0"),
  motif("omen"),
  scene("breathFrightened"),
  scene("creak1"),
  motif("a0"),
  scene("creak2"),
  motif("a1"),
  scene("creak3"),
  motif("a2"),
  scene("creak4"),
  motif("a3"),
  scene("creak5"),
  motif("a4"),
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
