/**
 * A scare as a scene holds it: the clip's frames (`frames.ts`), the layers (`layers.ts`), the clock that stands still in pause
 * (`clock.ts`) and the player (`player.ts`), made together as the scene's session starts and let go together by every way out. It knows
 * nothing of any scene: the scene hands it its clip, its score (`score.ts`), whether to play it calm, its tables of sounds and gains and
 * its duck, and tells it its anchors as they come.
 *
 *     scene ── step(engaged) each frame ─┬─ clock.run ─ frames.step (one a frame) ─ player.frame ─ layers ─ (picture)
 *           ── anchor / expect ──────────┘                                         └─ sounds, gains, duck, ended ─ whenOver
 *
 * - **Each frame** (`step`, told whether the scene is played): the clock runs or stands still, one frame of the clip is decoded where one
 *   is due, the canvas sized once the frames know their size, and the player draws. On its first frames under the scene's opening cover
 *   (not yet played), the layers are warmed for a frame; never once the scene has been played.
 * - **`afterEnd(section, ms, fn)`**: `fn` once the clock has played `ms` past a section's end (the scene's held black after the
 *   finish, so the black and the sound timed on the audio clock from the sting both stand still in a pause and run through a stall).
 * - **`endsIn(section)`**: how long from now, on its clock, a section ends, once its anchor has come (the scene times its sound after it).
 * - **`whenOver(section, done)`**: `done` once, at the section's end (the player's), or at its bound where frames stop coming (its end
 *   and `SCARE_GRACE_MS` on the clock, which counts only play), or as it is let go; false where the section will not end (no such
 *   section, its anchor not come, or let go).
 * - **Every way out** lets it go: `dispose` (the scene's session going by any road), the page left (`pagehide`), and the page hidden once a
 *   section that ends has begun (before, or with only a loop begun, a hidden page changes nothing: the frames go on decoding).
 * - **`gate(name, open)`**: the scene's gate held open or shut, for the sections under it (`player.ts`): the game's picture is read for
 *   them from its opening (where they tear or split it), and let go `GATE_GRACE` after it shuts. Let go: the layers off the page, the frames
 *   freed, the picture stopped, the duck given back and a held gain set to nothing, its listeners and timer off, a wait said; after, nothing it does reaches anything.
 * - **`picture(on)`**: a stream of the picture as the player sees it (`picture.ts`), made only when asked for, drawn each frame while it
 *   is, stopped with `picture(false)`; the readout says whether the game's picture in it was lit (`pictureLit`).
 * - **The game's picture** (`feed.ts`: its canvas's own captured stream in a video off the page) is made once, as the scare is made (as
 *   the scene starts; none for a calm scene), and asked for a frame only while one is needed: a torn or split frame ahead, or the picture
 *   asked for. It is let go once a section that ends has begun and nothing more needs it, and with the scare.
 * - **One wait at a time**: a second `whenOver` while one waits throws (a scene waits on one section).
 */
import { createPlayClock } from "./clock.js";
import { createGameFeed, type FeedSource, type GameFeed, type GameImage } from "./feed.js";
import { createClipFrames, type ClipFrames } from "./frames.js";
import { SCARE_SIZE, SCARE_Z, createScareLayers, type ScareSurface } from "./layers.js";
import { createScarePicture, type ScarePicture } from "./picture.js";
import { createScarePlayer, type ScareTrace } from "./player.js";
import type { ResolvedScore } from "./score.js";

/**
 * Whether the picture may be split on this browser: only where its brands name Chromium (`navigator.userAgentData`), whose compositor
 * runs the split's filter on the GPU. WebKit and Firefox, which say nothing of their brands, get the tear, the static and the edges.
 */
export function splitsHere(nav: unknown = typeof navigator === "undefined" ? undefined : navigator): boolean {
  const data = (nav as { userAgentData?: { brands?: unknown } } | undefined)?.userAgentData;
  const brands = data?.brands;
  if (!Array.isArray(brands)) return false;
  return brands.some((b) => typeof (b as { brand?: unknown })?.brand === "string" && /\bChromium\b/.test((b as { brand: string }).brand));
}

