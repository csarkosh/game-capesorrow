/**
 * A foot path's route over the real ground: the curve of `sim/forest/path.ts` for one link, walked over what the page can see. Each station steps round a trunk or a boulder that stands on it (to the clear distance, then the
 * run is smoothed twice and steps round again, so no kink is sharper than a walker would make), then takes the ground's height; the run is cut where the land says no (water, a valley's inland road, the town's reach, the
 * highway, a wall too steep to climb, a turn too sharp, a gap too wide) and the pieces that are left are kept if they are `PIECE_MIN` metres long or more. Made once for a link (it allocates; never per frame) and memoised by the stream.
 */
import { inlandRoadAt, inlandRoadValley, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { CLUTTER_BOULDER, clutterInCell, CLUTTER_BOULDER_CELL } from "@csarkosh/engine/sim/clutter";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { PATH_R, linkStationInto, linkStations } from "../../sim/forest/path.js";
import { FOREST_MAX_X } from "../../sim/forest/record.js";
import { beyondTown } from "../../sim/town/clearing.js";

export type PathPiece = { readonly xs: Float64Array; readonly zs: Float64Array; readonly hs: Float64Array };
export type PathRoute = { readonly pieces: readonly PathPiece[] };

/** A path keeps this far from a trunk and from a boulder's centre. */
export const TRUNK_CLEAR = 1.3;
export const BOULDER_CLEAR = 2.2;
/** The steepest a path climbs between stations (rise over run). */
export const CLIMB_MAX = 0.75;
/** Ground under this over the sea is water. */
export const WATER_MIN = 1.0;
/** A path keeps this far (in z) from a valley's inland road, and this far (in x) from the highway's centre line. */
export const ROAD_CLEAR = 70;
export const HIGHWAY_CLEAR = 250;
/** A piece shorter than this is not drawn. */
export const PIECE_MIN = 12;
/** What a run may be cut by besides the plan's rules: a gap between stations outside this, and a turn whose cosine is under `TURN_COS`. */
export const GAP_MIN = 1;
export const GAP_MAX = 3.5;
export const TURN_COS = 0.5;

/** A hair over a clearance, so that a station stepped to the clearance is not under it by rounding. */
const SKIN = 1.0005;

type Tree = { x: number; z: number };

/** Finds trunks and boulders by cell, each cell asked once for a route. */
class Obstacles {
  private readonly trees = new Map<number, Tree | null>();
  private readonly boulders = new Map<number, Tree | null>();
  constructor(private readonly seed: number) {}

  private tree(cx: number, cz: number): Tree | null {
    const key = cx * 1048576 + (cz + 524288);
    let t = this.trees.get(key);
    if (t === undefined) {
      const inst = treeInCell(this.seed, cx, cz);
      t = inst === null ? null : { x: inst.x, z: inst.z };
      this.trees.set(key, t);
    }
    return t;
  }

  private boulder(cx: number, cz: number): Tree | null {
    const key = cx * 1048576 + (cz + 524288);
    let t = this.boulders.get(key);
    if (t === undefined) {
      const inst = clutterInCell(this.seed, CLUTTER_BOULDER, cx, cz);
      t = inst === null ? null : { x: inst.x, z: inst.z };
      this.boulders.set(key, t);
    }
    return t;
  }

  /** Moves (p[0], p[1]) straight away from whatever it stands too near, until nothing is; returns whether it stands clear in the end. */
  stepRound(p: Float64Array): boolean {
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let kind = 0; kind < 2; kind++) {
        const clear = kind === 0 ? TRUNK_CLEAR : BOULDER_CLEAR;
        const cell = kind === 0 ? TREE_CELL : CLUTTER_BOULDER_CELL;
        const x0 = Math.floor(((p[0] as number) - clear) / cell);
        const x1 = Math.floor(((p[0] as number) + clear) / cell);
        const z0 = Math.floor(((p[1] as number) - clear) / cell);
        const z1 = Math.floor(((p[1] as number) + clear) / cell);
        for (let cx = x0; cx <= x1; cx++) {
          for (let cz = z0; cz <= z1; cz++) {
            const t = kind === 0 ? this.tree(cx, cz) : this.boulder(cx, cz);
            if (t === null) continue;
            const dx = (p[0] as number) - t.x;
            const dz = (p[1] as number) - t.z;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d >= clear) continue;
            if (d < 1e-6) {
              p[0] = t.x + clear * SKIN;
            } else {
              p[0] = t.x + (dx / d) * clear * SKIN;
              p[1] = t.z + (dz / d) * clear * SKIN;
            }
            moved = true;
          }
        }
      }
      if (!moved) return true;
    }
    return false;
  }
}

