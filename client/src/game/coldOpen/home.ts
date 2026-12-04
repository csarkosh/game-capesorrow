/**
 * "Home": the house the walk heads to, washed whole in a soft white light (`coldLight.ts`), chosen from each town's plan (a town is new at
 * every Play). The arrival is "far up the street, a lit house", so a light that can be seen from the start is the rule, not a preference: the
 * point weighed for it is where a porch light would hang (`porch`), the house's front as the eye finds it.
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
 * - **The light** (`porch`) stands a metre out from the middle of the house's front wall and `PORCH_LIFT` over the floor a person stands on
 *   there (`footGround`: a step, a porch's deck, or the ground): its porch light (`porchLight`). Under a porch's roof it hangs
 *   `PORCH_CEILING_CLEAR` under the roof's boards wherever its core reaches, as `porchRoof.ts` has them for the drawing; where the porch
 *   was closed in, it stands a metre out from the porch's own front instead, not inside it nor against its side; beside an open porch's
 *   deck, under the roof's end, it stands along the wall clear of the end. Where the porch light is hidden but an upper window on that front would be in sight
 *   over the low fronts between, it stands at that window instead, `WINDOW_OUT` out from the wall and `WINDOW_BELOW_EAVE` under the eave (a
 *   warm lit window: houses of two storeys or more). The way and the straight line the choice weighs are both to the light as it stands,
 *   from the bar's door (`homeCandidates`), seen with the eye over the floor there.
 * - **The route** is the way there on foot (`planRoute`), and the start faces along it: toward its point `FACE_ALONG` metres on. A light
 *   on a porch's deck is come to up the porch's steps: the route's last legs go to their foot, up them and across the deck (`wayIn`),
 *   since a porch higher than a step holds a walker off its sides and its rails (`sim/town/steps/field.ts`).
 *
 * Pure but for the town's caches: the plan, the map's data and graph, the skyline, all on the walk's ground (`walkGround`), and the steps.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { walkGround } from "../../sim/car/start.js";
import { footGround } from "../../sim/footGround.js";
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { houseEntry, type Porch } from "../../sim/town/steps/entries.js";
import { constrainSteps, stepGround } from "../../sim/town/steps/field.js";
import { townConstrain } from "../../sim/town/solid.js";
import { buildingLevels, roofHeights, wallsOf, type WallRef } from "../../sim/town/steps/levels.js";
import type { Building } from "../../sim/town/types.js";
import { porchRoof, porchRoofUnderside } from "../town/porchRoof.js";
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
/** The porch light's height over the floor under it (a step, a porch's deck, the ground), and how far out from the wall it stands, metres. */
export const PORCH_LIFT = 2.4;
export const PORCH_OUT = 1;
/** Under a porch's roof, how far under its boards the light hangs at most, metres, clear of a quarter-metre globe (`LIGHT_HALF`). */
export const PORCH_CEILING_CLEAR = 0.2;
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

/** A house's porch as drawn and walked (`houseEntry`, as `buildingSteps` and `buildingParts.ts` make it), with its front wall and the floor and roof it is built to; null for a house with none. */
type PorchAt = { readonly front: WallRef; readonly porch: Porch; readonly floorY: number; readonly wallTop: number; readonly steps: number };

function porchAt(seed: number, b: Building): PorchAt | null {
  const g = stepGround(seed);
  const use = g.plan.uses[b.id];
  const lv = buildingLevels(g, b);
  if (lv.onPiles || lv.xf === null || use === undefined || use.door === null) return null;
  const front = wallsOf(lv)[lv.frontAt] as WallRef;
  const e = houseEntry(g, b, front, lv.xf, use.door.s, lv.frontFloorY);
  if (e.porch === null) return null;
  return { front, porch: e.porch, floorY: lv.frontFloorY, wallTop: roofHeights(b, lv).wallTop, steps: e.flight.steps.length };
}

/** Half a porch lamp's globe, metres (a quarter of a metre across): what the light's point is held clear of the porch's roof by, beyond `PORCH_CEILING_CLEAR`. */
export const LIGHT_HALF = 0.125;

/**
 * Where a house's porch light stands, from the middle of its front wall (`mx`, `mz`) and the way out of it (`nx`, `nz`): `PORCH_OUT` out from
 * the wall, `PORCH_LIFT` over the floor a person stands on there (`footGround`). Under a porch's roof (`porchRoof.ts`, as it is drawn) it
 * hangs `PORCH_CEILING_CLEAR` under the boards at least, wherever its core reaches, sag and all. Where it would stand in a porch closed in
 * or against its side, it stands `PORCH_OUT` out from the porch's own front instead; where it would stand beside a porch's deck, under or
 * by the roof's end, it stands along the wall clear of the roof's end, in the open. `wayIn` is the way up to it where it stands over a porch's
 * deck: the foot of the porch's steps and the deck at their top, in order; empty where the light is come to on the ground or a step.
 */
