/**
 * The cold open's audio that outlives its session, made with the page (`page.ts`) and kept for its life.
 *
 * **Why the page's own.** The engine's sound bus is a session's (`app.ts` makes it with the session and closes its context as the session
 * goes), and the scene's end starts the detective's session under the title card: the scene's bus is closed about as the card comes up,
 * and the detective's is not unlocked until the player's first click in it. So the card's music (`sound/strings.ts`) plays on a context
 * of the page's own, outside both sessions.
 *
 * - **`open`**, at the scene's bus's unlock: the page's context, made once (where the browser holds a context made outside a gesture
 *   suspended, it runs from the page's next key or click).
 * - **`prepareCard`**, the last of the finale's jobs in the scene's render queue: the card's music at this context's rate (`cardRate`),
 *   rendered in the scene's render worker and handed over, or rendered here, and made into its buffer, a slice a frame (`"again"` while
 *   more is to come, a large buffer made and each ear filled in calls of their own); nothing of the scene waits on it.
 * - **`cardAhead`**, on the sting: the context run again (it waits suspended with nothing owed), so the music starts on the card's beat,
 *   and the music's level as the scene's mix has it then.
 * - **`playCard`**, on the card's first frame (`handOff.ts`): the music at once, rising in from 26 dB down to its level over `CARD_IN_S` (200 ms), under the page's volume (the engine's
 *   default, as a session's bus starts) and mute (read where the page keeps it as it starts, and every `MUTE_EVERY_MS` while it plays:
 *   the shell tells the page of a change, but the page leaves the mute to the shell); from the card's cut (`CARD_MS` on) scaled to
 *   silence over `CARD_OUT_S` and stopped there, all on this context's own clock, so a stalled main thread under the card moves none of
 *   it. Once a scene. Where it is not rendered by then, the card is silent: it is never late.
 * - **`stopCard`**, on every way out of the card (`handOff.ts`'s `ended`): the music taken away over `STOP_S` and stopped.
 * - **`stream`**, for the measuring hook (`coldDebug.ts`'s `audio()`, under its rule): a `MediaStream` of everything heard, made once and
 *   the same stream after: a session bus's master (what the player hears of it: the world's beds through its limiter, the scene's bus,
 *   after the volume and the mute) carried into this context through a stream of its own, and the card's music after this context's
 *   volume and mute. A later session's master (the scene played again) is carried into the same stream. Connecting a tap changes nothing
 *   heard. The page's context is then kept for the page's life, so the stream goes on across the hand-off (and a scene played again on the
 *   page has its music on it as the first had); what it carries of the scene's bus ends with the scene's session, and nothing of the
 *   detective's session's bus is in it.
 * - **`release`**, as the scene's session goes: the context let go where nothing of it is owed (no scene holds it, no music playing, no
 *   stream). While a scene holds it with nothing owed (the music rendered, the card not come, no stream) it waits suspended.
 */
import { DEFAULT_VOLUME } from "@csarkosh/engine/game/ambientAudio";
import { resumeOnGesture } from "./coldSound.js";
import type { Stereo } from "./sound/dsp.js";
import { bufferWork, slices, type Slices } from "./renderSlices.js";
import { LARGE } from "./sound/dsp.js";
import { stringsWork } from "./sound/strings.js";
import { CARD_MS } from "./titleCard.js";

export type ColdPageAudio = {
  open(): void;
  /**
   * One slice of the card's music (its render, or, `given` its samples rendered elsewhere, its buffer made and filled): `"again"` where more
   * is to come, true where this slice finished it, false where there was nothing to do.
   */
  prepareCard(given?: readonly Stereo[]): boolean | "again";
  /** The rate the music is rendered at (the page's context's), or null before it is opened. */
  cardRate(): number | null;
  cardAhead(level: number): void;
  playCard(): void;
  stopCard(): void;
  setMuted(on: boolean): void;
  stream(master: AudioNode | null): MediaStream | null;
  release(): void;
};

/** How often the page's mute is read while the music plays (ms). */
export const MUTE_EVERY_MS = 100;
/** From the card's cut, the music is scaled to silence over this (s); and taken away over this on a way out (s). */
export const CARD_OUT_S = 0.5, STOP_S = 0.005;
/** The music rises in: from the card's first frame its gain goes straight from `CARD_IN_FROM` of its level (26 dB down) to full over `CARD_IN_S` (s). */
export const CARD_IN_S = 0.2, CARD_IN_FROM = 0.05;