/** How long past a section's end, of play, it is waited on where frames stop coming (ms). */
export const SCARE_GRACE_MS = 500;

/** How often a clock that stands still (the scene paused) is asked again for the bound, at most (ms). */
const LEAST_WAIT_MS = 50;

export type ScareDeps = {
  url: string;
  doc: Document;
  win: Pick<Window, "addEventListener" | "removeEventListener">;
  score(): ResolvedScore;
  calm(): boolean;
  sounds?: Readonly<Record<string, (level: number) => void>>;
  duck?(share: number, holdFor?: number): void;
  gains?: Readonly<Record<string, (level: number, cut?: boolean) => void>>;
  gainPlans?: Readonly<Record<string, (steps: readonly { readonly at: number; readonly level: number }[]) => void>>;
  /**
   * The game's canvas: its picture is read (through its own stream) for a torn or split frame and for the measuring hook's picture, and the
   * picture's own layers are put right after it (under the HUD).
   */
  game?: (FeedSource & { readonly width: number; readonly height: number }) | null;
  /** Whether the picture may be split (none on the low tier: the tear, the static and the edges only). Default: it may. */
  split?: boolean;
  now?: () => number;
  later?: (ms: number, fn: () => void) => () => void;
  /** Stand-ins, for a test: made from `url`, `doc` and `game` otherwise. */
  frames?: ClipFrames;
  layers?: ScareSurface;
  makeFeed?: (game: FeedSource) => GameFeed | null;
};

/** What the measuring hook says of it. */
export type ScareReadout = { section: string | null; frame: number | null; ready: boolean; decoded: number; frames: number; pictureLit: boolean | null };

export type Scare = {
  step(engaged: boolean): void;
  expect(anchor: string, ms: number): void;
  anchor(anchor: string): void;
  /** The scene's gate `name` held open or shut (`player.ts`): a section under it is drawn only while it is open. */
  gate(name: string, open: boolean): void;
  /**
   * A visit comes (its turn begins): the game's picture asked for a frame each frame from now until a gate shuts, and nothing handed
   * over before now drawn for a section under a gate.
   */
  prime(): void;
  whenOver(section: string, done: () => void): boolean;
  /** How long from now, on its clock (s), a section ends: once its anchor has come; null before, for no such section, or once let go. */
  endsIn(section: string): number | null;
  /**
   * `fn` once, when its clock has played `ms` past a section's end (held in a pause, counted through a stall, as the section's own
   * frames are); null (and never called) where the section's anchor has not come. Let go while it waits, it is called after what was
   * left of the wait, on the page's time. Returns what cancels it.
   */
  afterEnd(section: string, ms: number, fn: () => void): (() => void) | null;
  readout(): ScareReadout;
  picture(on: boolean): MediaStream | null;
  /** Whether it plays the calm variant: read as its first section starts; null before (and where never begun). */
  readonly calm: boolean | null;
  /** Each screen frame's sound told to `fn` while it is set (`player.ts`'s trace, for a measuring tool); null stops it. */
  trace(fn: ((frame: ScareTrace) => void) | null): void;
  dispose(): void;
};

