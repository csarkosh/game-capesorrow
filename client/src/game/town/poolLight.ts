/**
 * The light an open shop throws on its sidewalk and up its wall, as sheets and not as a lamp in the lamp list (`lampLight.ts`): a soft pool on the ground before the glass, in the shade layer
 * (`townGeometry.ts`: the dark at the walls' feet is its neighbour), and a warm wash on the wall over the front, in the glass layer, as the lamps over its board would throw. Each pixel's
 * alpha and light are read from the sheet's seed (`POOL_SEED`, `WASH_SEED`, `townMaterial.ts`, `townAlphaCode`).
 * Each carries its unit's hours (`hours.ts`, the pair's code in the float a pane keeps its tilt in) and is lit only while the unit is open and the dark is down, so a shut shop has none.
 *
 * The pool is as wide as the front's glass (and a little more), reaches across the sidewalk and `PAST_CURB` metres past the curb onto the roadway, so that it shows between and beyond the cars parked
 * at the curb, and is a grid (`POOL_ACROSS` by one row each `POOL_ROW` metres out) that follows the ground over the curb's step. It is brightest at the glass and has no edge: its falloff reaches nothing
 * at the sheet's own edge. It takes no slot of the lamp list and costs a few dozen corners, and lies on the ground it lights, where a car standing on it is lit by it as the ground is.
 *
 * The wash is one vertical sheet over each open front, `WASH_FROM` over the floor (above the door's head) and `WASH_RISE` tall, the width of the front, a hand off the wall in a rank of paint;
 * it takes the brick's light from the wall's own colour by its alpha. Full tier only (the low tier has no shade layer, and its shops are lit by their windows and signs alone).
 *
 * `poolSites` is the pure list, which the water's streaks (`waterStreaks.ts`) and the tests read as well; `poolGeometry` lays the sheets.
 */
import { unitHours, hoursCode, POOL_DEPTH_UNIT, POOL_SEED, WASH_SEED, type Hours } from "./hours.js";
import { buildingLevels } from "./buildingGeometry.js";
import { flankPoolSpecs } from "./flankGeometry.js";
import { flankInOf } from "./flankIn.js";
import type { Rgb, MeshBuilder, Vec3 } from "./meshBuilder.js";
import type { Detail, Sink, TownGround } from "./townTypes.js";
import type { Trade } from "../../sim/town/types.js";

export { POOL_SEED, WASH_SEED } from "./hours.js";

/** How far past the curb the pool reaches, metres (at least 1.5), and the reach it is given where the ground shows no curb. */
export const PAST_CURB = 2.2;
const NO_CURB = 5.5;
/** The sheet's grid: points across it, and metres between rows out from the wall. */
export const POOL_ACROSS = 2;
const POOL_ROW = 1.2;
export const POOL_LIFT = 0.07;
/** A pool's least and greatest half width: the glass's half width and this much more. */
const POOL_HALF_LEAST = 1.8;
const POOL_HALF_MOST = 5.5;
const POOL_HALF_MORE = 1.6;
/** The height of a window's middle over the shop's floor, which the water's streak of the front is lit from. */
export const POOL_WINDOW_HEIGHT = 1.8;
/** The wash: its bottom over the front's floor (over the door's head), how tall it is, and how far it stands off the wall (a rank of paint holds it over the wall in depth). */
export const WASH_FROM = 2.35;
export const WASH_RISE = 4.4;
const WASH_OFF = 0.012;
const WASH_RANK = 3;
/** How much wider than the glass the wash is, each side. */
const WASH_MORE = 0.9;

/** Warm for the trades that light a room by lamps (a tavern, a restaurant, a lobby), a cool white for the rest (the colours of the spill the sheet replaces). */
const WARM: readonly Trade[] = ["tavern", "restaurant", "hotel", "motel", "lodge", "rooming house", "inn", "diner", "pizza and burgers"];
const WARM_COLOUR: Rgb = [1, 0.52, 0.2];
const COOL_COLOUR: Rgb = [1, 0.74, 0.42];

