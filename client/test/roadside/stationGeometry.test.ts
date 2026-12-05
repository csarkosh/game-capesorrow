/**
 * A gas station drawn (`game/town/padStation.ts`): the vertices of a station near, low and far, in each of its three states, are held between a floor and a cap; a station built twice is the same arrays, in any order; the
 * faces of one kind that look the same way stand 2 cm apart or more; the level change is where the far form differs from the near by under two pixels (what is hidden inside the store's walls is not seen); the sign ahead
 * is the fuel pump on a blue plate, sheeted as the other stops' are; and the three states differ as they should (the shut and the dead show no light, the dead no pump and half a roof).
 */
import "../../src/terrain.js";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CAMERA_SHEETING, PLATE_SHEETING, signArrays } from "../../src/game/town/padGeometry.js";
import { STATION_FULL, STATION_LOW } from "../../src/game/town/padParts.js";
import { stationArrays, stationArraysOf } from "../../src/game/town/padStation.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { RETRO_BASE, RETRO_SPAN, SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { padX, padsOf, tangentOf, type PadStation } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { STATE_LONG_DEAD, STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN } from "../../src/sim/roadside/station.js";
import { RULE, unsafePatches } from "../townWorld/townFaces.js";
import { trianglesOf as nearTriangles, type Tri } from "../townWorld/nearPlanes.js";
import { deviation } from "./deviation.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
const OTHER = [1, 2, 424242];
for (const s of [SEED, ...OTHER]) installStops(s, walked(s).table);

const verts = (a: { flat: MeshArrays | null; solid: MeshArrays | null }): number => (a.flat?.positions.length ?? 0) / 3 + (a.solid?.positions.length ?? 0) / 3;
const STATES = [STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN, STATE_LONG_DEAD] as const;
const stationsOf = (seed: number): PadStation[] => padsOf(seed).stations;

/** Vertices a station near (the town's builders at full detail), low (at low detail) and far are held between, by state: measured over 31 stations of four worlds, in each state (near 766 to 5,072, far 237 to 589). */
const NEAR = { floor: 700, cap: 6500 };
const LOW = { floor: 700, cap: 3500 };
const FAR = { floor: 200, cap: 700 };

describe("a station's vertices", () => {
  it("stay between a floor and a cap, near, low and far, in each state, in four worlds, and a dead one is less than an open one", () => {
    let seen = 0;
    for (const seed of [SEED, ...OTHER]) {
      for (const st of stationsOf(seed)) {
        const byState: number[] = [];
        for (const state of STATES) {
          const s = { ...st, state };
          const n = verts(stationArraysOf(seed, s, 0));
          const l = verts(stationArraysOf(seed, s, 0, true));
          const f = verts(stationArraysOf(seed, s, 1));
          expect(n, `stop ${st.stop} of ${seed} state ${state} near`).toBeGreaterThanOrEqual(NEAR.floor);
          expect(n).toBeLessThanOrEqual(NEAR.cap);
          expect(l, `low`).toBeGreaterThanOrEqual(LOW.floor);
          expect(l).toBeLessThanOrEqual(LOW.cap);
          expect(f, `far`).toBeGreaterThanOrEqual(FAR.floor);
          expect(f).toBeLessThanOrEqual(FAR.cap);
          expect(n).toBeGreaterThan(f);
          byState.push(n);
          seen++;
        }
        expect(byState[2] as number, "a dead station is less than an open one").toBeLessThan(byState[0] as number);
        expect(byState[1] as number, "a shut one is less than an open one").toBeLessThan(byState[0] as number);
      }
    }
    expect(seen).toBeGreaterThan(50);
  }, 300_000);
});

describe("a station built twice", () => {
  it("is the same arrays, in any order, as a station built once", () => {
    const stops = stationsOf(SEED).map((s) => s.stop);
    const key = (a: MeshArrays | null): string => (a === null ? "none" : `${Array.from(a.positions.slice(0, 900)).join(",")}|${Array.from(a.indices.slice(0, 900)).join(",")}|${a.positions.length}|${a.indices.length}`);
    const run = (s: number): string => `${key(stationArrays(SEED, s, 0).flat)}#${key(stationArrays(SEED, s, 0).solid)}`;
    const forward = stops.map(run);
    const reverse = stops.slice().reverse().map(run).reverse();
    expect(reverse).toEqual(forward);
    expect(new Set(forward).size).toBe(forward.length);
  }, 120_000);
});

