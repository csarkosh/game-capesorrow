/**
 * What a measuring tool may read of the cold open, and the two things it may do (`globalThis.__portAshtonCold`, as the car's
 * `__portAshtonCar` and the map's `__capeMap` are): put up by the cold open's side while its session runs, and only where the console's
 * `coldstate` and `coldnext` are answered (a development build, or `?cmd=debug`). It draws nothing and changes nothing but what `next`
 * brings and what `light` is handed.
 *
 * - `state()`: the scene's state as `coldstate` prints it: `phase`, the walk (`walk`, before the first visit), the visits (`visits`, from the
 *   first), the last's hold (`hold`, the old lull: the finale's build plays under it, from the last visit's coming to the catch) or the catch
 *   (`caught`); `played`, the seconds of play; the visits' own state (`visits.ts`: how many have come,
 *   `visits`; the one on the stage, `on`; how far off it stands, `distance`; its fade; how each was placed, `how` and `record`; whether the
 *   scene is calm; and where they stand in their course, `step`); the creature as it stands (`creature`, null off the stage); and `look`,
 *   which look the scene was made with (`built`, `plain`, `dry` or `plaindry`); with the player's place and facing, the eye, and where
 *   home is walked to (a flat's street door, a house's light); every answer is a copy, so nothing a tool does reaches a record the scene moves. Null before the scene has a player. With them, the scare
 *   (`coldScare.ts`): `scare`, its section and frame on screen (null when nothing is), whether the clip's frames are all decoded
 *   (`ready`), how many are (`decoded`) and of how many (`frames`, 0 until known, and with no scare), and whether the game's picture in
 *   `picture` was lit when last read (`pictureLit`, read once a second while it runs; null when it does not). A recording of the canvas
 *   does not hold the scare, whose layers are DOM over it: this, and `picture`, are how it is checked.
 * - `scare(score?)`: the scare's score in use (`coldScore.ts`), a copy; with a score, that score taken and returned, or, where it is not
 *   sound for the scene, `{ refused }` with what is wrong, and nothing taken. A score taken takes effect when a scare's first section
 *   starts (the lull, or the catch where there is no lull): on this session's scare where that has not come yet, and otherwise on the
 *   next session's. A scare that has begun plays on with the score it began with.
 * - `picture(on?)`: a `MediaStream` (30 a second) of the picture as the player sees it: the game's picture, read through its canvas's own
 *   captured stream (a `drawImage` of the WebGPU canvas from the scene's frame reads black), with the scare's layers drawn over it as the
 *   screen blends them (`../scare/picture.ts`), drawn each frame while it is asked for; `picture(false)` stops it and frees its canvas;
 *   null where there is no scare. Nothing is made until it is asked for.
 * - `next()`: what `coldnext` does (the visit on the stage goes and the next comes at once; in the last's hold, the catch), returning its
 *   line, with nothing shown on the screen.
 * - `route()`: the way home on foot from the scene's start, as the scene plans it (`homeFor`'s route: `planRoute` on the map's street
 *   graph, then up a porch's steps where the light or door stands over its deck, `routeIn`, past a car at the curb before a flat's
 *   door, `pastTheCurb`), with its start going round what stands on its
 *   first leg, a car parked before the bar's door (`measuringRoute`), so a measuring walker steered along it is not stopped there:
 *   points in walking order, the bar's door first and home's door or light last, a copy each time; none where there is no home.
 * - `light(values?)`: home's wash, to tune it on the screen. With nothing, its values in force; with an object, any of `r`, `g`, `b`
 *   (its colour before the grade), its walls' gain far and near (`gain`, `nearGain`), its windows' (`windows`, `nearWindows`), and the
 *   distances between which the one gives way to the other (`from`, `near`, metres), set on the live wash from the next frame, and the
 *   values then in force. With them, read against: `thresholdGain` (the look's halation threshold as a gain of the present colour),
 *   `tapStep` (the halation blur's step between taps, drawn pixels), and `drawnGain` and `drawnWindows` (the gains on the latest frame).
 *   A copy each time; null where the scene has no light to tune (`homeLight` in `coldLight.ts`).
 * - `mix(values?)`: the scene's mix (`COLD_MIX`, `coldMix.ts`), to tune it by ear. With nothing, its numbers in force; with an object, any of
 *   them set on the live scene from the next frame (or the next sound), and the numbers then in force. A copy each time; null where the
 *   scene's sound is not there to tune (a bus that does not wear it).
 * - `sounds(on?)`: a log of the scare's sound, one entry a screen frame (`ColdSoundEntry`: the time played and the audio clock's, the
 *   score frame, how many frames it passed, each sound played and its level, the duck, the swell's and the roar's gains), the last 300.
 *   Kept only while asked: `sounds(true)` starts it (empty), `sounds()` reads it, `sounds(false)` stops it and gives what it kept;
 *   nothing is made or kept otherwise. Null where there is no scare. Read it after the scare, not during it: a read copies all 300
 *   entries on the page's main thread (about half a second on a slow machine, measured), which stalls the scene it is measuring.
 * - `audio()`: everything the page sends to its output, as a `MediaStream` for a recording made in the page (`coldPageAudio.ts`'s
 *   `stream`: the session's bus after its master, and the title card's music): made on the first call, the same stream after, kept for the
 *   page's life; null before the bus is unlocked.
 */
