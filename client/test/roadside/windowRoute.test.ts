/**
 * The registry of a world's windows with the home window as its only one answers what the one table answered: the lookups (`padAt`, `padAtU`, `wayNear`) at 10,000 places, in the pads, near them, along the whole
 * range and past it, and at the range's edges (the first and last slot the index covers and the slots just outside), against a scan of the table's records written again here; the numbers and ids of the home
 * window are what they were (`PAD_ID_BASE + 16 i`, the drawing's keys `i * 8 + k`); a seed the thread holds nothing of is counted as a miss and a place past the slots walked is not.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { missed, padAt, padAtU, stopsFor, wayDistanceAt, wayNear, WAY_R, heldWindows } from "../../src/sim/roadside/lookup.js";
import { centreOf, PAD_ID_BASE, padsOf } from "../../src/sim/roadside/pad.js";
import { WAY_STRIDE, W_CX, W_CZ, W_DX, W_DZ, W_FX, W_FZ, W_HX, W_HZ } from "../../src/sim/roadside/stair.js";
import type { StopTable } from "../../src/sim/roadside/stops.js";
import { CROSS_HALF, REACH, SLOT, SLOT_FIRST, SLOT_LAST, STATION, WAY_MASK_REACH } from "../../src/sim/roadside/tunables.js";
import { ASK, HOME_KEY, homeWindow, stopNumber, windowFor, windowOfStop, windowsOf } from "../../src/sim/roadside/windows.js";

const SEED = 20261121;
/** The slots the home index covers: from here, this many. */
const FIRST = SLOT_FIRST - 1;
const COUNT = SLOT_LAST - SLOT_FIRST + 3;

/** The stop whose reach holds (u, z), by a scan of every record: the lowest index, or -1; and -1 for a slot the index does not cover. */
function scanU(t: StopTable, u: number, z: number): number {
  const s = Math.floor(z / SLOT) - FIRST;
  if (s < 0 || s >= COUNT) return -1;
  for (let i = 0; i < t.n; i++) {
    const half = (t.length[i] as number) / 2;
    const near = t.near[i] as number;
    const depth = t.depth[i] as number;
    const side = t.side[i] as number;
    const uLo = (side > 0 ? near : near - depth) - REACH;
    const uHi = (side > 0 ? near + depth : near) + REACH;
    if (z >= (t.z[i] as number) - half - REACH && z <= (t.z[i] as number) + half + REACH && u >= uLo && u <= uHi) return i;
  }
  return -1;
}

/** The same asked by x: the centre line as the table keeps it, straight between its stations, and nothing beyond them. */
function scanX(t: StopTable, x: number, z: number): number {
  const f = z / STATION - t.cxFirst;
  const k = Math.floor(f);
  if (k < 0 || k + 1 >= t.cx.length) return -1;
  return scanU(t, x - centreOf(t, z), z);
}

/** The distance to the nearest way's line (the crossing's landward end, the head, the foot) whose box grown by `WAY_MASK_REACH` holds (x, z), by a scan of every record; Infinity where none does or the slot is not covered. */
function scanWay(t: StopTable, x: number, z: number): number {
  const s = Math.floor(z / SLOT) - FIRST;
  if (s < 0 || s >= COUNT) return Infinity;
  let best = Infinity;
  for (let i = 0; i < t.n; i++) {
    if ((t.wayForm[i] as number) === 0) continue;
    const o = i * WAY_STRIDE;
    const ax = (t.wayAt[o + W_CX] as number) - (t.wayAt[o + W_DX] as number) * CROSS_HALF;
    const az = (t.wayAt[o + W_CZ] as number) - (t.wayAt[o + W_DZ] as number) * CROSS_HALF;
    const hx = t.wayAt[o + W_HX] as number;
    const hz = t.wayAt[o + W_HZ] as number;
    const fx = t.wayAt[o + W_FX] as number;
    const fz = t.wayAt[o + W_FZ] as number;
    if (!(x >= Math.min(ax, hx, fx) - WAY_MASK_REACH && x <= Math.max(ax, hx, fx) + WAY_MASK_REACH && z >= Math.min(az, hz, fz) - WAY_MASK_REACH && z <= Math.max(az, hz, fz) + WAY_MASK_REACH)) continue;
    for (const [px, pz, qx, qz] of [[ax, az, hx, hz], [hx, hz, fx, fz]] as const) {
      const ex = qx - px;
      const ez = qz - pz;
      const l2 = ex * ex + ez * ez;
      let u = l2 === 0 ? 0 : ((x - px) * ex + (z - pz) * ez) / l2;
      u = Math.max(0, Math.min(1, u));
      const d = (x - (px + ex * u)) ** 2 + (z - (pz + ez * u)) ** 2;
      if (d < best) best = d;
    }
  }
  return best === Infinity ? Infinity : Math.sqrt(best);
}