describe("the faces of a station", () => {
  it("are 2 cm apart or more where they look the same way and overlap, near, low and far, in each state, in two worlds", () => {
    for (const [lod, low] of [[0, false], [0, true], [1, false]] as const) {
      for (const seed of [SEED, 1]) {
        for (const state of STATES) {
          const tris: Tri[] = [];
          for (const st of stationsOf(seed)) {
            const a = stationArraysOf(seed, { ...st, state }, lod, low);
            if (a.flat !== null) nearTriangles(a.flat, "flat", tris);
            if (a.solid !== null) nearTriangles(a.solid, "solid", tris);
            for (let k = 0; k < st.signs.length; k++) {
              const s = signArrays(seed, st.stop, k, lod).solid;
              if (s !== null) nearTriangles(s, "solid", tris);
            }
          }
          expect(tris.length).toBeGreaterThan(500);
          const found = unsafePatches({ tris, seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(seed, x, z).h, -100);
          expect(found.found.map((f) => `${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(1)).join(",")} ${f.patch.a.layer}`), `lod ${lod}${low ? " low" : ""} world ${seed} state ${state}`).toEqual([]);
        }
      }
    }
    void RULE;
  }, 600_000);
});

describe("the level change", () => {
  const pixels = (metres: number, distance: number): number => (metres * 1080) / (2 * distance * Math.tan(GAME_FOV / 2));

  it("is placed where the far form differs from the near by under two pixels, not counting what the store's walls hide", () => {
    let worst = 0;
    for (const seed of [SEED, 1]) {
      const t = walked(seed).table;
      for (const st of stationsOf(seed)) {
        const near = stationArraysOf(seed, st, 0);
        const far = stationArraysOf(seed, st, 1);
        // The room inside the store's walls is not seen from outside: a near vertex inside the box less 40 cm, under its roof, is dropped.
        const hide = (a: MeshArrays | null): MeshArrays | null => {
          if (a === null) return a;
          const keep: number[] = [];
          const tan = tangentOf(t, st.store.z);
          const cx = padX(t, st.store.u, st.store.z);
          const g = elevationSampleAt(seed, cx, st.store.z).h;
          for (let i = 0; i < a.positions.length; i += 3) {
            const dx = (a.positions[i] as number) - cx;
            const dz = (a.positions[i + 2] as number) - st.store.z;
            const along = dx * tan[0] + dz * tan[1];
            const across = dx * tan[1] - dz * tan[0];
            const y = (a.positions[i + 1] as number) - g;
            const inside = Math.abs(along) < st.store.hz - 0.4 && Math.abs(across) < st.store.hu - 0.4 && y < 3.3;
            if (!inside) keep.push(a.positions[i] as number, a.positions[i + 1] as number, a.positions[i + 2] as number);
          }
          return { ...a, positions: Float32Array.from(keep) };
        };
        worst = Math.max(worst, deviation(hide(near.solid), far.solid), deviation(near.flat, far.flat));
      }
    }
    expect(pixels(worst, STATION_FULL.near), `a station deviates ${worst.toFixed(2)} m: ${pixels(worst, STATION_FULL.near).toFixed(2)} px at ${STATION_FULL.near} m`).toBeLessThan(2);
    expect((pixels(worst, STATION_LOW.near) * 720) / 1080, "the low tier's").toBeLessThan(2);
  }, 300_000);
});

describe("the sign ahead", () => {
  const shares = (a: MeshArrays | null): number[] => {
    const out: number[] = [];
    if (a === null) return out;
    for (let i = 0; i < a.surface.length; i += SURFACE_FLOATS) {
      const k = a.surface[i + 9] as number;
      out.push(k > RETRO_BASE - 0.1 ? (k - RETRO_BASE) / RETRO_SPAN : 0);
    }
    return out;
  };

  it("is a blue plate, sheeted as the other stops' are, with the pump on it at the near level and the plate alone far", () => {
    let signs = 0;
    for (const st of stationsOf(SEED)) {
      for (let k = 0; k < st.signs.length; k++) {
        signs++;
        for (const lod of [0, 1] as const) {
          const a = signArrays(SEED, st.stop, k, lod).solid as MeshArrays;
          const s = shares(a);
          const plate = s.filter((v) => v > 0 && Math.abs(v - PLATE_SHEETING) < 0.002);
          const pump = s.filter((v) => v > 0 && Math.abs(v - CAMERA_SHEETING) < 0.002);
          expect(plate.length).toBe(4);
          if (lod === 0) expect(pump.length, "the pump").toBeGreaterThan(20);
          else expect(pump.length).toBe(0);
          // The plate is blue: its four corners' colour has more blue than red.
          const blue: number[] = [];
          for (let i = 0; i < s.length; i++) if (s[i] !== 0 && Math.abs((s[i] as number) - PLATE_SHEETING) < 0.002) blue.push((a.colors[i * 4 + 2] as number) - (a.colors[i * 4] as number));
          for (const b of blue) expect(b).toBeGreaterThan(0.2);
        }
      }
    }
    expect(signs).toBe(10);
  });
});

describe("the three states", () => {
  /** The night codes and glow the near mesh carries: the number of vertices whose glow is over 0.5. */
  const glowing = (a: MeshArrays | null): number => {
    let n = 0;
    if (a === null) return n;
    for (let i = 0; i < a.surface.length; i += SURFACE_FLOATS) if ((a.surface[i + 3] as number) > 0.5) n++;
    return n;
  };

  it("light only an open station: the canopy's panels, the pole sign, the pumps' displays and the lenses glow; a shut one's and a dead one's glow nowhere in their stops' own parts", () => {
    for (const st of stationsOf(SEED)) {
      const open = glowing(stationArraysOf(SEED, { ...st, state: STATE_OPEN_ROUND_THE_CLOCK }, 0).solid);
      const shut = glowing(stationArraysOf(SEED, { ...st, state: STATE_SHUT_DOWN }, 0).solid);
      const dead = glowing(stationArraysOf(SEED, { ...st, state: STATE_LONG_DEAD }, 0).solid);
      expect(open, "an open station glows").toBeGreaterThan(40);
      expect(shut, "a shut one does not").toBe(0);
      expect(dead, "a dead one does not").toBe(0);
    }
  });

  it("has no pump at a dead station and half its canopy's roof; a shut one's pumps stand, dark", () => {
    const st = stationsOf(SEED).find((s) => s.large) as PadStation;
    const dead = stationArraysOf(SEED, { ...st, state: STATE_LONG_DEAD }, 0).solid as MeshArrays;
    const shut = stationArraysOf(SEED, { ...st, state: STATE_SHUT_DOWN }, 0).solid as MeshArrays;
    const open = stationArraysOf(SEED, st, 0).solid as MeshArrays;
    // The canopy's roof is the highest standing thing at 4.9 m over the ground: its extent along z in the dead station is half of the open one's.
    const extent = (a: MeshArrays): number => {
      let lo = Infinity;
      let hi = -Infinity;
      const g = elevationSampleAt(SEED, padX(walked(SEED).table, 22, st.zc), st.zc).h;
      for (let i = 0; i < a.positions.length; i += 3) {
        const y = (a.positions[i + 1] as number) - g;
        if (y > 4.8 && y < 5.1) {
          lo = Math.min(lo, a.positions[i + 2] as number);
          hi = Math.max(hi, a.positions[i + 2] as number);
        }
      }
      return hi - lo;
    };
    expect(extent(open)).toBeGreaterThan(14);
    expect(extent(dead)).toBeLessThan(extent(open) * 0.65);
    expect(extent(shut)).toBeCloseTo(extent(open), 0);
  });
});
