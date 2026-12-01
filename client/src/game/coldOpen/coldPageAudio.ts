/**
 * The cold open's audio that outlives its session, made with the page (`page.ts`) and kept for its life.
 *
 * **Why the page's own.** The engine's sound bus is a session's (`app.ts` makes it with the session and closes its context as the session
 * goes), and the scene's end starts the detective's session under the title card: the scene's bus is closed about as the card comes up,
 * and the detective's is not unlocked until the player's first click in it. So the motif's fall, which the design has heard under the
 * card, plays on a context of the page's own, outside both sessions.
 *
 * - **`open`**, at the scene's bus's unlock: the page's context, made once (where the browser holds a context made outside a gesture
 *   suspended, it runs from the page's next key or click).
 * - **`prepareFall`**, the scene's render queue's last job: the fall rendered once at this context's rate.
 * - **`playFall`**, on the cut to black: the fall started `after` seconds on, on this context's own clock, so the load under the card (a
 *   stalled main thread) does not move it; at its level, under the page's volume (the engine's default, as a session's bus starts) and
 *   mute (read where the page keeps it as it starts, and every `MUTE_EVERY_MS` while it is owed: the shell tells the page of a change, but
 *   the page leaves the mute to the shell, and the fall needs only to follow it). Once.
 * - **`fadeFall`**, as the card goes (`handOff.ts`'s `going`) or leaves by any road: the fall faded out over its `fade`, so it is never
 *   heard under the detective's play.
 * - **`stream`**, for the measuring hook (`coldDebug.ts`'s `audio()`, under its rule): a `MediaStream` of everything heard, made once and
 *   the same stream after: a session bus's master (what the player hears of it: the world's beds through its limiter, the scene's bus,
 *   after the volume and the mute) carried into this context through a stream of its own, and the fall after this context's volume and
 *   mute. A later session's master (the scene played again) is carried into the same stream. Connecting a tap changes nothing heard. The
 *   page's context is then kept for the page's life, so the stream goes on across the hand-off (and a scene played again on the page has
 *   its fall on it as the first had); what it carries of the scene's bus ends
 *   with the scene's session, and nothing of the detective's session's bus is in it.
 * - **`release`**, as the scene's session goes: the context let go where nothing of it is owed (no scene holds it, no fall to come, no
 *   stream). While a scene holds it with nothing owed (the fall rendered, the cut not come, no stream) it waits suspended.
 */
import { DEFAULT_VOLUME } from "@csarkosh/engine/game/ambientAudio";
import { motifScore } from "./motif.js";
import { renderMotif } from "./motifVoice.js";
import { resumeOnGesture } from "./coldSound.js";
import type { Stereo } from "./sound/dsp.js";

export type ColdPageAudio = {
  open(): void;
  prepareFall(): boolean;
  playFall(after: number, level: number, fade: number): void;
  fadeFall(): void;
  setMuted(on: boolean): void;
  stream(master: AudioNode | null): MediaStream | null;
  release(): void;
};

/** How often the page's mute is read while the fall is owed (ms). */
export const MUTE_EVERY_MS = 100;

export type ColdPageAudioDeps = {
  /** Whether the page is muted now. */
  muted(): boolean;
  /** Calls `fn` every `ms`; returns what stops it. */
  every?: (ms: number, fn: () => void) => () => void;
  createCtx?: () => AudioContext;
  /** The fall's samples at a rate: the motif's `fall`. */
  render?: (rate: number) => Stereo;
};

