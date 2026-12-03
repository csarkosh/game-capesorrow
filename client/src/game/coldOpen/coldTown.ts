/**
 * The town as the cold open's director reads it (`director.ts`), from the map's street graph (`graphFor(mapDataFor(seed))`) and the plan's
 * buildings (`skyline.ts`):
 *
 * - **The spots** the creature may stand on: the graph's nodes and points every `SPOT_STEP` metres along its edges, on the streets, roads
 *   and the highway, never on an alley (it is ten metres tall and a metre and a third across the shoulders: it fits a junction, not an
 *   alley), a stair or the railroad. A node where three or more such ways meet is a junction. A seed's town keeps none on any of the
 *   town's steps (`spotsOff`: where a person's ground, `footGround`, is not the walk's, `walkGround`): the foot of a public stair, or a
 *   door's steps, may reach a spot on a street or a lane.
 * - **The crossings ahead** the player comes to: from where they are on the streets, along the street the way they go, the junctions
 *   (going straight on at each, and round a bend), the first few within `CROSSING_REACH`.
 * - **The lookouts ahead**, the places the player will see from as they go: points every `LOOKOUT_STEP` metres along that same street, as
 *   far as the director asks (how far the player walks in a few seconds, at most `CROSSING_REACH`), each with the street's way there, and
 *   the crossings ahead within that, each with the way out of it straight on.
 * - **The ground** is the walk's (`walkGround`), and **what hides** is the 2.5D skyline.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { walkGround } from "../../sim/car/start.js";
import { footGround } from "../../sim/footGround.js";
import { ALLEY, RAIL, STAIR, mapDataFor } from "../map/mapData.js";
import { graphFor, snapTo, type Graph } from "../map/mapRoute.js";
import type { DirectorTown, Lookout, Spots } from "./director.js";
import { groundOpen, sightBlocked, sightClear, townSkyline, type Skyline } from "./skyline.js";

/** How far apart the spots along a way are, metres. */
export const SPOT_STEP = 10;
/** How far along the streets the crossings ahead are looked for, metres, and how many are kept. */
export const CROSSING_REACH = 150;
export const CROSSINGS = 3;
/** How far apart the lookouts along the way ahead are, metres. */
export const LOOKOUT_STEP = 10;
/** A player further than this from every street is on none of them: no crossing ahead, metres. */
const ON_STREETS = 40;

/** Whether the creature may stand on a way of this class. */
function standable(cls: number): boolean {
  return cls !== ALLEY && cls !== STAIR && cls !== RAIL;
}

/** The spots of a street graph: see the header. */
export function spotsOf(g: Graph): Spots {
  const xs: number[] = [];
  const zs: number[] = [];
  const junction: number[] = [];
  for (let n = 0; n < g.nodeX.length; n++) {
    let ways = 0;
    for (const ei of g.around[n] as readonly number[]) if (standable((g.edges[ei] as Graph["edges"][number]).cls)) ways++;
    if (ways === 0) continue;
    xs.push(g.nodeX[n] as number);
    zs.push(g.nodeZ[n] as number);
    junction.push(ways >= 3 ? 1 : 0);
  }
  for (const e of g.edges) {
    if (!standable(e.cls)) continue;
    const ax = g.nodeX[e.a] as number;
    const az = g.nodeZ[e.a] as number;
    const bx = g.nodeX[e.b] as number;
    const bz = g.nodeZ[e.b] as number;
    // Between the ends, clear of them by half a step.
    for (let s = SPOT_STEP; s <= e.len - SPOT_STEP / 2; s += SPOT_STEP) {
      const t = s / e.len;
      xs.push(ax + (bx - ax) * t);
      zs.push(az + (bz - az) * t);
      junction.push(0);
    }
  }
  return { x: Float64Array.from(xs), z: Float64Array.from(zs), junction: Uint8Array.from(junction), count: xs.length };
}

/** The spots for which `off` says no left out, in their order. */
export function spotsOff(spots: Spots, off: (x: number, z: number) => boolean): Spots {
  const keep: number[] = [];
  for (let i = 0; i < spots.count; i++) if (!off(spots.x[i] as number, spots.z[i] as number)) keep.push(i);
  return {
    x: Float64Array.from(keep, (i) => spots.x[i] as number),
    z: Float64Array.from(keep, (i) => spots.z[i] as number),
    junction: Uint8Array.from(keep, (i) => spots.junction[i] as number),
    count: keep.length,
  };
}

/** The junctions along the street from (`x`, `z`) going along (`dx`, `dz`), nearest first: see the header. */
export function crossingsAhead(g: Graph, x: number, z: number, dx: number, dz: number, reach = CROSSING_REACH, count = CROSSINGS): { x: number; z: number }[] {
  return lookoutsAhead(g, x, z, dx, dz, reach, count)
    .filter((l) => l.crossing)
    .map((l) => ({ x: l.x, z: l.z }));
}

/**
 * The places ahead the player will see from (see the header), in order along the way: points every `LOOKOUT_STEP` metres along the street
 * from (`x`, `z`) going along (`dx`, `dz`) to `reach`, going straight on at each junction and round a bend, each with the street's way
 * there; and the crossings within `reach` (the first `count`), each with the way out of it straight on (the way in where none goes on).
 * Off the streets, or going across one, the points are straight along (`dx`, `dz`) and there is no crossing.
 */
