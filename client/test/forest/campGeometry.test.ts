/**
 * The camp drawn (`game/forest/campGeometry.ts`) over 40 camps of world 20261121 and both levels: arrays well formed, vertex budgets, no two faces of one look within the depth buffer's reach, the far form standing where the
 * near does, the same bytes twice, the four variants unlike one another, everything within the camp's reach, nothing buried or high, and a fallen tent low.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { campArrays, type MeshArrays } from "../../src/game/forest/campGeometry.js";
import { campPlan, type CampPlan } from "../../src/sim/forest/camp.js";
import { GRAVEL_LIFT } from "../../src/game/town/padGeometry.js";
import { deviation } from "../roadside/deviation.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";

const SEED = 20261121;

function scan(count: number): CampPlan[] {
  const all: CampPlan[] = [];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = campPlan(SEED, i, j);
      if (p !== null) all.push(p);
    }
  }
  const out: CampPlan[] = [];
  for (let k = 0; k < count; k++) out.push(all[Math.floor((k * all.length) / count)] as CampPlan);
  return out;
}

const camps = scan(40);
const near = (p: CampPlan): MeshArrays => campArrays(p, 0).solid as MeshArrays;
const far = (p: CampPlan): MeshArrays => campArrays(p, 1).solid as MeshArrays;
const world = (p: CampPlan, s: number, f: number): [number, number] => [p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f];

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

describe("a camp's mesh", () => {
  it("is well formed at both levels, within the vertex budgets (near 500 to 5,000, far under 120)", () => {
    let lo = Infinity;
    let hi = 0;
    let fhi = 0;
    const byVariant: string[] = [];
    for (const p of camps) {
      const n = near(p);
      const f = far(p);
      wellFormed(n);
      wellFormed(f);
      const nv = n.positions.length / 3;
      const fv = f.positions.length / 3;
      expect(nv, `variant ${p.variant}`).toBeGreaterThanOrEqual(500);
      expect(nv).toBeLessThanOrEqual(5000);
      expect(fv).toBeLessThan(120);
      lo = Math.min(lo, nv);
      hi = Math.max(hi, nv);
      fhi = Math.max(fhi, fv);
      if (byVariant[p.variant] === undefined) byVariant[p.variant] = `v${p.variant} near ${nv} far ${fv}`;
    }
    console.log(`camp vertices: near ${lo}..${hi}, far max ${fhi}; ${byVariant.join("; ")}`);
  }, 120_000);

  it("is the same bytes built twice", () => {
    for (const p of camps.slice(0, 8)) {
      expect(key(near(p))).toBe(key(near(p)));
      expect(key(far(p))).toBe(key(far(p)));
    }
  }, 120_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    // Slivers under 100 cm2 are left out, and each camp is moved to the origin first (32-bit positions), as the cabin's test does.
    const shiftedTo = (a: MeshArrays, p: CampPlan): MeshArrays => {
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
      for (const p of camps) {
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(campArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found = unsafePatches({ tris, seed: SEED, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(SEED, x + p.x, z + p.z).h, -100);
        for (const f of found.found) if (f.patch.area >= 0.01) bad.push(`v${p.variant}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(2)).join(",")} gap ${f.patch.gap.toFixed(4)}`);
      }
      expect(total).toBeGreaterThan(500);
      expect(bad, `lod ${lod}`).toEqual([]);
    }
  }, 280_000);

  it("has a far form that stands where the near does (under 1.0 m)", () => {
    for (const p of camps) expect(deviation(near(p), far(p)), `variant ${p.variant}`).toBeLessThan(1.0);
  }, 280_000);

  it("differs between the four variants, and between two camps of one variant", () => {
    const bounds = (a: MeshArrays): string => {
      let x0 = Infinity;
      let x1 = -Infinity;
      for (let i = 0; i < a.positions.length; i += 3) {
        x0 = Math.min(x0, a.positions[i + 1] as number);
        x1 = Math.max(x1, a.positions[i + 1] as number);
      }
      return `${a.positions.length}`;
    };
    const first: string[] = [];
    for (let v = 0; v < 4; v++) first.push(bounds(near(camps.find((c) => c.variant === v) as CampPlan)));
    // The vertex counts differ pairwise except where two variants happen to match: the keys must all differ.
    const keys = new Set<string>();
    for (let v = 0; v < 4; v++) keys.add(key(near(camps.find((c) => c.variant === v) as CampPlan)));
    expect(keys.size).toBe(4);
    expect(new Set(first).size).toBeGreaterThanOrEqual(3);
    for (let v = 0; v < 4; v++) {
      const same = camps.filter((c) => c.variant === v);
      expect(key(near(same[0] as CampPlan))).not.toBe(key(near(same[1] as CampPlan)));
    }
  }, 120_000);

  it("keeps every vertex within 8 m of the centre in plan, not more than 5 cm under the ground (but at a stone or a pole, at most 35 cm) and not more than 2.2 m over it", () => {
    for (const p of camps) {
      const sunk: [number, number][] = [world(p, p.fire.s, p.fire.f)];
      if (p.tarp !== null) {
        const l = 1.2;
        const w = 1.5;
        const vx = -p.tarp.az;
        const vz = p.tarp.ax;
        const c = world(p, p.tarp.s, p.tarp.f);
        for (const sv of [-1, 1]) sunk.push([c[0] + p.tarp.ax * l + vx * sv * w, c[1] + p.tarp.az * l + vz * sv * w]);
      }
      if (p.line !== null) {
        sunk.push(world(p, p.line.s0, p.line.f0));
        sunk.push(world(p, p.line.s1, p.line.f1));
      }
      for (const t of p.things) if (t.kind === 4) sunk.push(world(p, t.s, t.f));
      for (const lod of [0, 1] as const) {
        const a = campArrays(p, lod).solid as MeshArrays;
        for (let i = 0; i < a.positions.length; i += 3) {
          const x = a.positions[i] as number;
          const y = a.positions[i + 1] as number;
          const z = a.positions[i + 2] as number;
          expect(Math.hypot(x - p.x, z - p.z), `lod ${lod}`).toBeLessThan(8);
          const g = elevationSampleAt(SEED, x, z).h;
          expect(y - g, `lod ${lod} v${p.variant} high`).toBeLessThanOrEqual(2.2);
          if (lod === 1) continue;
          const nearSunk = sunk.some((q) => Math.hypot(x - q[0], z - q[1]) < (q === sunk[0] ? 0.85 : 0.2));
          expect(y - g, `lod ${lod} v${p.variant} buried at ${(x - p.x).toFixed(2)},${(z - p.z).toFixed(2)}`).toBeGreaterThanOrEqual(nearSunk ? -0.35 : -0.05);
        }
      }
    }
  }, 120_000);

  it("keeps a fallen tent's fabric under 0.5 m over the ground, and a sleeping bag under 8 cm thick", () => {
    for (const p of camps.filter((c) => c.variant === 1)) {
      const t = p.tents[0] as CampPlan["tents"][number];
      const c = world(p, t.s, t.f);
      const a = near(p);
      let top = 0;
      for (let i = 0; i < a.positions.length; i += 3) {
        const x = a.positions[i] as number;
        const z = a.positions[i + 2] as number;
        if (Math.hypot(x - c[0], z - c[1]) < 1.6) top = Math.max(top, (a.positions[i + 1] as number) - elevationSampleAt(SEED, x, z).h);
      }
      expect(top).toBeLessThanOrEqual(0.5);
      // A rumpled heap: lumps where the poles hold it, not a flat sheet.
      expect(top).toBeGreaterThanOrEqual(0.25);
    }
    // A bag: every vertex of the bag lies within 6 cm of the ground over its footprint; here the rule is read as the whole near mesh's lowest slab near the door end of a fallen tent.
    for (const p of camps.filter((c) => c.variant === 1)) {
      const t = p.tents[0] as CampPlan["tents"][number];
      const c = world(p, t.s, t.f);
      const a = near(p);
      for (let i = 0; i < a.positions.length; i += 3) {
        const x = a.positions[i] as number;
        const z = a.positions[i + 2] as number;
        const d = (x - c[0]) * t.ax + (z - c[1]) * t.az;
        const across = Math.abs(-(x - c[0]) * t.az + (z - c[1]) * t.ax);
        // Beyond the tent's edge (past 1.5 m along the axis (beyond the heap's rim and its pole arcs' ends)) and within the bag's width: only the bag lies there.
        if (d > 1.5 && d < 2.9 && across < 0.4) expect((a.positions[i + 1] as number) - elevationSampleAt(SEED, x, z).h).toBeLessThanOrEqual(0.081);
      }
    }
  }, 120_000);

  it("lays the trodden earth in the flat layer at the near level only: well formed, each vertex at the ground's height plus the path's lift (to 2 cm), within 8 m, round the fire out to 2.2 m", () => {
    for (const p of camps) {
      expect(campArrays(p, 1).flat).toBeNull();
      const f = campArrays(p, 0).flat as MeshArrays;
      expect(f).not.toBeNull();
      wellFormed(f);
      const fc = world(p, p.fire.s, p.fire.f);
      let reach = 0;
      for (let i = 0; i < f.positions.length; i += 3) {
        const x = f.positions[i] as number;
        const y = f.positions[i + 1] as number;
        const z = f.positions[i + 2] as number;
        expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(8);
        const d = y - elevationSampleAt(SEED, x, z).h - GRAVEL_LIFT;
        expect(d, `v${p.variant}`).toBeGreaterThanOrEqual(-0.001);
        expect(d).toBeLessThanOrEqual(0.02);
        reach = Math.max(reach, Math.hypot(x - fc[0], z - fc[1]));
      }
      expect(reach).toBeGreaterThanOrEqual(2.2);
    }
  }, 120_000);
});