export function createScare(deps: ScareDeps): Scare {
  const { doc, win } = deps;
  const now = deps.now ?? (() => performance.now());
  const later =
    deps.later ??
    ((ms: number, fn: () => void) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
  const clock = createPlayClock(now);
  const game = deps.game ?? null;
  /** The game's picture while it is read; none otherwise. */
  let feed: GameFeed | null = null;
  /** The count of frames handed over (`delivered`) at or before which a frame is too old to draw; and whether frames are asked for from a visit's coming. */
  let staleTo = -1;
  let primed = false;
  /** Whether the feed's frame on hand was handed over after `staleTo` (always, for a feed that cannot say). */
  const fresh = (): boolean => {
    const d = feed?.delivered?.();
    return d === undefined || d > staleTo;
  };
  const gameImage: GameImage | null =
    game === null
      ? null
      : {
          image: () => feed?.image() ?? null,
          get width() {
            return feed?.width ?? 0;
          },
          get height() {
            return feed?.height ?? 0;
          },
        };
  /**
   * The game's picture as the layers draw it: for a section under a gate, only a frame handed over since the visit came or the gate opened
   * (none of an old view); for any other (the build, the finish), the frame on hand, as it always was.
   */
  const layerImage: GameImage | null =
    gameImage === null
      ? null
      : {
          image: () => (!player.gated || fresh() ? gameImage.image() : null),
          get width() {
            return gameImage.width;
          },
          get height() {
            return gameImage.height;
          },
        };
  // The layers first: where they cannot be made (no 2D canvas) this throws before the clip is fetched; and where the frames cannot be
  // made, the layers are taken off the page again.
  const under = game !== null && typeof (game as Partial<Element>).after === "function" ? (game as unknown as Element) : null;
  const layers = deps.layers ?? createScareLayers(doc, SCARE_Z, layerImage, { under, split: deps.split !== false });
  let frames: ClipFrames;
  try {
    frames = deps.frames ?? createClipFrames(deps.url, { doc });
  } catch (e) {
    layers.dispose();
    throw e;
  }
  let gone = false;
  let sizedW = 0, sizedH = 0;
  /** 0: not warmed; 1: shown this frame; 2: done (or never, once played). */
  let warm = 0;
  let waiting: { section: string; done: () => void } | null = null;
  let unbound: (() => void) | null = null;
  let picture: ScarePicture | null = null;
  /** The waits past a section's end: each its time on the clock, its function and its timer. */
  const afters = new Set<{ at: number; fn: () => void; timer: (() => void) | null }>();
  const armAfter = (a: { at: number; fn: () => void; timer: (() => void) | null }): void => {
    const left = (a.at - clock.seconds()) * 1000;
    // Within a millisecond is there (the clock's arithmetic is not exact).
    if (left <= 1) {
      afters.delete(a);
      a.timer = null;
      return void a.fn();
    }
    a.timer = later(clock.running ? left : Math.max(LEAST_WAIT_MS, left), () => {
      a.timer = null;
      if (afters.has(a) && !gone) armAfter(a);
    });
  };

  const say = (): void => {
    unbound?.();
    unbound = null;
    const w = waiting;
    waiting = null;
    w?.done();
  };
  const player = createScarePlayer({
    score: deps.score,
    calm: deps.calm,
    clock: clock.seconds,
    layers,
    images: frames,
    ...(deps.sounds === undefined ? {} : { sounds: deps.sounds }),
    ...(deps.duck === undefined ? {} : { duck: deps.duck }),
    ...(deps.gains === undefined ? {} : { gains: deps.gains }),
    ...(deps.gainPlans === undefined ? {} : { gainPlans: deps.gainPlans }),
    ended: (name) => {
      if (waiting !== null && waiting.section === name) say();
    },
  });

  const startFeed = (): void => {
    if (feed !== null || game === null || gone) return;
    // A feed that cannot be made is none (the tear falls back to the tint's edge): never a throw into the scene's frame or its sting.
    try {
      feed = (deps.makeFeed ?? ((g: FeedSource) => createGameFeed(doc, g)))(game);
    } catch {
      feed = null;
    }
  };
  const stopFeed = (): void => {
    feed?.dispose();
    feed = null;
  };

  const letGo = (): void => {
    if (gone) return;
    gone = true;
    win.removeEventListener("pagehide", letGo);
    doc.removeEventListener("visibilitychange", onVisibility);
    player.release();
    picture?.dispose();
    picture = null;
    stopFeed();
    frames.dispose();
    layers.dispose();
    say();
    // A wait past a section's end goes on, on the page's time, for what was left of it: the scene still ends.
    for (const a of [...afters]) {
      a.timer?.();
      const left = Math.max(0, (a.at - clock.seconds()) * 1000);
      a.timer = later(left, () => {
        afters.delete(a);
        a.fn();
      });
    }
  };
  function onVisibility(): void {
    if (doc.visibilityState === "hidden" && player.ending) letGo();
  }
  win.addEventListener("pagehide", letGo);
  doc.addEventListener("visibilitychange", onVisibility);
  // The game's picture's stream made once, now, as the scene starts (never on a beat); none for a calm scene, which tears nothing.
  if (deps.calm() !== true) startFeed();

  /** The bound: asked again until the clock passes the section's end and the grace. */
  const arm = (end: number): void => {
    const left = (end + SCARE_GRACE_MS / 1000 - clock.seconds()) * 1000;
    // Within a millisecond is there (the clock's arithmetic is not exact).
    if (left <= 1) return void say();
    unbound = later(clock.running ? left : Math.max(LEAST_WAIT_MS, left), () => {
      unbound = null;
      if (!gone && waiting !== null) arm(end);
    });
  };

  return {
    step(engaged) {
      if (gone) return;
      clock.run(engaged);
      frames.step();
      // The canvas sized (and the static made) on the first frame, at the default size until the clip's own is known.
      const w = frames.width > 0 && frames.height > 0 ? frames.width : SCARE_SIZE.width;
      const h = frames.width > 0 && frames.height > 0 ? frames.height : SCARE_SIZE.height;
      if (w !== sizedW || h !== sizedH) {
        sizedW = w;
        sizedH = h;
        layers.size(w, h);
      }
      if (warm === 1) {
        layers.warm(false);
        warm = 2;
      } else if (warm === 0) {
        if (engaged || player.begun) warm = 2;
        else {
          layers.warm(true);
          warm = 1;
        }
      }
      // The game's picture: a frame of it asked for while a torn or split frame lies ahead or the picture is asked for; let go once a
      // section that ends has begun and none lies ahead (it is not needed again: a later need makes it again).
      if (feed !== null) {
        if (picture !== null || primed || player.tornAhead) {
          feed.frame?.();
          layers.fit();
        } else if (player.ending) stopFeed();
      }
      player.frame();
      picture?.draw();
    },
    expect(anchor, ms) {
      if (gone) return;
      player.expect(anchor, ms / 1000);
      if (player.tornAhead) startFeed();
    },
    anchor(anchor) {
      if (gone) return;
      if (warm === 1) {
        layers.warm(false);
        warm = 2;
      }
      player.anchor(anchor);
      if (player.tornAhead) startFeed();
    },
    gate(name, open) {
      if (gone) return;
      // Opened: nothing handed over before now is drawn. Shut: the visit's own asking ends (the grace goes on).
      if (open) staleTo = feed?.delivered?.() ?? -1;
      else primed = false;
      player.gate(name, open);
      if (player.tornAhead) startFeed();
    },
    prime() {
      if (gone) return;
      primed = true;
      staleTo = feed?.delivered?.() ?? -1;
      if (feed === null && deps.calm() !== true) startFeed();
    },
    whenOver(section, done) {
      if (gone) return false;
      const end = player.endOf(section);
      if (end === null) return false;
      if (waiting !== null) throw new Error("the scare waits on one section at a time");
      waiting = { section, done };
      arm(end);
      return true;
    },
    endsIn(section) {
      if (gone) return null;
      const end = player.endOf(section);
      return end === null ? null : end - clock.seconds();
    },
    afterEnd(section, ms, fn) {
      if (gone) return null;
      const end = player.endOf(section);
      if (end === null) return null;
      const a = { at: end + ms / 1000, fn, timer: null as (() => void) | null };
      afters.add(a);
      armAfter(a);
      return () => {
        afters.delete(a);
        a.timer?.();
        a.timer = null;
      };
    },
    readout() {
      const n = frames.count;
      return { section: player.section, frame: player.at, ready: n > 0 && frames.decoded >= n, decoded: frames.decoded, frames: n, pictureLit: picture?.lit ?? null };
    },
    picture(on) {
      if (gone || !on) {
        picture?.dispose();
        picture = null;
        return null;
      }
      if (picture === null && game !== null && gameImage !== null) {
        startFeed();
        picture = createScarePicture(doc, gameImage, game, layers, now);
      }
      return picture?.stream ?? null;
    },
    get calm() {
      return player.calm;
    },
    trace(fn) {
      player.trace(gone ? null : fn);
    },
    dispose: letGo,
  };
}
