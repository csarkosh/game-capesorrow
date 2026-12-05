/**
 * The road inland outside the town's own drawing, as cells along it (`inlandRoadParts.ts` streams them as the highway's are): a cell is `INLAND_CELL` m of the road along x, the plain function of the world's
 * seed, its index and a level of detail, so any machine builds the same one in any order, whenever the camera comes near. The paving is `highwayLook.ts`'s, the road the coast highway is: stretches with
 * their own frames and tones, the cross-section with its ragged edge and gravel shoulders, the wear, the white edge lines and the dashed yellow centre line.
 *
 * - **The road is the engine's** (`inlandRoadAt`: its centre z and grade at every x, endless inland), so a cell is built at any x with no plan to read beyond the town's own segments: the stretches of
 *   the plan's road where nothing fronts it and no street meets it (`sim/town/inlandRoad.ts`), and everything past the plan's last segment. The look is written for a road that runs along z; this one
 *   runs along x, so the look is laid in the frame turned over (its x is the world's z and its z the world's x) and every polygon it lays is turned back into the world's, its corners in the order that keeps its winding.
 * - **No road twice.** What the town draws (the segments that have a sidewalk or a junction) is the town's: each polygon is cut to the streamed stretches, between the end lines of the kept segments on either side.
 * - **Full width in town.** Where the road is the town's neighbour the asphalt is the bed's whole width (11 m, as the town's segments are), narrowing to the engine's 7 m over `TAPER` m past the plan's last segment.
 * - **Every valley's road.** The world above is valley 0's (the town's, from the plan). Valley `k`'s (`inlandWorldOf`) is the engine's alone: one stretch from `BRIDGE_HALF` m past where the road leaves the highway (the bridge's end on its
 *   bank, `roadStartOf`; the bridge's open side draws the road across the deck) to `INLAND_FAR`, the rural 7 m asphalt and no town's marks, made for the valleys the camera is near and nowhere else.
 * - **Levels.** 0 (near): rows every 2 m and all the wear. 1 (far): rows every 8 m and the large patches alone.
 */
