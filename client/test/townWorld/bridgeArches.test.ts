/**
 * The bridge's two tied arches and four pier houses (`archRule.ts`, `bridgeArches.ts`, `bridgeStructure.ts`): the rule that says which spans carry an arch, over the 41 worlds; the ribs on the parapet's line; nothing of them in the roadway or the sidewalk's width
 * or under 5.5 m; three to five struts; the lamps carried by the arch where a pole would stand in a rib; the vertex budgets of each level; and the far level holding the arches (they are the silhouette).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { BRIDGE_PARAPET, bascule, bridgePiers, worldSpans, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { ARCH, RIB_IN, archAt, archesOf, ribBounds } from "../../src/game/town/archRule.js";
import { RIB_PIECES_LEAST, arches, strutZs } from "../../src/game/town/bridgeArches.js";
import { bridgeArrays, bridgeWorld } from "../../src/game/town/bridgeGeometry.js";
import { STRUCT, lampStands, pierHouses, supportsOf, type StructEnv } from "../../src/game/town/bridgeStructure.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import type { TownGround } from "../../src/game/town/townTypes.js";
import { SEEDS } from "../town/sites.js";

const GAME_SEED = 20261121;
const ALL: readonly number[] = [...SEEDS, 2234311469];

function stub(seed: number): TownGround {
  return { seed, plan: null as never, anchor: siteFor(seed).anchor, heightAt: () => 0, roadX: (z) => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}
const bridgeOf = (seed: number): Bridge => worldSpans(seed)[0] as Bridge;
const terrainOf = (seed: number) => (x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/** The arches alone, built at a level: their arrays. */
function archArrays(seed: number, lod: 0 | 1): MeshArrays {
  const m = new MeshBuilder();
  const env: StructEnv = { b: bridgeOf(seed), lod, solid: m, terrain: terrainOf(seed) };
  const it = arches(env);
  for (;;) if (it.next().done === true) break;
  return m.finish();
}

describe("the arches' rule", () => {
  it("gives each side of the bascule one arch from a support to a support: over the bay beside the bascule where it is 30 m or more, else over it and the next, in every one of the 41 worlds", () => {
    const rows: string[] = [];
    let one = 0;
    let two = 0;
    for (const seed of ALL) {
      const b = bridgeOf(seed);
      const bs = bascule(b);
      expect(bs, `seed ${seed} has a bascule`).not.toBeNull();
      const as = archesOf(b);
      expect(as.length, `seed ${seed}`).toBe(2);
      const sup = supportsOf(b);
      for (const a of as) {
        expect(sup.some((z) => Math.abs(z - a.z0) < 1e-9), `seed ${seed}: the arch begins on a support`).toBe(true);
        expect(sup.some((z) => Math.abs(z - a.z1) < 1e-9), `seed ${seed}: the arch ends on a support`).toBe(true);
        // One end is a bascule pier, and no support but the bay's own lies between the ends when the arch spans one bay.
        const inside = sup.filter((z) => z > a.z0 + 1e-6 && z < a.z1 - 1e-6).length;
        expect(inside, `seed ${seed}`).toBe(a.bays - 1);
        expect(Math.abs(a.z0 - (bs as NonNullable<typeof bs>).hi) < 1e-9 || Math.abs(a.z1 - (bs as NonNullable<typeof bs>).lo) < 1e-9, `seed ${seed}: beside the bascule`).toBe(true);
        const bay = a.span / a.bays;
        if (a.bays === 1) expect(bay >= ARCH.MIN_SPAN || sup.filter((z) => z >= (a.side === "south" ? b.zA : (bs as NonNullable<typeof bs>).hi) - 1e-6 && z <= (a.side === "south" ? (bs as NonNullable<typeof bs>).lo : b.zB) + 1e-6).length === 2, `seed ${seed}: one bay of ${bay.toFixed(1)} m`).toBe(true);
        else expect(bay, `seed ${seed}: two bays, each under the least span`).toBeLessThan(ARCH.MIN_SPAN);
        expect(a.rise).toBeGreaterThanOrEqual(ARCH.RISE_MIN);
        expect(a.rise).toBeLessThanOrEqual(ARCH.RISE_MAX);
        if (a.bays === 1) one++;
        else two++;
      }
      rows.push(`seed ${String(seed).padStart(10)}: ${as.map((a) => `${a.side} ${a.bays} bay${a.bays > 1 ? "s" : ""}, ${a.span.toFixed(1)} m, rise ${a.rise.toFixed(1)} m, ${a.struts.length} struts`).join("; ")}`);
    }
    if (process.env.G9B_TALLY) console.info(`${rows.join("\n")}\none-bay arches ${one}, two-bay arches ${two}`);
    expect(one + two).toBe(82);
  });

  it("ties each arch with three struts (five over 40 m), the end two portals whose underside is at least 5.5 m over the roadway", () => {
    for (const seed of ALL) {
      const b = bridgeOf(seed);
      for (const a of archesOf(b)) {
        const want = a.span > ARCH.STRUT_MORE ? 5 : 3;
        expect(a.struts.length, `seed ${seed}`).toBe(want);
        const zs = strutZs(b, a);
        expect(zs.length).toBe(want);
        for (let k = 0; k < zs.length; k++) {
          const z = zs[k] as number;
          expect(z, `seed ${seed}`).toBeGreaterThan(a.z0);
          expect(z).toBeLessThan(a.z1);
          if (k === 0 || k === zs.length - 1) expect(ribBounds(a, z).axis - ARCH.PORTAL_DEPTH / 2 - ARCH.PORTAL_KNEE, `seed ${seed}: portal at ${z.toFixed(1)}`).toBeGreaterThanOrEqual(ARCH.CLEAR - 1e-9);
        }
      }
    }
  });
});

