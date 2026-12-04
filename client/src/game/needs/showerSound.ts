/**
 * The shower, heard by the one in it: the water's hiss and the detective humming a little tune over it, synthesised. The game's own part of the engine's audio bus (`SoundGame`),
 * as the body's sounds are (`needsSound.ts`), joined to the scene's bus beside the world (it is at the ear: no wall muffles it). `shower(true)` starts both and plans the whole tune
 * ahead; `shower(false)` lets them fade and go. Called every frame with whether the local player is washing; only a change does anything.
 *
 * The graph (every level is a peak):
 *   hum:   saw (the tune, gliding note to note, a 5.5 Hz vibrato) -- low-pass 700 Hz -- band-pass 260 Hz (the closed mouth's "mm") -- each note's envelope (<= `HUM_PEAK`) -- fade -- scene
 *   water: the bus's noise, looped -- band-pass 2,400 Hz -- low-pass 6,000 Hz -- a gain fluttered 3 times a second (<= `WATER_PEAK`) -- fade -- scene
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";

export type ShowerSoundApi = {
  /** Whether the local player is in the shower now. */
  shower(on: boolean): void;
};

export const HUM_PEAK = 0.11, WATER_PEAK = 0.05;
/** The tune's key note (Hz: E3, a hummed voice's middle), its beat (s), and how long a tune is planned for (s: past the 12 s of a wash). */
const ROOT = 165, BEAT = 60 / 108, PLAN = 16;
/** The tune, as (semitones over the key note, beats); a rest is NaN. Two phrases, a question and its answer, over and over. */
const TUNE: readonly (readonly [number, number])[] = [
  [0, 1], [4, 0.5], [7, 0.5], [9, 1], [7, 1], [4, 0.5], [2, 0.5], [0, 2], [NaN, 1],
  [2, 1], [4, 0.5], [7, 0.5], [4, 1], [2, 1], [0, 0.5], [-3, 0.5], [0, 2], [NaN, 1],
];

/** A note of the tune planned: when it starts and how long it lasts (s from the start), and its pitch (Hz). */
export type HumNote = { at: number; seconds: number; hz: number };

/** The tune's notes from 0 to `until` seconds, the tune repeated; rests leave gaps. */
export function humNotes(until: number): HumNote[] {
  const out: HumNote[] = [];
  let t = 0;
  for (let i = 0; t < until; i = (i + 1) % TUNE.length) {
    const [semi, beats] = TUNE[i] as readonly [number, number];
    const seconds = beats * BEAT;
    if (!Number.isNaN(semi)) out.push({ at: t, seconds, hz: ROOT * 2 ** (semi / 12) });
    t += seconds;
  }
  return out;
}

export const showerSound: SoundGame<ShowerSoundApi> = () => {
  let host: SoundHost | null = null;
  let on = false;
  // The voices running now: their sources and every node, let go together.
  let sources: AudioScheduledSourceNode[] = [];
  let nodes: AudioNode[] = [];
  let fade: GainNode | null = null;

  const letGo = (srcs: AudioScheduledSourceNode[], ns: AudioNode[]): void => {
    for (const s of srcs) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
      s.disconnect();
    }
    for (const n of ns) n.disconnect();
  };

  const start = (h: SoundHost): void => {
    const ctx = h.ctx;
    const now = ctx.currentTime;
    const keep = <T extends AudioNode>(n: T): T => {
      nodes.push(n);
      return n;
    };
    fade = keep(ctx.createGain());
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + 0.4);
    fade.connect(h.scene);

    // The water.
    const water = ctx.createBufferSource();
    water.buffer = h.noise;
    water.loop = true;
    const band = keep(ctx.createBiquadFilter());
    band.type = "bandpass";
    band.frequency.value = 2400;
    band.Q.value = 0.5;
    const low = keep(ctx.createBiquadFilter());
    low.type = "lowpass";
    low.frequency.value = 6000;
    const level = keep(ctx.createGain());
    level.gain.value = WATER_PEAK * 0.85;
    const flutter = ctx.createOscillator();
    flutter.frequency.value = 3;
    const flutterDepth = keep(ctx.createGain());
    flutterDepth.gain.value = WATER_PEAK * 0.15;
    flutter.connect(flutterDepth);
    flutterDepth.connect(level.gain);
    water.connect(band);
    band.connect(low);
    low.connect(level);
    level.connect(fade);

    // The hum: one voice that glides through the tune, its level shaped note by note.
    const voice = ctx.createOscillator();
    voice.type = "sawtooth";
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.5;
    const vibratoDepth = keep(ctx.createGain());
    vibratoDepth.gain.value = 1.2;
    vibrato.connect(vibratoDepth);
    vibratoDepth.connect(voice.frequency);
    const mouth = keep(ctx.createBiquadFilter());
    mouth.type = "lowpass";
    mouth.frequency.value = 700;
    const formant = keep(ctx.createBiquadFilter());
    formant.type = "bandpass";
    formant.frequency.value = 260;
    formant.Q.value = 1.1;
    const notes = keep(ctx.createGain());
    // A breath before the first note.
    const begin = now + 0.8;
    notes.gain.setValueAtTime(0, now);
    voice.frequency.setValueAtTime(ROOT, now);
    for (const n of humNotes(PLAN)) {
      const t = begin + n.at;
      voice.frequency.setTargetAtTime(n.hz, t, 0.025);
      notes.gain.setTargetAtTime(HUM_PEAK, t, 0.03);
      // Each note eases off a little at its end, so the rhythm is heard.
      notes.gain.setTargetAtTime(HUM_PEAK * 0.35, t + n.seconds * 0.8, 0.04);
    }
    notes.gain.setTargetAtTime(0, begin + PLAN, 0.1);
    voice.connect(mouth);
    mouth.connect(formant);
    formant.connect(notes);
    notes.connect(fade);

    sources = [water, flutter, voice, vibrato];
    nodes.push(...sources);
    water.start(now, h.random() * Math.max(0, h.noise.duration - 1));
    flutter.start(now);
    voice.start(now);
    vibrato.start(now);
  };

  const stop = (h: SoundHost | null): void => {
    const srcs = sources;
    const ns = nodes;
    sources = [];
    nodes = [];
    if (h === null || fade === null) {
      letGo(srcs, ns);
      fade = null;
      return;
    }
    const now = h.ctx.currentTime;
    fade.gain.cancelScheduledValues(now);
    fade.gain.setValueAtTime(fade.gain.value, now);
    fade.gain.linearRampToValueAtTime(0, now + 0.5);
    fade = null;
    for (const s of srcs) s.stop(now + 0.55);
    // The nodes go when the last source has stopped.
    const last = srcs[0];
    if (last !== undefined) last.onended = () => letGo([], ns);
    else letGo([], ns);
  };

  const api: ShowerSoundApi = {
    shower(next) {
      if (next === on) return;
      on = next;
      if (host === null) return;
      if (next) start(host);
      else stop(host);
    },
  };
  const side = {
    unlocked(h: SoundHost): void {
      host = h;
      if (on) start(h);
    },
    disposed(): void {
      stop(null);
      host = null;
    },
  };
  return { side, api };
};