/** Whether (x, z) at height h is clear of the land's keep-outs. */
function landClear(seed: number, x: number, z: number, h: number): boolean {
  if (x > FOREST_MAX_X) return false;
  if (h < WATER_MIN) return false;
  if (!beyondTown(seed, x, z)) return false;
  if (Math.abs(x - roadCenterX(seed, z)) < HIGHWAY_CLEAR) return false;
  const k0 = inlandRoadValley(seed, z);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const road = inlandRoadAt(seed, k, x);
    if (road !== null && Math.abs(road.centreZ - z) < ROAD_CLEAR) return false;
  }
  return true;
}

/** The link's route over the real ground, made once (allocates; never per frame). */
export function routeLink(seed: number, i: number, j: number, kind: number): PathRoute {
  const n = linkStations(seed, i, j, kind);
  if (n < 2) return { pieces: [] };
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  const live = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    linkStationInto(seed, i, j, kind, k);
    xs[k] = PATH_R[0] as number;
    zs[k] = PATH_R[1] as number;
    // No valley function (nor tree) is asked past the forest's last column.
    live[k] = (PATH_R[0] as number) > FOREST_MAX_X ? 0 : 1;
  }
  const obs = new Obstacles(seed);
  const p = new Float64Array(2);
  const stepAll = (): void => {
    for (let k = 0; k < n; k++) {
      if (live[k] === 0) continue;
      p[0] = xs[k] as number;
      p[1] = zs[k] as number;
      if (!obs.stepRound(p)) live[k] = 0;
      xs[k] = p[0] as number;
      zs[k] = p[1] as number;
    }
  };
  stepAll();
  const sx = new Float64Array(n);
  const sz = new Float64Array(n);
  for (let pass = 0; pass < 2; pass++) {
    sx.set(xs);
    sz.set(zs);
    for (let k = 1; k < n - 1; k++) {
      if (live[k] === 0 || live[k - 1] === 0 || live[k + 1] === 0) continue;
      xs[k] = ((sx[k - 1] as number) + 2 * (sx[k] as number) + (sx[k + 1] as number)) / 4;
      zs[k] = ((sz[k - 1] as number) + 2 * (sz[k] as number) + (sz[k + 1] as number)) / 4;
    }
    stepAll();
  }
  const hs = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    if (live[k] === 0) continue;
    hs[k] = elevationSampleAt(seed, xs[k] as number, zs[k] as number).h;
    if (!landClear(seed, xs[k] as number, zs[k] as number, hs[k] as number)) live[k] = 0;
  }
  // Turns too sharp take the station that makes them; each cut can only open a gap, so the pass is repeated until none is left (it is short).
  for (let again = 0; again < 8; again++) {
    let cut = false;
    for (let k = 1; k < n - 1; k++) {
      if (live[k] === 0 || live[k - 1] === 0 || live[k + 1] === 0) continue;
      const ax = (xs[k] as number) - (xs[k - 1] as number);
      const az = (zs[k] as number) - (zs[k - 1] as number);
      const bx = (xs[k + 1] as number) - (xs[k] as number);
      const bz = (zs[k + 1] as number) - (zs[k] as number);
      const la = Math.sqrt(ax * ax + az * az);
      const lb = Math.sqrt(bx * bx + bz * bz);
      if (la < 1e-9 || lb < 1e-9 || (ax * bx + az * bz) / (la * lb) < TURN_COS) {
        live[k] = 0;
        cut = true;
      }
    }
    if (!cut) break;
  }
  const pieces: PathPiece[] = [];
  let start = -1;
  const close = (end: number): void => {
    if (start < 0) return;
    const m = end - start + 1;
    let length = 0;
    for (let k = start + 1; k <= end; k++) length += Math.sqrt(((xs[k] as number) - (xs[k - 1] as number)) ** 2 + ((zs[k] as number) - (zs[k - 1] as number)) ** 2);
    if (m >= 2 && length >= PIECE_MIN) pieces.push({ xs: xs.slice(start, end + 1), zs: zs.slice(start, end + 1), hs: hs.slice(start, end + 1) });
    start = -1;
  };
  for (let k = 0; k < n; k++) {
    if (live[k] === 0) {
      close(k - 1);
      continue;
    }
    if (start < 0) {
      start = k;
      continue;
    }
    const dx = (xs[k] as number) - (xs[k - 1] as number);
    const dz = (zs[k] as number) - (zs[k - 1] as number);
    const run = Math.sqrt(dx * dx + dz * dz);
    const climb = Math.abs((hs[k] as number) - (hs[k - 1] as number)) / Math.max(run, 1e-9);
    if (run < GAP_MIN || run > GAP_MAX || climb > CLIMB_MAX) {
      close(k - 1);
      start = k;
    }
  }
  close(n - 1);
  return { pieces };
}
