/**
 * Where the road inland of a valley (not the town's) leaves the highway, as ground: within `JOIN_LEN` m along x of the road's start the engine's ground beside the highway's bridge end falls away from the road's own grade line, up to a couple of metres
 * (the bank under the approach: at seed 20261121 the ground under the road's centre is 0.1 to 2.4 m under the grade between 8 and 28 m from the start, and a car on it would pitch and the drawn paving would follow it), so the road's bed is a deck there: its top is the engine's
 * grade line, the bed's width (`ROAD_BED_HALF` each side of the centre) wherever that stands higher than the ground, as the bridge's own deck is (`bridgeDeck.ts` asks it with the span's, `withBridges`). The bank beside the deck is the engine's ground and the deck's side stands over it
 * (the drawing lays a retaining wall there: `game/town/inlandRoadCells.ts`). Past the join the ground is the road's grade to a few centimetres, and the deck ends with no step.
 *
 * The centre line and the grade are tabled at every metre when the join is made (once for a valley, with its bridge) and read by linear interpolation, so a ground sample makes no object and calls no engine function.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `max`, `sqrt` only.
 */
import { inlandRoadAt, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { roadStartOf } from "./valleyRoad.js";

/** How far along x from the road's start the deck runs, metres: the engine's ground is on the grade line again well within it. */
export const JOIN_LEN = 36;
/** Beside the highway's bed (its deck's width, `BRIDGE_HALF`) the road takes the highway's own fall along z, which fades out over this many metres along x: the deck and the road's first metres meet on one surface, as they must where a highway's grade slopes. */
export const JOIN_BLEND = 10;
const DECK_EDGE = 7;

const abs = Math.abs;
const floor = Math.floor;
const max = Math.max;
const sqrt = Math.sqrt;

/** A valley's join: the road's start x, and its centre z and grade at every metre from it. */
export type Join = { readonly x0: number; readonly z0: number; readonly hz: number; readonly cz: Float64Array; readonly gr: Float64Array };

/** The join of valley `k`'s road, or undefined where the valley has no road. */
export function joinOf(seed: number, k: number): Join | undefined {
  const start = roadStartOf(seed, k);
  if (start === null) return undefined;
  const cz = new Float64Array(JOIN_LEN + 2);
  const gr = new Float64Array(JOIN_LEN + 2);
  for (let i = 0; i < cz.length; i++) {
    const r = inlandRoadAt(seed, k, start.x + i);
    if (r === null) return undefined;
    cz[i] = r.centreZ;
    gr[i] = r.grade;
  }
  // The highway's fall along z where the road leaves it (its grade's slope across the road's width).
  const hz = (roadGradeAt(seed, start.z + 1).h - roadGradeAt(seed, start.z - 1).h) / 2;
  return { x0: start.x, z0: start.z, hz, cz, gr };
}

/** The height of the join's deck over (x, z), or -Infinity where none stands: within the road's start and `JOIN_LEN` m on, and `ROAD_BED_HALF` of the centre line across it. */
export function joinTopAt(j: Join, x: number, z: number): number {
  const d = x - j.x0;
  if (!(d >= 0) || d > JOIN_LEN) return -Infinity;
  const i = floor(d);
  const t = d - i;
  const c0 = j.cz[i] as number;
  const c1 = j.cz[i + 1] as number;
  const cz = c0 + (c1 - c0) * t;
  // Across the road, measured as the engine does (the slope's length: the centre line is nearly along x, its slope under 0.06 here).
  const m = c1 - c0;
  if (abs(z - cz) > ROAD_BED_HALF * sqrt(1 + m * m)) return -Infinity;
  const g0 = j.gr[i] as number;
  const top = g0 + ((j.gr[i + 1] as number) - g0) * t;
  // Within the deck's width and the blend past it the road lies on the highway's own surface (its fall along z).
  const fade = d <= DECK_EDGE ? 1 : max(0, 1 - (d - DECK_EDGE) / JOIN_BLEND);
  return top + j.hz * (z - j.z0) * fade;
}