import { inlandRoadAt, inlandRoadFrameAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { BRIDGE_HALF } from "../../sim/town/bridgeDeck.js";
import { JOIN_LEN, joinOf, joinTopAt } from "../../sim/town/roadJoin.js";
import { INLAND_FAR, roadStartOf } from "../../sim/town/valleyRoad.js";
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { streamedRouteOf } from "../../sim/town/inlandRoad.js";
import type { Street } from "../../sim/town/types.js";
import { SLOT, envParts, inlandKey, layDashes, layFeatures, layRows, type HighwayEnv } from "./highwayLook.js";
import type { Over } from "./groundSurfaces.js";
import { MeshBuilder, type MeshArrays } from "./meshBuilder.js";
import { Surface, clipLine, type P2 } from "./surface.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";
import type { UvFrame } from "./townSurface.js";

/** The length of a cell along x, metres: a multiple of `SLOT`. */
export const INLAND_CELL = 128;
export type InlandLod = 0 | 1;
/** The rows' length at each level of detail, metres. */
export const INLAND_ROW_STEP: Readonly<Record<InlandLod, number>> = { 0: 2, 1: 8 };

/** A line across the road, in the world's x and z: a point on it and the road's unit direction there (+x inland). */
export type CrossLine = { readonly x: number; readonly z: number; readonly tx: number; readonly tz: number };

/** A stretch of the road the cells draw, in the world's x: from `x0` (an end line, or null where it begins at the world's first road) to `x1` (an end line, or null where it runs on without end). */
export type Stretch = { readonly x0: number; readonly x1: number; readonly start: CrossLine | null; readonly end: CrossLine | null };

/** What a cell is built from, for a world seed. */
export type InlandWorld = {
  readonly seed: number;
  /** Which valley's road this is: 0 is the town's. */
  readonly valley: number;
  /** The world x past which no cell is made: the engine's valley ground is not asked beyond it. Infinity for valley 0, as it always was. */
  readonly limit: number;
  readonly key: number;
  readonly ground: TownGround;
  /** The stretches the cells draw, in order of x. */
  readonly stretches: readonly Stretch[];
  /** Where the asphalt is the bed's whole width: from the first stretch's start to the town's last segment's end (the plan's), in x; null where the plan holds no road. */
  readonly full: readonly [number, number] | null;
};

const WORLDS = new Map<number, InlandWorld>();

/** The unit direction of a plan segment, and the line across the road at its start (`atEnd` false) or end. */
function lineOf(g: TownGround, st: Street, atEnd: boolean): CrossLine {
  const dx = st.b.x - st.a.x;
  const dz = st.b.z - st.a.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const p = atEnd ? st.b : st.a;
  return { x: g.anchor.x + p.x, z: g.anchor.z + p.z, tx: dx / len, tz: dz / len };
}

/** The road inland's world for a seed, made once. */
export function inlandWorld(seed: number): InlandWorld {
  let w = WORLDS.get(seed);
  if (w === undefined) {
    const ground = townGround(seed);
    const plan = ground.plan;
    const streamed = streamedRouteOf(plan);
    const route = plan.streets.filter((s) => s.kind === "route").sort((p, q) => p.a.x - q.a.x);
    const stretches: Stretch[] = [];
    let i = 0;
    while (i < route.length) {
      if (streamed[(route[i] as Street).id] !== true) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < route.length && streamed[(route[j + 1] as Street).id] === true) j++;
      const first = route[i] as Street;
      const last = route[j] as Street;
      // Between the end lines of the kept segments on either side (their own directions, so the town's paving and the cells' meet on one line); the last stretch runs on past the plan's road.
      const start = i > 0 ? lineOf(ground, route[i - 1] as Street, true) : lineOf(ground, first, false);
      const end = j + 1 < route.length ? lineOf(ground, route[j + 1] as Street, false) : null;
      stretches.push({ x0: ground.anchor.x + first.a.x, x1: end === null ? Infinity : ground.anchor.x + last.b.x, start, end });
      i = j + 1;
    }
    if (route.length > 0 && streamed[(route[route.length - 1] as Street).id] !== true) {
      // The town's last segment is kept: the road runs on from its end.
      const last = route[route.length - 1] as Street;
      stretches.push({ x0: ground.anchor.x + last.b.x, x1: Infinity, start: lineOf(ground, last, true), end: null });
    }
    const full: readonly [number, number] | null = route.length === 0 ? null : [ground.anchor.x + (route[0] as Street).a.x, ground.anchor.x + (route[route.length - 1] as Street).b.x];
    w = { seed, valley: 0, limit: Infinity, key: inlandKey(seed), ground, stretches, full };
    WORLDS.set(seed, w);
  }
  return w;
}

const VALLEY_WORLDS = new Map<number, InlandWorld | null>();

/**
 * The road inland of valley `valley`'s world, made once from the engine alone (valley 0's is `inlandWorld`'s, from the plan): null where the valley has no road. Its one stretch begins `BRIDGE_HALF` m along x
 * from where the road leaves the highway, where the bridge's open side stops drawing the road, and runs to `INLAND_FAR`.
 */
export function inlandWorldOf(seed: number, valley: number): InlandWorld | null {
  if (valley === 0) return inlandWorld(seed);
  const key = seed * 65536 + valley;
  let w = VALLEY_WORLDS.get(key);
  if (w === undefined) {
    w = null;
    const start = roadStartOf(seed, valley);
    if (start !== null) {
      const x0 = start.x + BRIDGE_HALF;
      const r = inlandRoadAt(seed, valley, x0);
      if (r !== null) {
        const len = Math.sqrt(1 + r.centreDz * r.centreDz);
        const line: CrossLine = { x: x0, z: r.centreZ, tx: 1 / len, tz: r.centreDz / len };
        w = { seed, valley, limit: INLAND_FAR, key: inlandKey(seed) ^ Math.imul(valley, 0x9e3779b1), ground: townGround(seed), stretches: [{ x0, x1: Infinity, start: line, end: null }], full: null };
      }
    }
    VALLEY_WORLDS.set(key, w);
  }
  return w;
}

/** Whether a cell lies wholly off every stretch (it has nothing to draw). */
export function cellOffRoad(w: InlandWorld, k: number): boolean {
  const x0 = k * INLAND_CELL;
  const x1 = x0 + INLAND_CELL;
  if (x0 >= w.limit) return true;
  for (const s of w.stretches) if (x1 > s.x0 - 40 && x0 < s.x1 + 40) return false;
  return true;
}

