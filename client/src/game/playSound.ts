/**
 * The sound that Play starts.
 *
 * A browser lets sound start only from a person's action. The engine unlocks a session's bus at the first pointer press after the
 * session is made, which is after Play's own press is over: the page stayed silent until a second press (a keyboard's Play until any
 * press), and then came in at full level. So the page makes the session's bus itself, inside Play's press (`pressed`), runs its context
 * there and then, and hands that bus to the session Play starts (`session`).
 *
 * - **The fade** is the scene's gain, `FADE_IN_S` from silence, on Play's bus as it starts and on any bus as a stopped context comes
 *   back: the master is left to the volume and the mute, which the page may change
 *   while it runs (`muted`).
 * - **A stopped context** (a browser that holds one back, a phone that interrupts it for a call or another app) is asked to run again at
 *   every press, key and touch and at the tab's return, and fades in again from where it comes back.
 * - **A session no Play started** (a follower, a game's own address) unlocks at its first key or touch too: the engine hears the mouse.
 * - **A bus no session took** (back on the title page, a visitor turned away, a failed start) is let go (`drop`).
 */
import { createAmbientAudio, type AmbientAudio, type SoundGame } from "@csarkosh/engine/game/ambientAudio";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import { gameSound, type GameSoundApi } from "./sound.js";

/** How long the sound takes to come in from silence (s). */
export const FADE_IN_S = 2.4;

/** The page's actions a browser may count as leave to start sound. */
const GESTURES = ["pointerdown", "keydown", "touchend", "click"] as const;
/** Those the engine's own unlock does not hear (it listens for the pointer alone). */
const UNHEARD = ["keydown", "touchend"] as const;

/** Where the gestures and the tab's return are heard. */
export type GestureTarget = {
  addEventListener(type: string, fn: () => void, capture?: boolean): void;
  removeEventListener(type: string, fn: () => void, capture?: boolean): void;
};

export type PlaySoundDeps = {
  createCtx?: () => AudioContext;
  /** The page the gestures are heard on; null where there is none. */
  page?: () => GestureTarget | null;
};

export type SessionAudio = AmbientAudio & GameSoundApi;

export type PlaySound = {
  /** Play was pressed, inside its press: a bus is made and runs now, under the page's mute and the look's weather. */
  pressed(muted: boolean, weather: WeatherParams): void;
  /** The bus of the session being made: Play's, once, or a new one. */
  session(): SessionAudio;
  /** The page's mute changed while no session holds the bus. */
  muted(on: boolean): void;
  /** Lets go of a bus no session took. */
  drop(): void;
};

/** The page's gestures as the document hears them: before anything on the page can stop them (the map, the drive's buttons). */
function documentPage(): GestureTarget | null {
  return typeof document === "undefined" ? null : (document as unknown as GestureTarget);
}

/** The gain from silence to full over `FADE_IN_S`, on the context's own clock: a context not yet running starts it when it does. */
function fadeIn(ctx: BaseAudioContext, gain: AudioParam): void {
  const now = ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(0, now);
  gain.linearRampToValueAtTime(1, now + FADE_IN_S);
}

/** Asks `ctx` to run at every gesture and at the tab's return while it does not, and fades it in again once it does. */
function keepRunning(ctx: AudioContext, gain: AudioParam, page: GestureTarget | null): () => void {
  const c = ctx as AudioContext & { addEventListener?: AudioContext["addEventListener"]; removeEventListener?: AudioContext["removeEventListener"] };
  // "interrupted" is a phone's, and in no type.
  const state = (): string => ctx.state as string;
  /** It ran, and then stopped: the next run fades in. A context held from the start still has the first fade to come. */
  let ran = state() === "running";
  let stopped = false;
  const watch = (): void => {
    if (state() === "running") {
      if (stopped) fadeIn(ctx, gain);
      stopped = false;
      ran = true;
    } else if (ran && state() !== "closed") stopped = true;
  };
  const ask = (): void => {
    if (state() === "running" || state() === "closed") return;
    try {
      // Refused (a key a browser does not count): the next gesture asks again.
      void Promise.resolve(c.resume?.()).then(watch, () => undefined);
    } catch {
      return;
    }
  };
  const types = [...GESTURES, "visibilitychange"];
  c.addEventListener?.("statechange", watch);
  for (const type of types) page?.addEventListener(type, ask, true);
  ask();
  return () => {
    c.removeEventListener?.("statechange", watch);
    for (const type of types) page?.removeEventListener(type, ask, true);
  };
}

export function createPlaySound(deps: PlaySoundDeps = {}): PlaySound {
  const pageOf = deps.page ?? documentPage;
  /** Play's bus, until a session takes it. */
  let waiting: SessionAudio | null = null;

  /** A bus of the game's sound; `fade` brings it in from silence, which Play's own does and no other session's. */
  function make(fade: boolean): SessionAudio {
    let stopKeeping: () => void = () => undefined;
    const side: SoundGame<GameSoundApi> = () => {
      const game = gameSound();
      return {
        api: game.api,
        side: {
          unlocked(host) {
            game.side.unlocked(host);
            const scene = (host.scene as GainNode).gain;
            if (fade) fadeIn(host.ctx, scene);
            stopKeeping = keepRunning(host.ctx, scene, pageOf());
          },
          disposed() {
            stopKeeping();
            game.side.disposed();
          },
        },
      };
    };
    return createAmbientAudio(side, deps.createCtx);
  }

  /** `bus`, unlocked at its first key or touch as well as by the engine's pointer press. */
  function heard(bus: SessionAudio): SessionAudio {
    const page = pageOf();
    const unlock = (): void => bus.unlock();
    const unlisten = (): void => {
      for (const type of UNHEARD) page?.removeEventListener(type, unlock, true);
    };
    for (const type of UNHEARD) page?.addEventListener(type, unlock, true);
    bus.onUnlock(unlisten);
    const dispose = bus.dispose;
    bus.dispose = () => {
      unlisten();
      dispose();
    };
    return bus;
  }

  const drop = (): void => {
    waiting?.dispose();
    waiting = null;
  };

  return {
    pressed(muted, weather) {
      drop();
      try {
        const bus = make(true);
        bus.setMuted(muted);
        bus.setWeather(weather);
        bus.unlock();
        waiting = bus;
      } catch (error) {
        // No sound to be had: Play goes on, and the session tries its own.
        console.warn("The sound could not start at Play.", error);
      }
    },
    session() {
      const bus = waiting;
      waiting = null;
      return bus ?? heard(make(false));
    },
    muted: (on) => waiting?.setMuted(on),
    drop,
  };
}

/** The page's one: Play's press and the session's game are in different modules. */
export const playSound = createPlaySound();
