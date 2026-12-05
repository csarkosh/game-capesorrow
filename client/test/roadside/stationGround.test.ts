/**
 * A gas station's lot, in the ground, the drive and the cliff bands: its mouths (one or two, kept clear of the power line's poles by 6.5 m and inside the lot's ends, moved inward only), its lot and aprons paved to the car,
 * the engine's cliff bands kept off its far side, and its versions.
 */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { describe, expect, it } from "vitest";
import { mouthsIn } from "../../src/game/town/padGeometry.js";
import { PAVED } from "../../src/sim/car/types.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { CAR_SURFACE_TUNABLES } from "../../src/sim/town/carSurfaceVersion.js";
import { polesIn } from "../../src/sim/town/powerLine.js";
import { KEEP_LEVELS, stopKeepD } from "../../src/sim/roadside/groundStop.js";
import { roadsideHooks, setRoadsideHooks } from "../../src/sim/town/roadsideHooks.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padsOf, stationSurfaceAtU } from "../../src/sim/roadside/pad.js";
import { layoutStation } from "../../src/sim/roadside/station.js";
import { APRON_LOT_HALF, APRON_ROAD_HALF, CLIFF_KEEP_RAMP, GAS, GAS_MOUTH_POLE_CLEAR, LOT_INSET, PULLOFF, ROADSIDE_GROUND } from "../../src/sim/roadside/tunables.js";
import { WORLDS, walked } from "./worlds.js";

const SEED = 20261121;
installStops(SEED, walked(SEED).table);

describe("the versions", () => {
  it("are ROADSIDE_GROUND 3 and CAR_SURFACE_RULE 3", () => {
    expect(ROADSIDE_GROUND).toBe(3);
    expect(CAR_SURFACE_TUNABLES.CAR_SURFACE_RULE).toBe(3);
  });
});

describe("a gas station's mouths, in the 41 worlds", () => {
  it("are one or two, clear of every pole by 6.5 m, inside the lot, 14 m or more apart, and moved inward only", () => {
    let stations = 0;
    let singles = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      for (let i = 0; i < t.n; i++) {
        if (t.kind[i] !== GAS) continue;
        stations++;
        const st = layoutStation(seed, t, i);
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const poles = polesIn(seed, zc - half - 20, zc + half + 20);
        expect(st.mouths.length === 1 || st.mouths.length === 2, `world ${seed} stop ${i}`).toBe(true);
        for (const m of st.mouths) {
          for (const p of poles) expect(Math.abs(p.z - m), `world ${seed} stop ${i}: mouth ${m} and a pole at ${p.z}`).toBeGreaterThanOrEqual(GAS_MOUTH_POLE_CLEAR);
          expect(Math.abs(m - zc) + APRON_LOT_HALF, `world ${seed} stop ${i}: the apron's lot edge stands inside the lot`).toBeLessThanOrEqual(half - LOT_INSET + 1e-9);
        }
        if (st.mouths.length === 2) {
          const [a, b] = st.mouths as [number, number];
          expect(b - a).toBeGreaterThanOrEqual(2 * APRON_ROAD_HALF + 2);
          // Inward only: the first is at or after the table's (brought into the lot), the second at or before.
          const room = half - LOT_INSET - APRON_LOT_HALF;
          expect(a).toBeGreaterThanOrEqual(zc - Math.min((t.mouthOut[i] as number) - (t.mouthIn[i] as number), 2 * room) / 2 - 1e-9);
          expect(b).toBeLessThanOrEqual(zc + Math.min((t.mouthOut[i] as number) - (t.mouthIn[i] as number), 2 * room) / 2 + 1e-9);
        } else singles++;
      }
    }
    expect(stations).toBe(198);
    // (The stations that keep one mouth in the 41 worlds, no pair of their mouths clearing the poles: pinned.)
    expect(singles).toBe(SINGLES);
  }, 300_000);
});

/** Stations with one mouth over the 41 worlds: no pair of their mouths clears the poles. */
const SINGLES = 8;

