/**
 * "Home": the house the walk heads to, with a warm light lit at its front, chosen from each town's plan (a town is new at every Play). The
 * arrival is "far up the street, a lit porch light", so a light that can be seen from the start is the rule, not a preference.
 *
 * - **Which house** (`pickHome`, its rules in order, `HOME_RULES`). An open house with a front. In sight is the 2.5D skyline's clear line
 *   from the door or from the middle of the street beside it, to the light or to its glow `HALO` over it; it knows the buildings only, not
 *   the trees, the ground or the fog, so it is trusted only within `SIGHT_REACH` in a straight line from the start.
 *   1. `within`: of those whose light is in sight and no further than `SIGHT_REACH` in a straight line, and whose way along the streets
 *      (`routeLengths` on the map's street graph, on foot) is no longer than `ROUTE_STRETCH` times that (an honest way: not a light
 *      seen across water or a hill with the streets going far round), the one furthest off in a straight line (ties to the shorter way,
 *      then to the first in the plan). Within that bound the way's length does not steer it: at play's pace such a home is under a
 *      minute off, and the scene goes on at the porch.
 *   2. `beyond`: where none is, the nearest in a straight line of those in sight beyond the reach with an honest way (the same ties).
 *   3. `hidden`: where none is in sight with an honest way, a hidden one `HOME_NEAR` to `HOME_FAR` metres off along the streets, then
 *      in the nearer spans (`HOME_FALLBACKS`, in order): in a span, the one whose way is most
 *      nearly straight and whose length is nearest `HOME_AIM`.
 *   A town with none of these has no home, and the walk faces up the bar's street (`coldWorld.ts`); so does one whose only lights in
 *   sight are the long way about and which has no hidden house in any span, since a house in sight is never the hidden fallback's.
 * - **The light** (`porch`) stands a metre out from the middle of the house's front wall and `PORCH_LIFT` over the ground there: its porch
 *   light. Where the porch is hidden but an upper window on that front would be in sight over the low fronts between, it stands at that
 *   window instead, `WINDOW_OUT` out from the wall and `WINDOW_BELOW_EAVE` under the eave (a warm lit window: houses of two storeys or more).
 *   The way and the straight line the choice weighs are both to the light as it stands, from the bar's door (`homeCandidates`).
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

/** How far from the start in a straight line a light the skyline finds in sight is taken to be seen, metres. */
export const SIGHT_REACH = 260;
/** How much longer than a seen light's straight distance its way along the streets may be, at most: past it, a goal in sight that cannot be walked to. */
export const ROUTE_STRETCH = 1.6;
/** The hidden fallback's span of the way home, metres along the streets, and the length most wanted in it. */
export const HOME_NEAR = 300;
export const HOME_FAR = 700;
export const HOME_AIM = 500;
/** The nearer spans the hidden fallback looks in, in order, where the span has no house. */
export const HOME_FALLBACKS: readonly (readonly [number, number])[] = Object.freeze([Object.freeze([180, 420] as const), Object.freeze([120, 600] as const)]);
/** The porch light's height over the ground at the door, and how far out from the wall it stands, metres. */
export const PORCH_LIFT = 2.4;
export const PORCH_OUT = 1;
/** An upper window's light: how far out from the wall, and how far under the eave, metres. */
export const WINDOW_OUT = 0.3;
export const WINDOW_BELOW_EAVE = 1.2;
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
  /** Which of `HOME_RULES` chose it. */
  readonly rule: HomeRule;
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

/** The rules that choose home, in the order they are tried: in sight within `SIGHT_REACH`, in sight beyond it (both with an honest way), hidden. */
export const HOME_RULES = Object.freeze(["within", "beyond", "hidden"] as const);
export type HomeRule = (typeof HOME_RULES)[number];

/** A house as the choice weighs it: its way's length along the streets, its light's straight distance, and whether that light is in sight from the start. */
export type HomeCandidate = { readonly length: number; readonly straight: number; readonly seen: boolean };