/** The cell that world x falls in. */
export const inlandCellOf = (x: number): number => Math.floor(x / INLAND_CELL);

/** The road's centre z at world x (the engine's); before the road's start, at its start. */
export function inlandCentreZ(seed: number, x: number, valley = 0): number {
  const r = inlandRoadAt(seed, valley, x);
  if (r !== null) return r.centreZ;
  const first = inlandRoadAt(seed, valley, x + 1);
  return first !== null ? first.centreZ : 0;
}

/** The look's frame turned back into the world's: a polygon's corners, swapped and reversed (a swap turns the winding over, a reversal turns it back). */
const unturn = (poly: readonly P2[]): P2[] => poly.map((p): P2 => [p[1], p[0]]).reverse();

function unturnFrame(f: UvFrame): UvFrame {
  return { origin: [f.origin[2], f.origin[1], f.origin[0]], u: [f.u[2], f.u[1], f.u[0]], v: [f.v[2], f.v[1], f.v[0]] };
}

/** An `Over` of the look, in the look's frame, given in the world's: its frame and the points its dirt and wear are asked at turned back. */
function unturnOver(o: Over): Over {
  const turn = (p: readonly [number, number, number]): readonly [number, number, number] => [p[2], p[1], p[0]];
  const { frame, dirt, wear } = o;
  return {
    ...o,
    ...(frame === undefined ? {} : { frame: unturnFrame(frame) }),
    ...(typeof dirt === "function" ? { dirt: (p: readonly [number, number, number]) => dirt(turn(p)) } : {}),
    ...(typeof wear === "function" ? { wear: (p: readonly [number, number, number]) => wear(turn(p)) } : {}),
  };
}

/** A cell's geometry at a level of detail, in slices for the scheduler (run at once, it is the same arrays); null where it has nothing to draw. */
export function* inlandCellSlices(w: InlandWorld, k: number, lod: InlandLod): Slices<MeshArrays | null> {
  if (cellOffRoad(w, k)) return null;
  const x0 = k * INLAND_CELL;
  const x1 = x0 + INLAND_CELL;
  const seed = w.seed;
  const builder = new MeshBuilder();
  const centres = new Map<number, number>();
  const centre = (lx: number): number => {
    let z = centres.get(lx);
    if (z === undefined) {
      z = inlandCentreZ(seed, lx, w.valley);
      centres.set(lx, z);
    }
    return z;
  };
  // Where a valley's road leaves the highway its bed is a deck over the bank (`sim/town/roadJoin.ts`): the paving is laid on the deck's top, as the ground a car stands on has it.
  const join = w.valley === 0 ? undefined : joinOf(seed, w.valley);
  const base = w.ground;
  const g: TownGround = join === undefined ? { ...base } : { ...base, heightAt: (x, z) => Math.max(base.heightAt(x, z), joinTopAt(join, x, z)) };
  const surf = new Surface(g, () => builder);

  /** The convex pieces of a world polygon that lie in a streamed stretch: after its start line and before its end line. */
  const region = (poly: readonly P2[]): P2[][] => {
    const out: P2[][] = [];
    let lo = Infinity;
    let hi = -Infinity;
    for (const q of poly) {
      if (q[0] < lo) lo = q[0];
      if (q[0] > hi) hi = q[0];
    }
    for (const s of w.stretches) {
      if (hi <= s.x0 - 40 || lo >= s.x1 + 40) continue;
      let piece: P2[] = poly.slice();
      if (s.start !== null) {
        piece = clipLine(piece, [s.start.x, s.start.z], [s.start.x + s.start.tz, s.start.z - s.start.tx], true);
        if (piece.length < 3) continue;
      }
      if (s.end !== null) {
        piece = clipLine(piece, [s.end.x, s.end.z], [s.end.x + s.end.tz, s.end.z - s.end.tx], false);
        if (piece.length < 3) continue;
      }
      out.push(piece);
    }
    return out;
  };
  const inStretch = (p: P2): boolean => {
    for (const s of w.stretches) {
      if (s.start !== null && (p[0] - s.start.x) * s.start.tx + (p[1] - s.start.z) * s.start.tz < 0) continue;
      if (s.end !== null && (p[0] - s.end.x) * s.end.tx + (p[1] - s.end.z) * s.end.tz > 0) continue;
      return true;
    }
    return false;
  };
  const world = envParts(surf, region, (pts) => pts.every(inStretch));
  // The look is laid in the turned frame: its x is the world's z and its z the world's x.
  const env: HighwayEnv = {
    seed,
    key: w.key,
    near: false,
    height: (lx, lz) => g.heightAt(lz, lx),
    full: w.full,
    manholes: w.full !== null,
    marks: true,
    centre,
    stretches: new Map(),
    memo: { last: null, frames: new Map() },
    pave: (poly, lift, colour, over) => {
      const w = unturn(poly);
      // A patch, cut or stain (a feature: it has a rank; the shoulder's gravel and the rows' narrow lines run on whole) that a stretch's end line would cut is not laid: cut, it would end on the town's line as a hard edge across the road (a lane's patch 20 m long that stops dead where the town's pavement begins).
      if (over.rank !== undefined && over.group !== "shoulder") {
        let lo = Infinity;
        let hi = -Infinity;
        for (const q of w) {
          if (q[0] < lo) lo = q[0];
          if (q[0] > hi) hi = q[0];
        }
        if (hi - lo > 4 && !w.every(inStretch)) return;
      }
      world.pave(w, lift, colour, unturnOver(over));
    },
    soft: (pts, lift, colours, over, rank) => world.soft(unturn(pts), lift, [...colours].reverse(), unturnOver(over), rank),
  };
  layRows(env, x0, x1, INLAND_ROW_STEP[lod]);
  layDashes(env, x0, x1);
  if (sliceDue()) yield;
  for (let S = x0 / SLOT; S < x1 / SLOT; S++) {
    layFeatures(env, S, lod);
    if (sliceDue()) yield;
  }
  if (join !== undefined) layRetaining(builder, base, join, x0, x1);
  return builder.vertices > 0 ? builder.take() : null;
}

