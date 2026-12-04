import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { railCell, type RailLod } from "../../src/game/town/railGeometry.js";
import { railWorld } from "../../src/game/town/railWorld.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { townLayer } from "../../src/game/town/townLayers.js";
import { LAYER_NAMES } from "../../src/game/town/townLayers.js";
import { SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { bedGrid, hashAt, lumps, stretchAt, tieAt } from "../../src/game/town/trackLook.js";
import type { Frame } from "../../src/game/town/railConstants.js";
import { spurGeometry } from "../../src/game/town/spurGeometry.js";
import { townGround } from "../../src/game/town/townGeometry.js";

const SEED = 20261121;

function layersOf(a: MeshArrays | null): Set<string> {
  const out = new Set<string>();
  if (a === null) return out;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const l = a.surface[i * SURFACE_FLOATS] as number;
    if (l >= 0) out.add(LAYER_NAMES[l] as string);
  }
  return out;
}

const verticesOf = (k: number, lod: RailLod): number => {
  const c = finish(railCell(railWorld(SEED), k, lod));
  return (c.solid?.positions.length ?? 0) / 3 + (c.flat?.positions.length ?? 0) / 3;
};

describe("the look of the track", () => {
  it("gives every part of a near cell a scanned material: gravel, planks, aged metal and rust", () => {
    const c = finish(railCell(railWorld(SEED), 5, 0));
    const layers = layersOf(c.solid);
    for (const name of ["gravel", "planks_weathered", "metal_aged", "rust"]) expect(layers.has(name), name).toBe(true);
    expect(layersOf(c.flat).has("gravel")).toBe(true);
  });

  it("carries the bed's texture and tone at the levels without ties, and keeps the far levels no dearer than they were", () => {
    for (const lod of [1, 2] as RailLod[]) {
      const c = finish(railCell(railWorld(SEED), 5, lod));
      expect(layersOf(c.solid).has("gravel"), `lod ${lod}`).toBe(true);
    }
    // Before the look: 1852 and 228 vertices in a cell of the plain line.
    expect(verticesOf(5, 1)).toBeLessThanOrEqual(1852);
    expect(verticesOf(5, 2)).toBeLessThanOrEqual(228);
    // The near level may grow up to four times (11457 before).
    expect(verticesOf(5, 0)).toBeLessThanOrEqual(4 * 11457);
  });

  it("draws ties that are individuals: some gone, lengths and heights that differ", () => {
    const look = { seed: SEED, spur: true };
    let gone = 0;
    const heights = new Set<number>();
    for (let j = 0; j < 400; j++) {
      const f: Frame = { x: -300 + j * 0.01, z: 10 + j * 0.55, g: 3, nx: 1, nz: 0 };
      const b = new MeshBuilder();
      tieAt(b, look, f, false);
      if (b.vertices === 0) {
        gone++;
        continue;
      }
      let top = -Infinity;
      b.forEachPosition(0, (_x, y) => {
        top = Math.max(top, y);
      });
      heights.add(Math.round(top * 1000));
    }
    expect(gone).toBeGreaterThan(2);
    expect(gone).toBeLessThan(30);
    expect(heights.size).toBeGreaterThan(10);
  });

  it("pushes the bed's top by no more than 2.2 cm down and 0.8 cm up, and the same at one place whatever is built around it", () => {
    const look = { seed: SEED, spur: false };
    for (let i = 0; i < 500; i++) {
      const d = lumps(look, -300 + i * 0.37, i * 1.13);
      expect(d).toBeGreaterThanOrEqual(-0.022);
      expect(d).toBeLessThanOrEqual(0.008);
    }
    expect(lumps(look, 12.5, 40.25)).toBe(lumps(look, 12.5, 40.25));
    expect(hashAt(1.5, 2.5, 3)).toBe(hashAt(1.5, 2.5, 3));
  });

  it("makes the spur older and weedier than the main line", () => {
    let main = 0;
    let spur = 0;
    for (let i = 0; i < 200; i++) {
      main += stretchAt({ seed: SEED, spur: false }, -400, i * 9).age;
      spur += stretchAt({ seed: SEED, spur: true }, -400, i * 9).age;
    }
    expect(spur).toBeGreaterThan(main * 1.3);
  });

  it("gives the bed's grid the same outline at every level: the toe is the same line", () => {
    const frames: Frame[] = Array.from({ length: 9 }, (_, i) => ({ x: -400, z: i * 4, g: 3, nx: 1, nz: 0 }));
    const widths: number[] = [];
    for (const lod of [0, 1, 2] as const) {
      const b = new MeshBuilder();
      bedGrid(b, frames, { seed: SEED, spur: false }, lod, 0);
      let lo = Infinity;
      let hi = -Infinity;
      b.forEachPosition(0, (x) => {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      });
      widths.push(hi - lo);
    }
    // The near level adds a finer wander of 5 cm at most to the toe.
    expect(Math.abs((widths[0] as number) - (widths[1] as number))).toBeLessThan(0.12);
    expect(Math.abs((widths[1] as number) - (widths[2] as number))).toBeLessThan(0.01);
  });

  it("keeps the low tier's spur to the textured, crowned bed: no ties, plates or weeds", () => {
    const g = townGround(SEED);
    const builders: MeshBuilder[] = [];
    spurGeometry(g, () => {
      const b = new MeshBuilder();
      builders.push(b);
      return b;
    }, "low");
    const low = builders.reduce((n, b) => n + b.vertices, 0);
    // Before the look: 18792, of the cove's spur; the estuary's runs from the highway to the mill (1.5 km, 230 points) and has 19826.
    expect(low).toBeLessThanOrEqual(24000);
    expect(low).toBeGreaterThan(5000);
  });

  /** The spur built at a tier, every builder it fills (the crossings' flat sink too). */
  function spurAt(detail: "full" | "low"): MeshBuilder[] {
    const g = townGround(SEED);
    const builders: MeshBuilder[] = [];
    const sink = (): MeshBuilder => {
      const b = new MeshBuilder();
      builders.push(b);
      return b;
    };
    spurGeometry(g, sink, detail, sink);
    return builders;
  }

  it("lays the spur's bed texture at one scale along the track and across it, and adds at most 12,000 vertices at the full tier and none at the low (G8)", () => {
    // Before: the full tier 32,222 vertices and the low 20,716 (the crossings' sink included). The bed's texture ran along the world's z, so on the spur's east-west stretches it was
    // 25 times as dense along the track as across it (median 22.8, 90th percentile 25.0, worst 130 of the texels' densest to thinnest).
    const full = spurAt("full");
    const low = spurAt("low");
    const vertices = (bs: MeshBuilder[]): number => bs.reduce((n, b) => n + b.vertices, 0);
    expect(vertices(full)).toBeLessThanOrEqual(32222 + 12000);
    expect(vertices(full)).toBeGreaterThan(32222 + 2000);
    // (G9c: 20,716 + 320: the flasher heads on the crossbucks of the spur's two street crossings, 160 vertices each, which both tiers draw.)
    expect(vertices(low)).toBeLessThanOrEqual(20716 + 320);
    const gravel = LAYER_NAMES.indexOf("gravel");
    const tile = townLayer("gravel").tile;
    let worst = 0;
    let n = 0;
    for (const b of [...full, ...low]) {
      const a = b.finish();
      for (let t = 0; t < a.indices.length / 3; t++) {
        const idx = [a.indices[t * 3] as number, a.indices[t * 3 + 1] as number, a.indices[t * 3 + 2] as number];
        if (a.surface[(idx[0] as number) * SURFACE_FLOATS] !== gravel) continue;
        const P = idx.map((i) => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number]);
        // The bed's own triangles: the across coordinate (the offset from the centre line, 3.7 m added) is within the bed's width.
        const U = idx.map((i) => [(a.uvs[i * 2] as number) * (tile[0] as number), (a.uvs[i * 2 + 1] as number) * (tile[1] as number)]);
        if (!U.every((q) => (q[0] as number) >= 1.2 && (q[0] as number) <= 6.2)) continue;
        const e1 = [0, 1, 2].map((k) => (P[1] as number[])[k]! - (P[0] as number[])[k]!);
        const e2 = [0, 1, 2].map((k) => (P[2] as number[])[k]! - (P[0] as number[])[k]!);
        const nrm = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
        const nl = Math.hypot(nrm[0]!, nrm[1]!, nrm[2]!);
        if (nl < 1e-9 || Math.abs(nrm[1]! / nl) < 0.6) continue;
        // The triangle's plane coordinates, and the map to the texture's metres: its singular values are the densest and the thinnest.
        const l1 = Math.hypot(e1[0]!, e1[1]!, e1[2]!);
        const ux = e1.map((v) => v / l1);
        const nn = nrm.map((v) => v / nl);
        const vx = [nn[1]! * ux[2]! - nn[2]! * ux[1]!, nn[2]! * ux[0]! - nn[0]! * ux[2]!, nn[0]! * ux[1]! - nn[1]! * ux[0]!];
        const q2 = [e2[0]! * ux[0]! + e2[1]! * ux[1]! + e2[2]! * ux[2]!, e2[0]! * vx[0]! + e2[1]! * vx[1]! + e2[2]! * vx[2]!];
        const det = l1 * q2[1]!;
        if (Math.abs(det) < 1e-9) continue;
        const du = [[(U[1] as number[])[0]! - (U[0] as number[])[0]!, (U[1] as number[])[1]! - (U[0] as number[])[1]!], [(U[2] as number[])[0]! - (U[0] as number[])[0]!, (U[2] as number[])[1]! - (U[0] as number[])[1]!]];
        // du = dq * J^T, dq = [[l1, 0], [q2x, q2y]]: J^T = inv(dq) * du.
        const JT = [[du[0]![0]! / l1, du[0]![1]! / l1], [(du[1]![0]! - q2[0]! * (du[0]![0]! / l1)) / q2[1]!, (du[1]![1]! - q2[0]! * (du[0]![1]! / l1)) / q2[1]!]];
        const a2 = JT[0]![0]! ** 2 + JT[0]![1]! ** 2 + JT[1]![0]! ** 2 + JT[1]![1]! ** 2;
        const d2 = Math.abs(JT[0]![0]! * JT[1]![1]! - JT[0]![1]! * JT[1]![0]!);
        const root = Math.sqrt(Math.max(0, a2 * a2 - 4 * d2 * d2));
        const s1 = Math.sqrt((a2 + root) / 2);
        const s2 = Math.sqrt(Math.max(1e-12, (a2 - root) / 2));
        worst = Math.max(worst, s1 / s2);
        n++;
      }
    }
    expect(n).toBeGreaterThan(5000);
    expect(worst).toBeLessThanOrEqual(1.5);
  });
});