describe("a gas station's lot to the car", () => {
  const t = walked(SEED).table;
  const pads = padsOf(SEED);
  it("is paved on its lot and the apron of each mouth, and not on the planter, the curb or past the lot", () => {
    expect(pads.stations.length).toBe(5);
    for (const st of pads.stations) {
      const near = t.near[st.stop] as number;
      const zc = st.zc;
      const x = (u: number, z: number): number => roadCenterX(SEED, z) + u;
      // The lot's middle and each mouth's apron.
      expect(stationSurfaceAtU(SEED, near + 20, zc), "the lot").toBe(true);
      expect(surfaceAt(SEED, x(near + 20, zc), zc), "the lot, to the car").toBe(PAVED);
      for (const m of st.mouths) {
        expect(stationSurfaceAtU(SEED, 6, m), "an apron").toBe(true);
        expect(surfaceAt(SEED, x(6, m), m), "an apron, to the car").toBe(PAVED);
      }
      // Between two mouths the frontage is a planter: not asphalt.
      if (st.mouths.length === 2) {
        const mid = ((st.mouths[0] as number) + (st.mouths[1] as number)) / 2;
        expect(stationSurfaceAtU(SEED, 8.6, mid), "the planter").toBe(false);
      }
      // The lot's own inset, and a place past its far edge.
      expect(stationSurfaceAtU(SEED, near + LOT_INSET - 0.2, zc), "the lot's inset").toBe(false);
      expect(stationSurfaceAtU(SEED, near + (t.depth[st.stop] as number) + 2, zc), "past the lot").toBe(false);
    }
  });

  it("is never gravel: a gas lot is not a pull-off's", () => {
    for (let i = 0; i < t.n; i++) {
      if (t.kind[i] !== GAS) continue;
      expect(surfaceAt(SEED, roadCenterX(SEED, t.z[i] as number) + (t.near[i] as number) + 12, t.z[i] as number)).toBe(PAVED);
    }
    expect(t.kind.some((k) => k === PULLOFF)).toBe(true);
  });

  it("leaves both mouths' aprons out of the highway's paving", () => {
    for (const st of pads.stations) {
      const quads = mouthsIn(SEED, st.zc - 40, st.zc + 40);
      expect(quads.length).toBe(st.mouths.length);
    }
  });
});

describe("the cliff bands over a gas station's far side", () => {
  const t = walked(SEED).table;
  const i = pickLarge();
  function pickLarge(): number {
    for (let k = 0; k < t.n; k++) if (t.kind[k] === GAS && (t.length[k] as number) === 60) return k;
    throw new Error("no large station");
  }
  const zc = t.z[i] as number;
  const uHi = (t.near[i] as number) + (t.depth[i] as number);

  it("are kept off the flat (none within 30 m of the centre line is asked: the bands' own zero), eased in over the ramp, and left to the town's elsewhere", () => {
    expect(stopKeepD(SEED, 29, 0, zc), "within the bands' own zero").toBeNull();
    expect(stopKeepD(SEED, 45, 0, zc)?.v, "on the flat").toBe(0);
    expect(stopKeepD(SEED, uHi - 0.1, 0, zc)?.v).toBe(0);
    const mid = stopKeepD(SEED, uHi + CLIFF_KEEP_RAMP / 2, 0, zc);
    expect(mid?.v).toBeCloseTo(0.5, 2);
    expect(stopKeepD(SEED, uHi + CLIFF_KEEP_RAMP, 0, zc), "past the ramp").toBeNull();
    expect(stopKeepD(SEED, uHi + 5, 0, zc + 3000), "far from a station").toBeNull();
  });

  it("are the ease of the distance in 128ths, with no slope: monotone from the flat to the ramp's end", () => {
    let last = -1;
    for (let d = 0; d < CLIFF_KEEP_RAMP; d += 0.25) {
      const v = stopKeepD(SEED, uHi + d, 0, zc)?.v ?? 1;
      expect(v, `at ${d} m`).toBeGreaterThanOrEqual(last);
      const s = d / CLIFF_KEEP_RAMP;
      const ease = s * s * s * (s * (s * 6 - 15) + 10);
      expect(Math.abs(v - ease), `at ${d} m`).toBeLessThanOrEqual(1 / KEEP_LEVELS);
      last = v;
    }
    const k = stopKeepD(SEED, uHi + 5, 0, zc);
    expect([k?.dx, k?.dz]).toEqual([0, 0]);
  });

  it("change the ground by under 0.4 m in six worlds (measured 0.26: what the bands, kept off, would have added), so a 128th of it is 3 mm", () => {
    const hooks = roadsideHooks() as NonNullable<ReturnType<typeof roadsideHooks>>;
    let worst = 0;
    let sampled = 0;
    for (const seed of [SEED, 1, 2, 3, 7, 424242]) {
      const tab = walked(seed).table;
      installStops(seed, tab);
      for (let k = 0; k < tab.n; k++) {
        if (tab.kind[k] !== GAS) continue;
        const z0 = tab.z[k] as number;
        for (let dz = -60; dz <= 60; dz += 6) {
          for (let u = 31; u <= 80; u += 3) {
            const x = roadCenterX(seed, z0 + dz) + u;
            setRoadsideHooks(hooks);
            const kept = elevationSampleAt(seed, x, z0 + dz).h;
            setRoadsideHooks({ ...hooks, keep: () => null });
            const free = elevationSampleAt(seed, x, z0 + dz).h;
            setRoadsideHooks(hooks);
            worst = Math.max(worst, Math.abs(kept - free));
            sampled++;
          }
        }
      }
    }
    expect(sampled).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(0.4);
    expect(worst, "the keep does something").toBeGreaterThan(0.01);
  }, 120_000);
});
