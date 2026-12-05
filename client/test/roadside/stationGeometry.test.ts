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
import { layerIndex } from "../../src/game/town/townLayers.js";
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

/** Vertices a station near (the town's builders at full detail), low (at low detail) and far are held between, by state: measured over 19 stations of four worlds, in each state (near 842 to 5,956, low 842 to 4,019, far 301 to 629). */
const NEAR = { floor: 700, cap: 7000 };
const LOW = { floor: 700, cap: 4500 };
const FAR = { floor: 250, cap: 700 };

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

  /** The near mesh's vertices of a station in a state, with where each is: across from the centre line (u), along z, and over the pad's ground at the canopy's middle. */
  function vertices(st: PadStation, state: number, t: ReturnType<typeof walked>["table"]): { a: MeshArrays; at: (i: number) => { u: number; z: number; y: number; layer: number; nx: number; ny: number; nz: number; glow: number; hours: number; rgb: [number, number, number] } } {
    const a = stationArraysOf(SEED, { ...st, state }, 0).solid as MeshArrays;
    const g = elevationSampleAt(SEED, padX(t, (st.canopy.u0 + st.canopy.u1) / 2, st.zc), st.zc).h;
    return {
      a,
      at: (i) => ({
        u: (a.positions[i * 3] as number) - padX(t, 0, a.positions[i * 3 + 2] as number),
        z: a.positions[i * 3 + 2] as number,
        y: (a.positions[i * 3 + 1] as number) - g,
        layer: a.surface[i * SURFACE_FLOATS] as number,
        nx: a.normals[i * 3] as number,
        ny: a.normals[i * 3 + 1] as number,
        nz: a.normals[i * 3 + 2] as number,
        glow: a.surface[i * SURFACE_FLOATS + 3] as number,
        hours: a.surface[i * SURFACE_FLOATS + 10] as number,
        rgb: [a.colors[i * 4] as number, a.colors[i * 4 + 1] as number, a.colors[i * 4 + 2] as number],
      }),
    };
  }
  const near = (c: readonly number[], d: readonly number[], e = 0.011): boolean => Math.abs((c[0] as number) - (d[0] as number)) < e && Math.abs((c[1] as number) - (d[1] as number)) < e && Math.abs((c[2] as number) - (d[2] as number)) < e;
  const table = walked(SEED).table;
  const large = (): PadStation => stationsOf(SEED).find((s) => s.large) as PadStation;

  it("draws every column in every state (all of them stand, a dead station's too), and no pump where it is dead; a shut one's pumps stand", () => {
    for (const st of stationsOf(SEED)) {
      for (const state of STATES) {
        const { a, at } = vertices(st, state, table);
        const n = a.positions.length / 3;
        for (const isle of st.islands) {
          for (const sg of [-1, 1]) {
            const z = isle.z + sg * (isle.hz - 0.45);
            // A column is a box: its vertices are at its foot and its top.
            let foot = 0;
            let top = 0;
            for (let i = 0; i < n; i++) {
              const v = at(i);
              if (Math.abs(v.u - isle.u) > 0.45 || Math.abs(v.z - z) > 0.45) continue;
              if (v.y < 0) foot++;
              if (v.y > 4.3 && v.y < 4.5) top++;
            }
            const column = Math.min(foot, top) * 2;
            expect(column, `a column at z ${(z - st.zc).toFixed(1)} of stop ${st.stop}, state ${state}`).toBeGreaterThanOrEqual(8);
          }
        }
        for (const p of st.pumps) {
          let body = 0;
          for (let i = 0; i < n; i++) {
            const v = at(i);
            if (Math.abs(v.u - p.u) < 0.35 && Math.abs(v.z - p.z) < 0.45 && v.y > 0.5 && v.y < 1.3) body++;
          }
          if (state === STATE_LONG_DEAD) expect(body, `a pump of a dead station`).toBe(0);
          else expect(body, `a pump of state ${state}`).toBeGreaterThan(8);
        }
      }
    }
  });

  it("gives a pump its shape: a body, a light panel above it, a cap, a display, and a hose and a nozzle on each side (near level), where a far one is a box", () => {
    const st = large();
    const { a, at } = vertices(st, STATE_OPEN_ROUND_THE_CLOCK, table);
    const p = st.pumps[0] as { u: number; z: number };
    const heights = new Set<number>();
    let panelFaces = 0;
    let hose = 0;
    let nozzle = 0;
    for (let i = 0; i < a.positions.length / 3; i++) {
      const v = at(i);
      if (Math.abs(v.u - p.u) > 0.6 || Math.abs(v.z - p.z) > 0.6 || v.y > 1.7) continue;
      heights.add(Math.round(v.y * 100));
      if (near(v.rgb, [0.88, 0.88, 0.84], 0.02)) panelFaces++;
      if (near(v.rgb, [0.05, 0.05, 0.06], 0.02)) hose++;
      if (near(v.rgb, [0.3, 0.3, 0.32], 0.02)) nozzle++;
    }
    // Body to 0.9 over the island (0.2), the panel to 1.4, the cap to 1.5: heights of 1.1, 1.6 and 1.7 over the ground.
    for (const h of [110, 160, 170]) expect([...heights].some((q) => Math.abs(q - h) <= 3), `a pump's edge at ${h / 100} m`).toBe(true);
    expect(panelFaces, "the light panel").toBeGreaterThanOrEqual(16);
    expect(hose, "two hoses").toBeGreaterThanOrEqual(16);
    expect(nozzle, "two nozzles").toBeGreaterThanOrEqual(16);
  });

  it("has the canopy's soffit a light painted face, and its panels pale faces that glow round the clock (the always code, glow 0.9) and its soffit a small glow by day only (the 6 to 18 day code, 0.2) where the station is open round the clock: dull and unlit where it is shut, every other one and dull where it is dead", () => {
    const st = large();
    for (const state of STATES) {
      const { a, at } = vertices(st, state, table);
      const soffits: { glow: number; hours: number }[] = [];
      const panels: { glow: number; hours: number; rgb: [number, number, number] }[] = [];
      for (let i = 0; i < a.positions.length / 3; i++) {
        const v = at(i);
        if (v.ny > -0.9 || v.u < st.canopy.u0 - 1 || v.u > st.canopy.u1 + 1 || v.z < st.canopy.z0 - 1 || v.z > st.canopy.z1 + 1) continue;
        if (Math.abs(v.y - 4.4) < 0.005 && near(v.rgb, [0.78, 0.78, 0.76])) soffits.push(v);
        if (Math.abs(v.y - 4.37) < 0.005) panels.push(v);
      }
      expect(soffits.length, `the soffit, state ${state}`).toBeGreaterThanOrEqual(4);
      if (state === STATE_OPEN_ROUND_THE_CLOCK) {
        // An open station's soffit carries a small glow by day only, under the town's day code for 6 to 18 (163): a light ceiling by day, a plain unlit face by night, well under the panels' 0.9.
        for (const v of soffits) {
          expect(v.glow, "the soffit's glow is small").toBeCloseTo(0.2, 5);
          expect(v.hours, "under the day code, 6 to 18").toBe(163);
        }
      } else {
        for (const v of soffits) expect(v.glow, "a shut or dead soffit is dark").toBe(0);
      }
      if (state === STATE_OPEN_ROUND_THE_CLOCK) {
        expect(panels.length).toBe(st.panels.length * 4);
        for (const p of panels) {
          expect(near(p.rgb, [0.88, 0.94, 1])).toBe(true);
          expect(p.glow, "a panel glows below a lens's 1, so that it is pale by day").toBeCloseTo(0.9, 5);
          expect(p.hours, "lit round the clock: the always code").toBe(600);
        }
      } else if (state === STATE_SHUT_DOWN) {
        expect(panels.length).toBe(st.panels.length * 4);
        for (const p of panels) {
          expect(p.glow).toBe(0);
          expect(near(p.rgb, [0.8, 0.82, 0.84])).toBe(true);
        }
      } else {
        expect(panels.length, "a dead one has every other").toBe(Math.ceil(st.panels.length / 2) * 4);
        for (const p of panels) expect(p.glow).toBe(0);
      }
    }
  });

  it("puts the station's name on the fascia's road side, in letters, glowing a little by night on an open station only", () => {
    const st = large();
    for (const state of STATES) {
      const { a, at } = vertices(st, state, table);
      let letters = 0;
      let glow = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const v = at(i);
        // The road side's board: its face is at u0, the letters 3 cm before it; their ink is dark or light.
        if (v.u > st.canopy.u0 - 0.2 && v.u < st.canopy.u0 + 0.05 && v.y > 4.3 && v.y < 4.95 && v.z > st.canopy.z0 + 0.2 && v.z < st.canopy.z1 - 0.2 && v.nx < -0.9 && (near(v.rgb, [0.1, 0.1, 0.12]) || near(v.rgb, [0.95, 0.95, 0.92]))) {
          letters++;
          if (v.glow > 0.5) glow++;
        }
      }
      if (state === STATE_LONG_DEAD) expect(letters, "a dead canopy carries no name").toBe(0);
      else expect(letters, `the name in state ${state}`).toBeGreaterThan(st.name.length * 4);
      if (state === STATE_OPEN_ROUND_THE_CLOCK) expect(glow, "the name glows").toBeGreaterThan(st.name.length * 4);
      else expect(glow).toBe(0);
    }
  });

  it("is painted steel and not the rust layer's camouflage on the columns, the sign's post, the lamp posts and the cans of an open or a shut station; the pole sign's bands glow with its face, and not on a shut or a dead station", () => {
    const rust = layerIndex("rust");
    for (const st of stationsOf(SEED)) {
      for (const state of STATES) {
        const { a, at } = vertices(st, state, table);
        const t = walked(SEED).table;
        let rusted = 0;
        let bands = 0;
        let bandGlow = 0;
        const sg = st.sign;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const v = at(i);
          const inStore = Math.abs(v.u - st.store.u) < st.store.hu + 2.5 && Math.abs(v.z - st.store.z) < st.store.hz + 2.5;
          if (v.layer === rust && !inStore && state !== STATE_LONG_DEAD) rusted++;
          if (sg !== null && (near(v.rgb, [0.08, 0.5, 0.2]) || near(v.rgb, [0.85, 0.66, 0.06]) || near(v.rgb, [0.7, 0.1, 0.08])) && Math.abs(v.z - sg.z) < 0.4 && Math.abs(v.u - sg.u) < 1.5) {
            bands++;
            if (v.glow > 0.5) bandGlow++;
          }
        }
        void t;
        expect(rusted, `stop ${st.stop} state ${state}: vertices in the rust layer outside the store`).toBe(0);
        if (state === STATE_LONG_DEAD) expect(bands, "a dead sign's face is blank").toBe(0);
        else {
          expect(bands, "three bands, two faces, four corners").toBe(24);
          expect(bandGlow, `bands lit in state ${state}`).toBe(state === STATE_OPEN_ROUND_THE_CLOCK ? 24 : 0);
        }
      }
    }
  });

  it("lays the planter as a gravel bed: every vertex of the flat layer is in the asphalt or the gravel's layer, and the gravel's are there", () => {
    const gravel = layerIndex("gravel");
    const asphalt = layerIndex("asphalt");
    for (const st of stationsOf(SEED)) {
      const f = stationArraysOf(SEED, st, 0).flat as MeshArrays;
      let g = 0;
      for (let i = 0; i < f.positions.length / 3; i++) {
        const layer = f.surface[i * SURFACE_FLOATS] as number;
        expect([gravel, asphalt], `a flat vertex in layer ${layer}`).toContain(layer);
        if (layer === gravel) g++;
      }
      expect(g, "the planter").toBeGreaterThanOrEqual(4);
    }
  });
});