/** Places: a seeded scatter, near every stop and over the whole range and past it, then the range's edges. */
function places(t: StopTable): { u: number; z: number }[] {
  let state = 0x2545f491;
  const rnd = (): number => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0;
    state = Math.imul(state ^ (state >>> 12), 0x297a2d39) | 0;
    return ((state ^ (state >>> 15)) >>> 0) / 4294967296;
  };
  const out: { u: number; z: number }[] = [];
  for (let k = 0; k < 5000; k++) {
    const i = Math.floor(rnd() * t.n);
    out.push({ u: -20 + rnd() * 110, z: (t.z[i] as number) + (rnd() - 0.5) * 220 });
  }
  for (let k = 0; k < 5000; k++) out.push({ u: -60 + rnd() * 260, z: -21500 + rnd() * 43000 });
  // The edges: the home range's first and last slots, the index's margin slots and the places either side of them, at the offsets a pad's and a way's reach spans.
  for (const edge of [FIRST * SLOT, (FIRST + COUNT) * SLOT, SLOT_FIRST * SLOT, (SLOT_LAST + 1) * SLOT]) {
    for (const dz of [-257, -256, -255, -64, -31, -1, -0.5, -0.0625, 0, 0.0625, 0.5, 1, 31, 64, 255, 256, 257]) for (const u of [-12, 3, 10, 15, 25, 60]) out.push({ u, z: edge + dz });
  }
  for (const z of [-19998, -19990, -19968, -19960, 19960, 19968, 19990, 19998, 20223, 20224, 20225]) for (const u of [8, 14, 22, 40]) out.push({ u, z });
  return out;
}

