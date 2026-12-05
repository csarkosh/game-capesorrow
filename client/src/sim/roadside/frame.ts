/**
 * The road's frame as the stops' table keeps it: the highway's centre line's x at a z (straight between the table's stations), the world x of a place `u` from it, and the unit vector along the road. Read by the lots' layout
 * (`pad.ts`), the beach accesses' way down (`wayStops.ts`) and the drawing.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { StopTable } from "./stops.js";
import { STATION } from "./tunables.js";

const floor = Math.floor;
const sqrt = Math.sqrt;

/** The centre line's x at z as the table keeps it: straight between its stations. */
export function centreOf(t: StopTable, z: number): number {
  const f = z / STATION - t.cxFirst;
  const k = floor(f);
  return (t.cx[k] as number) + ((t.cx[k + 1] as number) - (t.cx[k] as number)) * (f - k);
}

/** The world x of a place `u` from the centre line at z. */
export function padX(t: StopTable, u: number, z: number): number {
  return centreOf(t, z) + u;
}

/** The unit vector along the road at z (x, z), from the table's line a station each side. */
export function tangentOf(t: StopTable, z: number): readonly [number, number] {
  const dx = centreOf(t, z + STATION / 2) - centreOf(t, z - STATION / 2);
  const len = sqrt(dx * dx + STATION * STATION);
  return [dx / len, STATION / len];
}

