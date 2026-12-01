/**
 * What a measuring tool may read of the cold open, and the one thing it may do (`globalThis.__portAshtonCold`, as the car's
 * `__portAshtonCar` and the map's `__capeMap` are): put up by the cold open's side while its session runs, and only where the console's
 * `coldstate` and `coldnext` are answered (a development build, or `?cmd=debug`). It draws nothing and changes nothing but what `next`
 * brings.
 *
 * - `state()`: the director's state as `coldstate` prints it (with the figure's fade, `fade`; whether the latest appearance arrived in view
 *   out of the murk, `inView`; and whether it withdrew, `withdrew`), with the player's place and facing, the eye, and home's light; and
 *   what the renderer holds of the figure (`figure`, `FigureState` in `creatureParts.ts`: its visible flag, its opacity, the dissolve last
 *   written, whether the fallback is in use, whether a draw is held for it and in which pass, and where its world matrix stands it; null
 *   with no renderer part drawing it), so a rig can tell it drawn from not drawn without a picture. Every answer is a copy, so nothing a
 *   tool does reaches a record the scene moves. Null before the scene has a player.
 * - `next()`: what `coldnext` does (the next beat as soon as its rules let it), returning its line, with nothing shown on the screen.
 * - `route()`: the way home on foot from the scene's start, as the scene plans it (`homeFor`'s route, `planRoute` on the map's street
 *   graph): points in walking order, the bar's door first and the porch last, a copy each time; none where there is no home.
 */
import type { FigureState } from "./creatureParts.js";
import { stateLine, type Director, type DirectorState } from "./director.js";

/** The global's name, the one place it is written. */
export const COLD_DEBUG_GLOBAL = "__portAshtonCold";

type Point = { x: number; y: number; z: number };

/** The cold open as a tool reads it. */
export type ColdSeen = DirectorState & { player: Point & { yaw: number }; eye: Point; home: Point | null; figure: FigureState | null };

export type ColdDebug = {
  state(): ColdSeen | null;
  next(): string;
  route(): { x: number; z: number }[];
};

/** What the answers are built from: the side's director (null before its first frame with a player), the player and the eye as the last frame had them, and home's light. */
export type ColdDebugSource = {
  director(): Director | null;
  player(): (Point & { yaw: number }) | null;
  eye(): Point;
  home(): Point | null;
  /** The way home on foot as the route's flat list of x and z, or null where there is no home. */
  route(): readonly number[] | null;
  /** What the renderer holds of the figure, or null with no renderer part drawing it; absent, null. */
  figure?(): FigureState | null;
};

export function coldDebug(source: ColdDebugSource): ColdDebug {
  return {
    state() {
      const d = source.director();
      const p = source.player();
      if (d === null || p === null) return null;
      const e = source.eye();
      const h = source.home();
      const f = source.figure?.() ?? null;
      const figure = f === null ? null : { ...f, at: f.at === null ? null : { x: f.at.x, y: f.at.y, z: f.at.z } };
      return { ...d.state(), player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, eye: { x: e.x, y: e.y, z: e.z }, home: h === null ? null : { x: h.x, y: h.y, z: h.z }, figure };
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
