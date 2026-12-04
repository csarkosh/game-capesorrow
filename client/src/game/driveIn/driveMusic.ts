/**
 * The guitar under the drive (`sound/guitar.ts`), made ready and played: one quiet loop, at one level from the cut to after the hand-over.
 *
 * - **Made ready** (`driveBed`, the page's one): a slice a frame (`step`), in whichever session has the frames: the cold open's, once its own
 *   sounds are all rendered (`../coldOpen/coldSide.ts`), and the drive in's own before the cut (`driveInSide.ts`), which goes on with what the
 *   one before it began or begins it where there was none. The last three steps make its buffer and copy an ear each, so that the cut has no samples to copy. The cut
 *   takes it, and nothing keeps it but what plays; not whole by then, it is let go and the scene has no music: it never comes in late.
 * - **Played** (`driveMusic`, worn by the session's bus, `../sound.ts`):
 *
 *       buffer source (the loop, going round) -- gain (its level and its fades) -- the bus's master
 *
 *   beside the voice: under the page's volume and mute, and under no fade or muffle of the world's. It comes in over `MUSIC_IN_S`, and is then
 *   one level until it is ended: straight ramps on the audio's own clock, which no frame holds and no timer keeps.
 * - **Held** (a pause): gone within `MUSIC_HOLD_S`, and its source with it; let go, another goes on from the same place in the loop.
 * - **Ended**: at once or after a while, over a time; the sooner of two ends is the one. Its nodes are let go as its source ends, or there and
 *   then on a context that does not run. The bus going takes it with it, all of it.
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";
import type { Stereo } from "../coldOpen/sound/dsp.js";
import { createGuitar, type GuitarRender } from "./sound/guitar.js";

/** The music's level, of the page's volume (the loop's own is `BED_DB`, `sound/guitar.ts`; the voice's is 1). */
export const MUSIC_LEVEL = 1.34;
/** How long it takes to come in from the cut (s). */
export const MUSIC_IN_S = 1.5;
/** How long it goes on after the hand-over, and how long it then takes to go (s). */
export const MUSIC_AFTER_S = 8, MUSIC_OUT_S = 4;
/** How long it takes to go by every other way out (s). */
export const MUSIC_STOP_S = 0.3;
/** How long it takes to go and to come back round a pause (s). */
export const MUSIC_HOLD_S = 0.05;

export type DriveBed = {
  /** One slice of the loop: whether there was one to do. */
  step(): boolean;
  /** The loop, if it is whole; whole or not, nothing of it is kept here. */
  take(): AudioBuffer | null;
  /** It is wanted no more. */
  drop(): void;
};

/** A buffer of its own rate, for any context, made with none: 8 MB made, then 4 MB copied into each ear, a slice each. */
function* bufferOf(s: Stereo): Generator<void, AudioBuffer> {
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: s.left.length, sampleRate: s.sampleRate });
  yield;
  buffer.copyToChannel(s.left, 0);
  yield;
  buffer.copyToChannel(s.right, 1);
  return buffer;
}

export function createDriveBed(render: () => GuitarRender = createGuitar): DriveBed {
  let making: GuitarRender | null = null;
  let copying: Generator<void, AudioBuffer> | null = null;
  let bed: AudioBuffer | null = null;
  let failed = false;
  const drop = (): void => {
    making = copying = bed = null;
    failed = false;
  };
  return {
    step() {
      if (bed !== null || failed) return false;
      try {
        if (copying === null) {
          making ??= render();
          if (making.step()) {
            copying = bufferOf(making.result());
            making = null;
          }
        } else {
          const { value, done } = copying.next();
          if (done === true) {
            bed = value;
            copying = null;
          }
        }
      } catch (error) {
        console.warn("The drive in's music could not be made.", error);
        drop();
        failed = true;
      }
      return true;
    },
    take() {
      const taken = bed;
      drop();
      return taken;
    },
    drop,
  };
}

/** The page's one: two sessions make it ready. */
export const driveBed = createDriveBed();

