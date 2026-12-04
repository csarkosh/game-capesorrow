/**
 * The coast highway's bridges at every valley, drawn: the highway's cells are cut at each span and leave it to the bridge, the bridge is built at both levels within the vertex budget of the town's with no two
 * faces within 3 mm, the streamed part wants the bridges near the camera by arithmetic on its z and none far from it, and a far bridge costs no lamp.
 *
 * The seeds and valleys are those of `roadsideSpans.test.ts`.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { BRIDGE_HALF, bridgeOfValley, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { bridgeArrays, bridgeWorld } from "../../src/game/town/bridgeGeometry.js";
import { BRIDGE_LAMPS_MAX, bridgeLamps, nearestBridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { BUILD_REACH, bridgesNear, gpuBytes } from "../../src/game/town/bridgeParts.js";
import { HIGHWAY_CELL, highwayCell, highwayWorld } from "../../src/game/town/highwayCells.js";
import { LAMP_REACH } from "../../src/game/town/lampLight.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { ASPHALT } from "../../src/game/town/palette.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { alike, nearPairs, patchesOf, trianglesOf as faceTrianglesOf, type NearPair, type Tri as FaceTri } from "./nearPlanes.js";
import { RULE, describe as where, unsafePatches, type TownFaces } from "./townFaces.js";

const SEEDS: readonly number[] = [20261121, 1, 7, 5, 11];
const VALLEYS: readonly number[] = [-2, -1, 0, 1, 2];
const FAR_VALLEYS: readonly number[] = [-2, -1, 1, 2];

const bridgeAt = (seed: number, k: number): Bridge => bridgeOfValley(seed, k) as Bridge;
const terrainOf = (seed: number) => (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
const worldOf = (seed: number, b: Bridge) => bridgeWorld(seed, b, townGround(seed), terrainOf(seed));

type Tri = { p: [number, number, number][]; c: [number, number, number] };
function upTriangles(a: MeshArrays): Tri[] {
  const out: Tri[] = [];
  const pos = (i: number): [number, number, number] => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number];
  for (let t = 0; t < a.indices.length; t += 3) {
    const i0 = a.indices[t] as number;
    if ((a.normals[i0 * 3 + 1] as number) < 0.7) continue;
    out.push({ p: [pos(i0), pos(a.indices[t + 1] as number), pos(a.indices[t + 2] as number)], c: [a.colors[i0 * 4] as number, a.colors[i0 * 4 + 1] as number, a.colors[i0 * 4 + 2] as number] });
  }
  return out;
}
const isColour = (t: Tri, k: readonly number[]): boolean => Math.abs(t.c[0] - (k[0] as number)) < 1e-6 && Math.abs(t.c[1] - (k[1] as number)) < 1e-6 && Math.abs(t.c[2] - (k[2] as number)) < 1e-6;
function inside(t: Tri, x: number, z: number): boolean {
  const [a, b, c] = t.p as unknown as [number[], number[], number[]];
  const d = (b[2]! - c[2]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[2]! - c[2]!);
  if (Math.abs(d) < 1e-12) return false;
  const u = ((b[2]! - c[2]!) * (x - c[0]!) + (c[0]! - b[0]!) * (z - c[2]!)) / d;
  const v = ((c[2]! - a[2]!) * (x - c[0]!) + (a[0]! - c[0]!) * (z - c[2]!)) / d;
  return u >= -1e-9 && v >= -1e-9 && 1 - u - v >= -1e-9;
}
/** How many faces of a list lie over a point, and whether the point is covered (a crack of 6 mm aside). */
function coverage(tris: readonly Tri[]): (x: number, z: number) => { covered: boolean; twice: boolean } {
  const e = 6e-5;
  const count = (x: number, z: number): number => tris.filter((t) => inside(t, x, z)).length;
  return (x, z) => {
    const n = [count(x, z), count(x + e, z), count(x - e, z), count(x, z + e), count(x, z - e)];
    return { covered: n.some((k) => k >= 1), twice: n.filter((k) => k >= 2).length >= 3 };
  };
}

