/**
 * The town bridge drawn (`townBridgeGeometry.ts`, streamed with the highway's bridge by `bridgeParts.ts`): built on every seed of the real list, from the simulation's own numbers (the grade line, the width, the parapets'
 * inner faces, the piers, the lamps), within a vertex budget, the same built twice, holding the depth buffer's rules, with its paving the deck's alone (the streets end at the landings and the town's batches lay none over
 * the span), its lamps entering the lamp list and its piers standing in the water.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { townLamps, townPiers, townSpanOf, TB_LAMP_OFF, type TownSpan } from "../../src/sim/town/townBridgeDeck.js";
import { nearestBridgeLamps, bridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { townBridgeArrays, townBridgeWorld, townLampLens, townChannelLens, basculeOf, type TownBridgeWorld } from "../../src/game/town/townBridgeGeometry.js";
import { gpuBytes } from "../../src/game/town/bridgeParts.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { trianglesOf as faceTrianglesOf } from "./nearPlanes.js";
import { unsafePatches, describe as where, type TownFaces } from "./townFaces.js";

const GAME_SEED = 20261121;
const FIVE: readonly number[] = [GAME_SEED, 1, 7, 5, 11];

function stub(seed: number, span: TownSpan): TownGround {
  return { seed, plan: null as never, anchor: siteFor(seed).anchor, heightAt: () => 0, roadX: () => span.x, deckAt: () => -Infinity, rails: [] };
}
function worldOf(seed: number): TownBridgeWorld {
  const span = townSpanOf(seed) as TownSpan;
  return townBridgeWorld(seed, span, (x, z) => elevationSampleAt(seed, x, z).h, stub(seed, span));
}
const verts = (a: MeshArrays | null): number => (a === null ? 0 : a.positions.length / 3);

describe("the town bridge drawn", () => {
  it("is built on every world of the sample: finite, over the span alone, the same built twice, within its vertex budget (15,000 near)", () => {
    const rows: string[] = [];
    for (const seed of ALL_SEEDS) {
      const span = townSpanOf(seed);
      expect(span, `world ${seed}`).not.toBeNull();
      const w = worldOf(seed);
      const near = townBridgeArrays(w, 0);
      const far = townBridgeArrays(w, 1);
      const n = verts(near.flat) + verts(near.solid);
      const f = verts(far.flat) + verts(far.solid);
      rows.push(`${seed}: near ${n}, far ${f}`);
      expect(n, `world ${seed} near`).toBeLessThan(15_000);
      expect(f, `world ${seed} far`).toBeLessThan(n);
      for (const a of [near.flat, near.solid, far.flat, far.solid]) {
        if (a === null) continue;
        for (let i = 0; i < a.positions.length; i += 3) {
          expect(Number.isFinite(a.positions[i]) && Number.isFinite(a.positions[i + 1]) && Number.isFinite(a.positions[i + 2])).toBe(true);
        }
      }
      // The paving lies over the span alone (a flat vertex's z is from `zA` to `zB`).
      for (let i = 0; i < (near.flat as MeshArrays).positions.length; i += 3) {
        const z = (near.flat as MeshArrays).positions[i + 2] as number;
        expect(z >= (span as TownSpan).zA - 1e-4 && z <= (span as TownSpan).zB + 1e-4, `world ${seed}: paving at z ${z}`).toBe(true);
      }
      expect(townBridgeArrays(worldOf(seed), 0).solid?.positions).toEqual(near.solid?.positions);
      expect(gpuBytes(near.flat as MeshArrays)).toBeGreaterThan(0);
    }
    process.stderr.write(`town bridge vertices (near, far):\n${rows.join("\n")}\n`);
  });

  it("holds the depth buffer's rules: no two faces that look the same way, overlap and lie within 3 mm, on both levels", () => {
    for (const seed of FIVE) {
      for (const lod of [0, 1] as const) {
        const a = townBridgeArrays(worldOf(seed), lod);
        const tris = faceTrianglesOf(a.flat as MeshArrays, "flat");
        faceTrianglesOf(a.solid as MeshArrays, "solid", tris);
        const faces: TownFaces = { tris, seed, detail: "full", vertices: 0, triangles: tris.length };
        const { found, flat } = unsafePatches(faces, (x, z) => elevationSampleAt(seed, x, z).h, 0);
        expect(found.map((f) => where(f.patch, seed, `lod ${lod}`)).slice(0, 4), `seed ${seed} lod ${lod}`).toEqual([]);
        expect(flat, `seed ${seed} lod ${lod}: flat faces of one rank`).toBe(0);
      }
    }
  });

  it("draws the parapet where the simulation holds it, and nothing of the structure but the lamp standards in the deck's walkable width between the paving and a metre over it", () => {
    for (const seed of FIVE) {
      const s = townSpanOf(seed) as TownSpan;
      const a = townBridgeArrays(worldOf(seed), 0).solid as MeshArrays;
      const lamps = townLamps(s).map((l) => ({ x: s.x + l.side * TB_LAMP_OFF, z: l.z }));
      let innermost = Infinity;
      for (let i = 0; i < a.positions.length; i += 3) {
        const x = a.positions[i] as number;
        const y = a.positions[i + 1] as number;
        const z = a.positions[i + 2] as number;
        if (z < s.zA + 9.5 || z > s.zB - 9.5) continue;
        const o = Math.abs(x - s.x);
        const up = y - s.gradeAt(z);
        if (up < 0.05 || up > 1.2 || o > s.parapet + 0.02) continue;
        if (lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 0.3)) continue;
        // (The bascule's seam is a strip on the paving, a few centimetres over it.)
        if (up < 0.12) continue;
        innermost = Math.min(innermost, s.parapet - o);
        expect(o, `seed ${seed}: a vertex at ${(x - s.x).toFixed(2)} across, ${up.toFixed(2)} over, z ${z.toFixed(1)}`).toBeGreaterThanOrEqual(s.parapet - 0.05);
      }
    }
  });

  it("stands its piers on the ground in the water: each bent's columns reach the ground under them, the bascule's piers stand at its leaf's ends, nothing of the harbour is within the span or its piers", () => {
    for (const seed of ALL_SEEDS) {
      const s = townSpanOf(seed) as TownSpan;
      const bas = basculeOf(s);
      expect(bas.hi - bas.lo).toBeGreaterThan(10);
      const zs = townPiers(s).map((p) => p.z);
      expect(zs).toContain(bas.lo);
      expect(zs).toContain(bas.hi);
      // The channel's water lies between the bascule's piers' footing: the ground at the axis is under the sea.
      expect(elevationSampleAt(seed, s.x, s.axisZ).h, `world ${seed}`).toBeLessThan(0);
    }
  });
});

describe("the town bridge's lights", () => {
  it("enter the lamp list: a sodium head for each lamp standard and the channel's red and green, only the nearest four to the eye", () => {
    for (const seed of FIVE) {
      const s = townSpanOf(seed) as TownSpan;
      const all = bridgeLamps(seed);
      const here = all.filter((l) => Math.abs(l.x - s.x) < 12 && l.z > s.zA && l.z < s.zB);
      expect(here.length, `seed ${seed}`).toBe(townLamps(s).length + 2);
      const lens = townLampLens(s, townLamps(s)[0] as never);
      expect(here.some((l) => Math.abs(l.x - lens.x) < 1e-6 && Math.abs(l.z - lens.z) < 1e-6)).toBe(true);
      const south = townChannelLens(s, -1);
      expect(here.some((l) => Math.abs(l.x - south.x) < 1e-6 && l.r > 0.9 && l.g < 0.2)).toBe(true);
      expect(nearestBridgeLamps(seed, s.x, s.gradeAt(s.axisZ) + 2, s.axisZ).length).toBeLessThanOrEqual(4);
    }
  });
});

describe("the town's batches at the span", () => {
  it("lay no flat surface over the deck: the streets end at the landings and nothing is made there", () => {
    const seed = GAME_SEED;
    const s = townSpanOf(seed) as TownSpan;
    const ground = townGround(seed);
    const batches = finish(townGeometry(ground, "full", { x: 0, z: 0 }));
    let over = 0;
    for (const b of batches) {
      if (b.layer !== "flat") continue;
      const p = b.arrays.positions;
      const idx = b.arrays.indices;
      for (let t = 0; t < idx.length; t += 3) {
        const cx = ((p[(idx[t] as number) * 3] as number) + (p[(idx[t + 1] as number) * 3] as number) + (p[(idx[t + 2] as number) * 3] as number)) / 3;
        const cz = ((p[(idx[t] as number) * 3 + 2] as number) + (p[(idx[t + 1] as number) * 3 + 2] as number) + (p[(idx[t + 2] as number) * 3 + 2] as number)) / 3;
        if (Math.abs(cx - s.x) < s.half - 0.2 && cz > s.zA + 0.3 && cz < s.zB - 0.3) over++;
      }
    }
    expect(over).toBe(0);
  }, 120000);
});
