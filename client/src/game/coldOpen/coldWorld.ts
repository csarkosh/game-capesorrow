/**
 * The cold open's world and wire: the walk's, with the walker started in the bar's doorway facing out (`coldSpawn`: where the opening's
 * script, `barExit.ts`, steps her out from), no car in the world, and no press acted on (no car's door, no building's door). Under the calm
 * choice she starts where the script ends, on the sidewalk facing home. Nothing here is simulation shared between machines: the cold open
 * is played alone, and its start is chosen on the host from the town's plan, as the game's own.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { spiralSpawn } from "@csarkosh/engine/sim/spawnGround";
import type { Rules } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../net.js";
import { flashChoice } from "../flashing.js";
import { LINE_AT, START_OUT, barExitEnd, barExitScript, barExitStop, openingZoom, type BarDoor, type BarExitKey, type OpeningZoom, type RedWindow } from "./barExit.js";
import { COLD_WINDOWS } from "./coldWindows.js";
import { directorTown } from "./coldTown.js";
import { sightBlocked, townSkyline } from "./skyline.js";
import { KEEP_TAPER, keptSteps, type ForcedBox, type SceneKeep } from "../town/townMaterial.js";
import { stepGround } from "../../sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../sim/town/steps/levels.js";
import type { Unit } from "../../sim/town/types.js";
import { TITLE_WINDOWS } from "../../titleLook.js";
import type { DirectorTown } from "./director.js";
import { HER_LINES } from "./herLines.js";
import { openingEnds } from "./herVoice.js";
import { FACE_ALONG, homeFor, pointAlong } from "./home.js";
import { planFor } from "../../sim/town/planFor.js";
import { isHome, onStepOf, redInScene, windowCodes } from "../town/windowNight.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { walkGround } from "../../sim/car/start.js";
import { arriveOut, fromRoom, insideRooms, type InsideRoom } from "../../sim/inside/rooms.js";
import { townStart } from "../../sim/town/start.js";
import { WALK_RULES, createWalkWorld, type WalkWorld, type Walker } from "../../sim.js";

/** How far along the bar's street each way the ground is compared to tell which way the street climbs, where there is no home (m). */
export const CLIMB_REACH = 40;

function barOf(seed: number): InsideRoom | undefined {
  return insideRooms(seed).find((room) => room.name === "bar");
}

/**
 * Where the walk home starts on a world's seed, as the route is planned and measured from: in the street at the bar's door (`arriveOut`),
 * facing along the way home, the route to home's street door or porch light (`home.ts`). The walker is put in the doorway (`coldSpawn`) and steps out. A town with no house to go home to faces along the bar's street the way it climbs, up from the harbour; a town
 * with no bar starts at the detective's start.
 */
export function coldStart(seed: number, ground: GroundField = walkGround(seed)): { x: number; z: number; yaw: number } {
  const bar = barOf(seed);
  if (bar === undefined) return townStart(seed);
  const home = homeFor(seed);
  if (home !== null) return { ...home.start };
  const door = arriveOut(bar);
  const ahead = ground.heightAt(door.x + bar.tx * CLIMB_REACH, door.z + bar.tz * CLIMB_REACH);
  const behind = ground.heightAt(door.x - bar.tx * CLIMB_REACH, door.z - bar.tz * CLIMB_REACH);
  const way = ahead >= behind ? 1 : -1;
  return { x: door.x, z: door.z, yaw: Math.atan2(bar.tx * way, bar.tz * way) };
}

/** The bar's doorway and its leaf's size, as the opening takes them: its middle on the front wall's line, the way out, the street's ground there, the way along the wall, the door's width. */
export type ColdDoor = BarDoor & { readonly y: number; readonly tx: number; readonly tz: number; readonly width: number };

/** The way's first stretch, where home is out of sight: the route's points from `FACE_ALONG` on stay within this of the way to the first (radians), and run no further than this along it (metres). */
export const STRETCH_TURN = 0.12;
export const STRETCH_MOST = 160;
/** The step the stretch is walked in, metres. */
const STRETCH_STEP = 0.5;

/**
 * The end of the way's first stretch from `from`: walking the route from `FACE_ALONG` metres on, the last point before one leaves the way
 * to the first by more than `STRETCH_TURN` as seen from `from` (the first corner it turns) or is hidden from her (`seen`: a building stands
 * between), no further than `STRETCH_MOST` along it. None where even the first point is hidden: there is nothing to zoom on.
 */