export function porchLight(seed: number, b: Building, mx: number, mz: number, nx: number, nz: number): { x: number; y: number; z: number; wayIn: { x: number; z: number }[] } {
  let x = mx + nx * PORCH_OUT;
  let z = mz + nz * PORCH_OUT;
  const at = b.kind === "house" ? porchAt(seed, b) : null;
  const floor = (): number => footGround(seed).heightAt(x, z);
  if (at === null) return { x, y: floor() + PORCH_LIFT, z, wayIn: [] };
  const { front: w, porch: p } = at;
  const roof = porchRoof(b, p, at.wallTop, at.floorY);
  const sOf = (): number => (x - w.ax) * w.tx + (z - w.az) * w.tz;
  const oOf = (): number => (x - w.ax) * w.nx + (z - w.az) * w.nz;
  const move = (ds: number, dout: number): void => {
    x += w.tx * ds + w.nx * dout;
    z += w.tz * ds + w.nz * dout;
  };
  const onDeck = (): boolean => sOf() >= p.s0 && sOf() <= p.s1 && oOf() < p.depth;
  // Near the roof: under it, or within the core's half of its footprint.
  const nearRoof = (): boolean => sOf() >= roof.s0 - LIGHT_HALF && sOf() <= roof.s1 + LIGHT_HALF && oOf() <= roof.out + LIGHT_HALF;
  // In a porch closed in, or against its side: out in front of the porch's own front, where it is seen and come to.
  if (p.closed && nearRoof() && sOf() >= p.s0 - LIGHT_HALF && sOf() <= p.s1 + LIGHT_HALF) move(0, p.depth + PORCH_OUT - oOf());
  // Beside a porch's deck, under or by its roof's end (where no one stands under it and its end board would cut it): along the wall, clear of the end.
  else if (nearRoof() && !onDeck()) {
    const past = 2 * LIGHT_HALF;
    move(sOf() > p.s1 ? roof.s1 + past - sOf() : roof.s0 - past - sOf(), 0);
  }
  let y = floor() + PORCH_LIFT;
  if (nearRoof()) {
    // The lowest of the boards over the core's reach, held to the roof's footprint.
    let low = Infinity;
    for (const ds of [-LIGHT_HALF, 0, LIGHT_HALF]) {
      for (const dout of [-LIGHT_HALF, 0, LIGHT_HALF]) {
        const cs = Math.max(roof.s0, Math.min(roof.s1, sOf() + ds));
        const co = Math.max(0, Math.min(roof.out, oOf() + dout));
        low = Math.min(low, porchRoofUnderside(roof, cs, co));
      }
    }
    y = Math.min(y, low - PORCH_CEILING_CLEAR);
  }
  const wayIn: { x: number; z: number }[] = [];
  if (!p.closed && onDeck()) {
    const put = (o2: number): { x: number; z: number } => ({ x: w.ax + w.tx * p.gapAt + w.nx * o2, z: w.az + w.tz * p.gapAt + w.nz * o2 });
    wayIn.push(put(p.depth + 0.3 * at.steps + 0.6), put(p.depth - 0.4));
  }
  return { x, y, z, wayIn };
}

/** A route with the way in (`porchLight`) laid before its end: to the foot of the porch's steps, up them and across the deck to the light. */
export function routeIn(route: Route, wayIn: readonly { x: number; z: number }[], to: { x: number; z: number }): Route {
  if (wayIn.length === 0) return route;
  const pts = route.pts.slice(0, -2);
  for (const q of wayIn) pts.push(q.x, q.z);
  pts.push(to.x, to.z);
  let length = 0;
  for (let i = 2; i < pts.length; i += 2) length += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
  // One name a leg, as `planRoute` gives them: the new legs are off the streets, unnamed.
  const names = [...route.names];
  for (let k = 0; k < wayIn.length; k++) names.push("");
  return { ...route, pts, names, length };
}

/** Whether a hull standing at (x, z) is pushed by nothing a walker is held by: the steps' sides, the props (a parked car), the walls. */
function standsClear(seed: number, x: number, z: number): boolean {
  const foot = footGround(seed);
  const pos = { x, y: foot.heightAt(x, z) + PLAYER_HALF.y, z };
  const vel = { x: 0, y: 0, z: 0 };
  constrainSteps(seed, foot, pos, vel);
  townConstrain({ forest: { seed } }, pos, vel);
  return Math.hypot(pos.x - x, pos.z - z) < 1e-3;
}