export function lookoutsAhead(g: Graph, x: number, z: number, dx: number, dz: number, reach = CROSSING_REACH, count = CROSSINGS): Lookout[] {
  const out: Lookout[] = [];
  const dl = Math.hypot(dx, dz) || 1;
  const ux = dx / dl;
  const uz = dz / dl;
  const straight = (): Lookout[] => {
    for (let s = LOOKOUT_STEP; s <= reach; s += LOOKOUT_STEP) out.push({ x: x + ux * s, z: z + uz * s, dx: ux, dz: uz, along: s, crossing: false });
    return out;
  };
  const snap = snapTo(g, "foot", x, z);
  if (snap === null || snap.dist > ON_STREETS) return straight();
  const e = g.edges[snap.edge] as Graph["edges"][number];
  const toward = (n: number): number => {
    const ex = (g.nodeX[n] as number) - snap.x;
    const ez = (g.nodeZ[n] as number) - snap.z;
    const l = Math.hypot(ex, ez);
    return l < 1e-6 ? 0 : (ex * ux + ez * uz) / l;
  };
  let node = toward(e.a) >= toward(e.b) ? e.a : e.b;
  // Going across the street, not along it.
  if (toward(node) < 0.5) return straight();
  let via = snap.edge;
  let fromX = snap.x;
  let fromZ = snap.z;
  /** How far along the way the leg being walked begins, and the next point's distance along. */
  let start = 0;
  let next = LOOKOUT_STEP;
  let crossings = 0;
  for (;;) {
    const nx = g.nodeX[node] as number;
    const nz = g.nodeZ[node] as number;
    const inX = nx - fromX;
    const inZ = nz - fromZ;
    const inL = Math.hypot(inX, inZ);
    const lx = inL > 1e-6 ? inX / inL : ux;
    const lz = inL > 1e-6 ? inZ / inL : uz;
    const end = start + inL;
    for (; next <= reach && next <= end + 1e-9; next += LOOKOUT_STEP) {
      out.push({ x: fromX + lx * (next - start), z: fromZ + lz * (next - start), dx: lx, dz: lz, along: next, crossing: false });
    }
    const crossingsDone = crossings >= count || end > reach;
    // Straight on: the way out most nearly along the way in.
    const around = g.around[node] as readonly number[];
    let best = -1;
    let bestCos = 0.3;
    for (const ei of around) {
      if (ei === via) continue;
      const o = g.edges[ei] as Graph["edges"][number];
      const other = o.a === node ? o.b : o.a;
      const ox = (g.nodeX[other] as number) - nx;
      const oz = (g.nodeZ[other] as number) - nz;
      const cos = (ox * lx + oz * lz) / (Math.hypot(ox, oz) || 1);
      if (cos > bestCos) {
        bestCos = cos;
        best = ei;
      }
    }
    if (!crossingsDone) {
      let ways = 0;
      for (const ei of around) if ((g.edges[ei] as Graph["edges"][number]).cls !== STAIR) ways++;
      if (ways >= 3 && end >= 6) {
        let ox = lx;
        let oz = lz;
        if (best >= 0) {
          const o = g.edges[best] as Graph["edges"][number];
          const other = o.a === node ? o.b : o.a;
          const ol = Math.hypot((g.nodeX[other] as number) - nx, (g.nodeZ[other] as number) - nz) || 1;
          ox = ((g.nodeX[other] as number) - nx) / ol;
          oz = ((g.nodeZ[other] as number) - nz) / ol;
        }
        out.push({ x: nx, z: nz, dx: ox, dz: oz, along: end, crossing: true });
        crossings++;
      }
    }
    if (best < 0 || ((crossings >= count || end > reach) && next > reach)) break;
    const o = g.edges[best] as Graph["edges"][number];
    fromX = nx;
    fromZ = nz;
    via = best;
    node = o.a === node ? o.b : o.a;
    start = end;
  }
  // In order along the way; a crossing before the point at its place.
  return out.sort((a, b) => a.along - b.along || (a.crossing === b.crossing ? 0 : a.crossing ? -1 : 1));
}

/** The director's town on a graph, a skyline and a ground (for a fixture as for a seed's town). */
export function directorTownOf(g: Graph, sky: Skyline, ground: Pick<GroundField, "heightAt">, off?: (x: number, z: number) => boolean): DirectorTown {
  const spots = off === undefined ? spotsOf(g) : spotsOff(spotsOf(g), off);
  return {
    spots,
    groundAt: (x, z) => ground.heightAt(x, z),
    blocked: (ex, ey, ez, px, py, pz) => sightBlocked(sky, ex, ey, ez, px, py, pz),
    clearTo: (ex, ey, ez, px, py, pz) => sightClear(sky, ex, ey, ez, px, py, pz),
    lookoutsAhead: (x, z, dx, dz, reach) => lookoutsAhead(g, x, z, dx, dz, reach),
    open: (x, z, r) => groundOpen(sky, x, z, r),
  };
}

const TOWNS = new Map<number, DirectorTown>();

/**
 * A world seed's town for the director, made once: its street graph, its skyline over `ground` (the walk's, as every caller hands it), and
 * no spot on the steps: where `footGround` stands over the seed's own `walkGround`, whatever ground is handed in.
 */
export function directorTown(seed: number, ground: Pick<GroundField, "heightAt">): DirectorTown {
  let town = TOWNS.get(seed);
  if (town === undefined) {
    const walk = walkGround(seed);
    const foot = footGround(seed);
    town = directorTownOf(graphFor(mapDataFor(seed)), townSkyline(seed, ground), ground, (x, z) => foot.heightAt(x, z) !== walk.heightAt(x, z));
    TOWNS.set(seed, town);
  }
  return town;
}