export function stretchEnd(pts: readonly number[], length: number, from: { x: number; z: number }, seen: (p: { x: number; z: number }) => boolean = () => true): { x: number; z: number } | null {
  const first = pointAlong(pts, FACE_ALONG);
  if (!seen(first)) return null;
  const way = Math.atan2(first.x - from.x, first.z - from.z);
  let end = first;
  for (let s = FACE_ALONG + STRETCH_STEP; s <= Math.min(length, STRETCH_MOST) + 1e-9; s += STRETCH_STEP) {
    const p = pointAlong(pts, s);
    const a = Math.atan2(p.x - from.x, p.z - from.z) - way;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > STRETCH_TURN || !seen(p)) break;
    end = p;
  }
  return end;
}

/**
 * The opening on a world's seed: the bar's doorway, what she faces at its end (`aim`, with the height she looks at), and whether the zoom may
 * frame it (`framed`): home's `aim` where it is in sight from the start (a flat's middle at half its height, or a house's light); else the end of the way's first stretch in her sight
 * (`stretchEnd`), at an eye's height over the ground there; where even the stretch's first point is hidden, that point, level, and nothing
 * framed; with no house to go home to, along the bar's street the way it climbs, level, and nothing framed. Null in a town with no bar.
 */
export function coldOpening(seed: number, ground: GroundField = walkGround(seed)): { door: ColdDoor; aim: { x: number; y?: number; z: number }; framed: boolean } | null {
  const bar = barOf(seed);
  if (bar === undefined) return null;
  const wall = fromRoom(bar, bar.doorS, 0);
  const door: ColdDoor = { x: wall.x, z: wall.z, nx: bar.nx, nz: bar.nz, y: bar.streetY, tx: bar.tx, tz: bar.tz, width: bar.doorWidth };
  const home = homeFor(seed);
  if (home !== null && home.seen) return { door, aim: { x: home.aim.x, y: home.aim.y, z: home.aim.z }, framed: true };
  if (home !== null) {
    const stop = barExitStop(door, home.aim).pos;
    const sky = townSkyline(seed, ground);
    const eyeY = door.y + EYE;
    const end = stretchEnd(home.route.pts, home.route.length, stop, (p) => !sightBlocked(sky, stop.x, eyeY, stop.z, p.x, ground.heightAt(p.x, p.z) + EYE, p.z));
    if (end === null) return { door, aim: pointAlong(home.route.pts, FACE_ALONG), framed: false };
    return { door, aim: { x: end.x, y: ground.heightAt(end.x, end.z) + EYE, z: end.z }, framed: true };
  }
  const start = coldStart(seed, ground);
  return { door, aim: { x: start.x + Math.sin(start.yaw) * CLIMB_REACH, z: start.z + Math.cos(start.yaw) * CLIMB_REACH }, framed: false };
}

/**
 * Where the cold open's walker is put on a world's seed: in the bar's doorway facing out, `START_OUT` from the wall; under the calm choice
 * (`calm`), where the opening ends, on the sidewalk facing home (`barExitStop`). A town with no bar starts at the detective's start.
 */
export function coldSpawn(seed: number, calm = false, ground: GroundField = walkGround(seed)): { x: number; z: number; yaw: number } {
  const o = coldOpening(seed, ground);
  if (o === null) return townStart(seed);
  const { door, aim } = o;
  if (calm) {
    const stop = barExitStop(door, aim);
    return { x: stop.pos.x, z: stop.pos.z, yaw: stop.look.yaw };
  }
  return { x: door.x + door.nx * START_OUT, z: door.z + door.nz * START_OUT, yaw: Math.atan2(door.nx, door.nz) };
}

/** The walk's rules with the first place to stand searched out from the bar's doorway (`coldSpawn`, calm as the page's choice says). */
export const COLD_RULES: Rules<WalkWorld, Walker> = {
  ...WALK_RULES,
  spawn: (world) => {
    const seed = world.forest.seed;
    const start = coldSpawn(seed, flashChoice.calm(), world.ground ?? walkGround(seed));
    return { pos: spiralSpawn(world.boxes, seed, PLAYER_HALF, start), yaw: start.yaw };
  },
};

/** The walk's wire with the cold open's rules, and no press acted on: no car to get into, no door to go through. */
export const COLD_WALK: typeof WALK = { ...WALK, rules: COLD_RULES, pressed: () => null };