export function createColdPageAudio(deps: ColdPageAudioDeps): ColdPageAudio {
  const createCtx = deps.createCtx ?? (() => new AudioContext());
  const render = deps.render ?? ((rate: number) => renderMotif(motifScore("fall"), rate));
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let fall: AudioBuffer | null = null;
  /** The fall once asked for: playing or still to start, and what fades it. */
  let playing: { src: AudioBufferSourceNode; gain: GainNode; level: number; fade: number; faded: boolean } | null = null;
  let played = false;
  /** A scene has it open (from its unlock until its session goes). */
  let holding = false;
  /** Suspended by this, while it waits with nothing owed. */
  let parked = false;
  let tap: MediaStreamAudioDestinationNode | null = null;
  const bridged = new WeakSet<AudioNode>();
  let unhook: () => void = () => undefined;
  const every = deps.every ?? ((ms: number, fn: () => void) => {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  });
  let unwatch: () => void = () => undefined;
  let mutedNow = false;

  const volume = (): number => (deps.muted() ? 0 : DEFAULT_VOLUME);
  /** The page's mute on the fall: as the engine's master takes it, within a breath. */
  const applyMute = (on: boolean): void => {
    if (ctx === null || out === null) return;
    out.gain.setTargetAtTime(on ? 0 : DEFAULT_VOLUME, ctx.currentTime, 0.05 / 3);
  };

  const letGo = (): void => {
    if (playing === null) {
      unwatch();
      unwatch = () => undefined;
    }
    if (ctx === null || holding || playing !== null || tap !== null) return;
    unhook();
    unhook = () => undefined;
    void ctx.close();
    ctx = null;
    out = null;
    fall = null;
  };

  /** Runs again what this suspended. */
  const wake = (): void => {
    if (!parked || ctx === null) return;
    parked = false;
    const c = ctx;
    // A browser that will not let it run again outside a gesture: the next key, click or touch asks.
    const again = (): void => {
      if (ctx !== c || c.state !== "suspended") return;
      unhook();
      unhook = resumeOnGesture(c);
    };
    void Promise.resolve(c.resume?.()).then(again, again);
  };

  return {
    open() {
      holding = true;
      // Each scene has its fall: a context kept for the page (a stream was taken) plays the next scene's as the first's.
      played = false;
      if (ctx !== null) return;
      ctx = createCtx();
      out = ctx.createGain();
      out.gain.value = volume();
      out.connect(ctx.destination);
      played = false;
      unhook = resumeOnGesture(ctx);
    },
    prepareFall() {
      if (ctx === null || fall !== null) return false;
      const s = render(ctx.sampleRate);
      fall = ctx.createBuffer(2, s.left.length, s.sampleRate);
      fall.copyToChannel(s.left, 0);
      fall.copyToChannel(s.right, 1);
      // Nothing is owed until the cut: it waits suspended (no audio thread kept awake), unless a recording's stream runs through it.
      if (ctx.state === "running" && tap === null && playing === null) {
        parked = true;
        void Promise.resolve(ctx.suspend?.()).catch(() => undefined);
      }
      return true;
    },
    playFall(after, level, fade) {
      if (ctx === null || out === null || fall === null || played) return;
      played = true;
      wake();
      unwatch();
      const src = ctx.createBufferSource();
      src.buffer = fall;
      const gain = ctx.createGain();
      gain.gain.value = level;
      src.connect(gain);
      gain.connect(out);
      const entry = { src, gain, level, fade, faded: false };
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
        if (playing === entry) playing = null;
        letGo();
      };
      src.start(ctx.currentTime + Math.max(0, after));
      playing = entry;
      mutedNow = deps.muted();
      applyMute(mutedNow);
      unwatch = every(MUTE_EVERY_MS, () => {
        const on = deps.muted();
        if (on !== mutedNow) {
          mutedNow = on;
          applyMute(on);
        }
      });
    },
    fadeFall() {
      const p = playing;
      if (p === null || ctx === null || p.faded) return;
      // Faded once: a second call (the card leaving after its fade) changes nothing.
      p.faded = true;
      const now = ctx.currentTime;
      p.gain.gain.cancelScheduledValues(now);
      p.gain.gain.setValueAtTime(p.level, now);
      p.gain.gain.linearRampToValueAtTime(0, now + p.fade);
      p.src.stop(now + p.fade);
    },
    setMuted: applyMute,
    stream(master) {
      if (ctx === null || out === null || master === null) return null;
      wake();
      if (tap === null) {
        tap = ctx.createMediaStreamDestination();
        out.connect(tap);
      }
      if (!bridged.has(master)) {
        bridged.add(master);
        const from = (master.context as AudioContext).createMediaStreamDestination();
        master.connect(from);
        ctx.createMediaStreamSource(from.stream).connect(tap);
      }
      return tap.stream;
    },
    release() {
      holding = false;
      letGo();
    },
  };
}
