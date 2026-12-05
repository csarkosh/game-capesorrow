/**
 * The room's key handed over the front desk, synthesised: three short metallic clinks, as a key on its ring makes against the counter. The game's own part of the
 * engine's audio bus (`SoundGame`), as the body's sounds are (`../needs/needsSound.ts`): made when the browser unlocks audio and joined to the world's bus, so the
 * volume, the mute, the hush and the muffle reach it. One shot with its own nodes, let go when it ends.
 *
 * The graph of each clink (its level a peak, the three a little softer each):
 *   three sines at inharmonic partials (about 3 kHz, x1.52, x2.37) -- each its weight --\
 *   the bus's noise -- band-pass 5.5 kHz -- its weight -------------------------------- envelope (<= `KEYS_PEAK`, a struck decay) -- the world's bus
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";

export type KeySoundApi = {
  /** The key handed over: a few clinks. */
  keys(): void;
};

/** The loudest the clinks are, and how long the whole sound lasts (s). */
export const KEYS_PEAK = 0.12, KEYS_SECONDS = 0.5;

/** When each clink is struck (s from the start) and how loud it is as a share of the peak. */
const CLINKS: readonly { readonly at: number; readonly level: number }[] = [
  { at: 0, level: 1 },
  { at: 0.12, level: 0.75 },
  { at: 0.26, level: 0.6 },
];
/** How long a clink rings (s). */
const RING = 0.2;
/** The partials over a clink's pitch and the weight of each, and the noise's weight: together no more than 1, so the envelope's peak is the clink's. */
const PARTIALS: readonly { readonly ratio: number; readonly weight: number }[] = [
  { ratio: 1, weight: 0.45 },
  { ratio: 1.52, weight: 0.25 },
  { ratio: 2.37, weight: 0.15 },
];
const NOISE_WEIGHT = 0.15;

export const keySound: SoundGame<KeySoundApi> = () => {
  let host: SoundHost | null = null;
  const live = new Set<AudioScheduledSourceNode>();
  const nodes = new Set<AudioNode>();

  const keep = <T extends AudioNode>(n: T): T => {
    nodes.add(n);
    return n;
  };
  /** Lets go a source's nodes when it ends. */
  const endWith = (src: AudioScheduledSourceNode, mine: AudioNode[]): void => {
    live.add(src);
    src.onended = () => {
      live.delete(src);
      src.disconnect();
      for (const n of mine) {
        n.disconnect();
        nodes.delete(n);
      }
    };
  };

  /** One clink at `t` (the context's time), `level` of the peak, its pitch `pitch` (Hz). */
  const clink = (h: SoundHost, t: number, level: number, pitch: number): void => {
    const ctx = h.ctx;
    const peak = KEYS_PEAK * level;
    const env = keep(ctx.createGain());
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.004);
    env.gain.linearRampToValueAtTime(peak * 0.3, t + 0.05);
    env.gain.linearRampToValueAtTime(0, t + RING);
    env.connect(h.world);
    for (const p of PARTIALS) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = pitch * p.ratio;
      const weight = keep(ctx.createGain());
      weight.gain.value = p.weight;
      osc.connect(weight);
      weight.connect(env);
      endWith(osc, [weight]);
      osc.start(t);
      osc.stop(t + RING + 0.01);
    }
    const src = ctx.createBufferSource();
    src.buffer = h.noise;
    const band = keep(ctx.createBiquadFilter());
    band.type = "bandpass";
    band.Q.value = 4;
    band.frequency.value = 5500;
    const weight = keep(ctx.createGain());
    weight.gain.value = NOISE_WEIGHT;
    src.connect(band);
    band.connect(weight);
    weight.connect(env);
    // The noise's end lets the clink's envelope go too: the partials stop with it, and are silent by then.
    endWith(src, [band, weight, env]);
    src.start(t, h.random() * Math.max(h.noise.duration - RING - 0.1, 0));
    src.stop(t + RING + 0.01);
  };

  const api: KeySoundApi = {
    keys() {
      if (host === null) return;
      const now = host.ctx.currentTime;
      for (const c of CLINKS) clink(host, now + c.at, c.level, 2800 + host.random() * 900);
    },
  };
  const side = {
    unlocked(h: SoundHost): void {
      host = h;
    },
    disposed(): void {
      host = null;
      for (const s of live) {
        s.onended = null;
        try {
          s.stop();
        } catch {
          // Not started, or already stopped.
        }
        s.disconnect();
      }
      live.clear();
      for (const n of nodes) n.disconnect();
      nodes.clear();
    },
  };
  return { side, api };
};