/** The walk's world with no car in it. */
export function createColdWorld(forest: Forest, authoritative: boolean): WalkWorld {
  const world = createWalkWorld(forest, authoritative);
  world.state.cars = [];
  return world;
}

/** The red windows looked for from the sidewalk: within this of where she stops, metres; their glass this far out of its wall for the sight test. */
export const RED_REACH = 60;
const RED_OUT = 0.4;
/** Her eye over the ground, metres. */
const EYE = 1.6;
/** The on-steps a home's lit window is given (`windowNight.ts`'s spread: 0 to 29). */
const SPREAD = 30;
/** The most windows (or shop rooms) a town lights red for the scene where none would be red in sight of her first look. */
export const FORCED_MOST = 3;

/** A window lit in play: where its red is looked for (`RED_OUT` out of its wall, at the middle of its storey), its night code, and whether it is on the front. */
type LitWindow = { x: number; y: number; z: number; code: number; front: boolean };

/**
 * Every window of the town that the evening lights in play by the film's hour (`COLD_WINDOWS.lightsHour`), before any is thinned: a home's
 * own windows, and those of the flats and hotel rooms over its ground floor (`windowCodes`, as the drawing gives each its night code); never
 * home's own, which is washed white. A side wall's window is placed on the front's line at its station: near enough for the counts and the
 * circle kept whole, which reach tens of metres.
 */
function litWindows(seed: number, groundAt: (x: number, z: number) => number): LitWindow[] {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const home = homeFor(seed)?.building ?? -1;
  const lit = { ...COLD_WINDOWS, litSteps: undefined };
  const out: LitWindow[] = [];
  for (const b of plan.buildings) {
    const use = plan.uses[b.id];
    const f = use?.frame;
    if (use === undefined || f === undefined || f === null || !isHome(b) || b.id === home) continue;
    const storeyH = b.height / Math.max(1, b.storeys);
    const add = (ws: typeof use.windows, codes: readonly number[]): void => {
      ws.forEach((w, i) => {
        const code = codes[i] as number;
        if (!redInScene(code, lit)) return;
        const x = anchor.x + f.origin.x + f.t.x * w.s + f.n.x * RED_OUT;
        const z = anchor.z + f.origin.z + f.t.z * w.s + f.n.z * RED_OUT;
        out.push({ x, y: groundAt(x, z) + (w.storey + 0.5) * storeyH, z, code, front: w.wall === "front" });
      });
    };
    add(use.windows, windowCodes(b.id, use.windows));
    for (const up of use.upper) if (up.use === "apartments" || up.use === "hotel rooms") add(up.windows, windowCodes(b.id * 100 + up.storey, up.windows));
  }
  return out;
}

/** A building's front as the boxes are laid in: its origin (x, z), its along axis and its way out, both unit vectors (`BuildingLevels.xf`). */
export type FrontFrame = { readonly ox: number; readonly oz: number; readonly tx: number; readonly tz: number; readonly nx: number; readonly nz: number };
/** How much each box is let out past the window's own edges and heights, metres. */
const BOX_SLACK = 0.05;
/** How deep a window's box reaches in: its backing, its curtain, the shallow room drawn behind it, metres. */
const WINDOW_DEPTH = 1;

/** A box in the front's frame at stations `s0`..`s1` and heights `y0`..`y1`, `depth` in. */
function frontBox(xf: FrontFrame, s0: number, s1: number, y0: number, y1: number, depth: number, room: boolean): ForcedBox {
  return { ...xf, s0: Math.min(s0, s1), s1: Math.max(s0, s1), y0, y1, depth, room };
}

/**
 * The box of a window of a house's own (`BuildingUse.windows`), as `openingsGeometry.ts` draws it: from the building's floor (`floorY`), the
 * storeys sharing the walls' height, 0.85 m over its storey's floor, as tall as half its storey up to 1.3 m (1.5 m before 1940), as wide as
 * a replaced window at the most (a fifth wider than its own).
 */
export function windowBox(xf: FrontFrame, s: number, storey: number, lv: { readonly floorY: number; readonly wallTop: number; readonly storeys: number; readonly era: number }): ForcedBox {
  const old = lv.era < 1940;
  const fh = (lv.wallTop - lv.floorY) / Math.max(1, lv.storeys);
  const wh = Math.min(old ? 1.5 : 1.3, fh * 0.52);
  const half = ((old ? 0.85 : 1.05) * 1.2) / 2 + BOX_SLACK;
  const y0 = lv.floorY + storey * fh + 0.85;
  return frontBox(xf, s - half, s + half, y0 - BOX_SLACK, y0 + Math.max(wh, 0.1 + wh * 0.85) + BOX_SLACK, WINDOW_DEPTH, false);
}

