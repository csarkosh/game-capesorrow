/**
 * The light an open shop throws on its sidewalk, as a sheet and not as a lamp in the lamp list (`lampLight.ts`): a soft pool on the ground before the glass, in the shade layer
 * (`townGeometry.ts`: the dark at the walls' feet is its neighbour), its pixel's alpha and its light read from the sheet's seed (`POOL_SEED`, `townMaterial.ts`, `townAlphaCode`).
 * Each pool carries its unit's hours (`hours.ts`, the pair's code in the float a pane keeps its tilt in) and is lit only while the unit is open and the dark is down, so a shut shop has none.
 *
 * It replaces the shop's spill in the lamp list: a spill in the list took one of the 24 slots, and reached 8 m; a sheet takes none, costs four corners, and lies on the ground it lights,
 * where a car standing on it is lit by it as the ground is. Full tier only (the low tier has no shade layer, and its shops are lit by their windows and signs alone).
 *
 * `poolSites` is the pure list, which the water's streaks (`waterStreaks.ts`) and the tests read as well; `poolGeometry` lays the sheets.
 */
import { unitHours, hoursCode, type Hours } from "./hours.js";
import { buildingLevels } from "./buildingGeometry.js";
import type { Rgb, MeshBuilder, Vec3 } from "./meshBuilder.js";
import type { Detail, Sink, TownGround } from "./townTypes.js";
import type { Trade } from "../../sim/town/types.js";

export { POOL_SEED } from "./hours.js";
import { POOL_SEED } from "./hours.js";

/** How far the pool lies out from the wall and over the ground (metres), and its least and greatest half width. */
export const POOL_DEPTH = 2.7;
export const POOL_LIFT = 0.07;
const POOL_HALF_LEAST = 1.3;
const POOL_HALF_MOST = 4;
/** The height of a window's middle over the shop's floor, which the water's streak of the front is lit from. */
export const POOL_WINDOW_HEIGHT = 1.8;

/** Warm for the trades that light a room by lamps (a tavern, a restaurant, a lobby), a cool white for the rest (the colours of the spill the sheet replaces). */
const WARM: readonly Trade[] = ["tavern", "restaurant", "hotel", "motel", "lodge", "rooming house", "inn"];
const WARM_COLOUR: Rgb = [1, 0.62, 0.3];
const COOL_COLOUR: Rgb = [0.78, 0.88, 1];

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
  readonly depth: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly hours: Hours;
  readonly code: number;
  readonly windowHeight: number;
  readonly building: number;
  readonly unit: number;
};

const cache = new WeakMap<TownGround, readonly PoolSite[]>();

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
      out.push({
        x, y: g.heightAt(x + lv.xf.nx * 0.4, z + lv.xf.nz * 0.4), z, tx: lv.xf.tx, tz: lv.xf.tz, nx: lv.xf.nx, nz: lv.xf.nz,
        halfAlong: Math.max(POOL_HALF_LEAST, Math.min(POOL_HALF_MOST, (hi - lo) / 2 + 0.8)), depth: POOL_DEPTH, r: c[0], g: c[1], b: c[2],
        hours, code: hoursCode(hours), windowHeight: POOL_WINDOW_HEIGHT, building: b.id, unit: u.id,
      });
    }
  }
  cache.set(g, out);
  return out;
}

/** The sheets, into the shade layer's cells: a quad a pool, its corners' own coordinates (across 0 to 1, out from the wall 0 to 1) in the floats a pane keeps its size in. */
export function poolGeometry(g: TownGround, sink: Sink, detail: Detail = "full"): void {
  if (detail === "low") return;
  const up: Vec3 = [0, 1, 0];
  for (const p of poolSites(g)) {
    const m: MeshBuilder = sink(p.x, p.z);
    const at = (a: number, d: number): Vec3 => {
      const x = p.x + p.tx * a + p.nx * d;
      const z = p.z + p.tz * a + p.nz * d;
      return [x, g.heightAt(x, z) + POOL_LIFT, z];
    };
    const points = [at(-p.halfAlong, 0.04), at(p.halfAlong, 0.04), at(p.halfAlong, p.depth), at(-p.halfAlong, p.depth)];
    // The corners' own coordinates (across, 0 to 1; out from the wall, 0 to 1) are the sheet's UV, which the pixel's falloff is worked out from.
    // The colour rides in the tint; the sheet's own colour is black, so that what the pixel adds is the glow alone.
    m.sheet(points, [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 2, 0, 2, 3], up, [0, 0, 0], { clear: 0.5, seed: POOL_SEED, tilt: [p.code, 0], tint: [p.r, p.g, p.b] });
  }
}
