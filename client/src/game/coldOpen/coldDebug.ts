/**
 * What a measuring tool may read of the cold open, and the two things it may do (`globalThis.__portAshtonCold`, as the car's
 * `__portAshtonCar` and the map's `__capeMap` are): put up by the cold open's side while its session runs, and only where the console's
 * `coldstate` and `coldnext` are answered (a development build, or `?cmd=debug`). It draws nothing and changes nothing but what `next`
 * brings and what `light` is handed.
 *
 * - `state()`: the director's state as `coldstate` prints it (with `look`, which look the scene was made with: `built`, `plain`, `dry` or `plaindry`; with the figure's fade, `fade`; whether the latest appearance arrived in view
 *   out of the murk, `inView`; and whether it withdrew, `withdrew`), with the player's place and facing, the eye, and home's light; every
 *   answer is a copy, so nothing a tool does reaches a record the scene moves. Null before the scene has a player.
 * - `next()`: what `coldnext` does (the next beat as soon as its rules let it), returning its line, with nothing shown on the screen.
 * - `route()`: the way home on foot from the scene's start, as the scene plans it (`homeFor`'s route, `planRoute` on the map's street
 *   graph): points in walking order, the bar's door first and the porch last, a copy each time; none where there is no home.
 * - `light(values?)`: home's light, to tune it on the screen. With nothing, its values in force; with an object, any of `r`, `g`, `b`
 *   (its colour before the grade), `gain`, `core` and `halo` (metres), and how it is drawn near, `from` and `least` (metres) and
 *   `nearGain`, set on the live light from the next frame, and the values then in force. With them, read against: `thresholdGain` (the
 *   look's halation threshold as a gain of the present colour), `tapStep` (the halation blur's step between taps, drawn pixels),
 *   `frameHeight` (the drawn frame's height, pixels), and `drawnScale` and `drawnGain` (the card's scale and gain on the latest frame).
 *   A copy each time; null where the scene has no light to tune (`homeLight` in `creatureParts.ts`, which says what makes the card again).
 * - `mix(values?)`: the scene's mix (`COLD_MIX`, `coldMix.ts`), to tune it by ear. With nothing, its numbers in force; with an object, any of
 *   them set on the live scene from the next frame (or the next sound), and the numbers then in force. A copy each time; null where the
 *   scene's sound is not there to tune (a bus that does not wear it).
 * - `audio()`: everything the page sends to its output, as a `MediaStream` for a recording made in the page (`coldPageAudio.ts`'s
 *   `stream`: the session's bus after its master, and the title card's fall): made on the first call, the same stream after, kept for the
 *   page's life; null before the bus is unlocked.
 */
import type { ColdMix } from "./coldMix.js";
import type { ColdLookName } from "./coldOpenCommand.js";
import type { HomeLightRead } from "./creatureParts.js";
import type { HomeLightValues } from "./glow.js";
import { stateLine, type Director, type DirectorState } from "./director.js";

/** The global's name, the one place it is written. */
export const COLD_DEBUG_GLOBAL = "__portAshtonCold";

type Point = { x: number; y: number; z: number };

/** The cold open as a tool reads it. */
/** Which look the running scene was made with: `built` is the scene's own (`COLD_LOOK`), the rest the console's named looks for looking. */
export type ColdSeenLook = ColdLookName | "built";

export type ColdSeen = DirectorState & { player: Point & { yaw: number }; eye: Point; home: Point | null; look: ColdSeenLook };

export type ColdDebug = {
  state(): ColdSeen | null;
  next(): string;
  route(): { x: number; z: number }[];
  light(values?: Partial<HomeLightValues>): HomeLightRead | null;
  mix(values?: Partial<ColdMix>): ColdMix | null;
  audio(): MediaStream | null;
};

/** What the answers are built from: the side's director (null before its first frame with a player), the player and the eye as the last frame had them, and home's light. */
export type ColdDebugSource = {
  director(): Director | null;
  player(): (Point & { yaw: number }) | null;
  eye(): Point;
  home(): Point | null;
  /** Which look the scene was made with (absent: the built one). */
  look?(): ColdSeenLook;
  /** The way home on foot as the route's flat list of x and z, or null where there is no home. */
  route(): readonly number[] | null;
  /** Home's light's knob, read or set (`homeLight`); absent where the scene has none. */
  light?(values?: Partial<HomeLightValues>): HomeLightRead;
  /** The scene's mix, read or set (`coldSound.ts`'s `coldMix`); absent where the bus does not wear the scene's sound. */
  mix?(values?: Partial<ColdMix>): ColdMix;
  /** The page's sound as a stream, or null before there is one; absent where there is none to be had. */
  audio?(): MediaStream | null;
};

export function coldDebug(source: ColdDebugSource): ColdDebug {
  return {
    state() {
      const d = source.director();
      const p = source.player();
      if (d === null || p === null) return null;
      const e = source.eye();
      const h = source.home();
      return { ...d.state(), player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, eye: { x: e.x, y: e.y, z: e.z }, home: h === null ? null : { x: h.x, y: h.y, z: h.z }, look: source.look?.() ?? "built" };
    },
    next() {
      const d = source.director();
      return d === null ? stateLine(null) : d.force();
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
