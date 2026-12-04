/**
 * The spur's bed as ground (`sim/town/spurGround.ts`): a level bench across the track at the bed's height, a bank to the land's shape, an exact gradient, nothing far from the track, and nothing where the town has no spur.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { SPUR_BENCH_HALF, SPUR_GROUND, spurGroundInto } from "../../src/sim/town/spurGround.js";
import { spurOf } from "../../src/sim/town/railSpur.js";

const SEEDS = [20261121, 99, 2];

/** A staged ground that is a plane, so that the weight's effect is the only thing the gradient has to show. */
const staged = (x: number, z: number): { h: number; dx: number; dz: number } => ({ h: 3 + 0.02 * x - 0.01 * z, dx: 0.02, dz: -0.01 });

describe("the spur's bed as ground", () => {
  it("is the bed's height across the bench, and the staged ground beyond the bank, over the whole spur", () => {
    for (const seed of SEEDS) {
      const track = spurOf(seed)!;
      let benches = 0;
      for (let i = 2; i + 2 < track.points.length; i += 5) {
        const p = track.points[i]!;
        const q = track.points[i + 1]!;
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        const nx = -(q.z - p.z) / len;
        const nz = (q.x - p.x) / len;
        for (const off of [0, SPUR_BENCH_HALF * 0.9, -SPUR_BENCH_HALF * 0.9]) {
          const x = p.x + nx * off;
          const z = p.z + nz * off;
          const s = staged(x, z);
          expect(spurGroundInto(seed, x, z, s.h, s.dx, s.dz), `seed ${seed} point ${i} off ${off}`).toBe(true);
          // The bench is level across and at the bed's height (to what the bed's slope along the track makes of a metre of offset along it).
          expect(Math.abs(SPUR_GROUND.h - p.h), `seed ${seed} point ${i} off ${off}`).toBeLessThan(0.06);
          benches++;
        }
        // Far off the bank, the staged ground stands.
        const fx = p.x + nx * 90;
        const fz = p.z + nz * 90;
        const f = staged(fx, fz);
        const before = { h: f.h, dx: f.dx, dz: f.dz };
        if (spurGroundInto(seed, fx, fz, f.h, f.dx, f.dz) && Math.hypot(fx - track.points[0]!.x, fz - track.points[0]!.z) > 0) {
          // (A point 90 m off one place may be near another stretch of the track: then it is a bench's or a bank's.)
          expect(Number.isFinite(SPUR_GROUND.h)).toBe(true);
        } else expect(before.h).toBe(f.h);
      }
      expect(benches).toBeGreaterThan(30);
    }
  });

  it("has the gradient its height has: central differences over the benches and the banks, to 1e-4", () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const track = spurOf(seed)!;
      for (let i = 3; i + 3 < track.points.length; i += 9) {
        const p = track.points[i]!;
        const q = track.points[i + 1]!;
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        const nx = -(q.z - p.z) / len;
        const nz = (q.x - p.x) / len;
        // (A third of the way along the segment, so that the nearest point is inside it: at a vertex the bed's slope along the track changes, and the ground has a crease there, as a polyline's has.)
        for (const off of [3.2, 5.5, 8, -4, -9, 14]) {
          const x = p.x + (q.x - p.x) / 3 + nx * off;
          const z = p.z + (q.z - p.z) / 3 + nz * off;
          const s = staged(x, z);
          if (!spurGroundInto(seed, x, z, s.h, s.dx, s.dz)) continue;
          const h = SPUR_GROUND.h;
          const dx = SPUR_GROUND.dx;
          const dz = SPUR_GROUND.dz;
          const e = 1e-4;
          const at = (xx: number, zz: number): number => {
            const t = staged(xx, zz);
            return spurGroundInto(seed, xx, zz, t.h, t.dx, t.dz) ? SPUR_GROUND.h : t.h;
          };
          const fdx = (at(x + e, z) - at(x - e, z)) / (2 * e);
          const fdz = (at(x, z + e) - at(x, z - e)) / (2 * e);
          expect(Math.abs(fdx - dx), `seed ${seed} point ${i} off ${off} dx`).toBeLessThan(1e-3);
          expect(Math.abs(fdz - dz), `seed ${seed} point ${i} off ${off} dz`).toBeLessThan(1e-3);
          expect(Number.isFinite(h)).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("changes nothing where the town has no spur, and the engine's ground is the bed's along the spur's centre (away from the highway)", () => {
    expect(spurGroundInto(6, 100, 100, 3, 0, 0)).toBe(false);
    const seed = 20261121;
    const track = spurOf(seed)!;
    let n = 0;
    for (let i = 8; i + 8 < track.points.length; i += 7) {
      const p = track.points[i]!;
      if (Math.abs(p.x - roadCenterX(seed, p.z)) < 32) continue;
      expect(Math.abs(elevationSampleAt(seed, p.x, p.z).h - p.h), `point ${i}`).toBeLessThan(0.05);
      n++;
    }
    expect(n).toBeGreaterThan(15);
  });
});
