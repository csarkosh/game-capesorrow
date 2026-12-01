/** The town's buildings on the ground's plan, for the street film's tests of what the camera can see. */
import { STRIDE, townSolids } from "../../src/sim/town/solid.js";

/** The id of the solid building whose footprint holds (x, z) in world `seed`, or -1. */
export function buildingAt(seed: number, x: number, z: number): number {
  const s = townSolids(seed);
  for (let i = 0; i < s.ids.length; i++) {
    const o = i * STRIDE;
    const dx = x - (s.rects[o] as number);
    const dz = z - (s.rects[o + 1] as number);
    const ux = s.rects[o + 2] as number;
    const uz = s.rects[o + 3] as number;
    if (Math.abs(dx * ux + dz * uz) <= (s.rects[o + 4] as number) && Math.abs(dx * uz - dz * ux) <= (s.rects[o + 5] as number)) return s.ids[i] as number;
  }
  return -1;
}

/** The first building met on the ground's plan along the line from `a` to `b` (every half metre), or -1: buildings are taken as columns, so the test is the stricter. */
export function buildingBetween(seed: number, a: readonly [number, number], b: readonly [number, number]): number {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
  for (let i = 0; i <= n; i++) {
    const hit = buildingAt(seed, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (hit >= 0) return hit;
  }
  return -1;
}