export type PoolSite = {
  /** The middle of the pool at the wall: x and z in the world, y the ground's. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The wall's tangent and its outward normal. */
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly halfAlong: number;
  /** How far out from the wall the pool reaches, metres: the curb's distance and `PAST_CURB` more. */
  readonly depth: number;
  /** How far from the wall the curb is (the ground's step down), metres. */
  readonly curb: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly hours: Hours;
  readonly code: number;
  readonly windowHeight: number;
  /** The floor of the front over which the wash stands, and its half width. */
  readonly floorY: number;
  readonly washHalf: number;
  readonly building: number;
  readonly unit: number;
};

const cache = new WeakMap<TownGround, readonly PoolSite[]>();

/** How far from the wall (along `n`) the ground steps down to the roadway, metres: the first drop of 6 cm or more under the highest ground so far, or `NO_CURB`. */
export function curbDistance(g: TownGround, x: number, z: number, nx: number, nz: number): number {
  let top = -Infinity;
  for (let d = 0.4; d <= 9; d += 0.2) {
    const h = g.heightAt(x + nx * d, z + nz * d);
    if (h > top) top = h;
    if (top - h >= 0.06) return d;
  }
  return NO_CURB;
}

/** The pool of every open unit with glass that has hours, in the plan's order. */
export function poolSites(g: TownGround): readonly PoolSite[] {
  const hit = cache.get(g);
  if (hit !== undefined) return hit;
  const out: PoolSite[] = [];
  for (const b of g.plan.buildings) {
    const use = g.plan.uses[b.id];
    if (use === undefined || use.units.length === 0 || b.front === null) continue;
    const lit = use.units.filter((u) => u.state === "open" && u.interior.type !== undefined && unitHours(b, u) !== null && u.openings.some((o) => o.cover !== "bricked" && o.cover !== "boarded"));
    if (lit.length === 0) continue;
    const lv = buildingLevels(g, b);
    if (lv.xf === null) continue;
    for (const u of lit) {
      const hours = unitHours(b, u) as Hours;
      const glass = u.openings.filter((o) => o.cover !== "bricked" && o.cover !== "boarded");
      const lo = Math.min(...glass.map((o) => Math.min(o.s0, o.s1)));
      const hi = Math.max(...glass.map((o) => Math.max(o.s0, o.s1)));
      const s = (lo + hi) / 2;
      const c = WARM.includes(u.tenant?.trade ?? "diner") ? WARM_COLOUR : COOL_COLOUR;
      const x = lv.xf.ox + lv.xf.tx * s;
      const z = lv.xf.oz + lv.xf.tz * s;
      const curb = curbDistance(g, x, z, lv.xf.nx, lv.xf.nz);
      out.push({
        x, y: g.heightAt(x + lv.xf.nx * 0.4, z + lv.xf.nz * 0.4), z, tx: lv.xf.tx, tz: lv.xf.tz, nx: lv.xf.nx, nz: lv.xf.nz,
        halfAlong: Math.max(POOL_HALF_LEAST, Math.min(POOL_HALF_MOST, (hi - lo) / 2 + POOL_HALF_MORE)), depth: curb + PAST_CURB, curb, r: c[0], g: c[1], b: c[2],
        hours, code: hoursCode(hours), windowHeight: POOL_WINDOW_HEIGHT, floorY: lv.frontFloorY, washHalf: Math.max(1.4, Math.min(5, (u.s1 - u.s0) / 2 + 0.2, (hi - lo) / 2 + WASH_MORE)), building: b.id, unit: u.id,
      });
    }
  }
  cache.set(g, out);
  return out;
}

const flankCache = new WeakMap<TownGround, readonly PoolSite[]>();

/**
 * The pool of every open corner unit's return window (`flankGeometry.ts`), on the sidewalk of the flank it looks onto and as the front's: the same hours, the same colours, the same reach past the curb. Not in `poolSites`, which is
 * the fronts' (the water's streaks are laid for those): the flank lights its street and not the water.
 */
