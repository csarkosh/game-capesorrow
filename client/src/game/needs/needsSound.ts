/**
 * The body's two small sounds, synthesised: a stomach growl (hungry) and a dry swallow (thirsty). The game's own part of the engine's audio bus (`SoundGame`), as the car's voice is: made
 * when the browser unlocks audio and joined to the world's bus, so the volume, the mute, the hush and the muffle reach them. Each is one shot with its own nodes, let go when it ends.
 *
 * The graph (every level is a peak):
 *   growl: saw (90 Hz falling to 48) -- low-pass 260 Hz -- a gain shaken 11 times a second (the rumble) -- envelope (<= `GROWL_PEAK`) -- the world's bus
 *   swallow: the bus's noise -- band-pass (500 Hz rising to 1,100) -- envelope (<= `SWALLOW_PEAK`, two short pulses) -- the world's bus
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";

export type NeedsSoundApi = {
  /** A stomach growl. */
  growl(): void;
  /** A dry swallow. */
  swallow(): void;
};

export const GROWL_PEAK = 0.14, GROWL_SECONDS = 1.3, SWALLOW_PEAK = 0.1, SWALLOW_SECONDS = 0.45;

export const needsSound: SoundGame<NeedsSoundApi> = () => {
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

  const api: NeedsSoundApi = {
    growl() {
      if (host === null) return;
      const ctx = host.ctx;
      const now = ctx.currentTime;
      const saw = keep(ctx.createOscillator());
      saw.type = "sawtooth";
      saw.frequency.setValueAtTime(90, now);
      saw.frequency.linearRampToValueAtTime(48, now + GROWL_SECONDS);
      const low = keep(ctx.createBiquadFilter());
      low.type = "lowpass";
      low.frequency.value = 260;
      const shake = keep(ctx.createGain());
      shake.gain.value = 0.6;
      const lfo = keep(ctx.createOscillator());
      lfo.frequency.value = 11;
      const depth = keep(ctx.createGain());
      depth.gain.value = 0.4;
      lfo.connect(depth);
      depth.connect(shake.gain);
      const env = keep(ctx.createGain());
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(GROWL_PEAK, now + 0.25);
      env.gain.linearRampToValueAtTime(GROWL_PEAK * 0.6, now + GROWL_SECONDS * 0.7);
      env.gain.linearRampToValueAtTime(0, now + GROWL_SECONDS);
      saw.connect(low);
      low.connect(shake);
      shake.connect(env);
      env.connect(host.world);
      endWith(saw, [low, shake, depth, env]);
      live.add(lfo);
      lfo.onended = () => {
        live.delete(lfo);
        lfo.disconnect();
      };
      saw.start(now);
      lfo.start(now);
      saw.stop(now + GROWL_SECONDS + 0.02);
      lfo.stop(now + GROWL_SECONDS + 0.02);
    },
    swallow() {
      if (host === null) return;
      const ctx = host.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = host.noise;
      const band = keep(ctx.createBiquadFilter());
      band.type = "bandpass";
      band.Q.value = 3;
      band.frequency.setValueAtTime(500, now);
      band.frequency.linearRampToValueAtTime(1100, now + 0.14);
      const env = keep(ctx.createGain());
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(SWALLOW_PEAK, now + 0.03);
      env.gain.linearRampToValueAtTime(0, now + 0.16);
      env.gain.linearRampToValueAtTime(SWALLOW_PEAK * 0.45, now + 0.24);
      env.gain.linearRampToValueAtTime(0, now + SWALLOW_SECONDS);
      src.connect(band);
      band.connect(env);
      env.connect(host.world);
      endWith(src, [band, env]);
      src.start(now, host.random() * Math.max(host.noise.duration - SWALLOW_SECONDS - 0.1, 0));
      src.stop(now + SWALLOW_SECONDS + 0.02);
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