describe("the highway's cells at each valley's span", () => {
  for (const seed of SEEDS) {
    it(`leave the span to the bridge: no face of the highway's paving over it, at either level (world ${seed})`, () => {
      const w = highwayWorld(seed);
      let faces = 0;
      for (const k of FAR_VALLEYS) {
        const b = bridgeAt(seed, k);
        for (let cell = Math.floor((b.zA - 20) / HIGHWAY_CELL); cell <= Math.floor((b.zB + 20) / HIGHWAY_CELL); cell++) {
          for (const lod of [0, 1] as const) {
            const arrays = highwayCell(w, cell, lod);
            if (arrays === null) continue;
            for (const t of upTriangles(arrays)) {
              const zs = t.p.map((q) => q[2]);
              expect(Math.min(...zs) >= b.zB - 1e-3 || Math.max(...zs) <= b.zA + 1e-3, `valley ${k} cell ${cell} lod ${lod}: a face of the paving over the span, z ${zs.map((v) => v.toFixed(2)).join(" ")}`).toBe(true);
              faces++;
            }
          }
        }
      }
      expect(faces).toBeGreaterThan(400);
    }, 60_000);
  }

  for (const seed of [20261121, 7]) {
    it(`meet the bridge's own asphalt at both abutments with no gap and nothing twice (world ${seed})`, () => {
      const g = townGround(seed);
      const w = highwayWorld(seed);
      for (const k of FAR_VALLEYS) {
        const b = bridgeAt(seed, k);
        const cells: Tri[] = [];
        for (let cell = Math.floor((b.zA - 20) / HIGHWAY_CELL); cell <= Math.floor((b.zB + 20) / HIGHWAY_CELL); cell++) {
          const a = highwayCell(w, cell, 0);
          if (a !== null) cells.push(...upTriangles(a));
        }
        const deck = bridgeArrays(worldOf(seed, b), 0);
        const asphalt = coverage([...cells, ...upTriangles(deck.flat as MeshArrays)].filter((t) => isColour(t, ASPHALT)));
        let samples = 0;
        for (const end of [b.zA, b.zB]) {
          for (let z = end - 6 + 0.0123; z < end + 6; z += 0.37) {
            const half = z >= b.zA && z <= b.zB ? ROAD_BED_HALF - 0.25 : 3.5 - 0.25;
            for (let u = -half + 0.0071; u <= half; u += 0.53) {
              expect(asphalt(g.roadX(z) + u, z), `valley ${k}: the asphalt at z ${z.toFixed(2)}, ${u.toFixed(2)} m from the centre line`).toEqual({ covered: true, twice: false });
              samples++;
            }
          }
        }
        expect(samples).toBeGreaterThan(300);
      }
    }, 120_000);
  }
});

describe("the bridge at each valley, built", () => {
  it("is finite, over its span alone, at the grade line's height, with a vertex count inside the town bridge's budget at both levels", () => {
    for (const seed of SEEDS) {
      for (const k of VALLEYS) {
        const b = bridgeAt(seed, k);
        const near = bridgeArrays(worldOf(seed, b), 0);
        const far = bridgeArrays(worldOf(seed, b), 1);
        for (const a of [near, far]) {
          expect(a.flat, `seed ${seed} valley ${k}`).not.toBeNull();
          expect(a.solid, `seed ${seed} valley ${k}`).not.toBeNull();
          const flat = a.flat as MeshArrays;
          for (let i = 0; i < flat.positions.length; i += 3) {
            const x = flat.positions[i] as number;
            const y = flat.positions[i + 1] as number;
            const z = flat.positions[i + 2] as number;
            expect(Number.isFinite(x + y + z)).toBe(true);
            expect(z).toBeGreaterThanOrEqual(b.zA - 1e-3);
            expect(z).toBeLessThanOrEqual(b.zB + 1e-3);
            expect(Math.abs(x - b.centreX(z))).toBeLessThanOrEqual(BRIDGE_HALF + 1e-3);
            expect(y - roadGradeAt(seed, z).h).toBeGreaterThanOrEqual(0.005);
            expect(y - roadGradeAt(seed, z).h).toBeLessThan(0.06);
          }
        }
        const count = (a: { flat: MeshArrays | null; solid: MeshArrays | null }): number => (a.flat?.positions.length ?? 0) / 3 + (a.solid?.positions.length ?? 0) / 3;
        expect(count(near), `seed ${seed} valley ${k}: near`).toBeLessThan(70_000);
        expect(count(far), `seed ${seed} valley ${k}: far`).toBeLessThan(12_000);
        expect(count(far)).toBeLessThan(count(near));
        expect(gpuBytes(near.flat as MeshArrays)).toBeGreaterThan(0);
        process.stderr.write(`bridge seed ${seed} valley ${k} (${(b.zB - b.zA).toFixed(0)} m): near ${count(near)} vertices, far ${count(far)}\n`);
      }
    }
  }, 120_000);

  it("is the same built twice", () => {
    const b = bridgeAt(20261121, -1);
    const a = bridgeArrays(worldOf(20261121, b), 0);
    const c = bridgeArrays(worldOf(20261121, b), 0);
    expect(c.flat?.positions).toEqual(a.flat?.positions);
    expect(c.solid?.positions).toEqual(a.solid?.positions);
  });

  /** The patches of the faces that look the same way, overlap by 25 cm^2 or more and lie within `gap` metres of one plane: the finder of `townFaces.ts` with the gap given. Flat ground of two ranks is held apart by the rank, and so are standing faces of two ranks of paint. */
  function within(tris: FaceTri[], gap: number): { found: ReturnType<typeof patchesOf>; flat: number } {
    const pairs = nearPairs(tris, gap, 1e-6).filter((q) => q.gap < gap && !alike(q.a, q.b, q.area));
    const ground = (q: NearPair): boolean => q.a.layer === "flat" && q.b.layer === "flat";
    const painted = (q: NearPair): boolean => q.a.layer !== "flat" && q.b.layer !== "flat" && q.a.paint !== q.b.paint;
    const found = patchesOf(pairs.filter((q) => !ground(q) && !painted(q)), tris).filter((p) => p.area >= RULE.area);
    const flat = patchesOf(pairs.filter((q) => ground(q) && q.a.rank === q.b.rank), tris).filter((p) => p.area >= RULE.area).length;
    return { found, flat };
  }

  it("holds the depth buffer's rules: no two faces that look the same way, overlap and lie within 3 mm, at both levels (and the town's own 2 cm at the near one)", () => {
    for (const seed of SEEDS) {
      for (const k of FAR_VALLEYS) {
        for (const lod of [0, 1] as const) {
          const a = bridgeArrays(worldOf(seed, bridgeAt(seed, k)), lod);
          const tris = faceTrianglesOf(a.flat as MeshArrays, "flat");
          faceTrianglesOf(a.solid as MeshArrays, "solid", tris);
          const close = within(tris, 0.003);
          expect(close.found.map((f) => where(f, seed, `valley ${k} lod ${lod}`)).slice(0, 4), `seed ${seed} valley ${k} lod ${lod}`).toEqual([]);
          expect(close.flat, `seed ${seed} valley ${k} lod ${lod}: flat faces of one rank`).toBe(0);
          if (lod === 0) {
            const faces: TownFaces = { tris, seed, detail: "full", vertices: 0, triangles: tris.length };
            const { found, flat } = unsafePatches(faces, terrainOf(seed), 0);
            expect(found.map((f) => where(f.patch, seed, `valley ${k} lod ${lod}`)).slice(0, 4), `seed ${seed} valley ${k}`).toEqual([]);
            expect(flat).toBe(0);
          }
        }
      }
    }
  }, 120_000);
});

