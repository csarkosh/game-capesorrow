/**
 * What a measuring tool may read of the cold open, and the one thing it may do (`globalThis.__portAshtonCold`, as the car's
 * `__portAshtonCar` and the map's `__capeMap` are): put up by the cold open's side while its session runs, and only where the console's
 * `coldstate` and `coldnext` are answered (a development build, or `?cmd=debug`). It draws nothing and changes nothing but what `next`
 * brings.
 *
 * - `state()`: the director's state as `coldstate` prints it, with the player's place and facing, the eye, and home's light; every answer is
 *   a copy, so nothing a tool does reaches a record the scene moves. Null before the scene has a player.
 * - `next()`: what `coldnext` does (the next beat as soon as its rules let it), returning its line, with nothing shown on the screen.
 * - `pace()`: the scene's pace (`COLD_PACES`); `pace(name)` sets it, as `coldpace` does, and returns the pace then (a name not a pace's
 *   changes nothing).
 */
import { COLD_PACES, stateLine, type ColdPace, type Director, type DirectorState } from "./director.js";

/** The global's name, the one place it is written. */
export const COLD_DEBUG_GLOBAL = "__portAshtonCold";

type Point = { x: number; y: number; z: number };

/** The cold open as a tool reads it. */
export type ColdSeen = DirectorState & { player: Point & { yaw: number }; eye: Point; home: Point | null; pace: ColdPace };

export type ColdDebug = {
  state(): ColdSeen | null;
  next(): string;
  pace(next?: string): ColdPace;
};

/** What the answers are built from: the side's director (null before its first frame with a player), the player and the eye as the last frame had them, and home's light. */
export type ColdDebugSource = {
  director(): Director | null;
  player(): (Point & { yaw: number }) | null;
  eye(): Point;
  home(): Point | null;
  pace(): ColdPace;
  setPace(pace: ColdPace): void;
};

export function coldDebug(source: ColdDebugSource): ColdDebug {
  return {
    state() {
      const d = source.director();
      const p = source.player();
      if (d === null || p === null) return null;
      const e = source.eye();
      const h = source.home();
      return { ...d.state(), player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, eye: { x: e.x, y: e.y, z: e.z }, home: h === null ? null : { x: h.x, y: h.y, z: h.z }, pace: source.pace() };
    },
    next() {
      const d = source.director();
      return d === null ? stateLine(null) : d.force();
    },
    pace(next) {
      if (next !== undefined && Object.hasOwn(COLD_PACES, next)) source.setPace(next as ColdPace);
      return source.pace();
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