import type { ScareReadout } from "../scare/scare.js";
import type { ScareScore } from "../scare/score.js";
import type { ColdMix } from "./coldMix.js";
import { coldScore, setColdScore } from "./coldScore.js";
import type { ColdLookName } from "./coldOpenCommand.js";
import type { HomeLightRead, HomeLightValues } from "./coldLight.js";
import type { Placed } from "./director.js";
import type { SceneDirector } from "./coldSide.js";
import type { VisitsPhase, VisitsState } from "./visits.js";

/** The global's name, the one place it is written. */
export const COLD_DEBUG_GLOBAL = "__portAshtonCold";

type Point = { x: number; y: number; z: number };

/** The cold open as a tool reads it. */
/** Which look the running scene was made with: `built` is the scene's own (`COLD_LOOK`), the rest the console's named looks for looking. */
export type ColdSeenLook = ColdLookName | "built";

/** Where the scene is: the walk, before the first visit; the visits, from the first; the last's hold, under which the finale's build plays; the catch. */
export type ScenePhase = "walk" | "visits" | "hold" | "caught";

/** The scene's state as a tool reads it: the visits' own, under `phase` the scene's (theirs is `step`), with the creature as it stands. */
export type SceneSeen = Omit<VisitsState, "phase"> & { phase: ScenePhase; step: VisitsPhase; creature: Placed | null };

export type ColdSeen = SceneSeen & { player: Point & { yaw: number }; eye: Point; home: Point | null; look: ColdSeenLook; scare: ScareReadout };

/** The scene's phase from the visits' state, and whether the catch has begun. */
export function scenePhase(s: VisitsState, caught: boolean): ScenePhase {
  if (caught || s.phase === "caught") return "caught";
  if (s.phase === "hold") return "hold";
  return s.visits > 0 || s.record.length > 0 ? "visits" : "walk";
}

/** The scene's state in one line, as `coldstate` shows it: where it is, the time played, the visits, and the one on the stage. */
export function sceneLine(s: VisitsState | null, caught = false): string {
  if (s === null) return "The opening has not begun: no player yet.";
  const parts = [`${scenePhase(s, caught)} at ${s.played.toFixed(1)} s`, `${s.visits}/7 visits`];
  if (s.on !== null && s.distance !== null) parts.push(`visit ${s.on} ${Math.round(s.distance)} m off (${s.how ?? "placed"})`);
  if (s.searching !== null) parts.push(`looking for a place for ${s.searching.toFixed(1)} s`);
  if (s.phase === "hold") parts.push("held");
  if (s.calm) parts.push("calm");
  return parts.join(", ");
}

/** What `coldnext` brings, said: the next visit, or in the last's hold the catch. */
export function nextLine(s: VisitsState | null, caught = false): string {
  if (s === null) return "The opening has not begun: no player yet.";
  if (caught || s.phase === "caught") return "It has caught them already.";
  if (s.phase === "hold") return "The catch, now.";
  return `Visit ${Math.min(7, s.visits + 1)}, now.`;
}

/** The readout with no scare. */
const NO_SCARE: ScareReadout = { section: null, frame: null, ready: false, decoded: 0, frames: 0, pictureLit: null };

export type ColdDebug = {
  state(): ColdSeen | null;
  next(): string;
  route(): { x: number; z: number }[];
  light(values?: Partial<HomeLightValues>): HomeLightRead | null;
  mix(values?: Partial<ColdMix>): ColdMix | null;
  audio(): MediaStream | null;
  scare(score?: unknown): ScareScore | { refused: string[] };
  picture(on?: boolean): MediaStream | null;
  sounds(on?: boolean): ColdSoundEntry[] | null;
};

