/**
 * "Home": the house the walk heads to, with a warm light lit at its door, chosen from each town's plan (a town is new at every Play).
 *
 * - **Which house.** An open house with a front, whose porch is `HOME_NEAR` to `HOME_FAR` metres from the bar's door along the streets
 *   (`routeLengths` on the map's street graph, on foot). Of those, the one whose light is in sight from the start (the 2.5D skyline: from
 *   the door or from the middle of the street beside it, to the lamp or to its glow `HALO` over it), whose
 *   way there is most nearly straight (so it lies up the street, not round a block), and whose length is nearest `HOME_AIM`. With none in
 *   that span, the span is widened; a town with no house at all has no home, and the walk faces up the bar's street (`coldWorld.ts`).
 * - **The light** (`porch`) stands a metre out from the middle of the house's front wall and `PORCH_LIFT` over the ground there.
 * - **The route** is the way there on foot (`planRoute`), and the start faces along it: toward its point `FACE_ALONG` metres on.
 *
 * Pure but for the town's caches: the plan, the map's data and graph, the skyline.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { walkGround } from "../../sim/car/start.js";
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { mapDataFor } from "../map/mapData.js";
import { graphFor, planRoute, routeLengths, snapTo, type Route } from "../map/mapRoute.js";
import { sightBlocked, townSkyline } from "./skyline.js";

/** The span of the way home, metres along the streets, and the length most wanted. */
export const HOME_NEAR = 180;
export const HOME_FAR = 420;
export const HOME_AIM = 280;
/** The light's height over the ground at the door, and how far out from the wall it stands, metres. */
export const PORCH_LIFT = 2.4;
export const PORCH_OUT = 1;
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

/** A world seed's home, chosen once (on `ground`, the walk's by default); null where the town has no bar or no house. */
export function homeFor(seed: number, ground?: Pick<GroundField, "heightAt">): Home | null {
  if (HOMES.has(seed)) return HOMES.get(seed) ?? null;
  const home = chooseHome(seed, ground ?? walkGround(seed));
  HOMES.set(seed, home);
  return home;
}

function chooseHome(seed: number, ground: Pick<GroundField, "heightAt">): Home | null {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  if (bar === undefined) return null;
  const door = arriveOut(bar);
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const houses: { building: number; x: number; z: number; nx: number; nz: number }[] = [];
  for (const b of plan.buildings) {
    if (b.kind !== "house" || b.state !== "open" || b.front === null) continue;
    const f = plan.uses[b.id]?.frame ?? null;
    if (f === null) continue;
    houses.push({
      building: b.id,
      x: anchor.x + f.origin.x + f.t.x * (f.width / 2) + f.n.x * PORCH_OUT,
      z: anchor.z + f.origin.z + f.t.z * (f.width / 2) + f.n.z * PORCH_OUT,
      nx: f.n.x,
      nz: f.n.z,
    });
  }
  if (houses.length === 0) return null;
  const g = graphFor(mapDataFor(seed));
  const lengths = routeLengths(g, "foot", door.x, door.z, houses);
  const sky = townSkyline(seed, ground);
  const mid = snapTo(g, "foot", door.x, door.z);
  const eyes = [door, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: ground.heightAt(e.x, e.z) + EYE, z: e.z }));
  const inSight = (x: number, y: number, z: number): boolean =>
    eyes.some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, e.y, e.z, x, y + up, z)));
  const pick = (near: number, far: number): number => {
    let best = -1;
    let bestScore = Infinity;
    houses.forEach((h, i) => {
      const length = lengths[i] as number;
      if (!(length >= near && length <= far)) return;
      const straight = Math.hypot(h.x - door.x, h.z - door.z);
      const y = ground.heightAt(h.x, h.z) + PORCH_LIFT;
      const seen = inSight(h.x, y, h.z);
      const score = Math.abs(length - HOME_AIM) / HOME_AIM + (length - straight) / length + (seen ? 0 : 0.6);
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = i;
      }
    });
    return best;
  };
  let i = pick(HOME_NEAR, HOME_FAR);
  if (i < 0) i = pick(HOME_NEAR / 2, HOME_FAR * 2);
  if (i < 0) return null;
  const h = houses[i]!;
  const y = ground.heightAt(h.x, h.z) + PORCH_LIFT;
  const route = planRoute(g, "foot", door.x, door.z, h.x, h.z);
  const ahead = pointAlong(route.pts, FACE_ALONG);
  return {
    building: h.building,
    porch: { x: h.x, y, z: h.z },
    front: { x: h.nx, z: h.nz },
    start: { x: door.x, z: door.z, yaw: Math.atan2(ahead.x - door.x, ahead.z - door.z) },
    route,
    seen: inSight(h.x, y, h.z),
  };
}
