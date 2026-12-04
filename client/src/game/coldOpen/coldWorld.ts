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
import { COLD_WINDOWS } from "./coldLight.js";
import type { DirectorTown } from "./director.js";
import { HER_LINES } from "./herLines.js";
import { openingEnds } from "./herVoice.js";
import { FACE_ALONG, homeFor, pointAlong } from "./home.js";
import { planFor } from "../../sim/town/planFor.js";
import { isHome, redInScene, windowCodes } from "../town/windowNight.js";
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
 * facing along the way home, the route to the porch light (`home.ts`). The walker is put in the doorway (`coldSpawn`) and steps out. A town with no house to go home to faces along the bar's street the way it climbs, up from the harbour; a town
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
 * to the first by more than `STRETCH_TURN` as seen from `from` (the first corner it turns), no further than `STRETCH_MOST` along it.
 */
export function stretchEnd(pts: readonly number[], length: number, from: { x: number; z: number }): { x: number; z: number } {
  const first = pointAlong(pts, FACE_ALONG);
  const way = Math.atan2(first.x - from.x, first.z - from.z);
  let end = first;
  for (let s = FACE_ALONG + STRETCH_STEP; s <= Math.min(length, STRETCH_MOST) + 1e-9; s += STRETCH_STEP) {
    const p = pointAlong(pts, s);
    const a = Math.atan2(p.x - from.x, p.z - from.z) - way;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > STRETCH_TURN) break;
    end = p;
  }
  return end;
}

/**
 * The opening on a world's seed: the bar's doorway, and what she faces at its end (`aim`, with the height she looks at): home's light where
 * it is in sight from the start; else the end of the way's first stretch (`stretchEnd`), at an eye's height over the ground there; with no
 * house to go home to, along the bar's street the way it climbs, level. Null in a town with no bar.
 */
export function coldOpening(seed: number, ground: GroundField = walkGround(seed)): { door: ColdDoor; aim: { x: number; y?: number; z: number } } | null {
  const bar = barOf(seed);
  if (bar === undefined) return null;
  const wall = fromRoom(bar, bar.doorS, 0);
  const door: ColdDoor = { x: wall.x, z: wall.z, nx: bar.nx, nz: bar.nz, y: bar.streetY, tx: bar.tx, tz: bar.tz, width: bar.doorWidth };
  const home = homeFor(seed);
  if (home !== null && home.seen) return { door, aim: { x: home.porch.x, y: home.porch.y, z: home.porch.z } };
  if (home !== null) {
    const stop = barExitStop(door, home.porch).pos;
    const end = stretchEnd(home.route.pts, home.route.length, stop);
    return { door, aim: { x: end.x, y: ground.heightAt(end.x, end.z) + EYE, z: end.z } };
  }
  const start = coldStart(seed, ground);
  return { door, aim: { x: start.x + Math.sin(start.yaw) * CLIMB_REACH, z: start.z + Math.cos(start.yaw) * CLIMB_REACH } };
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
const RED_REACH = 60;
const RED_OUT = 0.4;
/** Her eye over the ground, metres. */
const EYE = 1.6;
/**
 * The lit windows of the fronts within `RED_REACH` of `from` that the cold open's light draws red (`COLD_WINDOWS`): a home's front window, or
 * a front window of the flats or hotel rooms over a home's ground floor, that the evening lights in play (`windowCodes`, as the drawing
 * gives each its night code) and the scene keeps red at the hour its lights are lit by (`redInScene`: one in three), at the middle of its
 * storey; never home's own, which is washed white, and never a shop's glass, which is dark. Each with whether the buildings leave it in
 * sight from an eye there (`town.blocked`). The never-lit windows the title also lights red are chosen by a hash the GPU alone computes,
 * and are none of them.
 */
export function redWindows(seed: number, from: { x: number; y: number; z: number }, town: Pick<DirectorTown, "blocked" | "groundAt">): RedWindow[] {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const out: RedWindow[] = [];
  const home = homeFor(seed)?.building ?? -1;
  for (const b of plan.buildings) {
    const use = plan.uses[b.id];
    const f = use?.frame;
    if (use === undefined || f === undefined || f === null || !isHome(b) || b.id === home) continue;
    const ox = anchor.x + f.origin.x;
    const oz = anchor.z + f.origin.z;
    // Not a front that cannot hold a window near enough.
    if (Math.hypot(ox + f.t.x * (f.width / 2) - from.x, oz + f.t.z * (f.width / 2) - from.z) > RED_REACH + f.width / 2) continue;
    const storeyH = b.height / Math.max(1, b.storeys);
    const own = windowCodes(b.id, use.windows);
    const add = (s: number, up: number): void => {
      const x = ox + f.t.x * s + f.n.x * RED_OUT;
      const z = oz + f.t.z * s + f.n.z * RED_OUT;
      if (Math.hypot(x - from.x, z - from.z) > RED_REACH) return;
      const y = town.groundAt(x, z) + up;
      out.push({ x, y, z, seen: !town.blocked(from.x, from.y, from.z, x, y, z) });
    };
    use.windows.forEach((w, i) => {
      if (w.wall === "front" && redInScene(own[i] as number, COLD_WINDOWS)) add(w.s, (w.storey + 0.5) * storeyH);
    });
    for (const up of use.upper) {
      if (up.use !== "apartments" && up.use !== "hotel rooms") continue;
      const codes = windowCodes(b.id * 100 + up.storey, up.windows);
      up.windows.forEach((w, i) => {
        if (w.wall === "front" && redInScene(codes[i] as number, COLD_WINDOWS)) add(w.s, (w.storey + 0.5) * storeyH);
      });
    }
  }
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
  const zoom = calm || homeFor(seed) === null ? null : openingZoom(marks, stop.pos, aim, said === null ? handOver : LINE_AT + said);
  return { keys, handOver, lineAt: LINE_AT, door, zoom };
}