/** The top of a shop front's ground storey, over the front's floor: its tallest fascia (3.2 m at the least) and 0.45 m (`frontGeometry.ts`). */
export function groundStoreyTopOf(units: readonly Pick<Unit, "fascia">[]): number {
  return units.reduce((m, u) => Math.max(m, u.fascia), 3.2) + 0.45;
}

/**
 * The box of a window of a floor over a shop front (`BuildingUse.upper`), as `frontGeometry.ts` draws it: from the front's floor and its
 * ground storey's top, the storeys above sharing the rest of the walls, as tall as 0.62 of its storey up to 1.7 m, 0.42 of the rest under it,
 * 1 m wide (0.85 m before 1950).
 */
export function upperBox(
  xf: FrontFrame, s: number, storey: number, lv: { readonly frontFloorY: number; readonly wallTop: number; readonly storeys: number; readonly era: number; readonly groundStoreyTop: number },
): ForcedBox {
  const upperH = (lv.wallTop - lv.frontFloorY - lv.groundStoreyTop) / Math.max(1, Math.max(2, lv.storeys) - 1);
  const wh = Math.min(1.7, upperH * 0.62);
  const y0 = lv.frontFloorY + lv.groundStoreyTop + (storey - 1) * upperH + (upperH - wh) * 0.42;
  const half = (lv.era < 1950 ? 0.85 : 1) / 2 + BOX_SLACK;
  return frontBox(xf, s - half, s + half, y0 - BOX_SLACK, y0 + wh + BOX_SLACK, WINDOW_DEPTH, false);
}

/** The box of the room behind a shop's glass: the glass's stations, from its sill to its head over the front's floor, from the glass to the building's depth in. */
export function glassBox(xf: FrontFrame, s0: number, s1: number, sill: number, head: number, frontFloorY: number, depth: number): ForcedBox {
  return frontBox(xf, s0, s1, frontFloorY + sill, frontFloorY + head, depth, true);
}

/**
 * What a town keeps of its red windows for the cold open (`SceneKeep`, which the town's part draws by), the window or shop rooms it lights
 * red, and its counts. `all`: the windows lit in play; `before`: those the scene kept before it kept the opening's (one on-step in three);
 * `kept`: those in the circle; `past`: those kept past it; `forced`: the places lit red; `now`: what is red now. `acrossThere`: whether any
 * window or shop's glass across the street from the bar is in sight of her stop; `candidates`: how many the places lit red were chosen from.
 */
export type SceneRed = {
  readonly keep: SceneKeep;
  readonly counts: { readonly all: number; readonly before: number; readonly kept: number; readonly past: number; readonly forced: number; readonly now: number };
  readonly acrossThere: boolean;
  readonly candidates: number;
  /** The places lit red, as her looks find them: `RED_OUT` out of the wall, at the middle of the window or the glass. */
  readonly forcedAt: readonly RedWindow[];
};

const SCENE_RED = new Map<number, SceneRed | null>();

/**
 * A world seed's red windows for the cold open, made once (null in a town with no bar):
 * - **The circle kept whole**: `RED_REACH` about her stop, the reach of the windows her first look finds. Every window lit in play there stays
 *   red, and the never-lit windows the title lights there keep the title's share.
 * - **The rest thinned**: past the circle, the windows whose on-step is under `litSteps`, chosen so that the town's red windows are a third of
 *   its lit ones overall (none past it where the circle alone holds more); the never-lit ones past it at the title's share times the same.
 * - **Lit red for the scene**: where no window lit in play stands red in sight across the street from the bar, the nearest windows or shops'
 *   glass across the street in her sight, up to `FORCED_MOST`; where nothing stands across the street (a bar facing the water) and no red
 *   window is in her sight toward home (where her first look turns next, `redLookedAt`), the nearest in her sight, those toward home first.
 */
export function sceneRedFor(seed: number): SceneRed | null {
  if (SCENE_RED.has(seed)) return SCENE_RED.get(seed) ?? null;
  const made = sceneRedOf(seed);
  SCENE_RED.set(seed, made);
  return made;
}

