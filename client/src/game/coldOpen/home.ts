/**
 * "Home": the house the walk heads to, with a warm light lit at its front, chosen from each town's plan (a town is new at every Play). The
 * arrival is "far up the street, a lit porch light", so a light in sight from the start is the rule, not a preference.
 *
 * - **Which house.** An open house with a front, whose porch is `HOME_NEAR` to `HOME_FAR` metres from the bar's door along the streets
 *   (`routeLengths` on the map's street graph, on foot). Those whose light is in sight from the start come first and are scored among
 *   themselves: in sight is the 2.5D skyline's clear line from the door or from the middle of the street beside it, to the light or to its
 *   glow `HALO` over it. Where the span has none in sight, it is widened (`HOME_WIDE_NEAR` to `HOME_WIDE_FAR`) before a hidden one is
 *   taken. Among them, the one whose way there is most nearly straight (so it lies up the street, not round a block) and whose length is
 *   nearest `HOME_AIM`. A town with no house at all has no home, and the walk faces up the bar's street (`coldWorld.ts`).
 * - **The light** (`porch`) stands a metre out from the middle of the house's front wall and `PORCH_LIFT` over the ground there: its porch
 *   light. Where the porch is hidden but an upper window on that front would be in sight over the low fronts between, it stands at that
 *   window instead, `WINDOW_OUT` out from the wall and `WINDOW_BELOW_EAVE` under the eave (a warm lit window: houses of two storeys or more).
 * - **The route** is the way there on foot (`planRoute`), and the start faces along it: toward its point `FACE_ALONG` metres on.
 *
 * Pure but for the town's caches: the plan, the map's data and graph, the skyline, all on the walk's ground (`walkGround`).
 */
import { walkGround } from "../../sim/car/start.js";
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { mapDataFor } from "../map/mapData.js";
import { graphFor, planRoute, routeLengths, snapTo, type Route } from "../map/mapRoute.js";
import { eaveOf, sightBlocked, townSkyline } from "./skyline.js";

/** The span of the way home, metres along the streets, the length most wanted, and the span it is widened to for a light in sight. */
export const HOME_NEAR = 180;
export const HOME_FAR = 420;
export const HOME_AIM = 280;
export const HOME_WIDE_NEAR = 120;
export const HOME_WIDE_FAR = 600;
/** The porch light's height over the ground at the door, and how far out from the wall it stands, metres. */
export const PORCH_LIFT = 2.4;
export const PORCH_OUT = 1;
/** An upper window's light: how far out from the wall, and how far under the eave, metres. */
export const WINDOW_OUT = 0.3;
export const WINDOW_BELOW_EAVE = 1.2;
/** What a light at a window costs in the score against one at the porch, both in sight. */
const WINDOW_COST = 0.3;
/** How far along the route the start faces, metres. */
export const FACE_ALONG = 25;
/** The eye's height over the ground at the start. */
const EYE = 1.6;
/** How far over the lamp its glow is looked for, metres. */
export const HALO = 1.5;

export type Home = {
  /** The house's id in the plan. */
  readonly building: number;
  /** Where its light is, in the world. */
  readonly porch: { readonly x: number; readonly y: number; readonly z: number };
  /** Where the light stands on the house's front: its porch, or an upper window. */
  readonly light: "porch" | "window";
  /** The way out of the house's front, a unit vector. */
  readonly front: { readonly x: number; readonly z: number };
  /** The start: the street at the bar's door, and the facing along the route. */
  readonly start: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly route: Route;
  /** Whether its light is in sight from the start, as the plan's buildings stand. */
  readonly seen: boolean;
};

/** The point `along` metres along a polyline of x, z pairs (its end where it is shorter). */
export function pointAlong(pts: readonly number[], along: number): { x: number; z: number } {
  let left = along;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2] as number;
    const az = pts[i - 1] as number;
    const bx = pts[i] as number;
    const bz = pts[i + 1] as number;
    const l = Math.hypot(bx - ax, bz - az);
    if (l >= left && l > 0) return { x: ax + ((bx - ax) * left) / l, z: az + ((bz - az) * left) / l };
    left -= l;
  }
  return { x: pts[pts.length - 2] as number, z: pts[pts.length - 1] as number };
}

