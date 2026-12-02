/**
 * The one queue every buffer the scene plays is rendered from while the scene loads (`coldSide.ts` runs it, one job a frame from the
 * first frame): the scene's own sounds (`coldSound.ts`), the motif's variants (`motifSound.ts`) and the title card's fall
 * (`coldPageAudio.ts`), each rendered once at its context's rate.
 *
 * **The order** is what the scene needs first, first, and the cheap before the dear where they are needed together: the street's echo, the
 * steps at both weights, the settled breath and the gutter (all heard from the first step), the omen's creak and the omen's phrase (0:15),
 * the frightened breath, the first appearance's creak and phrase (0:25), then each later appearance's creak before its phrase, the scare's
 * tear, crackle and swell (heard from the lull), the hit and the scare's roar and its finish's sounds, the catch's chord, and last the fall. The
 * scene's own sounds are some tens of milliseconds each (the creaks, the breaths, the swell's four-second drone and the roar the
 * dearest); a motif's variant is some hundreds (12 to 17 s of stereo through a long reverb).
 *
 * A job runs only once the bus is unlocked; one with nothing to do (done, or a sound the bus does not wear) costs no frame.
 */
import type { MotifVariant } from "./motif.js";
import type { ColdJob } from "./coldSound.js";

export type ColdRender =
  | { readonly kind: "scene"; readonly job: ColdJob }
  | { readonly kind: "motif"; readonly variant: MotifVariant }
  | { readonly kind: "fall" };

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
  { kind: "fall" },
]);

/** A job's name, for a test or a log: `scene:<job>`, `motif:<variant>`, or `fall`. */
export function renderName(r: ColdRender): string {
  return r.kind === "scene" ? `scene:${r.job}` : r.kind === "motif" ? `motif:${r.variant}` : "fall";
}

export type RenderRunner = {
  /** Whether jobs can run: the bus is unlocked. */
  ready(): boolean;
  /** Runs a job now; false where it had nothing to do (it then costs no frame). */
  run(r: ColdRender): boolean;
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
        const r = list[at++] as ColdRender;
        if (runner.run(r)) return r;
      }
      return null;
    },
    done: () => at >= list.length,
  };
}