function sceneRedOf(seed: number): SceneRed | null {
  const o = coldOpening(seed);
  if (o === null) return null;
  const { door, aim } = o;
  const stop = barExitStop(door, aim).pos;
  const eye = { x: stop.x, y: door.y + EYE, z: stop.z };
  const town = directorTown(seed, walkGround(seed));
  const near = (p: { x: number; z: number }): boolean => Math.hypot(p.x - stop.x, p.z - stop.z) <= RED_REACH;
  const across = (p: { x: number; z: number }): boolean => (p.x - stop.x) * door.nx + (p.z - stop.z) * door.nz > 0;
  const seen = (p: { x: number; y: number; z: number }): boolean => !town.blocked(eye.x, eye.y, eye.z, p.x, p.y, p.z);
  const homeward = (p: { x: number; z: number }): boolean => (p.x - stop.x) * (aim.x - stop.x) + (p.z - stop.z) * (aim.z - stop.z) > 0;

  // The thinning: the circle kept whole and tapered at its rim, the rest to a third overall: the on-steps past it that come nearest a third.
  const lit = litWindows(seed, town.groundAt);
  const all = lit.length;
  const radius = RED_REACH + KEEP_TAPER;
  const reach = lit.map((w) => Math.hypot(w.x - stop.x, w.z - stop.z));
  const countAt = (steps: number): { kept: number; past: number } => {
    let k = 0;
    let p = 0;
    lit.forEach((w, i) => {
      const d = reach[i] as number;
      if (onStepOf(w.code) >= keptSteps(d, radius, steps)) return;
      if (d < radius) k++;
      else p++;
    });
    return { kept: k, past: p };
  };
  let litSteps = SPREAD;
  let best = Infinity;
  for (let steps = 0; steps <= SPREAD; steps++) {
    const c = countAt(steps);
    const off = Math.abs(c.kept + c.past - all / 3);
    if (off < best - 1e-9) {
      best = off;
      litSteps = steps;
    }
  }
  const { kept, past } = countAt(litSteps);
  const before = lit.filter((w) => onStepOf(w.code) % 3 === 0).length;

  // The places lit red where no lit window is red in sight across the street.
  const homeId = homeFor(seed)?.building ?? -1;
  type Place = { at: RedWindow; place: ForcedBox; d: number };
  const places: Place[] = [];
  const g = stepGround(seed);
  for (const b of g.plan.buildings) {
    const use = g.plan.uses[b.id];
    if (use === undefined || b.id === homeId || b.lot === -1) continue;
    const lv = buildingLevels(g, b);
    const xf = lv.xf;
    if (xf === null) continue;
    const frame: FrontFrame = { ox: xf.ox, oz: xf.oz, tx: xf.tx, tz: xf.tz, nx: xf.nx, nz: xf.nz };
    const wallTop = roofHeights(b, lv).wallTop;
    const put = (box: ForcedBox): void => {
      // Where her looks find it: the middle of its box, `RED_OUT` out of the wall.
      const sm = (box.s0 + box.s1) / 2;
      const at = { x: frame.ox + frame.tx * sm + frame.nx * RED_OUT, y: (box.y0 + box.y1) / 2, z: frame.oz + frame.tz * sm + frame.nz * RED_OUT, seen: true };
      if (!near(at) || !seen(at)) return;
      places.push({ at, place: box, d: Math.hypot(at.x - stop.x, at.z - stop.z) });
    };
    // A window on the front, at the heights the drawing gives it; or the room behind a shop's glass.
    const levels = { floorY: lv.floorY, frontFloorY: lv.frontFloorY, wallTop, storeys: b.storeys, era: b.era, groundStoreyTop: groundStoreyTopOf(use.units) };
    for (const w of use.windows) if (w.wall === "front") put(windowBox(frame, w.s, w.storey, levels));
    for (const up of use.upper) for (const w of up.windows) if (w.wall === "front") put(upperBox(frame, w.s, up.storey, levels));
    for (const u of use.units) for (const w of u.openings) if (w.cover === "none" || w.cover === "display") put(glassBox(frame, w.s0, w.s1, w.sill, w.head, lv.frontFloorY, xf.depth));
  }
  places.sort((p, q) => p.d - q.d);
  const litNear = lit.filter((w) => w.front && near(w) && seen(w));
  const acrossPlaces = places.filter((p) => across(p.at));
  const acrossThere = acrossPlaces.length > 0 || litNear.some(across);
  let chosen: Place[] = [];
  let candidates = 0;
  if (!litNear.some(across)) {
    if (acrossPlaces.length > 0) {
      chosen = acrossPlaces.slice(0, FORCED_MOST);
      candidates = acrossPlaces.length;
    } else if (!litNear.some(homeward)) {
      const any = [...places.filter((p) => homeward(p.at)), ...places.filter((p) => !homeward(p.at))];
      chosen = any.slice(0, FORCED_MOST);
      candidates = any.length;
    }
  }
  const dark = TITLE_WINDOWS.darkWindows ?? 0;
  return {
    keep: { x: stop.x, z: stop.z, radius, litSteps, darkInside: dark, darkOutside: Math.max(1e-4, (dark * litSteps) / SPREAD), forced: chosen.map((p) => p.place) },
    counts: { all, before, kept, past, forced: chosen.length, now: kept + past + chosen.length },
    acrossThere,
    candidates,
    forcedAt: chosen.map((p) => p.at),
  };
}