const HOMES = new Map<number, Home | null>();

/** A world seed's home, chosen once on the walk's ground; null where the town has no bar or no house. */
export function homeFor(seed: number): Home | null {
  if (HOMES.has(seed)) return HOMES.get(seed) ?? null;
  const home = chooseHome(seed);
  HOMES.set(seed, home);
  return home;
}

type Light = { x: number; y: number; z: number };
type House = { building: number; porch: Light; window: Light | null; nx: number; nz: number };

function chooseHome(seed: number): Home | null {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  if (bar === undefined) return null;
  const ground = walkGround(seed);
  const door = arriveOut(bar);
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const houses: House[] = [];
  for (const b of plan.buildings) {
    if (b.kind !== "house" || b.state !== "open" || b.front === null) continue;
    const f = plan.uses[b.id]?.frame ?? null;
    if (f === null) continue;
    const mx = anchor.x + f.origin.x + f.t.x * (f.width / 2);
    const mz = anchor.z + f.origin.z + f.t.z * (f.width / 2);
    const px = mx + f.n.x * PORCH_OUT;
    const pz = mz + f.n.z * PORCH_OUT;
    const porch = { x: px, y: ground.heightAt(px, pz) + PORCH_LIFT, z: pz };
    let window: Light | null = null;
    if (b.storeys >= 2) {
      const wy = eaveOf(b, anchor, ground) - WINDOW_BELOW_EAVE;
      if (wy > porch.y + 1) window = { x: mx + f.n.x * WINDOW_OUT, y: wy, z: mz + f.n.z * WINDOW_OUT };
    }
    houses.push({ building: b.id, porch, window, nx: f.n.x, nz: f.n.z });
  }
  if (houses.length === 0) return null;
  const g = graphFor(mapDataFor(seed));
  const lengths = routeLengths(g, "foot", door.x, door.z, houses.map((h) => h.porch));
  const sky = townSkyline(seed, ground);
  const mid = snapTo(g, "foot", door.x, door.z);
  const eyes = [door, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: ground.heightAt(e.x, e.z) + EYE, z: e.z }));
  const inSight = (l: Light): boolean => eyes.some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, e.y, e.z, l.x, l.y + up, l.z)));
  // Each house's light as it would stand: the porch where it is in sight, else a window in sight, else the porch, hidden.
  const lights = houses.map((h): { light: Light; at: "porch" | "window"; seen: boolean } => {
    if (inSight(h.porch)) return { light: h.porch, at: "porch", seen: true };
    if (h.window !== null && inSight(h.window)) return { light: h.window, at: "window", seen: true };
    return { light: h.porch, at: "porch", seen: false };
  });
  const pick = (near: number, far: number, seenOnly: boolean): number => {
    let best = -1;
    let bestScore = Infinity;
    houses.forEach((h, i) => {
      const length = lengths[i] as number;
      const l = lights[i]!;
      if (!(length >= near && length <= far) || (seenOnly && !l.seen)) return;
      const straight = Math.hypot(h.porch.x - door.x, h.porch.z - door.z);
      const score = Math.abs(length - HOME_AIM) / HOME_AIM + (length - straight) / length + (l.at === "window" ? WINDOW_COST : 0);
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = i;
      }
    });
    return best;
  };
  let i = pick(HOME_NEAR, HOME_FAR, true);
  if (i < 0) i = pick(HOME_WIDE_NEAR, HOME_WIDE_FAR, true);
  if (i < 0) i = pick(HOME_NEAR, HOME_FAR, false);
  if (i < 0) i = pick(HOME_WIDE_NEAR, HOME_WIDE_FAR, false);
  if (i < 0) return null;
  const h = houses[i]!;
  const l = lights[i]!;
  const route = planRoute(g, "foot", door.x, door.z, l.light.x, l.light.z);
  const ahead = pointAlong(route.pts, FACE_ALONG);
  return {
    building: h.building,
    porch: { x: l.light.x, y: l.light.y, z: l.light.z },
    light: l.at,
    front: { x: h.nx, z: h.nz },
    start: { x: door.x, z: door.z, yaw: Math.atan2(ahead.x - door.x, ahead.z - door.z) },
    route,
    seen: l.seen,
  };
}