/** One screen frame of the scare's sound, as the hook's `sounds()` logs it. */
export type ColdSoundEntry = {
  /** Seconds played on the scare's clock, and the audio clock's time (s). */
  t: number;
  audio: number;
  /** The section and frame the clock is on (null for none), and how many score frames the screen frame passed. */
  section: string | null;
  frame: number | null;
  passed: number;
  /** The sounds it played (one of a name, at its level, before the burst's ceiling). */
  sounds: { name: string; level: number }[];
  /** The duck's share after it (1: whole), and the swell's and the roar's gains as last asked. */
  duck: number;
  swell: number;
  roar: number;
};

/** What the answers are built from: what steps the scene (null before its first frame with a player), the player and the eye as the last frame had them, and home's light. */
export type ColdDebugSource = {
  director(): SceneDirector | null;
  /** Whether the catch has begun (absent: as the visits say). */
  caught?(): boolean;
  player(): (Point & { yaw: number }) | null;
  eye(): Point;
  home(): Point | null;
  /** Which look the scene was made with (absent: the built one). */
  look?(): ColdSeenLook;
  /** The way home on foot as the route's flat list of x and z, or null where there is no home. */
  route(): readonly number[] | null;
  /** Home's wash's knob, read or set (`homeLight`); absent where the scene has none. */
  light?(values?: Partial<HomeLightValues>): HomeLightRead;
  /** The scene's mix, read or set (`coldSound.ts`'s `coldMix`); absent where the bus does not wear the scene's sound. */
  mix?(values?: Partial<ColdMix>): ColdMix;
  /** The page's sound as a stream, or null before there is one; absent where there is none to be had. */
  audio?(): MediaStream | null;
  /** The scare's readout, and its picture asked for or stopped; absent where the scene has no scare. */
  scare?(): ScareReadout;
  picture?(on: boolean): MediaStream | null;
  /** The scare's sound log: started, stopped, read; absent where the scene has no scare. */
  sounds?(on?: boolean): ColdSoundEntry[];
};

/** A plain copy of a score, so nothing a tool does reaches the one in use. */
const copy = (score: ScareScore): ScareScore => JSON.parse(JSON.stringify(score)) as ScareScore;

export function coldDebug(source: ColdDebugSource): ColdDebug {
  return {
    state() {
      const d = source.director();
      const p = source.player();
      if (d === null || p === null) return null;
      const e = source.eye();
      const h = source.home();
      const v = d.state();
      const c = d.stage.creature;
      const { phase, ...rest } = v;
      return {
        ...rest,
        phase: scenePhase(v, source.caught?.() ?? false),
        step: phase,
        creature: c === null ? null : { x: c.x, y: c.y, z: c.z, yaw: c.yaw },
        player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw },
        eye: { x: e.x, y: e.y, z: e.z },
        home: h === null ? null : { x: h.x, y: h.y, z: h.z },
        look: source.look?.() ?? "built",
        scare: { ...(source.scare?.() ?? NO_SCARE) },
      };
    },
    next() {
      const d = source.director();
      if (d === null) return nextLine(null);
      const line = nextLine(d.state(), source.caught?.() ?? false);
      d.next();
      return line;
    },
    route() {
      const pts = source.route();
      const out: { x: number; z: number }[] = [];
      if (pts !== null) for (let i = 0; i + 1 < pts.length; i += 2) out.push({ x: pts[i] as number, z: pts[i + 1] as number });
      return out;
    },
    light(values) {
      if (source.light === undefined) return null;
      return { ...source.light(values) };
    },
    mix(values) {
      if (source.mix === undefined) return null;
      return { ...source.mix(values) };
    },
    audio() {
      return source.audio?.() ?? null;
    },
    scare(score) {
      if (score === undefined) return copy(coldScore().score);
      const refused = setColdScore(score);
      return refused.length > 0 ? { refused } : copy(coldScore().score);
    },
    picture(on = true) {
      return source.picture?.(on) ?? null;
    },
    sounds(on) {
      return source.sounds?.(on) ?? null;
    },
  };
}

/** Puts the handle where a tool looks for it, and returns the way to take it away (which takes away only this handle). */
export function installColdDebug(handle: ColdDebug): () => void {
  const g = globalThis as Record<string, unknown>;
  g[COLD_DEBUG_GLOBAL] = handle;
  return () => {
    if (g[COLD_DEBUG_GLOBAL] === handle) delete g[COLD_DEBUG_GLOBAL];
  };
}
