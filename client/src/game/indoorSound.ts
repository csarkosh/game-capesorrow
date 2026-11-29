/**
 * The murmur of a room heard through its wall, synthesised: a few voices that say nothing. It is the game's own part of the engine's audio bus
 * (`SoundGame`), as the car's voice is: made when the browser unlocks audio and joined to the world's bus, so the page's mute, hush and muffle
 * reach it.
 *
 * The graph (every level is a peak):
 *   for each of `VOICES` voices: saw (the voice's pitch) --+-- band-pass (a first formant) --\
 *                                                          \-- band-pass (a second formant) -+-- the voice's gain (its syllables, <= 1) --\
 *   all the voices -- 0.22 -- low-pass 520 Hz -- low-pass 900 Hz (the wall) -- the room's gain (<= `LIFE_PEAK`) -- the world's bus
 * A voice speaks in syllables: its gain is raised and let fall a few times a second, each syllable on a pitch and a pair of formants of its
 * own, in phrases with a breath between them. The syllables are scheduled a little ahead on the context's clock each time the level is set
 * (once a frame), so a page that is not drawn falls silent. Behind the wall's two low-passes nothing of a word is left, which is the point.
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";

export type IndoorSoundApi = {
  /** The room as it is heard now (every frame): how loud, 0 to 1, and of how many voices. */
  indoor(level: number, voices: number): void;
  /** What the last `indoor(...)` was given: one record, written in place, for a measuring tool to read. */
  indoorHeard(): { level: number; voices: number };
};

/** The most voices, the room's loudest (of full scale), and how far ahead syllables are scheduled (s). */
export const VOICES = 5, LIFE_PEAK = 0.11, AHEAD = 0.35;
/** The pitches the voices speak at (Hz): two low, three higher. */
const PITCH: readonly number[] = [108, 132, 176, 205, 228];
/** The vowels a syllable is spoken on: its two formants, Hz. */
const VOWELS: readonly (readonly [number, number])[] = [[700, 1150], [420, 1900], [520, 920], [320, 2200], [600, 1650], [460, 1300]];
/** How quickly the room's level is followed (s). */
const SMOOTH = 0.35;

/** A syllable: when it begins after the one before, how long it rises, holds and falls (s), how loud (0 to 1), its pitch against the voice's own, and its vowel. */
export type Syllable = { gap: number; rise: number; hold: number; fall: number; loud: number; pitch: number; vowel: number };

/**
 * The next syllable of a voice, from four draws (each 0 to 1) and how many syllables the phrase has had: three to five a second, and after
 * four to nine of them a breath of up to two seconds. Pure, so that what a voice does is known without a context.
 */
export function syllable(a: number, b: number, c: number, d: number, said: number): Syllable {
  const breath = said >= 4 + Math.floor(a * 6);
  return {
    gap: breath ? 0.5 + b * 1.6 : 0.03 + b * 0.12,
    rise: 0.03 + c * 0.03,
    hold: 0.04 + d * 0.11,
    fall: 0.05 + a * 0.07,
    loud: 0.45 + c * 0.55,
    pitch: 0.9 + d * 0.28,
    vowel: Math.min(VOWELS.length - 1, Math.floor(b * VOWELS.length)),
  };
}

type Voice = { saw: OscillatorNode; first: BiquadFilterNode; second: BiquadFilterNode; gain: GainNode; next: number; said: number };
type Graph = { host: SoundHost; nodes: AudioNode[]; voices: Voice[]; room: GainNode };

export const indoorSound: SoundGame<IndoorSoundApi> = () => {
  let g: Graph | null = null;
  const heard = { level: 0, voices: 0 };

  const side = {
    unlocked(host: SoundHost): void {
      const ctx = host.ctx;
      const nodes: AudioNode[] = [];
      const make = <T extends AudioNode>(n: T): T => {
        nodes.push(n);
        return n;
      };
      const mix = make(ctx.createGain());
      mix.gain.value = 0.22;
      const wall = make(ctx.createBiquadFilter());
      wall.type = "lowpass";
      wall.frequency.value = 520;
      wall.Q.value = 0.6;
      const wall2 = make(ctx.createBiquadFilter());
      wall2.type = "lowpass";
      wall2.frequency.value = 900;
      wall2.Q.value = 0.5;
      const room = make(ctx.createGain());
      room.gain.value = 0;
      mix.connect(wall);
      wall.connect(wall2);
      wall2.connect(room);
      room.connect(host.world);
      const voices: Voice[] = [];
      for (let i = 0; i < VOICES; i++) {
        const saw = make(ctx.createOscillator());
        saw.type = "sawtooth";
        saw.frequency.value = PITCH[i % PITCH.length] as number;
        const first = make(ctx.createBiquadFilter());
        first.type = "bandpass";
        first.Q.value = 4;
        const second = make(ctx.createBiquadFilter());
        second.type = "bandpass";
        second.Q.value = 6;
        const gain = make(ctx.createGain());
        gain.gain.value = 0;
        saw.connect(first);
        saw.connect(second);
        first.connect(gain);
        second.connect(gain);
        gain.connect(mix);
        saw.start();
        voices.push({ saw, first, second, gain, next: 0, said: 0 });
      }
      g = { host, nodes, voices, room };
    },
    disposed(): void {
      if (g === null) return;
      const gone = g;
      g = null;
      for (const v of gone.voices) v.saw.stop();
      for (const n of gone.nodes) n.disconnect();
    },
  };

  const api: IndoorSoundApi = {
    indoorHeard: () => heard,
    indoor(level, voices) {
      heard.level = Number.isFinite(level) ? Math.min(Math.max(level, 0), 1) : 0;
      heard.voices = heard.level > 0 ? Math.min(VOICES, Math.max(0, Math.floor(voices))) : 0;
      if (g === null) return;
      const { host } = g;
      const now = host.ctx.currentTime;
      g.room.gain.cancelScheduledValues(now);
      g.room.gain.setTargetAtTime(heard.level * LIFE_PEAK, now, SMOOTH);
      // The syllables of the voices that speak, up to a little ahead of now: a voice that has been silent begins a moment from now, not all at once.
      for (let i = 0; i < heard.voices; i++) {
        const v = g.voices[i] as Voice;
        if (v.next < now) v.next = now + host.random() * 0.4;
        while (v.next < now + AHEAD) {
          const s = syllable(host.random(), host.random(), host.random(), host.random(), v.said);
          const at = v.next + s.gap;
          const vowel = VOWELS[s.vowel] as readonly [number, number];
          v.saw.frequency.setTargetAtTime((PITCH[i % PITCH.length] as number) * s.pitch, at, 0.03);
          v.first.frequency.setTargetAtTime(vowel[0], at, 0.02);
          v.second.frequency.setTargetAtTime(vowel[1], at, 0.02);
          v.gain.gain.setValueAtTime(0, at);
          v.gain.gain.linearRampToValueAtTime(s.loud, at + s.rise);
          v.gain.gain.setValueAtTime(s.loud, at + s.rise + s.hold);
          v.gain.gain.linearRampToValueAtTime(0, at + s.rise + s.hold + s.fall);
          v.said = s.gap >= 0.5 ? 1 : v.said + 1;
          v.next = at + s.rise + s.hold + s.fall;
        }
      }
    },
  };
  return { side, api };
};