/**
 * The windows of the fronts within `RED_REACH` of `from` that the cold open's light draws red: a home's front window, or a front window of
 * the flats or hotel rooms over a home's ground floor, that the evening lights in play (as `litWindows` finds them) and the town keeps red
 * (`sceneRedFor`: inside the circle kept whole, or past it by its on-step), and the places the town lights red for the scene; never home's
 * own, which is washed white, and never a shop's dark glass. Each with whether the buildings leave it in sight from an eye there
 * (`town.blocked`). The never-lit windows the title also lights red are chosen by a hash the GPU alone computes, and are none of them.
 */
export function redWindows(seed: number, from: { x: number; y: number; z: number }, town: Pick<DirectorTown, "blocked" | "groundAt">): RedWindow[] {
  const scene = sceneRedFor(seed);
  const keep = scene?.keep ?? null;
  const out: RedWindow[] = [];
  const add = (p: { x: number; y: number; z: number }): void => {
    if (Math.hypot(p.x - from.x, p.z - from.z) > RED_REACH) return;
    out.push({ x: p.x, y: p.y, z: p.z, seen: !town.blocked(from.x, from.y, from.z, p.x, p.y, p.z) });
  };
  for (const w of litWindows(seed, town.groundAt)) {
    if (!w.front) continue;
    const red = keep === null ? redInScene(w.code, COLD_WINDOWS) : onStepOf(w.code) < keptSteps(Math.hypot(w.x - keep.x, w.z - keep.z), keep.radius, keep.litSteps);
    if (red) add(w);
  }
  for (const p of scene?.forcedAt ?? []) add(p);
  return out;
}

/** The opening as the side plays it (`coldSide.ts`): the script, when the player has the controls, when her line begins, the doorway, and the zoom on home (none: absent or null). */
export type ColdOpening = { readonly keys: readonly BarExitKey[]; readonly handOver: number; readonly lineAt: number; readonly door: ColdDoor; readonly zoom?: OpeningZoom | null };

/**
 * The opening on a world's seed: out of the bar's doorway to the sidewalk, the looks on her words (`barExitScript`, her line's marks from
 * its start at `LINE_AT`), the zoom on home's light or on the way's first stretch where it is out of sight (`openingZoom`, to her line's
 * end; none in a town with no house to go home to), and the controls the player's once her line's last word ends
 * (or the looks end, if later). Under the calm choice, no steps, no looks and no zoom: where the script ends, facing home, from the first
 * frame. Null in a town with no bar.
 */
export function openingFor(seed: number, calm: boolean, town: Pick<DirectorTown, "blocked" | "groundAt">): ColdOpening | null {
  const o = coldOpening(seed);
  if (o === null) return null;
  const { door, aim } = o;
  const marks = (HER_LINES[0]?.marks ?? []).map((m) => LINE_AT + m);
  const stop = barExitStop(door, aim);
  const keys = calm
    ? [{ at: 0, pos: stop.pos, look: stop.look }]
    : barExitScript(door, aim, redWindows(seed, { x: stop.pos.x, y: door.y + EYE, z: stop.pos.z }, town), marks);
  const said = openingEnds();
  const handOver = Math.max(barExitEnd(keys), said === null ? 0 : LINE_AT + said);
  const zoom = calm || !o.framed ? null : openingZoom(marks, stop.pos, aim, said === null ? handOver : LINE_AT + said);
  return { keys, handOver, lineAt: LINE_AT, door, zoom };
}
