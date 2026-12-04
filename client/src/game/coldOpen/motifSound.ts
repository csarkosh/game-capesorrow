/**
 * The motif heard in the game: a variant's samples (`motifVoice.ts`) rendered at the context's rate, made into an AudioBuffer once and
 * kept, and played as a one-shot through a gain into the bus's `scene`, beside the world. So the page's volume, mute and `fadeWorld` reach
 * it, and no muffle or hush does: it is the score, heard indoors as out and through the lull's drop in the rain.
 *
 *   buffer source (the variant, stereo) -- gain (the level, <= 1) -- the scene's bus
 *
 * Rendering a variant is seconds of arithmetic on a slow machine (12 to 17 s of stereo through a long reverb), so the scene's render queue
 * (`coldQueue.ts`) has it rendered in the scene's render worker and handed over, or, where there is none, rendered here, and in either
 * case made into its buffer a slice a frame (`prepareMotif`, `renderSlices.ts`): no frame holds more than a slice of it, and a phrase
 * whose variant is not yet whole is not played (its cue asks `motifReady` first, `coldCues.ts`). `motif` itself renders a variant not yet
 * made whole there and then, as a tool or a test may ask; the scene never does.
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";
import { motifScore, type MotifVariant } from "./motif.js";
import { motifWork } from "./motifVoice.js";
import { bufferWork, slices, type Slices } from "./renderSlices.js";
import { whole, type Stereo, type Work } from "./sound/dsp.js";

export type MotifSoundApi = {
  /**
   * A slice of a variant now, so that playing it later costs nothing: its samples rendered (or `given`, rendered elsewhere) and made into
   * its buffer, a slice a call: `"again"` where more is to come, true where this slice finished it, false where there is nothing to do
   * (rendered already, or before the unlock). A variant asked while another is under way is begun in its place.
   */
  prepareMotif(variant: MotifVariant, given?: readonly Stereo[]): boolean | "again";
  /** Whether a variant is rendered (so that playing it costs nothing), without rendering it. */
  motifReady(variant: MotifVariant): boolean;
  /** Plays a variant once, at `level` (0 to 1) of its own loudness. Inert before the unlock. */
  motif(variant: MotifVariant, level?: number): void;
  /**
   * Cuts whatever of the motif is playing, within `seconds` (the sting's cut by default), from now or `after` seconds from now: a cut to
   * come holds it whole until then; a sooner cut, or the bus's going, still reaches it.
   */
  cutMotif(seconds?: number, after?: number): void;
};

/** How quickly a cut takes the motif away by default, seconds. */
export const MOTIF_CUT = 0.03;

export const motifSound: SoundGame<MotifSoundApi> = () => {
  let host: SoundHost | null = null;
  const buffers = new Map<MotifVariant, AudioBuffer>();
  /** The variant under way, a slice a call. */
  let making: { variant: MotifVariant; slices: Slices<AudioBuffer> } | null = null;
  /** What plays, and when a cut to come has it stopped by (none: no cut asked). */
  const playing: { source: AudioBufferSourceNode; gain: GainNode; cutBy?: number }[] = [];

  /** A variant's samples at the context's rate (or those given) made into a buffer: the buffer made, then each ear copied. */
  const render = function* (h: SoundHost, variant: MotifVariant, given?: readonly Stereo[]): Work<AudioBuffer> {
    const s = given?.[0] ?? (yield* motifWork(motifScore(variant), h.ctx.sampleRate));
    return yield* bufferWork(h.ctx, s);
  };

  /** A variant's buffer, rendered whole now where it is not yet (the rest of it, where it is under way). */
  const bufferOf = (h: SoundHost, variant: MotifVariant): AudioBuffer => {
    let buffer = buffers.get(variant);
    if (!buffer) {
      if (making?.variant === variant) {
        const under = making.slices;
        making = null;
        while (!under.step());
        buffer = under.result();
      } else buffer = whole(render(h, variant));
      buffers.set(variant, buffer);
    }
    return buffer;
  };

  const forget = (entry: { source: AudioBufferSourceNode; gain: GainNode }): void => {
    const i = playing.indexOf(entry);
    if (i >= 0) playing.splice(i, 1);
    entry.source.disconnect();
    entry.gain.disconnect();
  };

  return {
    side: {
      unlocked(h) {
        host = h;
      },
      disposed() {
        for (const entry of [...playing]) {
          entry.source.stop();
          forget(entry);
        }
        buffers.clear();
        making = null;
        host = null;
      },
    },
    api: {
      prepareMotif(variant, given) {
        if (host === null || buffers.has(variant)) return false;
        if (making?.variant !== variant) making = { variant, slices: slices(render(host, variant, given)) };
        if (!making.slices.step()) return "again";
        buffers.set(variant, making.slices.result());
        making = null;
        return true;
      },
      motifReady: (variant) => host !== null && buffers.has(variant),
      motif(variant, level = 1) {
        if (!host) return;
        const ctx = host.ctx;
        const source = ctx.createBufferSource();
        source.buffer = bufferOf(host, variant);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Number.isFinite(level) ? Math.min(Math.max(level, 0), 1) : 0, ctx.currentTime);
        source.connect(gain);
        gain.connect(host.scene);
        const entry = { source, gain };
        source.onended = () => forget(entry);
        playing.push(entry);
        source.start();
      },
      cutMotif(seconds = MOTIF_CUT, after = 0) {
        if (!host) return;
        const now = host.ctx.currentTime;
        const at = now + (Number.isFinite(after) ? Math.max(after, 0) : 0);
        const span = Math.max(seconds, 0.005);
        for (const entry of [...playing]) {
          // Already cut by then: nothing to add.
          if (entry.cutBy !== undefined && entry.cutBy <= at + span) continue;
          entry.gain.gain.cancelScheduledValues(at);
          entry.gain.gain.setTargetAtTime(0, at, span / 4);
          entry.source.stop(at + span);
          // A cut to come: kept on the list, so a sooner cut or the bus's going still reaches it (its source is let go as it ends).
          if (at > now) {
            entry.cutBy = at + span;
            continue;
          }
          // Off the list now (a source is stopped once); let go of its nodes when it has.
          playing.splice(playing.indexOf(entry), 1);
          entry.source.onended = () => {
            entry.source.disconnect();
            entry.gain.disconnect();
          };
        }
      },
    },
  };
};
