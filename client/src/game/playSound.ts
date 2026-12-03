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
 * - **A Play that starts the cold open** makes no bus (`page.ts`): that session has its own (`coldOpen/coldBus.ts`).
 * - **A session no Play started** (a follower, a game's own address) is left as the engine has it, locked until a pointer press.
 * - **The detective's session after the cold open** comes on by itself, since a player who walks by keyboard may never press a pointer in
 *   it: silent under the title card (`hold`), unlocked and faded in at the card's cut (`on`, the one call the cut makes), or at its first
 *   frame where the scene ended with no card (`onAtFirstFrame`). Where the browser holds its context, the next key, click or touch runs it.
 *   A browser that lets a context start only inside a press would hold that one silent until the next, and there may be none for a whole scene: so
 *   its context is made **ahead** (`ahead`), in a press while the session before it plays, run once in that press and then suspended: such a
 *   browser lets one that has run so run again at any call. It stands suspended, with nothing connected and nothing rendered, until the
 *   session's bus is unlocked, and is the one that bus takes. Every press asks until it has run (a browser counts what it will: not Escape, for
 *   some not a modifier, for a touch its end and not its start). Where no press comes, the bus makes its own at the cut as before.
 * - **A scene of the session's own** (`driveIn/driveInSide.ts`) holds it too, as another owner, from its side's making to its own cut: the card
 *   going does not open it.
 * - **A bus no session took** (back on the title page, a visitor turned away, a failed start) is let go (`drop`).
 */
import { createAmbientAudio, type AmbientAudio, type SoundGame } from "@csarkosh/engine/game/ambientAudio";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import { gameSound, type GameSoundApi } from "./sound.js";

/** How long the sound takes to come in from silence (s). */
export const FADE_IN_S = 2.4;

/** Whose a hold is where none is said: the title card's (`coldOpen/handOff.ts`). */
const CARD: unknown = "card";

/** The page's actions a browser may count as leave to start sound. */
const GESTURES = ["pointerdown", "keydown", "touchend", "click"] as const;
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
  /** From now the page's presses make the next session's context, once, and have it run and stand suspended until that session's bus takes it. */
  ahead(): void;
  /** The page's mute changed while no session holds the bus. */
  muted(on: boolean): void;
  /** Lets go of a bus no session took. */
  drop(): void;
  /**
   * Until `on` or `free` by the same `owner`, the session's bus is silent though a press unlocks it: a title card is up over the session, or
   * a scene of the session's own has not begun. With more than one owner it stays silent until the last of them lets go.
   */
  hold(owner?: unknown): void;
  /** The owner's hold ends with no more said: with no other, a bus a press had unlocked under it comes in, and a locked one is left locked. */
  free(owner?: unknown): void;
  /**
   * The owner's hold ends, and the session is seen: its bus is unlocked, with no press, and comes in from silence. Nothing more while another
   * still holds it (theirs is the call that opens it), where it already runs, or where no session has one.
   */
  on(owner?: unknown): void;
  /** Whether `owner` holds it now. */
  holding(owner?: unknown): boolean;
  /** Whether the session's bus runs: what is played on a context the browser holds back would all be heard at once when it is let go. */
  running(): boolean;
  /** The next session to have a first frame is `on` at it (`framed`). */
  onAtFirstFrame(): void;
  /** A session has its first frame. */
  framed(): void;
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

