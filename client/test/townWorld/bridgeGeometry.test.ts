/**
 * The highway's bridge drawn (`bridgeGeometry.ts`, `bridgeParts.ts`): the deck is built on every seed of the real list, its paving is the span's alone and meets the highway's paving at
 * the abutments with no gap and nothing twice, the highway's strip and cells leave the span bare, the piers stand on the ground, and the two layers hold the depth buffer's rules.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { BRIDGE_HALF, BRIDGE_PARAPET, bascule, bridgePiers, pylonBoxes, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { STRUCT, lampStands, postStations, supportsOf } from "../../src/game/town/bridgeStructure.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { bridgeArrays, bridgeWorld, type BridgeWorld } from "../../src/game/town/bridgeGeometry.js";
import { bridgeLodFor, distanceToBridge, gpuBytes } from "../../src/game/town/bridgeParts.js";
import { HIGHWAY_CELL, highwayCell, highwayWorld } from "../../src/game/town/highwayCells.js";
import { highwayGeometry } from "../../src/game/town/highwayGeometry.js";
import { worldJunctions } from "../../src/game/town/junctionWorld.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { ASPHALT } from "../../src/game/town/palette.js";
import { Surface, forgetMarks } from "../../src/game/town/surface.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";
import { SEEDS } from "../town/sites.js";
import { trianglesOf as faceTrianglesOf } from "./nearPlanes.js";
import { describe as where, unsafePatches, type TownFaces } from "./townFaces.js";

const GAME_SEED = 20261121;
const ALL: readonly number[] = [...SEEDS, 2234311469];

/** A ground that stands in for the town's where only the road's frame, the anchor and the heights are read. */
function stub(seed: number): TownGround {
  return { seed, plan: null as never, anchor: siteFor(seed).anchor, heightAt: () => 0, roadX: (z) => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

function worldOf(seed: number, ground: TownGround = stub(seed)): BridgeWorld {
  return bridgeWorld(seed, worldSpans(seed)[0] as Bridge, ground, (x, z) => elevationSampleAt(seed, x, z).h);
}

type Tri = { p: [number, number, number][]; c: [number, number, number] };
function upTriangles(a: MeshArrays): Tri[] {
  const out: Tri[] = [];
  const pos = (i: number): [number, number, number] => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number];
  for (let t = 0; t < a.indices.length; t += 3) {
    const i0 = a.indices[t] as number;
    if ((a.normals[i0 * 3 + 1] as number) < 0.9) continue;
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
function distance(t: Tri, x: number, z: number): number {
  if (inside(t, x, z)) return 0;
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = t.p[k] as number[];
    const b = t.p[(k + 1) % 3] as number[];
    const ex = (b[0] as number) - (a[0] as number);
    const ez = (b[2] as number) - (a[2] as number);
    const l2 = ex * ex + ez * ez;
    const s = l2 > 0 ? Math.max(0, Math.min(1, ((x - (a[0] as number)) * ex + (z - (a[2] as number)) * ez) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ((a[0] as number) + ex * s), z - ((a[2] as number) + ez * s)));
  }
  return best;
}
const CRACK = 0.006;
/** Whether a face lies over a point (or within `CRACK` of it), and whether most of five points round it have two faces or more. */
function index(tris: readonly Tri[]): (x: number, z: number) => { covered: boolean; twice: boolean } {
  const cells = new Map<string, Tri[]>();
  for (const t of tris) {
    const xs = t.p.map((q) => q[0]);
    const zs = t.p.map((q) => q[2]);
    for (let ix = Math.floor(Math.min(...xs) / 4); ix <= Math.floor(Math.max(...xs) / 4); ix++) {
      for (let iz = Math.floor(Math.min(...zs) / 4); iz <= Math.floor(Math.max(...zs) / 4); iz++) {
        const k = `${ix},${iz}`;
        const list = cells.get(k);
        if (list === undefined) cells.set(k, [t]);
        else list.push(t);
      }
    }
  }
  const here = (x: number, z: number): Tri[] => cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) ?? [];
  const count = (x: number, z: number): number => here(x, z).filter((t) => inside(t, x, z)).length;
  const e = 6e-5;
  return (x, z) => {
    const n = [count(x, z), count(x + e, z), count(x - e, z), count(x, z + e), count(x, z - e)];
    return { covered: n.some((k) => k >= 1) || here(x, z).some((t) => distance(t, x, z) <= CRACK), twice: n.filter((k) => k >= 2).length >= 3 };
  };
}

describe("the bridge drawn", () => {
  it("is built on every seed of the real list: finite, over the span alone, at the deck's height, with a pier or two", () => {
    for (const seed of ALL) {
      const b = worldSpans(seed)[0] as Bridge;
      const w = worldOf(seed);
      const a = bridgeArrays(w, 1);
      expect(a.flat, `seed ${seed}`).not.toBeNull();
      expect(a.solid, `seed ${seed}`).not.toBeNull();
      const flat = a.flat as MeshArrays;
      for (let i = 0; i < flat.positions.length; i += 3) {
        const x = flat.positions[i] as number;
        const y = flat.positions[i + 1] as number;
        const z = flat.positions[i + 2] as number;
        expect(Number.isFinite(x + y + z)).toBe(true);
        // Over the span alone (a float32's rounding of a z), within the deck's width, a few centimetres over the grade line.
        expect(z, `seed ${seed}`).toBeGreaterThanOrEqual(b.zA - 1e-3);
        expect(z, `seed ${seed}`).toBeLessThanOrEqual(b.zB + 1e-3);
        expect(Math.abs(x - b.centreX(z)), `seed ${seed}`).toBeLessThanOrEqual(BRIDGE_HALF + 1e-3);
        expect(y - b.gradeAt(z), `seed ${seed}`).toBeGreaterThanOrEqual(0.005);
        expect(y - b.gradeAt(z), `seed ${seed}`).toBeLessThan(0.06);
      }
      const solid = a.solid as MeshArrays;
      let lowest = Infinity;
      for (let i = 0; i < solid.positions.length; i += 3) {
        expect(Number.isFinite((solid.positions[i] as number) + (solid.positions[i + 1] as number) + (solid.positions[i + 2] as number))).toBe(true);
        lowest = Math.min(lowest, solid.positions[i + 1] as number);
      }
      // The deck's girders hang under the grade line (the haunch over a support is `DEPTH_END` deep), and a pier goes further down to the ground under it where the ground is lower.
      expect(lowest, `seed ${seed}`).toBeLessThanOrEqual(roadGradeAt(seed, b.zA).h - STRUCT.DEPTH_END + 1e-3);
      const tall = bridgePiers(b).some((p) => b.gradeAt(p.z) - STRUCT.DEPTH_END - STRUCT.CAP_HEIGHT - elevationSampleAt(seed, p.x, p.z).h >= 1.5);
      if (tall) expect(lowest, `seed ${seed}`).toBeLessThan(roadGradeAt(seed, b.zA).h - STRUCT.DEPTH_END - STRUCT.CAP_HEIGHT - 1);
    }
  });

  it("is the same built twice, and stays within a vertex budget of a plain deck", () => {
    for (const seed of [GAME_SEED, 1, 22]) {
      const w = worldOf(seed);
      const a = bridgeArrays(w, 0);
      const c = bridgeArrays(worldOf(seed), 0);
      expect(c.flat?.positions).toEqual(a.flat?.positions);
      expect(c.solid?.positions).toEqual(a.solid?.positions);
      expect(c.flat?.surface).toEqual(a.flat?.surface);
      const far = bridgeArrays(w, 1);
      const near = (a.flat?.positions.length ?? 0) / 3 + (a.solid?.positions.length ?? 0) / 3;
      const lean = (far.flat?.positions.length ?? 0) / 3 + (far.solid?.positions.length ?? 0) / 3;
      expect(near, `seed ${seed}`).toBeLessThan(70_000);
      expect(lean, `seed ${seed}`).toBeLessThan(12_000);
      expect(lean, `seed ${seed}`).toBeLessThan(near);
      expect(gpuBytes(a.flat as MeshArrays)).toBeGreaterThan(0);
      process.stderr.write(`bridge seed ${seed}: near ${near} vertices, far ${lean}\n`);
    }
  });

  it("holds the depth buffer's rules: no two faces that look the same way, overlap and lie within 2 cm, on the real deck and on a bent one", () => {
    for (const seed of [GAME_SEED, 7, 12]) {
      for (const lod of [0, 1] as const) {
        const a = bridgeArrays(worldOf(seed), lod);
        const tris = faceTrianglesOf(a.flat as MeshArrays, "flat");
        faceTrianglesOf(a.solid as MeshArrays, "solid", tris);
        const faces: TownFaces = { tris, seed, detail: "full", vertices: 0, triangles: tris.length };
        const b = worldSpans(seed)[0] as Bridge;
        const { found, flat } = unsafePatches(faces, (x, z) => elevationSampleAt(seed, x, z).h, 0);
        expect(found.map((f) => where(f.patch, seed, `lod ${lod}`)).slice(0, 4), `seed ${seed} lod ${lod}`).toEqual([]);
        expect(flat, `seed ${seed} lod ${lod}: flat faces of one rank`).toBe(0);
        void b;
      }
    }
  });

  it("stands each pier on the ground: its box reaches from under the girders' seat to under the lowest ground of its footprint, the bascule's two stand at its opening's ends, and the pylons stand outside the deck", () => {
    for (const seed of [GAME_SEED, 1, 7, 22]) {
      const b = worldSpans(seed)[0] as Bridge;
      const a = bridgeArrays(worldOf(seed), 0);
      const solid = a.solid as MeshArrays;
      const bs = bascule(b);
      expect(bs, `seed ${seed}`).not.toBeNull();
      for (const p of bridgePiers(b)) {
        // The solid's vertices within the pier's footprint (its cutwaters included), under the girders' seat: the lowest of them is under the ground there.
        let low = Infinity;
        let high = -Infinity;
        for (let i = 0; i < solid.positions.length; i += 3) {
          const x = solid.positions[i] as number;
          const y = solid.positions[i + 1] as number;
          const z = solid.positions[i + 2] as number;
          if (Math.abs(z - p.z) > STRUCT.CAP_OVER + 1.3 || Math.abs(x - p.x) > 4.2 + STRUCT.CUTWATER + STRUCT.CAP_OVER + Math.abs(b.centreX(p.z + 1) - b.centreX(p.z - 1))) continue;
          if (y > b.gradeAt(p.z) - STRUCT.DEPTH_END + 0.1) continue;
          low = Math.min(low, y);
          high = Math.max(high, y);
        }
        const ground = elevationSampleAt(seed, p.x, p.z).h;
        const height = b.gradeAt(p.z) - STRUCT.DEPTH_END - STRUCT.CAP_HEIGHT - ground;
        if (height >= 0.8) {
          expect(low, `seed ${seed} pier ${p.z}`).toBeLessThan(ground);
          expect(high, `seed ${seed} pier ${p.z}`).toBeGreaterThan(b.gradeAt(p.z) - STRUCT.LEAF_END - STRUCT.CAP_HEIGHT - 0.3);
        }
      }
      // The pylons: outside the deck's edge, tall over the paving.
      for (const p of pylonBoxes(b)) {
        let top = -Infinity;
        for (let i = 0; i < solid.positions.length; i += 3) {
          if (Math.abs((solid.positions[i] as number) - p.x) < p.half && Math.abs((solid.positions[i + 2] as number) - p.z) < p.half) top = Math.max(top, solid.positions[i + 1] as number);
        }
        expect(top - b.gradeAt(p.z), `seed ${seed} pylon ${p.index}`).toBeGreaterThan(11);
      }
    }
  });

  it("draws the parapet where the simulation holds it: nothing of the structure stands within the deck's walkable width between the paving and the head's height, and the rail's inner face is within 5 cm of the parapet's line", () => {
    for (const seed of [GAME_SEED, 7, 12]) {
      for (const lod of [0, 1] as const) {
        const b = worldSpans(seed)[0] as Bridge;
        const a = bridgeArrays(worldOf(seed), lod);
        const solid = a.solid as MeshArrays;
        let nearest = Infinity;
        let inside = 0;
        for (let i = 0; i < solid.positions.length; i += 3) {
          const z = solid.positions[i + 2] as number;
          if (z < b.zA || z > b.zB) continue;
          const o = Math.abs((solid.positions[i] as number) - b.centreX(z));
          const y = (solid.positions[i + 1] as number) - b.gradeAt(z);
          if (y < 0.12 || y > 2.4) continue;
          // The rail's (and the posts', and the balusters') faces: the least across offset of any standing vertex over the paving.
          nearest = Math.min(nearest, o);
          if (o < BRIDGE_PARAPET - 0.05) inside++;
        }
        expect(inside, `seed ${seed} lod ${lod}: vertices of the structure inside the parapet's line`).toBe(0);
        expect(nearest, `seed ${seed} lod ${lod}`).toBeGreaterThanOrEqual(BRIDGE_PARAPET - 0.05);
        expect(nearest, `seed ${seed} lod ${lod}: the rail stands at the parapet`).toBeLessThanOrEqual(BRIDGE_PARAPET + 0.02);
      }
    }
  });

  it("stands lamp standards 24 m apart on both sides, a pole on a pilaster at every eighth post, and the span's posts end exactly at both abutments", () => {
    for (const seed of [GAME_SEED, 1, 22]) {
      const b = worldSpans(seed)[0] as Bridge;
      const stands = lampStands(b);
      expect(stands.length, `seed ${seed}`).toBeGreaterThanOrEqual(12);
      const posts = postStations(b);
      expect(posts[0]).toBe(b.zA);
      expect(posts[posts.length - 1]).toBeCloseTo(b.zB, 9);
      // Over the bascule there are no concrete posts: every post stands outside its opening, and each side's last stands exactly at its pier.
      const bs = bascule(b);
      if (bs !== null) {
        expect(posts.filter((z) => z > bs.lo + 1e-6 && z < bs.hi - 1e-6).length).toBe(0);
        expect(posts.some((z) => Math.abs(z - bs.lo) < 1e-9) && posts.some((z) => Math.abs(z - bs.hi) < 1e-9)).toBe(true);
      }
      const south = stands.filter((s) => s.side < 0).map((s) => s.z);
      // (One gap, across the bascule, is longer: each side of it the standards are 24 m apart.)
      let steady = 0;
      for (let i = 1; i < south.length; i++) {
        const gap = (south[i] as number) - (south[i - 1] as number);
        if (gap > 2 * STRUCT.LAMP_EVERY * STRUCT.POST_PITCH) continue;
        expect(Math.abs(gap - STRUCT.LAMP_EVERY * STRUCT.POST_PITCH), `seed ${seed}`).toBeLessThan(1.5);
        steady++;
      }
      expect(steady).toBeGreaterThanOrEqual(6);
      expect(supportsOf(b)[0]).toBe(b.zA);
    }
  });

  it("is streamed by the camera's place: the nearest point of the span, and the level by distance with room", () => {
    const b = worldSpans(GAME_SEED)[0] as Bridge;
    expect(distanceToBridge(b, roadCenterX(GAME_SEED, 0), 0)).toBe(0);
    expect(distanceToBridge(b, roadCenterX(GAME_SEED, 0) + 30, 0)).toBeCloseTo(30, 9);
    expect(distanceToBridge(b, b.centreX(b.zA), b.zA - 100)).toBeCloseTo(100, 9);
    expect(bridgeLodFor(100, null)).toBe(0);
    expect(bridgeLodFor(310, null)).toBe(1);
    expect(bridgeLodFor(310, 0)).toBe(0);
    expect(bridgeLodFor(345, 0)).toBe(1);
  });
});

describe("the highway's paving at the span", () => {
  /** The highway's strip's own triangles. */
  function stripTris(g: TownGround): Tri[] {
    forgetMarks(g);
    const builder = new MeshBuilder();
    highwayGeometry(g, new Surface(g, () => builder), worldJunctions(g));
    return upTriangles(builder.finish());
  }

  // The strip overlaps the span on seeds 1 (by a metre), 22 (by 95 m) and 12 (it runs across the whole span), and not on the game's seed.
  for (const seed of [GAME_SEED, 1, 22, 12]) {
    it(`leaves the channel bare and meets the bridge's paving at both abutments with no gap and nothing twice (seed ${seed})`, () => {
      const b = worldSpans(seed)[0] as Bridge;
      const g = townGround(seed);
      const w = highwayWorld(seed);
      const first = Math.floor((b.zA - 20) / HIGHWAY_CELL);
      const last = Math.floor((b.zB + 20) / HIGHWAY_CELL);
      const cellTris: Tri[] = [];
      for (let k = first; k <= last; k++) {
        const arrays = highwayCell(w, k, 0);
        if (arrays !== null) cellTris.push(...upTriangles(arrays));
      }
      const highway = [...stripTris(g), ...cellTris];
      // Not a face of the highway's paving over the span: every corner outside it (a float32's rounding of the cut line).
      for (const t of highway) {
        const zs = t.p.map((q) => q[2]);
        expect(Math.min(...zs) >= b.zB - 1e-3 || Math.max(...zs) <= b.zA + 1e-3, `seed ${seed}: a face of the highway's paving over the span, z ${zs.map((v) => v.toFixed(2)).join(" ")}`).toBe(true);
      }
      expect(highway.length).toBeGreaterThan(100);
      // The bridge's own asphalt takes it up from both ends: each asphalt point across the deck is covered, once.
      const deck = bridgeArrays(worldOf(seed, g), 0);
      const asphalt = index([...highway, ...upTriangles(deck.flat as MeshArrays)].filter((t) => isColour(t, ASPHALT)));
      let samples = 0;
      for (const end of [b.zA, b.zB]) {
        for (let z = end - 6 + 0.0123; z < end + 6; z += 0.37) {
          // Over the span the asphalt is the bed's width, outside it the rural road's (the cells' own): inside both, and clear of the ragged edge.
          const half = z >= b.zA && z <= b.zB ? ROAD_BED_HALF - 0.25 : 3.5 - 0.25;
          for (let u = -half + 0.0071; u <= half; u += 0.53) {
            // A stretch's seam, a patch laid over it and a wear mark are other colours; the base asphalt alone is looked at.
            const over = asphalt(g.roadX(z) + u, z);
            expect(over, `seed ${seed}: the asphalt at z ${z.toFixed(2)}, ${u.toFixed(2)} m from the centre line`).toEqual({ covered: true, twice: false });
            samples++;
          }
        }
      }
      expect(samples).toBeGreaterThan(300);
    }, 120_000);
  }
});

describe("the town's own surfaces at the span", () => {
  it("are cut off the deck, the bed and its sidewalks, and left whole beside it", () => {
    const seed = GAME_SEED;
    const b = worldSpans(seed)[0] as Bridge;
    const g = stub(seed);
    const lay = (poly: [number, number][]): MeshArrays | null => {
      const builder = new MeshBuilder();
      new Surface({ ...g, heightAt: () => 9 }, () => builder).flat(poly, 0.01, [0.3, 0.3, 0.3]);
      return builder.vertices > 0 ? builder.finish() : null;
    };
    const z = 20;
    const c = b.centreX(z);
    // Wholly on the sidewalk (past the bed's edge, inside the deck's): nothing.
    expect(lay([[c + 5.7, z], [c + 6.9, z], [c + 6.9, z + 3], [c + 5.7, z + 3]])).toBeNull();
    // Across the deck's edge: the part beyond the deck's side is left.
    const across = lay([[c + 6, z], [c + 9, z], [c + 9, z + 3], [c + 6, z + 3]]);
    expect(across).not.toBeNull();
    for (let i = 0; i < (across as MeshArrays).positions.length; i += 3) expect(((across as MeshArrays).positions[i] as number) - b.centreX((across as MeshArrays).positions[i + 2] as number)).toBeGreaterThan(BRIDGE_HALF - 0.02);
    // Beside the deck, and along the road beyond the span: whole.
    expect(lay([[c + 8, z], [c + 11, z], [c + 11, z + 3], [c + 8, z + 3]])).not.toBeNull();
    const beyond = b.zB + 12;
    expect(lay([[b.centreX(beyond) + 6, beyond], [b.centreX(beyond) + 6.9, beyond], [b.centreX(beyond) + 6.9, beyond + 3], [b.centreX(beyond) + 6, beyond + 3]])).not.toBeNull();
  });
});
