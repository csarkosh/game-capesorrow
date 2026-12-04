/**
 * A terrace (`terraced` 1: a pad at its own plane, not the grade line's) is laid by the same stage with `Q = g + (P - g) / (1 - w)`; no pull-off of the 41 worlds is one at the default cut, so the table of the
 * played world is given one by hand (the first pull-off made a terrace three metres over the grade line and tilted both ways, in a copy) and the ground over it read: the plane within 5 cm over the pad, a blend of the
 * land and the plane everywhere beyond, nothing on the bed, and exact partials.
 */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { whileReadingWithoutStops } from "../../src/sim/roadside/reading.js";
import { PULLOFF } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const made = walked(SEED).table;
const STOP = ((): number => {
  for (let i = 0; i < made.n; i++) if (made.kind[i] === PULLOFF && (made.z[i] as number) > 0) return i;
  return -1;
})();
// A copy with the stop a terrace: three metres over the grade line, falling 3 percent along the road and rising 4 percent away from it.
const copy = structuredClone(made);
copy.terraced[STOP] = 1;
copy.h0[STOP] = (made.h0[STOP] as number) + 3;
copy.sa[STOP] = -0.03;
copy.sc[STOP] = 0.04;
installStops(SEED, copy);

const ZC = copy.z[STOP] as number;
const uMid = (copy.near[STOP] as number) + (copy.depth[STOP] as number) / 2;
const plane = (u: number, z: number): number => (copy.h0[STOP] as number) + (copy.sa[STOP] as number) * (z - ZC) + (copy.sc[STOP] as number) * (u - uMid);
const at = (u: number, z: number): { x: number; z: number } => ({ x: roadCenterX(SEED, z) + u, z });

describe("a terrace", () => {
  it("lays its own plane over the pad and the strip to the road within 5 cm", () => {
    for (let dz = -20; dz <= 20; dz += 4) {
      for (let u = 7; u <= 20; u += 1.5) {
        const p = at(u, ZC + dz);
        const e = Math.abs(elevationSampleAt(SEED, p.x, p.z).h - plane(u, ZC + dz));
        expect(e, `u ${u} dz ${dz}`).toBeLessThan(0.05);
      }
    }
  });

  it("is a blend of the land and its plane beyond, leaves the bed alone, and answers exact partials", () => {
    let banked = 0;
    for (let dz = -50; dz <= 50; dz += 5) {
      for (let u = 6; u <= 60; u += 3) {
        const z = ZC + dz;
        const p = at(u, z);
        const h = elevationSampleAt(SEED, p.x, p.z).h;
        const n = whileReadingWithoutStops(() => elevationSampleAt(SEED, p.x, p.z)).h;
        const P = plane(u, z);
        expect(h).toBeGreaterThanOrEqual(Math.min(n, P) - 1e-6);
        expect(h).toBeLessThanOrEqual(Math.max(n, P) + 1e-6);
        if (h !== n) banked++;
      }
    }
    expect(banked).toBeGreaterThan(80);
    for (const u of [-3, 0, 5, 5.5]) {
      const p = at(u, ZC);
      expect(elevationSampleAt(SEED, p.x, p.z).h).toBe(whileReadingWithoutStops(() => elevationSampleAt(SEED, p.x, p.z)).h);
    }
    let checked = 0;
    for (const [u, dz] of [[7.2, 10], [14, 26], [24, 0], [28, 12], [34, -30], [18, -25], [9, 30]] as const) {
      const z = ZC + dz;
      const p = at(u, z);
      const s = elevationSampleAt(SEED, p.x, p.z);
      const e = 1e-4;
      const fx = (elevationSampleAt(SEED, p.x + e, z).h - elevationSampleAt(SEED, p.x - e, z).h) / (2 * e);
      const fz = (elevationSampleAt(SEED, p.x, z + e).h - elevationSampleAt(SEED, p.x, z - e).h) / (2 * e);
      expect(Math.abs(s.dx - fx), `dx at u ${u} dz ${dz}`).toBeLessThan(2e-4 * (1 + Math.abs(fx)));
      expect(Math.abs(s.dz - fz), `dz at u ${u} dz ${dz}`).toBeLessThan(2e-4 * (1 + Math.abs(fz)));
      checked++;
    }
    expect(checked).toBe(7);
  });
});
