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
import { LINE_AT, START_OUT, barExitEnd, barExitScript, barExitStop, type BarDoor, type BarExitKey, type RedWindow } from "./barExit.js";
import type { DirectorTown } from "./director.js";
import { HER_LINES } from "./herLines.js";
import { openingEnds } from "./herVoice.js";
import { FACE_ALONG, homeFor, pointAlong } from "./home.js";
import { planFor } from "../../sim/town/planFor.js";
import { TITLE_WINDOWS } from "../../titleLook.js";
import { isOpen, unitHours } from "../town/hours.js";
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

/**
 * The opening on a world's seed: the bar's doorway, and where she faces at its end: the porch light where it is in sight from the start,
 * else the way home 25 m on (`FACE_ALONG`), as the walk's start has always faced; with no house to go home to, along the bar's street the way
 * it climbs. Null in a town with no bar.
 */
export function coldOpening(seed: number, ground: GroundField = walkGround(seed)): { door: ColdDoor; aim: { x: number; z: number } } | null {
  const bar = barOf(seed);
  if (bar === undefined) return null;
  const wall = fromRoom(bar, bar.doorS, 0);
  const door: ColdDoor = { x: wall.x, z: wall.z, nx: bar.nx, nz: bar.nz, y: bar.streetY, tx: bar.tx, tz: bar.tz, width: bar.doorWidth };
  const home = homeFor(seed);
  if (home !== null) return { door, aim: home.seen ? { x: home.porch.x, z: home.porch.z } : pointAlong(home.route.pts, FACE_ALONG) };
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
/** The hour the title's look lights the town's windows by. */
const LIT_HOUR = TITLE_WINDOWS.lightsHour ?? 18;

/**
 * The lit windows of the fronts within `RED_REACH` of `from`, which the title's look draws red: a shop's front window (between its sill and
 * its head) where the shop is open at the hour its lights are lit by (`TITLE_WINDOWS.lightsHour`) and the window is glass (not bricked,
 * boarded or papered); a house's, an apartment's or an upper floor's front window that the plan calls lit (at the middle of its storey).
 * Each with whether the buildings leave it in sight from an eye there (`town.blocked`). A window the look leaves dark is none of them.
 */
export function redWindows(seed: number, from: { x: number; y: number; z: number }, town: Pick<DirectorTown, "blocked" | "groundAt">): RedWindow[] {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const out: RedWindow[] = [];
  for (const b of plan.buildings) {
    const use = plan.uses[b.id];
    const f = use?.frame;
    if (use === undefined || f === undefined || f === null) continue;
    const ox = anchor.x + f.origin.x;
    const oz = anchor.z + f.origin.z;
    // Not a front that cannot hold a window near enough.
    if (Math.hypot(ox + f.t.x * (f.width / 2) - from.x, oz + f.t.z * (f.width / 2) - from.z) > RED_REACH + f.width / 2) continue;
    const storeyH = b.height / Math.max(1, b.storeys);
    const windows = [...use.windows, ...use.upper.flatMap((u) => u.windows)];
    const add = (s: number, up: number): void => {
      const x = ox + f.t.x * s + f.n.x * RED_OUT;
      const z = oz + f.t.z * s + f.n.z * RED_OUT;
      if (Math.hypot(x - from.x, z - from.z) > RED_REACH) return;
      const y = town.groundAt(x, z) + up;
      out.push({ x, y, z, seen: !town.blocked(from.x, from.y, from.z, x, y, z) });
    };
    for (const u of use.units) {
      const hours = unitHours(b, u);
      if (hours === null || !isOpen(hours, LIT_HOUR)) continue;
      for (const w of u.openings) if (w.cover === "none" || w.cover === "display") add((w.s0 + w.s1) / 2, (w.sill + w.head) / 2);
    }
    for (const w of windows) if (w.wall === "front" && w.state === "lit") add(w.s, (w.storey + 0.5) * storeyH);
  }
  return out;
}

/** The opening as the side plays it (`coldSide.ts`): the script, when the player has the controls, when her line begins, and the doorway. */
export type ColdOpening = { readonly keys: readonly BarExitKey[]; readonly handOver: number; readonly lineAt: number; readonly door: ColdDoor };

/**
 * The opening on a world's seed: out of the bar's doorway to the sidewalk, the looks on her words (`barExitScript`, her line's marks from
 * its start at `LINE_AT`), and the controls the player's once her line's last word ends (or the looks end, if later). Under the calm choice,
 * no steps and no looks: where the script ends, facing home, from the first frame. Null in a town with no bar.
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
  return { keys, handOver: Math.max(barExitEnd(keys), said === null ? 0 : LINE_AT + said), lineAt: LINE_AT, door };
}
