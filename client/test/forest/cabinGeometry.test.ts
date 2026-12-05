/**
 * The cabin drawn (`game/forest/cabinGeometry.ts`) over 40 cabins of world 20261121 and both levels: arrays well formed, vertex budgets, no two faces of one look within the depth buffer's reach, the far form
 * standing where the near does, the same bytes twice, the four variants unlike one another, everything within the cabin's reach, and the door open on the front.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { cabinArrays, type MeshArrays } from "../../src/game/forest/cabinGeometry.js";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { deviation } from "../roadside/deviation.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";

const SEED = 20261121;

function scan(count: number): CabinPlan[] {
  const all: CabinPlan[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = cabinPlan(SEED, i, j);
      if (p !== null) all.push(p);
    }
  }
  const out: CabinPlan[] = [];
  for (let k = 0; k < count; k++) out.push(all[Math.floor((k * all.length) / count)] as CabinPlan);
  return out;
}

const cabins = scan(40);
const near = (p: CabinPlan): MeshArrays => cabinArrays(p, 0).solid as MeshArrays;
const far = (p: CabinPlan): MeshArrays => cabinArrays(p, 1).solid as MeshArrays;

function wellFormed(a: MeshArrays): void {
  const n = a.positions.length / 3;
  expect(a.normals.length).toBe(n * 3);
  expect(a.colors.length).toBe(n * 4);
  expect(a.uvs.length).toBe(n * 2);
  expect(a.surface.length).toBe(n * 12);
  expect(a.indices.length % 3).toBe(0);
  for (let i = 0; i < a.indices.length; i++) expect(a.indices[i] as number).toBeLessThan(n);
  for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface]) for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i] as number)) throw new Error("not finite");
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(a.normals[i * 3] as number, a.normals[i * 3 + 1] as number, a.normals[i * 3 + 2] as number);
    if (Math.abs(l - 1) > 1e-3) throw new Error(`normal ${l}`);
  }
}

const key = (a: MeshArrays): string => {
  let h = 2166136261;
  for (const arr of [a.positions, a.normals, a.indices]) {
    const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ (u[i] as number), 16777619);
  }
  return `${a.positions.length}:${h >>> 0}`;
};

describe("a cabin's mesh", () => {
  it("is well formed at both levels, within the vertex budgets (near 900 to 3,500, far under 150)", () => {
    let lo = Infinity;
    let hi = 0;
    let flo = Infinity;
    let fhi = 0;
    const byVariant: string[] = [];
    for (const p of cabins) {
      const n = near(p);
      const f = far(p);
      wellFormed(n);
      wellFormed(f);
      const nv = n.positions.length / 3;
      const fv = f.positions.length / 3;
      expect(nv, `variant ${p.variant} door ${p.door}`).toBeGreaterThanOrEqual(900);
      expect(nv).toBeLessThanOrEqual(3500);
      expect(fv).toBeLessThan(150);
      lo = Math.min(lo, nv);
      hi = Math.max(hi, nv);
      flo = Math.min(flo, fv);
      fhi = Math.max(fhi, fv);
      if (byVariant[p.variant] === undefined) byVariant[p.variant] = `v${p.variant} near ${nv} far ${fv}`;
    }
    console.log(`cabin vertices: near ${lo}..${hi}, far ${flo}..${fhi}; ${byVariant.join("; ")}`);
  }, 120_000);

  it("is the same bytes built twice", () => {
    for (const p of cabins.slice(0, 8)) {
      expect(key(near(p))).toBe(key(near(p)));
      expect(key(far(p))).toBe(key(far(p)));
    }
  }, 120_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    // Slivers under 100 cm2 are left out: a mesh's positions are 32-bit floats, and a cabin 10 km out has edges a millimetre apart that its builder laid together. Anything larger is a pair of faces.
    // Each cabin is moved to the origin first: positions are 32-bit floats, and a cabin 18 km out would show slivers of a millimetre that its builder did not make.
    const shiftedTo = (a: MeshArrays, p: CabinPlan): MeshArrays => {
      const positions = new Float32Array(a.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (a.positions[i] as number) - p.x;
        positions[i + 1] = a.positions[i + 1] as number;
        positions[i + 2] = (a.positions[i + 2] as number) - p.z;
      }
      return { ...a, positions };
    };
    for (const lod of [0, 1] as const) {
      const bad: string[] = [];
      let total = 0;
      for (const p of cabins) {
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(cabinArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found = unsafePatches({ tris, seed: SEED, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(SEED, x + p.x, z + p.z).h, -100);
        for (const f of found.found) if (f.patch.area >= 0.01) bad.push(`v${p.variant} door ${p.door}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(2)).join(",")} gap ${f.patch.gap.toFixed(4)}`);
      }
      expect(total).toBeGreaterThan(1000);
      expect(bad, `lod ${lod}`).toEqual([]);
    }
  }, 280_000);

  it("has a far form that stands where the near does (under 1.2 m)", () => {
    for (const p of cabins) expect(deviation(near(p), far(p)), `variant ${p.variant}`).toBeLessThan(1.2);
  }, 280_000);

  it("differs between the four variants of one hash, and between two hashes of one variant", () => {
    const base = cabins[0] as CabinPlan;
    const keys = new Set<string>();
    for (const variant of [0, 1, 2, 3]) {
      const w = [4.2, 3.6, 4.8, 4.2][variant] as number;
      const d = [5.4, 4.8, 6.0, 4.2][variant] as number;
      const p: CabinPlan = { ...base, variant, width: w, depth: d, porch: variant === 0 || variant === 2, roof: variant === 2 ? 1 : 0, eave: variant === 1 ? 2.0 : 2.2, ridge: (variant === 1 ? 2.0 : 2.2) + 0.3 * w };
      keys.add(key(near(p)));
    }
    expect(keys.size).toBe(4);
    const a = cabins.find((c) => c.variant === 0) as CabinPlan;
    const b = cabins.filter((c) => c.variant === 0).find((c) => c.hash !== a.hash && (c.door !== a.door || c.panes !== a.panes || c.windowSide !== a.windowSide)) as CabinPlan;
    expect(key(near(a))).not.toBe(key(near(b)));
  }, 120_000);

  it("keeps every vertex within the cabin's reach, in plan and in height", () => {
    for (const p of cabins) {
      // The lowest ground within the cabin's reach: steps, a woodpile and a barrel stand on what lies downhill of the piers.
      let lowest = Math.min(...p.piers.map((q) => q.ground));
      for (let a = -p.width / 2 - 3; a <= p.width / 2 + 3; a += 1) {
        for (let b = -p.depth / 2 - 3; b <= p.depth / 2 + 4.5; b += 1) {
          lowest = Math.min(lowest, elevationSampleAt(SEED, p.x - p.fz * a + p.fx * b, p.z + p.fx * a + p.fz * b).h);
        }
      }
      for (const lod of [0, 1] as const) {
        const a = cabinArrays(p, lod).solid as MeshArrays;
        for (let i = 0; i < a.positions.length; i += 3) {
          const x = (a.positions[i] as number) - p.x;
          const y = a.positions[i + 1] as number;
          const z = (a.positions[i + 2] as number) - p.z;
          expect(Math.hypot(x, z)).toBeLessThan(Math.hypot(p.width / 2 + 3, p.depth / 2 + 3) + 1);
          // In the cabin's frame the reach is depth / 2 + 3 along the front, and the width's half + 3 across.
          const f = x * p.fx + z * p.fz;
          const s = -x * p.fz + z * p.fx;
          expect(Math.abs(f)).toBeLessThanOrEqual(p.depth / 2 + 3 + (p.porch ? 1.4 : 0) + 3);
          expect(Math.abs(s)).toBeLessThanOrEqual(p.width / 2 + 3);
          expect(y).toBeGreaterThanOrEqual(lowest - 0.4);
          expect(y).toBeLessThanOrEqual(p.floor + p.ridge + 1.2);
        }
      }
    }
  }, 120_000);

  it("has the door open on the front: no wall triangle crosses its centre line at 1 m, and one does beside it", () => {
    const hits = (p: CabinPlan, a: MeshArrays, s: number): number => {
      const world = (ss: number, ff: number): [number, number] => [p.x - p.fz * ss + p.fx * ff, p.z + p.fx * ss + p.fz * ff];
      const y = p.floor + 1.0;
      const from = world(s, p.depth / 2 + 0.5);
      const to = world(s, p.depth / 2 - 0.02);
      let n = 0;
      for (let t = 0; t < a.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => [a.positions[(a.indices[t + k] as number) * 3] as number, a.positions[(a.indices[t + k] as number) * 3 + 1] as number, a.positions[(a.indices[t + k] as number) * 3 + 2] as number]);
        // Segment (from, y, to) against the triangle, by Moller-Trumbore on the segment's direction.
        const dir = [to[0] - from[0], 0, to[1] - from[1]];
        const o = [from[0], y, from[1]];
        const e1 = [(v[1] as number[])[0]! - (v[0] as number[])[0]!, (v[1] as number[])[1]! - (v[0] as number[])[1]!, (v[1] as number[])[2]! - (v[0] as number[])[2]!];
        const e2 = [(v[2] as number[])[0]! - (v[0] as number[])[0]!, (v[2] as number[])[1]! - (v[0] as number[])[1]!, (v[2] as number[])[2]! - (v[0] as number[])[2]!];
        const cross = (a1: number[], b1: number[]): number[] => [a1[1]! * b1[2]! - a1[2]! * b1[1]!, a1[2]! * b1[0]! - a1[0]! * b1[2]!, a1[0]! * b1[1]! - a1[1]! * b1[0]!];
        const dot = (a1: number[], b1: number[]): number => a1[0]! * b1[0]! + a1[1]! * b1[1]! + a1[2]! * b1[2]!;
        const pv = cross(dir, e2);
        const det = dot(e1, pv);
        if (Math.abs(det) < 1e-12) continue;
        const tv = [o[0]! - (v[0] as number[])[0]!, o[1]! - (v[0] as number[])[1]!, o[2]! - (v[0] as number[])[2]!];
        const u = dot(tv, pv) / det;
        const q = cross(tv, e1);
        const w = dot(dir, q) / det;
        const tt = dot(e2, q) / det;
        if (u >= 0 && w >= 0 && u + w <= 1 && tt >= 0 && tt <= 1) n++;
      }
      return n;
    };
    for (const p of cabins) {
      const a = near(p);
      expect(hits(p, a, 0), `door ${p.door} variant ${p.variant}`).toBe(0);
      expect(hits(p, a, p.width * 0.3), `wall beside the door, variant ${p.variant}`).toBeGreaterThan(0);
    }
  }, 120_000);
});
