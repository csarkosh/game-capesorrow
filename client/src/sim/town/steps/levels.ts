/**
 * Where a building stands and at what heights: its four walls, the ground under it, its floor and the floor at its street door. The drawing
 * (`game/town/buildingGeometry.ts`) and the walked steps (`entries.ts`) both read it here, so a flight of steps is walked where it is drawn.
 *
 * Simulation code: `+ - * /`, `abs`, `min`, `max`, `sqrt` only.
 */
import { bearingU, bearingV } from "../bearings.js";
import type { Building, TownPlan } from "../types.js";

const { abs, max, min } = Math;

/** The ground a building is stood on: the plan, where it lies in the world, the land's height and a deck's top (`-Infinity` where there is none). */
export type StepGround = {
  readonly plan: TownPlan;
  readonly anchor: { readonly x: number; readonly z: number };
  heightAt(x: number, z: number): number;
  deckAt(x: number, z: number): number;
};

/** A wall as a frame of its own: its start, its unit direction along it, its outward normal and its length. */
export type WallRef = {
  readonly ax: number;
  readonly az: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly length: number;
};

export const wallRef = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number): WallRef => {
  const length = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
  return { ax, az, tx: (bx - ax) / length, tz: (bz - az) / length, nx, nz, length };
};

/** A building's front wall as the plan measures along it (`BuildingUse.frame`), in the world. */
export type FrontXf = { readonly ox: number; readonly oz: number; readonly nx: number; readonly nz: number; readonly tx: number; readonly tz: number; readonly width: number; readonly depth: number };

/** The few numbers every part of one building is built from. */
export type Frame = {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  hu: number;
  hv: number;
};

/** Where a building stands and at what heights: its frame, the ground under it, its floor, the floor at the street door and its front wall's frame. */
export type BuildingLevels = {
  readonly f: Frame;
  readonly onPiles: boolean;
  readonly baseY: number;
  readonly floorY: number;
  /** The floor at the street door: the room of a shop on the front is at this height (`openingsGeometry.ts`). */
  readonly frontFloorY: number;
  readonly frontAt: number;
  readonly fr: { readonly x: number; readonly z: number };
  /** The four walls' ends and outward normals: su, sv of the two ends, then the normal. */
  readonly sides: readonly (readonly [number, number, number, number, number, number])[];
  readonly corner: (su: number, sv: number) => [number, number];
  /** The building's front wall frame in the world (`BuildingUse.frame` plus the anchor), or null for a pier. */
  readonly xf: FrontXf | null;
};

/**
 * The heights a building is drawn at, from the ground under it: the walls' base, the floor, the floor at the street door. One place, so
 * that what is put in a room later (a person) stands on the floor that is drawn.
 */