/** Which of `houses` is home (its index) and the rule that chose it, or null for none: `HOME_RULES` tried in order (the module's header). */
export function pickHome(houses: readonly HomeCandidate[]): { index: number; rule: HomeRule } | null {
  for (const rule of HOME_RULES) {
    const index = rule === "hidden" ? pickHidden(houses) : pickSeen(houses, rule);
    if (index >= 0) return { index, rule };
  }
  return null;
}

/** In sight with a way no longer than `ROUTE_STRETCH` times the straight distance: within the reach, the furthest in a straight line; beyond it, the nearest. Ties to the shorter way, then the first. */
function pickSeen(houses: readonly HomeCandidate[], rule: "within" | "beyond"): number {
  const far = rule === "within";
  let best = -1;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i]!;
    if (!h.seen || (h.straight <= SIGHT_REACH) !== far || h.length > ROUTE_STRETCH * h.straight) continue;
    if (best < 0) {
      best = i;
      continue;
    }
    const b = houses[best]!;
    const better = h.straight !== b.straight ? (h.straight > b.straight) === far : h.length < b.length;
    if (better) best = i;
  }
  return best;
}

/** A hidden one: in the span and then each nearer span in turn, the lowest score (how far its length is from `HOME_AIM` as a share of it, and how far round its way goes as a share of its length). */
function pickHidden(houses: readonly HomeCandidate[]): number {
  const spans: readonly (readonly [number, number])[] = [[HOME_NEAR, HOME_FAR], ...HOME_FALLBACKS];
  for (const [near, far] of spans) {
    let best = -1;
    let bestScore = Infinity;
    houses.forEach((h, i) => {
      if (h.seen || !(h.length >= near && h.length <= far)) return;
      const score = Math.abs(h.length - HOME_AIM) / HOME_AIM + (h.length - h.straight) / h.length;
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) return best;
  }
  return -1;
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

/** A house as weighed, with its light as it would stand (`at` its porch or an upper window) and its way and straight line to that light. */
export type HouseWeighed = HomeCandidate & { readonly building: number; readonly light: Light; readonly at: "porch" | "window"; readonly nx: number; readonly nz: number };

type Weighed = { door: { x: number; z: number }; g: ReturnType<typeof graphFor>; houses: HouseWeighed[] };
const WEIGHED = new Map<number, Weighed | null>();

/** The houses a world seed's home is chosen from, in the plan's order, each measured to its light from the bar's door; null where the town has no bar or no house. */
export function homeCandidates(seed: number): readonly HouseWeighed[] | null {
  return weigh(seed)?.houses ?? null;
}

function weigh(seed: number): Weighed | null {
  if (WEIGHED.has(seed)) return WEIGHED.get(seed) ?? null;
  const w = weighHouses(seed);
  WEIGHED.set(seed, w);
  return w;
}

function weighHouses(seed: number): Weighed | null {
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
  // The way and the straight line, both to that light.
  const lengths = routeLengths(g, "foot", door.x, door.z, lights.map((l) => l.light));
  return {
    door: { x: door.x, z: door.z },
    g,
    houses: houses.map((h, k) => {
      const l = lights[k]!;
      return { building: h.building, light: l.light, at: l.at, nx: h.nx, nz: h.nz, seen: l.seen, length: lengths[k] as number, straight: Math.hypot(l.light.x - door.x, l.light.z - door.z) };
    }),
  };
}

function chooseHome(seed: number): Home | null {
  const w = weigh(seed);
  if (w === null) return null;
  const { door, g, houses } = w;
  const pick = pickHome(houses);
  if (pick === null) return null;
  const h = houses[pick.index]!;
  const route = planRoute(g, "foot", door.x, door.z, h.light.x, h.light.z);
  const ahead = pointAlong(route.pts, FACE_ALONG);
  return {
    building: h.building,
    porch: { x: h.light.x, y: h.light.y, z: h.light.z },
    light: h.at,
    front: { x: h.nx, z: h.nz },
    start: { x: door.x, z: door.z, yaw: Math.atan2(ahead.x - door.x, ahead.z - door.z) },
    route,
    seen: h.seen,
    rule: pick.rule,
  };
}
