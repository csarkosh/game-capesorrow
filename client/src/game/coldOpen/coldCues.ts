/**
 * The cold open's beats as the scene's sound hears them. The director's beats (`director.ts`: the omen, each appearance, the lull, the
 * catch) and the catch's sting (`coldCatch.ts`) are handed, in order, to every listener the scene is made with (`coldGame.ts`): the motif's
 * cues here, and the rest of the scene's sound (the creak, the breath, the footsteps' echo, the sting's own sound) as it is added.
 *
 * **The motif's cues** (the design's "where it plays"):
 * - **The omen**: once, very softly (its variant's own level), just before the first creak.
 * - **Each appearance**: as the creature appears, the phrase of that appearance (`a0` to `a4`: higher, louder, the pause shorter each
 *   time); a phrase still sounding from the last appearance is taken away over `APPEARANCE_CUT` first.
 * - **The lull**: silent; whatever of it still sounds goes over `LULL_FADE`.
 * - **The catch**: its top chord, struck as the player turns, and cut by the sting (`cutMotif`'s own quick cut).
 *
 * Every variant it plays is rendered while the scene loads (`MOTIF_PLAYED`, one a frame: `coldSide.ts`).
 */
import type { Beat } from "./director.js";
import type { MotifVariant } from "./motif.js";
import type { MotifSoundApi } from "./motifSound.js";

/** A beat of the scene: the director's, or the sting that cuts to black. */
export type ColdBeat = Beat | { readonly kind: "sting" };
export type ColdBeatListener = (beat: ColdBeat) => void;

/** The variants the scene plays, in the order they are first played. */
export const MOTIF_PLAYED: readonly MotifVariant[] = ["omen", "a0", "a1", "a2", "a3", "a4", "catch"];
/** How quickly a phrase still sounding is taken away under the next appearance's, and under the lull, seconds. */
export const APPEARANCE_CUT = 0.8;
export const LULL_FADE = 1.5;

/** The motif's cues on a sound bus that plays it. */
export function motifCues(sound: Pick<MotifSoundApi, "motif" | "cutMotif">): ColdBeatListener {
  return (beat) => {
    switch (beat.kind) {
      case "omen":
        sound.motif("omen");
        return;
      case "appearance": {
        if (beat.n > 1) sound.cutMotif(APPEARANCE_CUT);
        const variant = MOTIF_PLAYED[Math.min(beat.n, 5)] as MotifVariant;
        sound.motif(variant);
        return;
      }
      case "lull":
        sound.cutMotif(LULL_FADE);
        return;
      case "catch":
        sound.cutMotif(LULL_FADE);
        sound.motif("catch");
        return;
      case "sting":
        sound.cutMotif();
        return;
    }
  };
}