describe("the home window in the registry answers as the one table did", () => {
  it("holds the home window and no other, with the slots the index covers as its range", () => {
    const t = stopsFor(SEED);
    expect(heldWindows(SEED).length).toBe(1);
    expect(windowsOf(SEED)[0]).toBe(homeWindow(SEED));
    const w = homeWindow(SEED);
    expect(w).not.toBeNull();
    expect(w?.key).toBe(HOME_KEY);
    expect(w?.table).toBe(t);
    expect(w?.firstNumber).toBe(0);
    expect(w?.zLo).toBe(FIRST * SLOT);
    expect(w?.zHi).toBe((FIRST + COUNT) * SLOT);
    expect(t.firstSlot).toBe(SLOT_FIRST);
    expect(t.slotCount).toBe(SLOT_LAST - SLOT_FIRST + 1);
    expect(t.index.length).toBe(COUNT);
    expect(homeWindow(12345), "a world this thread holds nothing of").toBeNull();
    expect(windowsOf(12345).length).toBe(0);
  });

  it("routes a z to the window that holds it: the home one inside its slots, none outside, the home one for NaN", () => {
    stopsFor(SEED);
    const home = homeWindow(SEED);
    for (const [z, inside] of [[0, true], [-19968, true], [19967, true], [19968, true], [20223.9, true], [-20224, true], [20224, false], [-20224.5, false], [1e6, false], [-1e6, false]] as const) {
      ASK[0] = z;
      expect(windowFor(SEED), `z ${z}`).toBe(inside ? home : null);
    }
    ASK[0] = NaN;
    expect(windowFor(SEED)).toBe(home);
    expect(windowFor(12345)).toBeNull();
    ASK[0] = NaN;
  });

  it("numbers the home window's stops as the table does, and finds a stop by its number", () => {
    const t = stopsFor(SEED);
    const w = homeWindow(SEED);
    if (w === null) throw new Error("no home window");
    for (let i = 0; i < t.n; i++) {
      expect(stopNumber(w, i)).toBe(i);
      const found = windowOfStop(SEED, i);
      expect(found?.window).toBe(w);
      expect(found?.index).toBe(i);
    }
    expect(windowOfStop(SEED, t.n)).toBeNull();
    expect(windowOfStop(SEED, -1)).toBeNull();
  });

  it("gives every thing on the pull-offs the id it had: PAD_ID_BASE + 16 i + the thing's code", () => {
    const pads = padsOf(SEED);
    expect(pads.layouts.length).toBeGreaterThan(10);
    for (const l of pads.layouts) {
      expect(l.bench.id).toBe(PAD_ID_BASE + 16 * l.stop);
      expect(l.bin.id).toBe(PAD_ID_BASE + 16 * l.stop + 1);
      for (const sg of l.signs) expect([PAD_ID_BASE + 16 * l.stop + 2, PAD_ID_BASE + 16 * l.stop + 3]).toContain(sg.id);
    }
    expect(pads.stations.length).toBeGreaterThan(2);
    for (const st of pads.stations) for (const sg of st.signs) expect([PAD_ID_BASE + 16 * st.stop + 2, PAD_ID_BASE + 16 * st.stop + 3]).toContain(sg.id);
    for (let k = 0; k < pads.kn; k++) {
      const id = pads.kId[k] as number;
      const stop = Math.floor((id - PAD_ID_BASE) / 16);
      expect(stop).toBeGreaterThanOrEqual(0);
      expect(stop).toBeLessThan(stopsFor(SEED).n);
    }
  });

  it("answers padAtU, padAt and wayNear as a scan of the table's records does, at 10,000 places and at the edges of the range", () => {
    const t = stopsFor(SEED);
    const pts = places(t);
    expect(pts.length).toBeGreaterThan(10_000);
    let inPad = 0;
    let outside = 0;
    let onWay = 0;
    for (const p of pts) {
      const wantU = scanU(t, p.u, p.z);
      expect(padAtU(SEED, p.u, p.z), `padAtU u ${p.u} z ${p.z}`).toBe(wantU);
      const x = 100 + p.u;
      const wantX = scanX(t, x, p.z);
      expect(padAt(SEED, x, p.z), `padAt x ${x} z ${p.z}`).toBe(wantX);
      const centre = Math.floor(p.z / STATION - t.cxFirst);
      if (centre >= 0 && centre + 1 < t.cx.length) {
        const cx = centreOf(t, p.z);
        expect(padAt(SEED, cx + p.u, p.z), `padAt on the line, u ${p.u} z ${p.z}`).toBe(scanX(t, cx + p.u, p.z));
      }
      const wantWay = scanWay(t, 100 + p.u * 3, p.z);
      const gotWay = wayNear(SEED, 100 + p.u * 3, p.z);
      expect(gotWay, `wayNear z ${p.z}`).toBe(wantWay !== Infinity);
      if (gotWay) {
        expect(WAY_R[0] as number).toBeCloseTo(wantWay, 9);
        expect(wayDistanceAt(SEED, 100 + p.u * 3, p.z)).toBeCloseTo(wantWay, 9);
        onWay++;
      }
      if (wantU >= 0) inPad++;
      if (Math.floor(p.z / SLOT) - FIRST < 0 || Math.floor(p.z / SLOT) - FIRST >= COUNT) outside++;
    }
    expect(inPad, "places in a pad's reach").toBeGreaterThan(300);
    expect(outside, "places past the index").toBeGreaterThan(300);
    // The ways' boxes are narrow, so the places are also laid along each way's line, to either side and a little past its ends.
    let along = 0;
    for (let i = 0; i < t.n; i++) {
      if ((t.wayForm[i] as number) === 0) continue;
      const o = i * WAY_STRIDE;
      for (const [fx, fz] of [[W_CX, W_CZ], [W_HX, W_HZ], [W_FX, W_FZ]] as const) {
        for (const [dx, dz] of [[0, 0], [2, 0], [-5, 3], [0, 11], [13, 0], [-11, -9], [30, 30]] as const) {
          const x = (t.wayAt[o + fx] as number) + dx;
          const z = (t.wayAt[o + fz] as number) + dz;
          const want = scanWay(t, x, z);
          expect(wayNear(SEED, x, z), `way of stop ${i} at ${dx},${dz}`).toBe(want !== Infinity);
          if (want !== Infinity) {
            expect(WAY_R[0] as number).toBeCloseTo(want, 9);
            along++;
          }
        }
      }
    }
    expect(along, "places the ways hold").toBeGreaterThan(20);
    expect(onWay).toBeGreaterThanOrEqual(0);
  });

  it("answers the same from the way down the hot path goes when it switches world and back, and counts a miss for a world it holds nothing of and none for a place past the slots", () => {
    const t = stopsFor(SEED);
    const i = Math.floor(t.n / 2);
    const z = t.z[i] as number;
    const u = (t.near[i] as number) + (t.depth[i] as number) / 2;
    expect(padAtU(SEED, u, z)).toBe(i);
    const before = missed();
    expect(padAtU(777, u, z), "a world this thread holds nothing of").toBe(-1);
    expect(missed()).toBe(before + 1);
    expect(padAt(777, 100, z)).toBe(-1);
    expect(wayNear(777, 100, z)).toBe(false);
    expect(missed()).toBe(before + 3);
    // Back to the held world: the same answer, and a place past the slots is no stop and no miss.
    expect(padAtU(SEED, u, z)).toBe(i);
    const held = missed();
    expect(padAtU(SEED, u, 30000)).toBe(-1);
    expect(padAtU(SEED, u, -30000)).toBe(-1);
    expect(padAt(SEED, 100, 25000)).toBe(-1);
    expect(wayNear(SEED, 100, 25000)).toBe(false);
    expect(missed(), "no miss for a place past the slots").toBe(held);
    expect(padAtU(SEED, u, z)).toBe(i);
  });
});