/** Asks `ctx` to run at every gesture and at the tab's return while it does not, and has it come in again (`back`) once it does. */
function keepRunning(ctx: AudioContext, back: () => void, page: GestureTarget | null): () => void {
  const c = ctx as AudioContext & { addEventListener?: AudioContext["addEventListener"]; removeEventListener?: AudioContext["removeEventListener"] };
  // "interrupted" is a phone's, and in no type.
  const state = (): string => ctx.state as string;
  /** It ran, and then stopped: the next run fades in. A context held from the start still has the first fade to come. */
  let ran = state() === "running";
  let stopped = false;
  const watch = (): void => {
    if (state() === "running") {
      if (stopped) back();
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

/** What is kept of a session's bus: its unlock from silence, its coming in where a press unlocked it under a hold, and whether its context runs. */
type Own = { on(): void; free(): void; running(): boolean };

export function createPlaySound(given: PlaySoundDeps = {}): PlaySound {
  /** The page's own, with every bus unlocked on the context made ahead where there is one (`takeCtx`). */
  const deps = { ...given, createCtx: (): AudioContext => takeCtx() };
  const pageOf = deps.page ?? documentPage;
  /** Play's bus, until a session takes it. */
  let waiting: SessionAudio | null = null;
  /** The bus of the session there is, until it goes: its unlock from silence, and its coming in where a press unlocked it under a hold. */
  let current: Own | null = null;
  const owns = new WeakMap<SessionAudio, Own>();
  /** Who holds the session's sound silent. */
  const holders = new Set<unknown>();
  let owed = false;
  const newCtx = given.createCtx ?? (() => new AudioContext());
  /** The next session's context, made in a press (`ahead`), and what takes the presses' listeners off while they are on. */
  let forward: AudioContext | null = null;
  let disarm: (() => void) | null = null;

  /** A press while the next session's context has not yet run: it is made, if it is not, and asked to run. Refused or not answered, the next press asks. */
  function press(): void {
    try {
      const c = (forward ??= newCtx());
      void Promise.resolve(c.resume?.()).then(() => {
        if (forward !== c || (c.state as string) !== "running") return;
        disarm?.();
        void Promise.resolve(c.suspend?.()).catch(() => undefined);
      }, () => undefined);
    } catch {
      // None to be had here: the session tries its own.
      disarm?.();
    }
  }

  /** The context a bus is unlocked on: the one made ahead, once, else a new one. */
  const takeCtx = (): AudioContext => {
    const c = forward;
    forward = null;
    disarm?.();
    return c !== null && (c.state as string) !== "closed" ? c : newCtx();
  };

  /** A bus of the game's sound; `fade` brings it in from silence, which Play's own does, and a session's that comes on by itself. */
  function make(fade: boolean): SessionAudio {
    let stopKeeping: () => void = () => undefined;
    /** Brings the world in from silence, once the bus is unlocked. */
    let come: (() => void) | null = null;
    /** Unlocked under a hold: the world is silent until it ends. */
    let silent = false;
    let ctx: BaseAudioContext | null = null;
    const side: SoundGame<GameSoundApi> = () => {
      const game = gameSound();
      return {
        api: game.api,
        side: {
          unlocked(host) {
            game.side.unlocked(host);
            const scene = (host.scene as GainNode).gain;
            come = () => {
              silent = holders.size > 0;
              if (!silent) return fadeIn(host.ctx, scene);
              scene.cancelScheduledValues(host.ctx.currentTime);
              scene.setValueAtTime(0, host.ctx.currentTime);
            };
            if (fade || holders.size > 0) come();
            ctx = host.ctx;
            stopKeeping = keepRunning(host.ctx, come, pageOf());
          },
          disposed() {
            if (current === own) current = null;
            stopKeeping();
            ctx = null;
            game.side.disposed();
          },
        },
      };
    };
    const bus = createAmbientAudio(side, deps.createCtx);
    const own = {
      on() {
        if (come !== null) return;
        fade = true;
        bus.unlock();
      },
      free() {
        if (silent) come?.();
      },
      running: () => ctx !== null && (ctx.state as string) === "running",
    };
    owns.set(bus, own);
    return bus;
  }

  const drop = (): void => {
    waiting?.dispose();
    waiting = null;
    owed = false;
    disarm?.();
    if (forward !== null) void Promise.resolve(forward.close?.()).catch(() => undefined);
    forward = null;
  };
  const free = (owner: unknown = CARD): void => {
    holders.delete(owner);
    if (holders.size === 0) current?.free();
  };
  const on = (owner: unknown = CARD): void => {
    free(owner);
    if (holders.size > 0) return;
    try {
      current?.on();
    } catch (error) {
      // No sound to be had: the game goes on.
      console.warn("The session's sound could not start.", error);
    }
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
      const bus = waiting ?? make(false);
      waiting = null;
      current = owns.get(bus) ?? null;
      return bus;
    },
    holding: (owner = CARD) => holders.has(owner),
    running: () => current?.running() ?? false,
    ahead() {
      if (forward !== null || disarm !== null) return;
      const page = pageOf();
      for (const type of GESTURES) page?.addEventListener(type, press, true);
      disarm = () => {
        disarm = null;
        for (const type of GESTURES) page?.removeEventListener(type, press, true);
      };
    },
    muted: (on) => waiting?.setMuted(on),
    drop,
    hold(owner = CARD) {
      holders.add(owner);
    },
    free,
    on,
    onAtFirstFrame() {
      owed = true;
    },
    framed() {
      if (!owed) return;
      owed = false;
      on();
    },
  };
}

/** The page's one: Play's press and the session's game are in different modules. */
export const playSound = createPlaySound();