describe("the streamed bridges", () => {
  it("are the ones within reach of the camera's z, found by arithmetic: the town's, a far valley's, and none on the open road", () => {
    const seed = 20261121;
    const town = bridgeAt(seed, 0);
    const far = bridgeAt(seed, 1);
    expect(bridgesNear(seed, town.centreX(town.axisZ), town.axisZ, BUILD_REACH)).toContain(town);
    const mid = (far.zA + far.zB) / 2;
    expect(bridgesNear(seed, far.centreX(mid), mid, BUILD_REACH)).toEqual([far]);
    // Beside the span, within the reach; far from it, not.
    expect(bridgesNear(seed, far.centreX(mid) - 600, mid + 500, BUILD_REACH)).toEqual([far]);
    expect(bridgesNear(seed, far.centreX(mid), far.zB + BUILD_REACH + 50, BUILD_REACH)).toEqual([]);
    expect(bridgesNear(seed, far.centreX(mid), (far.zB + bridgeAt(seed, 2).zA) / 2, BUILD_REACH)).toEqual([]);
    // Over a valley the camera has never been near: another world's, made on asking.
    const other = bridgeAt(7, -2);
    expect(bridgesNear(7, other.centreX(other.axisZ), other.axisZ, BUILD_REACH)).toEqual([other]);
  });
});

describe("the lamps of the bridges", () => {
  it("are the town bridge's alone in the world's list, and a far bridge enters it only by the four nearest the eye, within the lamps' reach", () => {
    for (const seed of [20261121, 7]) {
      const all = bridgeLamps(seed);
      expect(all.length).toBeGreaterThan(0);
      for (const k of FAR_VALLEYS) {
        const b = bridgeAt(seed, k);
        const mid = (b.zA + b.zB) / 2;
        // The whole list of the world holds no lamp of a far bridge.
        for (const l of all) expect(Math.abs(l.z - mid) > (b.zB - b.zA) / 2 + 1, `seed ${seed}: a lamp of valley ${k} in the world's list`).toBe(true);
        // On the deck at night: four lamps of that bridge, the nearest.
        const near = [...nearestBridgeLamps(seed, b.centreX(mid), b.gradeAt(mid) + 1.7, mid)];
        expect(near.length, `seed ${seed} valley ${k}`).toBe(BRIDGE_LAMPS_MAX);
        for (const l of near) expect(l.z).toBeGreaterThanOrEqual(b.zA - 30);
        for (const l of near) expect(l.z).toBeLessThanOrEqual(b.zB + 30);
        // From beyond the reach of the span: none. A far bridge costs no lamp.
        const beyond = nearestBridgeLamps(seed, b.centreX(b.zB), b.gradeAt(b.zB) + 1.7, b.zB + LAMP_REACH + 200);
        expect(beyond.length, `seed ${seed} valley ${k}`).toBe(0);
        expect(nearestBridgeLamps(seed, b.centreX(b.zA), 5, b.zA - LAMP_REACH - 200).length).toBe(0);
      }
    }
  });

  it("leave the town bridge's own list as it was", () => {
    const seed = 20261121;
    const b = worldSpans(seed)[0] as Bridge;
    const mid = (b.zA + b.zB) / 2;
    expect(nearestBridgeLamps(seed, b.centreX(mid), b.gradeAt(mid) + 1.7, mid).length).toBe(BRIDGE_LAMPS_MAX);
  });
});