export function buildingLevels(g: StepGround, b: Building): BuildingLevels {
  const u = bearingU(b.bearing);
  const v = bearingV(b.bearing);
  const f: Frame = { cx: g.anchor.x + b.centre.x, cz: g.anchor.z + b.centre.z, ux: u.x, uz: u.z, vx: v.x, vz: v.z, hu: b.halfAlong, hv: b.halfAcross };
  const onPiles = b.lot === -1;
  const corner = (su: number, sv: number): [number, number] => [f.cx + f.ux * f.hu * su + f.vx * f.hv * sv, f.cz + f.uz * f.hu * su + f.vz * f.hv * sv];

  // The ground under the footprint: the lowest point sets the walls' base, the highest the floor (on sloping ground a
  // building stands on the highest ground under it, its walls running down to the lowest).
  let low = Infinity;
  let high = -Infinity;
  for (const su of [-1, -0.5, 0, 0.5, 1]) {
    for (const sv of [-1, -0.5, 0, 0.5, 1]) {
      const [x, z] = corner(su, sv);
      const h = g.heightAt(x, z);
      low = min(low, h);
      high = max(high, h);
    }
  }
  const deck = onPiles ? g.deckAt(f.cx, f.cz) : 0;
  const baseY = onPiles ? deck : low - 0.3;

  // Which wall is the front: the one whose normal is nearest the lot's front direction.
  const fr = b.front ?? { x: -v.x, z: -v.z };
  const sides: [number, number, number, number, number, number][] = [
    // su, sv of the two ends, and the outward normal
    [1, -1, 1, 1, u.x, u.z],
    [-1, 1, -1, -1, -u.x, -u.z],
    [1, 1, -1, 1, v.x, v.z],
    [-1, -1, 1, -1, -v.x, -v.z],
  ];
  let frontAt = 0;
  let best = -Infinity;
  for (let i = 0; i < sides.length; i++) {
    const s = sides[i] as (typeof sides)[number];
    const d = s[4] * fr.x + s[5] * fr.z;
    if (d > best) {
      best = d;
      frontAt = i;
    }
  }

  // The floor: the highest ground under the footprint (never under the base). A building's height is above its floor.
  const floorY = onPiles ? deck + 0.1 : max(baseY + 0.3, high + 0.1);

  // The floor at the street door: the building stands on the highest ground under it, but a front on a slope is entered from the sidewalk.
  const fs = sides[frontAt] as (typeof sides)[number];
  const [ax, az] = corner(fs[0], fs[1]);
  const [bx, bz] = corner(fs[2], fs[3]);
  const fw = wallRef(ax, az, bx, bz, fs[4], fs[5]);
  let frontGround = -Infinity;
  for (let k = 0; k <= 6; k++) frontGround = max(frontGround, g.heightAt(fw.ax + fw.tx * fw.length * (k / 6) + fw.nx * 1.2, fw.az + fw.tz * fw.length * (k / 6) + fw.nz * 1.2));
  const frontFloorY = onPiles ? floorY : max(baseY + 0.3, min(floorY, frontGround + 0.12));

  const use = g.plan.uses[b.id];
  const uf = use?.frame ?? null;
  const xf: FrontXf | null = uf === null ? null : { ox: g.anchor.x + uf.origin.x, oz: g.anchor.z + uf.origin.z, nx: uf.n.x, nz: uf.n.z, tx: uf.t.x, tz: uf.t.z, width: uf.width, depth: uf.depth };
  return { f, onPiles, baseY, floorY, frontFloorY, frontAt, fr, sides, corner, xf };
}

/** The four walls of a building that stands at `lv`, in the order of its sides. */
export function wallsOf(lv: BuildingLevels): WallRef[] {
  const out: WallRef[] = [];
  for (let i = 0; i < lv.sides.length; i++) {
    const s = lv.sides[i] as BuildingLevels["sides"][number];
    const [ax, az] = lv.corner(s[0], s[1]);
    const [bx, bz] = lv.corner(s[2], s[3]);
    out.push(wallRef(ax, az, bx, bz, s[4], s[5]));
  }
  return out;
}

/** The top of a building's roof and of its walls, over a floor at `floorY`: a pitched roof's ridge stands over its walls' tops by its rise. */
export function roofHeights(b: Building, lv: { readonly f: Frame; readonly floorY: number }): { H: number; rise: number; wallTop: number } {
  const S = min(lv.f.hu, lv.f.hv);
  const ruin = b.state === "ruin";
  const H = lv.floorY + (ruin ? max(2.6, b.height * 0.6) : b.height);
  const rise = !ruin && (b.roof === "gable" || b.roof === "hip") ? min(max(S * 0.55, 1.2), 4, max(0.8, H - 2.5)) : 0;
  return { H, rise, wallTop: H - rise };
}

/** Whether the point (plan x, z) lies in a building other than `self`. */
function inOther(plan: TownPlan, self: number, x: number, z: number): boolean {
  for (const o of plan.buildings) {
    if (o.id === self || o.kind === "pier") continue;
    const dx = x - o.centre.x;
    const dz = z - o.centre.z;
    const r = o.halfAlong + o.halfAcross;
    if (dx > r || dx < -r || dz > r || dz < -r) continue;
    const u = bearingU(o.bearing);
    const v = bearingV(o.bearing);
    if (abs(dx * u.x + dz * u.z) < o.halfAlong && abs(dx * v.x + dz * v.z) < o.halfAcross) return true;
  }
  return false;
}

/** Whether a wall looks out on nothing: it stands within 0.7 m of another building at two or more of its quarter points (`blockedWalls` of `openingsGeometry.ts` is the drawing's). */
export function wallBlocked(g: StepGround, b: Building, w: WallRef): boolean {
  let hit = 0;
  for (const k of [0.25, 0.5, 0.75]) {
    if (inOther(g.plan, b.id, w.ax + w.tx * w.length * k + w.nx * 0.7 - g.anchor.x, w.az + w.tz * w.length * k + w.nz * 0.7 - g.anchor.z)) hit++;
  }
  return hit >= 2;
}
