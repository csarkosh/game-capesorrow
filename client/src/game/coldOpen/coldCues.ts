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
 * - **The catch**: its top chord, struck as the player turns, and cut at the end of the catch's swell (`CATCH_SWELL_MS`), where the
 *   silence before the sting begins, over the silence's edge as the scene's mix has it then (`silenceEdge`); the sting cuts whatever is
 *   left at once. Its level in the swell is the mix's `chord` under its own (`motifLevel`).
 *
 * Every variant it plays is rendered while the scene loads (`MOTIF_PLAYED`, in the scene's render queue: `coldQueue.ts`); one whose beat
 * comes before it is rendered is skipped (where the bus says, `motifReady`), never rendered on the beat. Each plays at the scene's mix's
 * level for it (`COLD_MIX`'s `motif*`) where the scene gives one.
 *
 * **The scene's own sounds' cues** (`coldSoundCues`): every beat to the scene's sound (`coldSound.ts`), and on the sting the world taken
 * out with the black (the bus's `fadeWorld`, over the mix's `cut`; the hit is on the master, which it does not take) and the motif's fall
 * started under the title card a second on (`coldPageAudio.ts`: the page's own audio, which outlives the session): a second after the
 * sting, or, where the scare's finish plays (`coldScare.ts`), a second after its end (the `black` beat), so the fall never comes over it.
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import { CATCH_SWELL_MS } from "./coldCatch.js";
import { COLD_MIX, dbGain } from "./coldMix.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { coldSoundOf } from "./coldSound.js";
import type { Beat } from "./director.js";
import type { MotifVariant } from "./motif.js";
import type { MotifSoundApi } from "./motifSound.js";

/**
 * A beat of the scene: the director's; the sting that cuts to black (`finish`: the scare's finish plays from it; `calm`: its calm
 * variant does; `end`: how long after it the finish's section ends, s, as the scare's score has it, where the held black begins); and, only where the finish played, the black at its end, where the held black begins (`coldCatch.ts`).
 */
export type ColdBeat = Beat | { readonly kind: "sting"; readonly finish?: true; readonly calm?: true; readonly end?: number } | { readonly kind: "black" };
export type ColdBeatListener = (beat: ColdBeat) => void;

/** The variants the scene plays, in the order they are first played. */
export const MOTIF_PLAYED: readonly MotifVariant[] = ["omen", "a0", "a1", "a2", "a3", "a4", "catch"];
/** How quickly a phrase still sounding is taken away under the next appearance's, and under the lull, seconds. */
export const APPEARANCE_CUT = 0.8;
export const LULL_FADE = 1.5;

/**
 * The motif's cues on a sound bus that plays it: at `levelOf`'s level for each variant where given (the scene's mix), else the variant's
 * own; a variant the bus says is not rendered is skipped.
 */
export function motifCues(
  sound: Pick<MotifSoundApi, "motif" | "cutMotif"> & Partial<Pick<MotifSoundApi, "motifReady">>,
  levelOf?: (variant: MotifVariant) => number,
  silenceEdge: () => number = () => COLD_MIX.silenceEdge,
): ColdBeatListener {
  const play = (variant: MotifVariant): void => {
    if (sound.motifReady !== undefined && !sound.motifReady(variant)) return;
    if (levelOf === undefined) sound.motif(variant);
    else sound.motif(variant, levelOf(variant));
  };
  return (beat) => {
    switch (beat.kind) {
      case "omen":
        play("omen");
        return;
      case "appearance": {
        if (beat.n > 1) sound.cutMotif(APPEARANCE_CUT);
        play(MOTIF_PLAYED[Math.min(beat.n, 5)] as MotifVariant);
        return;
      }
      case "lull":
        sound.cutMotif(LULL_FADE);
        return;
      case "catch":
        sound.cutMotif(LULL_FADE);
        play("catch");
        // The chord is the catch's swell's body: cut with it where the silence begins.
        sound.cutMotif(silenceEdge(), CATCH_SWELL_MS / 1000);
        return;
      case "sting":
        sound.cutMotif();
        return;
    }
  };
}

/** The scene's own sounds' cues on the session's bus, and the fall on the page's audio; nothing where the bus does not wear them. */
export function coldSoundCues(ambient: Pick<AmbientAudio, "fadeWorld">, page: ColdPageAudio | null): ColdBeatListener {
  const sound = coldSoundOf(ambient);
  if (sound === null) return () => undefined;
  const fall = (): void => {
    const mix = sound.coldMix();
    page?.playFall(mix.fallAfter, dbGain(mix.motifFall), mix.fallFade);
  };
  return (beat) => {
    sound.coldBeat(beat);
    if (beat.kind === "black") return fall();
    if (beat.kind !== "sting") return;
    ambient.fadeWorld(sound.coldMix().cut);
    // Under the scare's finish the fall waits for its end (the black); with none it is timed from the sting, as the black is.
    if (beat.finish !== true) fall();
  };
}
