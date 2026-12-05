/**
 * A beach access drawn (`game/town/padGeometry.ts`): its lot's gravel, bench, bin, toilet shed and signs ahead (a wave on the plate, no word), and, since the way down is built, its boarded crossing and stair or path. The vertices
 * of a stop near and far are held between a floor and a cap, a stop built twice is the same arrays in any order, and no two faces that look the same way lie within 2 cm, over the beach accesses of three worlds.
 */
import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { padArrays, signArrays, type MeshArrays } from "../../src/game/town/padGeometry.js";
import { PAD_FULL, PAD_LOW } from "../../src/game/town/padParts.js";
import { deviation } from "./deviation.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padsOf } from "../../src/sim/roadside/pad.js";
import { BEACH } from "../../src/sim/roadside/tunables.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { trianglesOf as nearTriangles, type Tri } from "../townWorld/nearPlanes.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const WORLDS = [SEED, 1, 7];
for (const s of WORLDS) installStops(s, walked(s).table);

/** Vertices a beach access near and far, and a sign near and far, are held between. */
const NEAR = { floor: 1200, cap: 3300 };
const FAR = { floor: 350, cap: 850 };
const SIGN_NEAR = { floor: 170, cap: 230 };
const SIGN_FAR = { floor: 24, cap: 34 };

const verts = (a: MeshArrays | null): number => (a === null ? 0 : a.positions.length / 3);
const beaches = (seed: number): number[] => padsOf(seed).layouts.filter((l) => l.kind === BEACH).map((l) => l.stop);

describe("a beach access's vertices", () => {
  it("stay between a floor and a cap, near and far, and a sign ahead's too, in three worlds", () => {
    const seen: string[] = [];
    let stops = 0;
    for (const seed of WORLDS) {
      for (const stop of beaches(seed)) {
        const near = padArrays(seed, stop, 0);
        const far = padArrays(seed, stop, 1);
        const n = verts(near.flat) + verts(near.solid);
        const f = verts(far.flat) + verts(far.solid);
        seen.push(`${seed}/${stop}: ${n} near, ${f} far`);
        expect(n, `stop ${stop} of ${seed} near`).toBeGreaterThanOrEqual(NEAR.floor);
        expect(n, `stop ${stop} of ${seed} near`).toBeLessThanOrEqual(NEAR.cap);
        expect(f, `stop ${stop} of ${seed} far`).toBeGreaterThanOrEqual(FAR.floor);
        expect(f, `stop ${stop} of ${seed} far`).toBeLessThanOrEqual(FAR.cap);
        expect(n).toBeGreaterThan(f);
        const l = padsOf(seed).layouts.find((q) => q.stop === stop);
        for (let k = 0; k < (l?.signs.length ?? 0); k++) {
          const sn = verts(signArrays(seed, stop, k, 0).solid);
          const sf = verts(signArrays(seed, stop, k, 1).solid);
          seen.push(`  sign ${sn} near ${sf} far`);
          expect(sn, "a sign near").toBeGreaterThanOrEqual(SIGN_NEAR.floor);
          expect(sn).toBeLessThanOrEqual(SIGN_NEAR.cap);
          expect(sf, "a sign far").toBeGreaterThanOrEqual(SIGN_FAR.floor);
          expect(sf).toBeLessThanOrEqual(SIGN_FAR.cap);
        }
        stops++;
      }
    }
    expect(stops).toBeGreaterThan(6);
    if (process.env.BEACH_SEEN !== undefined) writeFileSync(process.env.BEACH_SEEN, seen.join("\n"));
  }, 120_000);
});

describe("a beach access built twice", () => {
  it("is the same arrays, in any order, as one built once", () => {
    const stops = beaches(SEED);
    const key = (a: MeshArrays | null): string => (a === null ? "none" : `${Array.from(a.positions.slice(0, 600)).join(",")}|${Array.from(a.indices.slice(0, 600)).join(",")}|${a.positions.length}|${a.indices.length}`);
    const forward = stops.map((s) => `${key(padArrays(SEED, s, 0).flat)}#${key(padArrays(SEED, s, 0).solid)}`);
    const reverse = stops.slice().reverse().map((s) => `${key(padArrays(SEED, s, 0).flat)}#${key(padArrays(SEED, s, 0).solid)}`).reverse();
    expect(reverse).toEqual(forward);
    expect(new Set(forward).size).toBe(forward.length);
  }, 120_000);
});

describe("the faces of a beach access", () => {
  it("are 2 cm apart or more where they look the same way and overlap, near and far, on the beach accesses of two worlds", () => {
    for (const lod of [0, 1] as const) {
      for (const seed of [SEED, 1]) {
        const tris: Tri[] = [];
        for (const stop of beaches(seed)) {
          const a = padArrays(seed, stop, lod);
          if (a.flat !== null) nearTriangles(a.flat, "flat", tris);
          if (a.solid !== null) nearTriangles(a.solid, "solid", tris);
          const l = padsOf(seed).layouts.find((q) => q.stop === stop);
          for (let k = 0; k < (l?.signs.length ?? 0); k++) {
            const s = signArrays(seed, stop, k, lod).solid;
            if (s !== null) nearTriangles(s, "solid", tris);
          }
        }
        expect(tris.length).toBeGreaterThan(100);
        const found = unsafePatches({ tris, seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(seed, x, z).h, -100);
        expect(found.found.map((f) => `${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(1)).join(",")} ${f.patch.a.layer}`), `lod ${lod} world ${seed}`).toEqual([]);
        expect(found.flat).toBe(0);
      }
    }
  }, 300_000);
});

describe("the level change at a beach access", () => {
  /** A metre at distance d is this many pixels on a 1,080-pixel frame whose vertical field of view is the game's. */
  const pixels = (metres: number, distance: number): number => (metres * 1080) / (2 * distance * Math.tan(GAME_FOV / 2));

  it("is placed where the far form differs from the near by under two pixels: the stair, the boards, the shed and the lot included, and the wave sign", () => {
    let worstPad = 0;
    let worstSign = 0;
    for (const seed of [SEED, 1]) {
      for (const stop of beaches(seed)) {
        const near = padArrays(seed, stop, 0);
        const far = padArrays(seed, stop, 1);
        worstPad = Math.max(worstPad, deviation(near.solid, far.solid), deviation(near.flat, far.flat));
        const l = padsOf(seed).layouts.find((q) => q.stop === stop);
        for (let k = 0; k < (l?.signs.length ?? 0); k++) worstSign = Math.max(worstSign, deviation(signArrays(seed, stop, k, 0).solid, signArrays(seed, stop, k, 1).solid));
      }
    }
    expect(pixels(worstPad, PAD_FULL.near), `a beach access deviates ${worstPad.toFixed(2)} m: ${pixels(worstPad, PAD_FULL.near).toFixed(2)} px at ${PAD_FULL.near} m`).toBeLessThan(2);
    expect(pixels(worstSign, PAD_FULL.near), `a sign deviates ${worstSign.toFixed(2)} m`).toBeLessThan(2);
    expect((pixels(worstPad, PAD_LOW.near) * 720) / 1080, "the low tier's").toBeLessThan(2);
  }, 300_000);
});