export type DriveMusic = {
  /** Held where it is, or let go on from there. */
  hold(on: boolean): void;
  /** Gone over `over` seconds, from `after` seconds from now. */
  end(after: number, over: number): void;
  /** Whether it plays, is held, or is going. */
  live(): boolean;
};

export type DriveMusicApi = {
  /** The loop from its start, coming in now; null on a locked bus. */
  driveMusic(bed: AudioBuffer): DriveMusic | null;
};

/** A source and its gain, from when and where in the music it plays, and its level's course: points joined by straight lines. */
type Voice = { source: AudioBufferSourceNode; gain: GainNode; since: number; from: number; course: readonly Point[] };
type Point = readonly [at: number, level: number];

function levelAt(course: readonly Point[], t: number): number {
  let [at, level] = course[0] as Point;
  for (const [nextAt, next] of course) {
    if (nextAt > t) return level + ((next - level) * Math.max(0, t - at)) / (nextAt - at);
    at = nextAt;
    level = next;
  }
  return level;
}

export const driveMusicSound: SoundGame<DriveMusicApi> = () => {
  let host: SoundHost | null = null;
  const voices = new Set<Voice>();

  const forget = (v: Voice): void => {
    voices.delete(v);
    v.source.disconnect();
    v.gain.disconnect();
  };
  /** The level's course from now on, from where it is now. */
  const steer = (v: Voice, now: number, ...points: Point[]): void => {
    v.course = [[now, levelAt(v.course, now)], ...points];
    v.gain.gain.cancelScheduledValues(now);
    v.course.forEach(([at, level], i) => (i === 0 ? v.gain.gain.setValueAtTime(level, at) : v.gain.gain.linearRampToValueAtTime(level, at)));
  };
  /** Gone over `over` seconds, `after` seconds from now, its nodes with it. */
  const goes = (h: SoundHost, v: Voice, after: number, over: number): void => {
    const now = h.ctx.currentTime, until = now + after + over;
    steer(v, now, ...(after > 0 ? [[now + after, levelAt(v.course, now + after)] as const] : []), [until, 0]);
    v.source.stop(until);
    // A clock that stands tells of no end.
    if ((h.ctx.state as string) !== "running") forget(v);
  };

  return {
    side: {
      unlocked(h) {
        host = h;
      },
      disposed() {
        for (const v of [...voices]) {
          v.source.stop();
          forget(v);
        }
        host = null;
      },
    },
    api: {
      driveMusic(bed) {
        if (host === null) return null;
        const h = host;
        /** What plays now, or null where it is held; where in the music it was held; and when it is ended by. */
        let voice: Voice | null = null;
        let held = 0;
        let endsBy = Infinity;
        /** From `from` seconds into the music, up from nothing over `over`, or over what is left of its coming in. */
        const play = (from: number, over: number): void => {
          const now = h.ctx.currentTime;
          const source = h.ctx.createBufferSource(), gain = h.ctx.createGain();
          source.buffer = bed;
          source.loop = true;
          source.connect(gain);
          gain.connect(h.master);
          const v: Voice = { source, gain, since: now, from, course: [[now, 0]] };
          const left = MUSIC_IN_S - from;
          steer(v, now, ...(left > over ? [[now + over, (MUSIC_LEVEL * (from + over)) / MUSIC_IN_S] as const, [now + left, MUSIC_LEVEL] as const] : [[now + over, MUSIC_LEVEL] as const]));
          source.onended = () => forget(v);
          source.start(now, from % bed.duration);
          voices.add(v);
          voice = v;
        };
        play(0, MUSIC_IN_S);
        return {
          hold(on) {
            if (host !== h || endsBy < Infinity || on === (voice === null)) return;
            if (voice === null) return play(held, MUSIC_HOLD_S);
            held = voice.from + h.ctx.currentTime - voice.since;
            goes(h, voice, 0, MUSIC_HOLD_S);
            voice = null;
          },
          end(after, over) {
            const until = h.ctx.currentTime + after + over;
            if (host !== h || until >= endsBy) return;
            endsBy = until;
            if (voice !== null && voices.has(voice)) goes(h, voice, after, over);
          },
          live: () => host === h && (voice === null ? endsBy === Infinity : voices.has(voice)),
        };
      },
    },
  };
};
