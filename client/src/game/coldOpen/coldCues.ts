/**
 * The cold open's beats as the scene's sound hears them. The visits' beats (`visits.ts`: each visit, its leaving, the last's hold, the
 * catch), the creature's voice as the view reaches it (the side's, `coldSide.ts`), and the catch's sting (`coldCatch.ts`) are handed, in
 * order, to every listener the scene is made with (`coldGame.ts`): the motif's cues here, and the rest of the scene's sound (the snaps'
 * level, the breath, the sting's own sound).
 *
 * **The motif's cues**:
 * - **The voice of visits 1 to 4**: the phrase of that visit (`a0` to `a3`: higher, louder, the pause shorter each time), its peak
 *   `MOTIF_UNDER_VOICE` (12 dB) under the creature's voice's (`visitMotifLevel`); a phrase still sounding from the visit before is taken
 *   away over `APPEARANCE_CUT` first. From visit 5 on the voice comes alone.
 * - **The lull** (a beat the visits do not bring: it starts the scare's build where a scene has one): silent; whatever of it still sounds
 *   goes over `LULL_FADE`.
 * - **The catch**: its top chord, struck as the player turns, and cut at the end of the catch's swell (`CATCH_SWELL_MS`), where the
 *   silence before the sting begins, over the silence's edge as the scene's mix has it then (`silenceEdge`); the sting cuts whatever is
 *   left at once. Its level in the swell is the mix's `chord` under its own (`motifLevel`).
 *
 * Every variant it plays is rendered while the scene loads (`MOTIF_PLAYED`, in the scene's render queue: `coldQueue.ts`); one whose beat
 * comes before it is rendered is skipped (where the bus says, `motifReady`), never rendered on the beat. Each plays at the scene's mix's
 * level for it (`COLD_MIX`'s `motif*`) where the scene gives one.
 *
 * **The scene's own sounds' cues** (`coldSoundCues`): every beat to the scene's sound (`coldSound.ts`), and on the sting the world taken
 * out with the black (the bus's `fadeWorld`, over the mix's `cut`; the sting's hit is on the master, which it leaves alone) and the title card's
 * music made ready on the page's own audio (`coldPageAudio.ts`, which outlives the session): its context run again ahead of the card's
 * beat, at the mix's `card` level. The music itself starts on the card's first frame (`handOff.ts`).
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import { CATCH_SWELL_MS } from "./coldCatch.js";
import { COLD_MIX, VISIT_MOTIF, dbGain, visitMotifLevel, type ColdMix } from "./coldMix.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { coldSoundOf } from "./coldSound.js";
import type { MotifVariant } from "./motif.js";
import type { MotifSoundApi } from "./motifSound.js";
import type { VisitBeat } from "./visits.js";

/** A beat of the scene as its side steps it: the visits' (`visits.ts`), or the lull, which starts the scare's build (the visits bring none). */
export type SceneBeat = VisitBeat | { readonly kind: "lull" };

/**
 * A beat of the scene: the scene's (`SceneBeat`); the voice of visit `n`, as the view reaches the creature (the visit's turn ended, or at
 * once where the view is not turned); the sting that cuts to black (`finish`: the scare's finish plays from it; `calm`: its calm
 * variant does; `end`: how long after it the finish's section ends, s, as the scare's score has it, where the held black begins); and, only where the finish played, the black at its end, where the held black begins (`coldCatch.ts`).
 */
export type ColdBeat = SceneBeat | { readonly kind: "voice"; readonly n: number } | { readonly kind: "sting"; readonly finish?: true; readonly calm?: true; readonly end?: number } | { readonly kind: "black" };
export type ColdBeatListener = (beat: ColdBeat) => void;

/** The variants the scene renders (`coldQueue.ts`), in the order they were first played: the visits play `a0` to `a3` and the catch. */
export const MOTIF_PLAYED: readonly MotifVariant[] = ["omen", "a0", "a1", "a2", "a3", "a4", "catch"];
/** How quickly a phrase still sounding is taken away under the next visit's, and under the lull, seconds. */
export const APPEARANCE_CUT = 0.8;
export const LULL_FADE = 1.5;

/**
 * The motif's cues on a sound bus that plays it: at `levelOf`'s level for each variant where given (the scene's mix), else the variant's
 * own; a visit's phrase at its level under the visit's voice in the mix `mix` gives (the scene's, or `COLD_MIX`); a variant the bus says is
 * not rendered is skipped.
 */
export function motifCues(
  sound: Pick<MotifSoundApi, "motif" | "cutMotif"> & Partial<Pick<MotifSoundApi, "motifReady">>,
  levelOf?: (variant: MotifVariant) => number,
  silenceEdge: () => number = () => COLD_MIX.silenceEdge,
  mix: () => ColdMix = () => COLD_MIX,
): ColdBeatListener {
  const play = (variant: MotifVariant, level?: number): void => {
    if (sound.motifReady !== undefined && !sound.motifReady(variant)) return;
    if (level !== undefined) sound.motif(variant, level);
    else if (levelOf === undefined) sound.motif(variant);
    else sound.motif(variant, levelOf(variant));
  };
  return (beat) => {
    switch (beat.kind) {
      case "voice": {
        const phrase = VISIT_MOTIF[beat.n - 1];
        if (phrase === undefined) return;
        if (beat.n > 1) sound.cutMotif(APPEARANCE_CUT);
        play(phrase.variant, visitMotifLevel(beat.n, mix()));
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

/** The scene's own sounds' cues on the session's bus, and the card's music made ready on the page's audio; nothing where the bus does not wear them. */
export function coldSoundCues(ambient: Pick<AmbientAudio, "fadeWorld">, page: ColdPageAudio | null): ColdBeatListener {
  const sound = coldSoundOf(ambient);
  if (sound === null) return () => undefined;
  return (beat) => {
    sound.coldBeat(beat);
    if (beat.kind !== "sting") return;
    const mix = sound.coldMix();
    ambient.fadeWorld(mix.cut);
    // The card's music: the page's context run again ahead of the card's beat, and its level as the scene's mix has it now.
    page?.cardAhead(dbGain(mix.card));
  };
}