/** The share of its level the music has `t` seconds after its first frame: the rise's straight line, and full from `CARD_IN_S` on. */
export function cardRise(t: number): number {
  return t >= CARD_IN_S ? 1 : CARD_IN_FROM + ((1 - CARD_IN_FROM) * Math.max(t, 0)) / CARD_IN_S;
}

/** The card's music as it is rendered: a slice at a time, then whole. */
export type CardRender = { step(): boolean; result(): Stereo };

export type ColdPageAudioDeps = {
  /** Whether the page is muted now. */
  muted(): boolean;
  /** Calls `fn` every `ms`; returns what stops it. */
  every?: (ms: number, fn: () => void) => () => void;
  createCtx?: () => AudioContext;
  /** The card's music at a rate, to be rendered in slices: the strings, a slice a step (`renderSlices.ts`). */
  render?: (rate: number) => CardRender;
};

export function createColdPageAudio(deps: ColdPageAudioDeps): ColdPageAudio {
  const createCtx = deps.createCtx ?? (() => new AudioContext());
  const render = deps.render ?? ((rate: number) => slices(stringsWork(rate)));
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let music: AudioBuffer | null = null;
  let making: CardRender | null = null;
  /** The music's buffer being made and filled, a slice a call. */
  let filling: Slices<AudioBuffer> | null = null;
  /** The music once started, and what takes it away. */
  let playing: { src: AudioBufferSourceNode; gain: GainNode; stopped: boolean } | null = null;
  let played = false;
  let level = 1;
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
  /** The page's mute on the music: as the engine's master takes it, within a breath. */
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
    music = null;
    making = null;
    filling = null;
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
      // Each scene has its music: a context kept for the page (a stream was taken) plays the next scene's as the first's.
      played = false;
      if (ctx !== null) return;
      ctx = createCtx();
      out = ctx.createGain();
      out.gain.value = volume();
      out.connect(ctx.destination);
      unhook = resumeOnGesture(ctx);
    },
    prepareCard(given) {
      if (ctx === null || music !== null) return false;
      if (filling === null) {
        let s: Stereo;
        if (given?.[0] !== undefined) s = given[0];
        else {
          making ??= render(ctx.sampleRate);
          if (!making.step()) return "again";
          s = making.result();
          making = null;
        }
        filling = slices(bufferWork(ctx, s));
        // A large buffer is made in a call of its own, not after the render's last slice.
        if (given === undefined && s.left.length >= LARGE) return "again";
      }
      if (!filling.step()) return "again";
      music = filling.result();
      filling = null;
      // Nothing is owed until the card: it waits suspended (no audio thread kept awake), unless a recording's stream runs through it.
      if (ctx.state === "running" && tap === null && playing === null) {
        parked = true;
        void Promise.resolve(ctx.suspend?.()).catch(() => undefined);
      }
      return true;
    },
    cardRate: () => ctx?.sampleRate ?? null,
    cardAhead(at) {
      level = at;
      wake();
    },
    playCard() {
      if (ctx === null || out === null || music === null || played) return;
      played = true;
      wake();
      unwatch();
      const src = ctx.createBufferSource();
      src.buffer = music;
      const gain = ctx.createGain();
      src.connect(gain);
      gain.connect(out);
      const entry = { src, gain, stopped: false };
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
        if (playing === entry) playing = null;
        letGo();
      };
      const now = ctx.currentTime, cut = now + CARD_MS / 1000;
      src.start(now);
      // It rises in from quiet to its level over `CARD_IN_S`, written once on this clock.
      gain.gain.setValueAtTime(level * CARD_IN_FROM, now);
      gain.gain.linearRampToValueAtTime(level, now + CARD_IN_S);
      // From the card's cut, to silence over its half second, on this clock: nothing of it after.
      gain.gain.setValueAtTime(level, cut);
      gain.gain.linearRampToValueAtTime(0, cut + CARD_OUT_S);
      src.stop(cut + CARD_OUT_S);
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
    stopCard() {
      const p = playing;
      if (p === null || ctx === null || p.stopped) return;
      // Once: a second call changes nothing.
      p.stopped = true;
      const now = ctx.currentTime;
      p.gain.gain.cancelScheduledValues(now);
      p.gain.gain.setTargetAtTime(0, now, STOP_S / 4.6);
      p.src.stop(now + 2 * STOP_S);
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
