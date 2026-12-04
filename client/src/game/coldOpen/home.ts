/**
 * "Home": the building the walk heads to, washed whole in a soft white light (`coldLight.ts`), chosen from each town's plan (a town is new at
 * every Play). Home must be seen from the start, so a building in sight is the rule, not a preference.
 *
 * - **A flat in sight, well away from the bar** (`pickFlat`, the rule `flat`, tried first: `chooseFrom`). In the estuary town the houses
 *   stand 150 m and more behind the downtown's fronts, and from the bar's door a house is seldom in sight; its flats are. Of the open
 *   apartment buildings, boarding houses and hotels (`FLAT_KINDS`) with a front, none of them a place every town has (the office, the
 *   lodging, the bar, the cafe, the restaurant), a flat qualifies whose building is in plain sight from the bar's door, whose street door is
 *   no further than `SIGHT_REACH` in a straight line, whose way along the streets is honest (no longer than `ROUTE_STRETCH` times the
 *   straight distance), and which is far enough off that the opening's zoom on it is a push in (its lens, `zoomLens` from where her look
 *   ends, no wider than `FLAT_LENS_MOST`: a flat next door to the bar is not home). Home is the nearest that qualifies at least `FLAT_LEAST`
 *   (150 m) from the door in a straight line, so the walk is long enough for the visits to close in; where none stands that far, the farthest
 *   that qualifies. Ties to the shorter way, then to the first in the plan.
 *   - *In plain sight* is the skyline's test (below) on the whole building: on a wall turned to an eye (the bar's door, or the street's
 *     middle beside it), points `SIGHT_OUT` out of it at five stations and four heights between its floor and its eave, and half of them
 *     (`PLAIN_SHARE`) or more clear from an eye they face.
 *   - *Its street door* is the one she walks to (`porch`, `light` "door"): its dwelling's front door where the plan gives one, else, of its
 *     stair's door and its units' street doors, the nearest the bar's; a metre out of the wall and `PORCH_LIFT` up, as a porch light, and
 *     past a porch's deck as a house's (`porchLight`).
 *   - *What she looks at* (`aim`) is the building's middle at half its height, so the opening's turn and zoom frame the building whole.
 * - **Where no flat qualifies, a house**, chosen as before (`pickHome`, its rules in order, `HOUSE_RULES`), the point weighed for it where a
 *   porch light would hang (`porch`), the house's front as the eye finds it, and looked at there (`aim` is `porch`).
 *   An open house with a front. In sight is the 2.5D skyline's clear line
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
 *   A town with no flat and none of these has no home, and the walk faces up the bar's street (`coldWorld.ts`); so does one whose only lights in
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
import { arriveOut, fromRoom, insideRooms } from "../../sim/inside/rooms.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { houseEntry, type Porch } from "../../sim/town/steps/entries.js";
import { constrainSteps, stepGround } from "../../sim/town/steps/field.js";
import { townConstrain } from "../../sim/town/solid.js";
import { buildingLevels, roofHeights, wallsOf, type WallRef } from "../../sim/town/steps/levels.js";
import type { Building, BuildingUse } from "../../sim/town/types.js";
import { porchRoof, porchRoofUnderside } from "../town/porchRoof.js";
import { mapDataFor } from "../map/mapData.js";
import { graphFor, planRoute, routeLengths, snapTo, type Route } from "../map/mapRoute.js";
import { barExitStop, zoomLens } from "./barExit.js";
import { eaveOf, sightBlocked, townSkyline, type Skyline } from "./skyline.js";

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
/** The kinds of building a flat may be home in: the plan's apartment buildings, boarding houses and hotels. */
export const FLAT_KINDS: readonly Building["kind"][] = Object.freeze(["apartment", "boarding house", "hotel"] as const);
/** How far from the bar's door in a straight line a flat is wanted, at the least, metres: the nearest that qualifies this far off is home, so the walk is long enough for the visits to close in. */
export const FLAT_LEAST = 150;
/** The widest lens the opening's zoom may narrow to on a flat for it to be home (radians, vertical; the game's own is 1.4): nearer than this frames, the push in is too slight. */
export const FLAT_LENS_MOST = 0.7;
/** How far out of a wall the points of the whole building's sight test stand, metres: off the wall's own face, which would hide them. */
export const SIGHT_OUT = 0.3;
/** The share of a wall's points that must be clear for the building to be in plain sight. */
export const PLAIN_SHARE = 0.5;
/** A wall's points for the sight test: its stations as shares of its length, and its heights as shares of the way from its floor to its eave. */
const SIGHT_STATIONS = [0.1, 0.3, 0.5, 0.7, 0.9];
const SIGHT_HEIGHTS = [0.25, 0.5, 0.75, 0.95];