/** Whether a hull walks from (ax, az) to (bx, bz) in a straight line with nothing in its way, tested every `CLEAR_STEP` metres. */
function legClear(seed: number, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CLEAR_STEP));
  for (let k = 0; k <= n; k++) if (!standsClear(seed, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
  return true;
}
const CLEAR_STEP = 0.1;
/** How far along the bar's front a measuring walk looks for a way round, metres, and in what steps. */
const ROUND_REACH = 15;
const ROUND_STEP = 0.5;

/**
 * The way home a measuring walker can walk from its first point (the measuring hook's `route()`; never the scene's start, facing or
 * director, which read `homeFor`). The route's first leg runs from the bar's door straight across the sidewalk to the street, and a car
 * parked at the curb before the door may stand on it: then the walk goes along the sidewalk, past it, out to the street there, and along the
 * street to the route's own point. The nearest such way round, either way along the front, whose legs are all clear; the route as planned
 * where its first leg is clear, or where there is no way round within `ROUND_REACH`.
 */
export function measuringRoute(seed: number): readonly number[] | null {
  const home = homeFor(seed);
  if (home === null) return null;
  const pts = home.route.pts;
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  if (bar === undefined || pts.length < 4) return pts;
  const [sx, sz, px, pz] = pts as [number, number, number, number];
  if (legClear(seed, sx, sz, px, pz)) return pts;
  const out = (px - sx) * bar.nx + (pz - sz) * bar.nz;
  for (let d = ROUND_STEP; d <= ROUND_REACH; d += ROUND_STEP) {
    for (const way of [1, -1]) {
      const wx = sx + bar.tx * d * way;
      const wz = sz + bar.tz * d * way;
      const ox = wx + bar.nx * out;
      const oz = wz + bar.nz * out;
      if (legClear(seed, sx, sz, wx, wz) && legClear(seed, wx, wz, ox, oz) && legClear(seed, ox, oz, px, pz)) return [sx, sz, wx, wz, ox, oz, ...pts.slice(2)];
    }
  }
  return pts;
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
type House = { building: number; porch: Light; wayIn: { x: number; z: number }[]; window: Light | null; nx: number; nz: number };

/** A house as weighed, with its light as it would stand (`at` its porch or an upper window) and its way and straight line to that light. */
export type HouseWeighed = HomeCandidate & { readonly building: number; readonly light: Light; readonly at: "porch" | "window"; readonly wayIn: readonly { x: number; z: number }[]; readonly nx: number; readonly nz: number };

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
  const foot = footGround(seed);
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
    const { wayIn, ...porch } = porchLight(seed, b, mx, mz, f.n.x, f.n.z);
    let window: Light | null = null;
    if (b.storeys >= 2) {
      const wy = eaveOf(b, anchor, ground) - WINDOW_BELOW_EAVE;
      if (wy > porch.y + 1) window = { x: mx + f.n.x * WINDOW_OUT, y: wy, z: mz + f.n.z * WINDOW_OUT };
    }
    houses.push({ building: b.id, porch, wayIn, window, nx: f.n.x, nz: f.n.z });
  }
  if (houses.length === 0) return null;
  const g = graphFor(mapDataFor(seed));
  const sky = townSkyline(seed, ground);
  const mid = snapTo(g, "foot", door.x, door.z);
  // The eye over what the player stands on there: the bar's door may open on to its steps.
  const eyes = [door, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: foot.heightAt(e.x, e.z) + EYE, z: e.z }));
  const inSight = (l: Light): boolean => eyes.some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, e.y, e.z, l.x, l.y + up, l.z)));
  // Each house's light as it would stand: the porch where it is in sight, else a window in sight, else the porch, hidden.
  const lights = houses.map((h): { light: Light; at: "porch" | "window"; seen: boolean } => {
    if (inSight(h.porch)) return { light: h.porch, at: "porch", seen: true };
    if (h.window !== null && inSight(h.window)) return { light: h.window, at: "window", seen: true };
    return { light: h.porch, at: "porch", seen: false };
  });
  // The way along the streets is measured to the light itself: a porch's steps add a few metres at most.
  // The way and the straight line, both to that light.
  const lengths = routeLengths(g, "foot", door.x, door.z, lights.map((l) => l.light));
  return {
    door: { x: door.x, z: door.z },
    g,
    houses: houses.map((h, k) => {
      const l = lights[k]!;
      return { building: h.building, light: l.light, at: l.at, wayIn: l.at === "porch" ? h.wayIn : [], nx: h.nx, nz: h.nz, seen: l.seen, length: lengths[k] as number, straight: Math.hypot(l.light.x - door.x, l.light.z - door.z) };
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
  const first = h.wayIn[0];
  const route = routeIn(planRoute(g, "foot", door.x, door.z, first?.x ?? h.light.x, first?.z ?? h.light.z), h.wayIn, h.light);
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