/** The concrete of the retaining wall's face, as a bridge's abutment has it. */
const RETAINING: readonly [number, number, number] = [0.5, 0.49, 0.46];
/** How far along x the wall's panels are, metres. */
const RETAINING_STEP = 2;

/**
 * The deck's sides over the bank (`sim/town/roadJoin.ts`): a vertical concrete face on each edge of the bed, from the deck's top down to the engine's ground beside it, for the part of the join in the cell [x0, x1). Nothing where the ground is already
 * at the deck's height (the join's far end).
 */
function layRetaining(builder: MeshBuilder, ground: TownGround, join: ReturnType<typeof joinOf> & object, x0: number, x1: number): void {
  const from = Math.max(x0, join.x0);
  const to = Math.min(x1, join.x0 + JOIN_LEN);
  for (let x = from; x < to - 1e-6; x += RETAINING_STEP) {
    const xb = Math.min(x + RETAINING_STEP, to);
    for (const sg of [-1, 1]) {
      const edge = (px: number): { z: number; top: number; low: number } => {
        const d = px - join.x0;
        const i = Math.min(JOIN_LEN, Math.floor(d));
        const t = d - i;
        const c0 = join.cz[i] as number;
        const c1 = join.cz[i + 1] as number;
        const z = c0 + (c1 - c0) * t + sg * ROAD_BED_HALF * Math.sqrt(1 + (c1 - c0) * (c1 - c0));
        // The bank's ground a little outside the edge (the deck stands over the ground inside it).
        const top = joinTopAt(join, px, z - sg * 0.05);
        return { z, top, low: ground.heightAt(px, z + sg * 0.3) };
      };
      const a = edge(x);
      const b = edge(xb);
      const bottom = Math.min(a.low, b.low) - 0.2;
      const top = Math.min(a.top, b.top);
      if (!(top - bottom > 0.05) || Math.max(a.top - a.low, b.top - b.low) < 0.03) continue;
      builder.wall(x, a.z, xb, b.z, bottom, top, [0, 0, sg], RETAINING);
    }
  }
}

/** A cell's arrays, built at once. */
export function inlandCell(w: InlandWorld, k: number, lod: InlandLod): MeshArrays | null {
  const it = inlandCellSlices(w, k, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** Whether a world point stands on the road inland's bed (its perpendicular offset within `ROAD_BED_HALF`), for the page's measuring tools. */
export function onInlandBed(seed: number, x: number, z: number): boolean {
  const f = inlandRoadFrameAt(seed, x, z);
  return f !== null && Math.abs(f.u) <= ROAD_BED_HALF;
}