export type Home = {
  /** The building's id in the plan. */
  readonly building: number;
  /** A flat (an apartment building, a boarding house or a hotel) or a house. */
  readonly kind: "flat" | "house";
  /** Where she walks to, in the world: a house's light, or a flat's street door (a metre out and `PORCH_LIFT` up, as a porch light). */
  readonly porch: { readonly x: number; readonly y: number; readonly z: number };
  /** What the opening looks at and its zoom frames: a house's light; a flat's middle at half its height. */
  readonly aim: { readonly x: number; readonly y: number; readonly z: number };
  /** Where `porch` stands on the building's front: a house's porch or upper window, or a flat's street door. */
  readonly light: "porch" | "window" | "door";
  /** The way out of the building's front, a unit vector. */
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

/** The rules that choose a house, in the order they are tried: in sight within `SIGHT_REACH`, in sight beyond it (both with an honest way), hidden. */
export const HOUSE_RULES = Object.freeze(["within", "beyond", "hidden"] as const);
export type HouseRule = (typeof HOUSE_RULES)[number];
/** The rules that choose home, in the order they are tried: a flat in sight (`pickFlat`), then the house rules. */
export const HOME_RULES = Object.freeze(["flat", ...HOUSE_RULES] as const);
export type HomeRule = (typeof HOME_RULES)[number];

/** A house as the choice weighs it: its way's length along the streets, its light's straight distance, and whether that light is in sight from the start. */
export type HomeCandidate = { readonly length: number; readonly straight: number; readonly seen: boolean };

/** A flat as the choice weighs it: its way's length along the streets and its street door's straight distance, whether the building is in plain sight from the start, and the opening's zoom's lens on it (radians). */
export type FlatCandidate = { readonly length: number; readonly straight: number; readonly seen: boolean; readonly lens: number };

/** Whether a flat may be home: in plain sight within the reach, with an honest way, and its zoom a push in. */
function qualifies(f: FlatCandidate): boolean {
  return f.seen && f.straight <= SIGHT_REACH && f.length <= ROUTE_STRETCH * f.straight && f.lens <= FLAT_LENS_MOST;
}

/**
 * Which of `flats` is home (its index), or -1 for none: of those that qualify (`qualifies`), the nearest at least `FLAT_LEAST` off; where
 * none stands that far, the farthest. Ties to the shorter way, then the first.
 */
export function pickFlat(flats: readonly FlatCandidate[]): number {
  let near = -1;
  let far = -1;
  for (let i = 0; i < flats.length; i++) {
    const f = flats[i]!;
    if (!qualifies(f)) continue;
    if (f.straight >= FLAT_LEAST) {
      const b = near < 0 ? null : flats[near]!;
      if (b === null || f.straight < b.straight || (f.straight === b.straight && f.length < b.length)) near = i;
    } else {
      const b = far < 0 ? null : flats[far]!;
      if (b === null || f.straight > b.straight || (f.straight === b.straight && f.length < b.length)) far = i;
    }
  }
  return near >= 0 ? near : far;
}

/** Home among a town's flats and houses: the flat `pickFlat` chooses, else the house `pickHome` chooses; null for neither. */
export function chooseFrom(flats: readonly FlatCandidate[], houses: readonly HomeCandidate[]): { kind: "flat" | "house"; index: number; rule: HomeRule } | null {
  const flat = pickFlat(flats);
  if (flat >= 0) return { kind: "flat", index: flat, rule: "flat" };
  const house = pickHome(houses);
  return house === null ? null : { kind: "house", ...house };
}

/** Which of `houses` is home (its index) and the rule that chose it, or null for none: `HOUSE_RULES` tried in order (the module's header). */
export function pickHome(houses: readonly HomeCandidate[]): { index: number; rule: HouseRule } | null {
  for (const rule of HOUSE_RULES) {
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

/** The kinds whose front door has a porch or steps of a home's own (`houseEntry`, as `buildingSteps` lays them). */
const ENTRY_KINDS: readonly Building["kind"][] = ["house", "apartment", "boarding house"];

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
  const at = ENTRY_KINDS.includes(b.kind) ? porchAt(seed, b) : null;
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

/**
 * A flat's way in from the street, walkable: the route's leg from its last point on the streets to the door (or to the foot of a porch's
 * steps, `ways` points before its end) crosses the curb straight before the door, where a car may be parked. Where something stands on that
 * leg, the way goes along the street (`tx`, `tz`: along the front) to the nearest gap, either way within `ROUND_REACH`, in to the sidewalk
 * there and along it to the door, every leg clear; the route as planned where its leg is clear or no such gap is found.
 */
function pastTheCurb(seed: number, route: Route, ways: number, tx: number, tz: number): Route {
  const pts = route.pts;
  const at = pts.length - 2 * (ways + 1);
  if (at < 2) return route;
  const [px, pz, qx, qz] = pts.slice(at - 2, at + 2) as [number, number, number, number];
  if (legClear(seed, px, pz, qx, qz)) return route;
  for (let d = ROUND_STEP; d <= ROUND_REACH; d += ROUND_STEP) {
    for (const way of [1, -1]) {
      const ox = px + tx * d * way;
      const oz = pz + tz * d * way;
      const wx = qx + tx * d * way;
      const wz = qz + tz * d * way;
      if (!(legClear(seed, px, pz, ox, oz) && legClear(seed, ox, oz, wx, wz) && legClear(seed, wx, wz, qx, qz))) continue;
      const next = [...pts.slice(0, at), ox, oz, wx, wz, ...pts.slice(at)];
      const names = [...route.names];
      names.splice(at / 2 - 1, 0, "", "");
      let length = 0;
      for (let i = 2; i < next.length; i += 2) length += Math.hypot((next[i] as number) - (next[i - 2] as number), (next[i + 1] as number) - (next[i - 1] as number));
      return { ...route, pts: next, names, length };
    }
  }
  return route;
}

const HOMES = new Map<number, Home | null>();

/** A world seed's home, chosen once on the walk's ground; null where the town has no bar, or no flat that qualifies and no house. */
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

/**
 * A flat as weighed: its street door's point (`door`, where she would walk to) and the way up to it past a porch (`wayIn`), its middle at
 * half its height (`aim`), the way out of its front, the share of its best wall's points in sight from the start (`share`) and how far
 * that wall is turned to the eye that sees it most (`facing`, the cosine), and its way, straight line, sight and zoom's lens as `pickFlat`
 * weighs them.
 */
export type FlatWeighed = FlatCandidate & {
  readonly building: number;
  readonly kind: Building["kind"];
  readonly door: Light;
  readonly wayIn: readonly { x: number; z: number }[];
  readonly aim: Light;
  readonly nx: number;
  readonly nz: number;
  readonly share: number;
  readonly facing: number;
};

type Weighed = { door: { x: number; z: number }; g: ReturnType<typeof graphFor>; houses: HouseWeighed[]; flats: FlatWeighed[] };
const WEIGHED = new Map<number, Weighed | null>();

/** The houses a world seed's home is chosen from where no flat qualifies, in the plan's order, each measured to its light from the bar's door; null where the town has no bar or no house. */
export function homeCandidates(seed: number): readonly HouseWeighed[] | null {
  const w = weigh(seed);
  return w === null || w.houses.length === 0 ? null : w.houses;
}

/** The flats a world seed's home is chosen from first, in the plan's order, each measured to its street door from the bar's door; null where the town has no bar. */
export function flatCandidates(seed: number): readonly FlatWeighed[] | null {
  return weigh(seed)?.flats ?? null;
}

function weigh(seed: number): Weighed | null {
  if (WEIGHED.has(seed)) return WEIGHED.get(seed) ?? null;
  const w = weighTown(seed);
  WEIGHED.set(seed, w);
  return w;
}

/** Whether a building is in plain sight from `eyes` (the module's header): half or more of a wall's points clear from an eye it is turned to; with the best wall's share and how far it is turned to the eye. */
function plainSight(seed: number, b: Building, sky: Skyline, eyes: readonly Light[], eave: number): { seen: boolean; share: number; facing: number } {
  const lv = buildingLevels(stepGround(seed), b);
  let share = 0;
  let facing = 0;
  for (const w of wallsOf(lv)) {
    const mx = w.ax + w.tx * (w.length / 2);
    const mz = w.az + w.tz * (w.length / 2);
    const turned = eyes.filter((e) => (e.x - mx) * w.nx + (e.z - mz) * w.nz > 0);
    if (turned.length === 0) continue;
    let clear = 0;
    for (const s of SIGHT_STATIONS) {
      for (const h of SIGHT_HEIGHTS) {
        const x = w.ax + w.tx * w.length * s + w.nx * SIGHT_OUT;
        const z = w.az + w.tz * w.length * s + w.nz * SIGHT_OUT;
        const y = lv.floorY + (eave - lv.floorY) * h;
        if (turned.some((e) => !sightBlocked(sky, e.x, e.y, e.z, x, y, z))) clear++;
      }
    }
    const s = clear / (SIGHT_STATIONS.length * SIGHT_HEIGHTS.length);
    if (s > share) {
      share = s;
      facing = Math.max(...turned.map((e) => ((e.x - mx) * w.nx + (e.z - mz) * w.nz) / Math.hypot(e.x - mx, e.z - mz)));
    }
  }
  return { seen: share >= PLAIN_SHARE, share, facing };
}

/**
 * A flat's street door, as a station of its front (`BuildingUse.frame`): its dwelling's front door where the plan gives one; else, of its
 * stair's door and its units' street doors, the nearest the bar's door (`from`) in a straight line (the first of equals); else its middle.
 */
function streetDoorS(use: BuildingUse, ox: number, oz: number, from: { x: number; z: number }): number {
  const f = use.frame!;
  if (use.door !== null) return use.door.s;
  const doors = [...(use.stair === null ? [] : [use.stair.s]), ...use.units.map((u) => u.door.s)];
  let best = f.width / 2;
  let bestD = Infinity;
  for (const s of doors) {
    const d = Math.hypot(ox + f.t.x * s - from.x, oz + f.t.z * s - from.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function weighTown(seed: number): Weighed | null {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  if (bar === undefined) return null;
  const ground = walkGround(seed);
  const foot = footGround(seed);
  const door = arriveOut(bar);
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const g = graphFor(mapDataFor(seed));
  const sky = townSkyline(seed, ground);
  const mid = snapTo(g, "foot", door.x, door.z);
  // The eye over what the player stands on there: the bar's door may open on to its steps.
  const eyes = [door, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: foot.heightAt(e.x, e.z) + EYE, z: e.z }));
  const inSight = (l: Light): boolean => eyes.some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, e.y, e.z, l.x, l.y + up, l.z)));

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
  // Each house's light as it would stand: the porch where it is in sight, else a window in sight, else the porch, hidden.
  const lights = houses.map((h): { light: Light; at: "porch" | "window"; seen: boolean } => {
    if (inSight(h.porch)) return { light: h.porch, at: "porch", seen: true };
    if (h.window !== null && inSight(h.window)) return { light: h.window, at: "window", seen: true };
    return { light: h.porch, at: "porch", seen: false };
  });
  // The way along the streets is measured to the light itself: a porch's steps add a few metres at most.
  // The way and the straight line, both to that light.
  const lengths = routeLengths(g, "foot", door.x, door.z, lights.map((l) => l.light));

  // The flats: not a place every town has.
  const p = plan.places;
  const places = [p.office.building, p.lodging.building, p.bar.building, p.cafe.building, p.restaurant.building];
  // Where her look ends, as the opening has it (`coldWorld.ts`, `coldOpening`): two metres out of the bar's doorway.
  const wall = fromRoom(bar, bar.doorS, 0);
  const lookDoor = { x: wall.x, z: wall.z, nx: bar.nx, nz: bar.nz, y: bar.streetY };
  type Flat = Omit<FlatWeighed, "length">;
  const flats: Flat[] = [];
  for (const b of plan.buildings) {
    if (!FLAT_KINDS.includes(b.kind) || b.state !== "open" || b.front === null || places.includes(b.id)) continue;
    const use = plan.uses[b.id];
    const f = use?.frame ?? null;
    if (use === undefined || f === null) continue;
    const lv = buildingLevels(stepGround(seed), b);
    if (lv.onPiles || lv.xf === null) continue;
    const ox = anchor.x + f.origin.x;
    const oz = anchor.z + f.origin.z;
    const s = streetDoorS(use, ox, oz, door);
    const { wayIn, ...at } = porchLight(seed, b, ox + f.t.x * s, oz + f.t.z * s, f.n.x, f.n.z);
    const eave = eaveOf(b, anchor, ground);
    const aim = { x: lv.f.cx, y: (lv.floorY + eave) / 2, z: lv.f.cz };
    const sight = plainSight(seed, b, sky, eyes, eave);
    flats.push({
      building: b.id,
      kind: b.kind,
      door: at,
      wayIn,
      aim,
      nx: f.n.x,
      nz: f.n.z,
      ...sight,
      straight: Math.hypot(at.x - door.x, at.z - door.z),
      lens: zoomLens(barExitStop(lookDoor, aim).pos, aim),
    });
  }
  const flatLengths = routeLengths(g, "foot", door.x, door.z, flats.map((f) => f.door));
  if (houses.length === 0 && flats.length === 0) return null;
  return {
    door: { x: door.x, z: door.z },
    g,
    houses: houses.map((h, k) => {
      const l = lights[k]!;
      return { building: h.building, light: l.light, at: l.at, wayIn: l.at === "porch" ? h.wayIn : [], nx: h.nx, nz: h.nz, seen: l.seen, length: lengths[k] as number, straight: Math.hypot(l.light.x - door.x, l.light.z - door.z) };
    }),
    flats: flats.map((f, k) => ({ ...f, length: flatLengths[k] as number })),
  };
}

function chooseHome(seed: number): Home | null {
  const w = weigh(seed);
  if (w === null) return null;
  const { door, g, houses, flats } = w;
  const pick = chooseFrom(flats, houses);
  if (pick === null) return null;
  const h =
    pick.kind === "flat"
      ? { ...flats[pick.index]!, light: flats[pick.index]!.door, at: "door" as const }
      : { ...houses[pick.index]!, aim: houses[pick.index]!.light };
  const first = h.wayIn[0];
  const planned = routeIn(planRoute(g, "foot", door.x, door.z, first?.x ?? h.light.x, first?.z ?? h.light.z), h.wayIn, h.light);
  const route = pick.kind === "flat" ? pastTheCurb(seed, planned, h.wayIn.length, -h.nz, h.nx) : planned;
  const ahead = pointAlong(route.pts, FACE_ALONG);
  return {
    building: h.building,
    kind: pick.kind,
    porch: { x: h.light.x, y: h.light.y, z: h.light.z },
    aim: { x: h.aim.x, y: h.aim.y, z: h.aim.z },
    light: h.at,
    front: { x: h.nx, z: h.nz },
    start: { x: door.x, z: door.z, yaw: Math.atan2(ahead.x - door.x, ahead.z - door.z) },
    route,
    seen: h.seen,
    rule: pick.rule,
  };
}
