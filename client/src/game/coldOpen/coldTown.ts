/**
 * The town as the cold open's director reads it (`director.ts`), from the map's street graph (`graphFor(mapDataFor(seed))`) and the plan's
 * buildings (`skyline.ts`):
 *
 * - **The spots** the creature may stand on: the graph's nodes and points every `SPOT_STEP` metres along its edges, on the streets, roads
 *   and the highway, never on an alley (it is ten metres tall and a metre and a third across the shoulders: it fits a junction, not an
 *   alley), a stair or the railroad. A node where three or more such ways meet is a junction.
 * - **The crossings ahead** the player comes to: from where they are on the streets, along the street the way they go, the junctions
 *   (going straight on at each, and round a bend), the first few within `CROSSING_REACH`.
 * - **The ground** is the walk's (`walkGround`), and **what hides** is the 2.5D skyline.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { ALLEY, RAIL, STAIR, mapDataFor } from "../map/mapData.js";
import { graphFor, snapTo, type Graph } from "../map/mapRoute.js";
import type { DirectorTown, Spots } from "./director.js";
import { sightBlocked, townSkyline, type Skyline } from "./skyline.js";

/** How far apart the spots along a way are, metres. */
export const SPOT_STEP = 10;
/** How far along the streets the crossings ahead are looked for, metres, and how many are kept. */
export const CROSSING_REACH = 150;
export const CROSSINGS = 3;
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

/** The junctions along the street from (`x`, `z`) going along (`dx`, `dz`), nearest first: see the header. */
export function crossingsAhead(g: Graph, x: number, z: number, dx: number, dz: number, reach = CROSSING_REACH, count = CROSSINGS): { x: number; z: number }[] {
  const found: { x: number; z: number }[] = [];
  const snap = snapTo(g, "foot", x, z);
  if (snap === null || snap.dist > ON_STREETS) return found;
  const e = g.edges[snap.edge] as Graph["edges"][number];
  const toward = (n: number): number => {
    const ex = (g.nodeX[n] as number) - snap.x;
    const ez = (g.nodeZ[n] as number) - snap.z;
    const l = Math.hypot(ex, ez);
    return l < 1e-6 ? 0 : (ex * dx + ez * dz) / l;
  };
  let node = toward(e.a) >= toward(e.b) ? e.a : e.b;
  // Going across the street, not along it: no crossing ahead.
  if (toward(node) < 0.5) return found;
  let via = snap.edge;
  let fromX = snap.x;
  let fromZ = snap.z;
  let gone = Math.hypot((g.nodeX[node] as number) - fromX, (g.nodeZ[node] as number) - fromZ);
  while (gone <= reach) {
    const nx = g.nodeX[node] as number;
    const nz = g.nodeZ[node] as number;
    const around = g.around[node] as readonly number[];
    let ways = 0;
    for (const ei of around) if ((g.edges[ei] as Graph["edges"][number]).cls !== STAIR) ways++;
    if (ways >= 3 && gone >= 6) {
      found.push({ x: nx, z: nz });
      if (found.length >= count) return found;
    }
    // Straight on: the way out most nearly along the way in.
    const inX = nx - fromX;
    const inZ = nz - fromZ;
    const inL = Math.hypot(inX, inZ) || 1;
    let best = -1;
    let bestCos = 0.3;
    for (const ei of around) {
      if (ei === via) continue;
      const o = g.edges[ei] as Graph["edges"][number];
      const other = o.a === node ? o.b : o.a;
      const ox = (g.nodeX[other] as number) - nx;
      const oz = (g.nodeZ[other] as number) - nz;
      const cos = (ox * inX + oz * inZ) / ((Math.hypot(ox, oz) || 1) * inL);
      if (cos > bestCos) {
        bestCos = cos;
        best = ei;
      }
    }
    if (best < 0) return found;
    const o = g.edges[best] as Graph["edges"][number];
    fromX = nx;
    fromZ = nz;
    via = best;
    node = o.a === node ? o.b : o.a;
    gone += o.len;
  }
  return found;
}

/** The director's town on a graph, a skyline and a ground (for a fixture as for a seed's town). */
export function directorTownOf(g: Graph, sky: Skyline, ground: Pick<GroundField, "heightAt">): DirectorTown {
  const spots = spotsOf(g);
  return {
    spots,
    groundAt: (x, z) => ground.heightAt(x, z),
    blocked: (ex, ey, ez, px, py, pz) => sightBlocked(sky, ex, ey, ez, px, py, pz),
    crossingsAhead: (x, z, dx, dz) => crossingsAhead(g, x, z, dx, dz),
  };
}

const TOWNS = new Map<number, DirectorTown>();

/** A world seed's town for the director, made once: its street graph, its skyline over the walk's ground. */
export function directorTown(seed: number, ground: Pick<GroundField, "heightAt">): DirectorTown {
  let town = TOWNS.get(seed);
  if (town === undefined) {
    town = directorTownOf(graphFor(mapDataFor(seed)), townSkyline(seed, ground), ground);
    TOWNS.set(seed, town);
  }
  return town;
}