describe("the arches drawn", () => {
  for (const seed of [GAME_SEED, 1, 22, 12, 7]) {
    for (const lod of [0, 1] as const) {
      it(`stands the ribs on the parapet's line within 5 cm at every station, and nothing of them in the roadway or the sidewalk's width or under 5.5 m (seed ${seed}, level ${lod})`, () => {
        const b = bridgeOf(seed);
        const a = archArrays(seed, lod);
        let ribFaces = 0;
        let lowest = Infinity;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const x = a.positions[i * 3] as number;
          const y = a.positions[i * 3 + 1] as number;
          const z = a.positions[i * 3 + 2] as number;
          const o = Math.abs(x - b.centreX(z));
          const up = y - b.gradeAt(z);
          // A rib's inner face: a vertex facing across the road from a rib's inner side (normal along x, inboard).
          const nx = a.normals[i * 3] as number;
          if (Math.abs(nx) > 0.95 && o < BRIDGE_PARAPET + 0.06 && up > 1.5 && o > BRIDGE_PARAPET - 0.06) {
            expect(Math.abs(o - BRIDGE_PARAPET), `seed ${seed}: a rib's inner face at z ${z.toFixed(2)}`).toBeLessThanOrEqual(0.05);
            ribFaces++;
          }
          // Inside the sidewalk's width (the parapet's line less 5 cm) nothing is lower than 5.5 m.
          if (o < BRIDGE_PARAPET - 0.05) lowest = Math.min(lowest, up);
        }
        expect(ribFaces, `seed ${seed}`).toBeGreaterThan(20);
        expect(lowest, `seed ${seed}: the lowest of the arches over the roadway and the sidewalk`).toBeGreaterThanOrEqual(ARCH.CLEAR - 1e-6);
        // The ribs stand where the table says: their inner face RIB_IN from the centre line.
        expect(RIB_IN - BRIDGE_PARAPET).toBeLessThanOrEqual(0.05);
      });
    }
  }

  for (const lod of [0, 1] as const) {
    it(`sweeps each rib as a curve of at least 16 straight pieces (a station at the crown), and gives each end portal a stepped haunch at each corner (level ${lod})`, () => {
      for (const seed of [GAME_SEED, 1, 22, 5, 12]) {
        const b = bridgeOf(seed);
        const arr = archArrays(seed, lod);
        for (const a of archesOf(b)) {
          // The stations of a rib's top face: the distinct z of the vertices that stand at the rib's own extrados over the paving, across the rib's width.
          const zs = new Set<number>();
          for (let i = 0; i < arr.positions.length / 3; i++) {
            const x = arr.positions[i * 3] as number;
            const y = arr.positions[i * 3 + 1] as number;
            const z = arr.positions[i * 3 + 2] as number;
            if (z < a.z0 - ARCH.OVER - 2e-3 || z > a.z1 + ARCH.OVER + 2e-3) continue;
            const o = Math.abs(x - b.centreX(z));
            if (o < RIB_IN - 1e-3 || o > RIB_IN + ARCH.RIB_WIDTH + 1e-3) continue;
            if (Math.abs(y - b.gradeAt(z) - ribBounds(a, z).hi) < 2e-3) zs.add(Math.round(z * 100));
          }
          expect(zs.size - 1, `seed ${seed} level ${lod}: the ${a.side} arch's rib pieces`).toBeGreaterThanOrEqual(RIB_PIECES_LEAST);
          expect([...zs].some((q) => Math.abs(q / 100 - (a.z0 + a.span / 2)) < 0.02), `seed ${seed}: a station at the crown`).toBe(true);
          // The portals' haunches: under each portal's lintel, at each end, ARCH.HAUNCH_STEPS boxes stepping down by a third of PORTAL_KNEE each and no lower than it.
          for (const z of [strutZs(b, a)[0] as number, strutZs(b, a)[a.struts.length - 1] as number]) {
            const axis = ribBounds(a, z).axis;
            const lintel = b.gradeAt(z) + axis - ARCH.PORTAL_DEPTH / 2;
            const levels = new Set<number>();
            for (let i = 0; i < arr.positions.length / 3; i++) {
              const zz = arr.positions[i * 3 + 2] as number;
              if (Math.abs(zz - z) > ARCH.PORTAL_ALONG / 2) continue;
              const o = Math.abs((arr.positions[i * 3] as number) - b.centreX(z));
              if (o < RIB_IN - ARCH.HAUNCH_REACH - 0.01 || o > RIB_IN + 0.3) continue;
              const down = lintel - (arr.positions[i * 3 + 1] as number);
              if (down > 0.04 && down < ARCH.PORTAL_KNEE + 0.01 && (arr.normals[i * 3 + 1] as number) < -0.9) levels.add(Math.round(down * 100));
            }
            expect(levels.size, `seed ${seed} level ${lod}: the portal at z ${z.toFixed(1)} has a stepped haunch (underside levels ${[...levels].join(",")})`).toBeGreaterThanOrEqual(ARCH.HAUNCH_STEPS);
          }
        }
      }
    });
  }

  it("keeps the bridge within the vertex budgets of each level (70,000 near, 12,000 far) and the far level holds the arches (their crowns)", () => {
    for (const seed of [GAME_SEED, 1, 22]) {
      const b = bridgeOf(seed);
      const w = bridgeWorld(seed, b, stub(seed), terrainOf(seed));
      const near = bridgeArrays(w, 0);
      const far = bridgeArrays(w, 1);
      const n = ((near.flat?.positions.length ?? 0) + (near.solid?.positions.length ?? 0)) / 3;
      const f = ((far.flat?.positions.length ?? 0) + (far.solid?.positions.length ?? 0)) / 3;
      if (process.env.G9B_TALLY) console.info(`seed ${seed}: near ${n} vertices, far ${f}`);
      expect(n, `seed ${seed}`).toBeLessThanOrEqual(70_000);
      expect(f, `seed ${seed}`).toBeLessThanOrEqual(12_000);
      const solid = far.solid as MeshArrays;
      for (const a of archesOf(b)) {
        let top = -Infinity;
        for (let i = 0; i < solid.positions.length / 3; i++) {
          const z = solid.positions[i * 3 + 2] as number;
          if (z < a.z0 || z > a.z1) continue;
          top = Math.max(top, (solid.positions[i * 3 + 1] as number) - b.gradeAt(z));
        }
        expect(top, `seed ${seed}: the far level's highest point over the ${a.side} arch`).toBeGreaterThanOrEqual(a.rise - 0.01);
      }
    }
  });

  it("builds four pier houses, two at each bascule pier, outside the ribs", () => {
    for (const seed of ALL) {
      const b = bridgeOf(seed);
      const hs = pierHouses(b);
      expect(hs.length).toBe(4);
      for (const h of hs) expect(Math.abs(h.x - b.centreX(h.z)) - STRUCT.HOUSE_ACROSS, `seed ${seed}`).toBeGreaterThan(7.6 + 0.4);
      const bs = bascule(b) as NonNullable<ReturnType<typeof bascule>>;
      expect(hs.filter((h) => Math.abs(h.z - bs.lo) < 1e-9).length).toBe(2);
      expect(hs.filter((h) => Math.abs(h.z - bs.hi) < 1e-9).length).toBe(2);
    }
  });
});

describe("the lamps beside the arches", () => {
  it("keep their stations and their height: a lamp on a post inside an arch is carried by the arch (hanger, rib or rib's top), and none stands as a pole inside a rib", () => {
    let carried = 0;
    for (const seed of ALL) {
      const b = bridgeOf(seed);
      for (const s of lampStands(b)) {
        const a = archAt(b, s.z, 0.45);
        if (a === null) expect(s.mount, `seed ${seed}`).toBe("pole");
        else {
          expect(s.mount, `seed ${seed}: lamp at ${s.z.toFixed(2)} inside an arch`).not.toBe("pole");
          carried++;
        }
      }
      expect(bridgePiers(b).length).toBeGreaterThan(2);
    }
    expect(carried).toBeGreaterThan(20);
  });
});