export function flankPoolSites(g: TownGround): readonly PoolSite[] {
  const hit = flankCache.get(g);
  if (hit !== undefined) return hit;
  const out: PoolSite[] = [];
  for (const b of g.plan.buildings) {
    if (b.lot < 0) continue;
    const i = flankInOf(g, b);
    for (const f of flankPoolSpecs(i)) {
      const c = WARM.includes(f.trade ?? "diner") ? WARM_COLOUR : COOL_COLOUR;
      const curb = curbDistance(g, f.x, f.z, f.nx, f.nz);
      out.push({
        x: f.x, y: g.heightAt(f.x + f.nx * 0.4, f.z + f.nz * 0.4), z: f.z, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz,
        halfAlong: Math.max(POOL_HALF_LEAST, Math.min(POOL_HALF_MOST, f.halfGlass + POOL_HALF_MORE)), depth: curb + PAST_CURB, curb, r: c[0], g: c[1], b: c[2],
        hours: f.hours, code: hoursCode(f.hours), windowHeight: POOL_WINDOW_HEIGHT, floorY: f.floorY, washHalf: Math.max(1.4, Math.min(5, f.halfGlass + 0.2 + WASH_MORE)), building: f.building, unit: f.unit,
      });
    }
  }
  flankCache.set(g, out);
  return out;
}

/**
 * The pools into the shade layer's cells (a grid each). They are laid first in that layer, before the streets' stairs, the props and the buildings, so that the dark at a wall's foot, at a step and under a vehicle,
 * laid after them, falls over a pool's light: a bin that stands in a pool keeps its dark.
 */
export function poolGeometry(g: TownGround, shade: Sink, detail: Detail = "full"): void {
  if (detail === "low") return;
  const up: Vec3 = [0, 1, 0];
  for (const p of [...poolSites(g), ...flankPoolSites(g)]) {
    const m: MeshBuilder = shade(p.x, p.z);
    const rows = Math.max(3, Math.ceil(p.depth / POOL_ROW) + 1);
    const points: Vec3[] = [];
    const uvs: [number, number][] = [];
    for (let j = 0; j < rows; j++) {
      const d = 0.04 + ((p.depth - 0.04) * j) / (rows - 1);
      for (let i = 0; i < POOL_ACROSS; i++) {
        const a = p.halfAlong * (2 * (i / (POOL_ACROSS - 1)) - 1);
        const x = p.x + p.tx * a + p.nx * d;
        const z = p.z + p.tz * a + p.nz * d;
        points.push([x, g.heightAt(x, z) + POOL_LIFT, z]);
        uvs.push([i / (POOL_ACROSS - 1), j / (rows - 1)]);
      }
    }
    const tris: number[] = [];
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < POOL_ACROSS; i++) {
        const q0 = j * POOL_ACROSS + i;
        const q1 = q0 + 1;
        const q3 = q0 + POOL_ACROSS;
        const q2 = q3 + 1;
        tris.push(q0, q1, q2, q0, q2, q3);
      }
    }
    // The corners' own coordinates (across, 0 to 1; out from the wall, 0 to 1) are the sheet's UV, which the pixel's falloff is worked out from.
    // The colour rides in the tint; the sheet's own colour is black, so that what the pixel adds is the glow alone.
    m.sheet(points, uvs, tris, up, [0, 0, 0], { clear: 0.5, seed: POOL_SEED, tilt: [p.code, 0], tint: [p.r, p.g, p.b], size: [p.depth / POOL_DEPTH_UNIT, 0] });
  }
}

/** The washes into the glass layer's cells (a quad each), laid after the panes: the glass layer's order is the panes', then the washes'. */
export function washGeometry(g: TownGround, glass: Sink, detail: Detail = "full"): void {
  if (detail === "low") return;
  for (const p of [...poolSites(g), ...flankPoolSites(g)]) {
    const m: MeshBuilder = glass(p.x, p.z);
    const y0 = p.floorY + WASH_FROM;
    const at = (a: number, y: number): Vec3 => [p.x + p.tx * a + p.nx * WASH_OFF, y, p.z + p.tz * a + p.nz * WASH_OFF];
    m.sheet([at(-p.washHalf, y0), at(p.washHalf, y0), at(p.washHalf, y0 + WASH_RISE), at(-p.washHalf, y0 + WASH_RISE)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 2, 0, 2, 3], [p.nx, 0, p.nz], [0, 0, 0], { clear: 0.5, seed: WASH_SEED, tilt: [p.code, 0], tint: [p.r, p.g, p.b], paint: WASH_RANK });
  }
}
