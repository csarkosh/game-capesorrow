/**
 * The registry with the home window and several far windows held answers, place by place, what a scan of the right window's table answers: `padAtU`, `padAt`, `wayNear` (and `stopStepsNear`, `mouthSpansAt`, `padsFor`
 * for the window that holds the place), at places in the pads and near them, across the edges between far windows, in the gaps between the home stretch and the far windows, and past every window. Then a window is
 * dropped: its z answers nothing, at once (even where it was the window the lookups held in their registers), the others answer as they did, and made again it is the same table.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { missed, padAt, padAtU, stopKind, stopStation, stopsFor, wayDistanceAt, wayNear, WAY_R } from "../../src/sim/roadside/lookup.js";
import { FAR_LENGTH, farKey } from "../../src/sim/roadside/farLattice.js";
import { dropFarWindow, holdFarWindow } from "../../src/sim/roadside/farWalk.js";
import { mouthSpansAt, stopsEpochAsked } from "../../src/sim/roadside/mouth.js";
import { centreOf, padsFor, padSurfaceAtU, stationSurfaceAtU } from "../../src/sim/roadside/pad.js";
import { WAY_STRIDE, W_CX, W_CZ, W_DX, W_DZ, W_FX, W_FZ, W_HX, W_HZ } from "../../src/sim/roadside/stair.js";
import { stopStepsNear } from "../../src/sim/roadside/wayStops.js";
import { stopsDigest, type StopTable } from "../../src/sim/roadside/stops.js";
import { CROSS_HALF, REACH, SLOT, STATION, WAY_MASK_REACH } from "../../src/sim/roadside/tunables.js";
import { ASK, HOME_KEY, dropWindow, homeWindow, windowFor, windowsOf, type StopWindow } from "../../src/sim/roadside/windows.js";

const SEED = 20261121;
/** The far windows held: five side by side to the north and two to the south, so that the edges between far windows, the gap between the home stretch and the first, and a beach access's way are all in the sample. */
const HELD = [3, 4, 5, 6, 7, -4, -5];

/** The stop whose reach holds (u, z) in table `t`, by a scan; -1 where the slot is not in the table's index. */
function scanU(t: StopTable, u: number, z: number): number {
  const s = Math.floor(z / SLOT) - (t.firstSlot - 1);
  if (s < 0 || s >= t.index.length) return -1;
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

function scanWay(t: StopTable, x: number, z: number): number {
  const s = Math.floor(z / SLOT) - (t.firstSlot - 1);
  if (s < 0 || s >= t.index.length) return Infinity;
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

/** The window of the registry that holds z, found by a scan of the list (the oracle of `windowFor`). */
function holder(z: number): StopWindow | null {
  for (const w of windowsOf(SEED)) if (z >= w.zLo && z < w.zHi) return w;
  return null;
}

function places(): { u: number; z: number }[] {
  let state = 0x2545f491;
  const rnd = (): number => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0;
    state = Math.imul(state ^ (state >>> 12), 0x297a2d39) | 0;
    return ((state ^ (state >>> 15)) >>> 0) / 4294967296;
  };
  const out: { u: number; z: number }[] = [];
  for (const w of [...windowsOf(SEED)].sort((a, b) => a.key - b.key)) {
    const t = w.table;
    for (let k = 0; k < 600 && t.n > 0; k++) {
      const i = Math.floor(rnd() * t.n);
      out.push({ u: -20 + rnd() * 110, z: (t.z[i] as number) + (rnd() - 0.5) * 220 });
    }
  }
  for (let k = 0; k < 2500; k++) out.push({ u: -60 + rnd() * 260, z: -42000 + rnd() * 100000 });
  // The edges: each held window's, the home stretch's, and the places either side of them.
  const edges = [-6, -5, -4, -3, 2, 3, 4, 5, 6, 7, 8].map((k) => k * FAR_LENGTH).concat([-20224, 20224, -19968, 19968]);
  for (const e of edges) for (const dz of [-513, -512, -257, -256, -255, -64, -31, -1, -0.5, 0, 0.5, 1, 31, 64, 255, 256, 257, 511, 512, 513]) for (const u of [-12, 3, 10, 15, 25, 60]) out.push({ u, z: e + dz });
  return out;
}

/** Every lookup, at every place, against the scan of the window the registry holds the place in. */
function checkAll(label: string): { inPad: number; farInPad: number; nothing: number; onWay: number } {
  let inPad = 0;
  let farInPad = 0;
  let nothing = 0;
  let onWay = 0;
  const before = missed();
  for (const p of places()) {
    const w = holder(p.z);
    ASK[0] = p.z;
    expect(windowFor(SEED), `${label}: window at z ${p.z}`).toBe(w);
    ASK[0] = NaN;
    const t = w === null ? null : w.table;
    const want = t === null ? -1 : scanU(t, p.u, p.z);
    expect(padAtU(SEED, p.u, p.z), `${label}: padAtU u ${p.u} z ${p.z}`).toBe(want);
    if (want >= 0 && t !== null) {
      expect(stopStation(want), `${label}: the window the answer is of`).toBe(t.z[want]);
      expect(stopKind(want)).toBe(t.kind[want]);
      inPad++;
      if (w !== null && w.key !== HOME_KEY) farInPad++;
    }
    if (want < 0) nothing++;
    // By x, on the window's centre line.
    if (t !== null && t.cx.length > 0) {
      const k = Math.floor(p.z / STATION - t.cxFirst);
      if (k >= 0 && k + 1 < t.cx.length) {
        const cx = centreOf(t, p.z);
        expect(padAt(SEED, cx + p.u, p.z), `${label}: padAt u ${p.u} z ${p.z}`).toBe(scanU(t, p.u, p.z));
      }
    }
    const x = 100 + p.u * 3;
    const wantWay = t === null ? Infinity : scanWay(t, x, p.z);
    expect(wayNear(SEED, x, p.z), `${label}: wayNear z ${p.z}`).toBe(wantWay !== Infinity);
    if (wantWay !== Infinity) {
      expect(WAY_R[0] as number).toBeCloseTo(wantWay, 9);
      expect(wayDistanceAt(SEED, x, p.z)).toBeCloseTo(wantWay, 9);
      onWay++;
    }
    // The pads' ground and the steps and the spans are the window's own.
    expect(mouthSpansAt(SEED, p.z) === null, `${label}: spans at ${p.z}`).toBe(w === null);
    ASK[0] = p.z;
    expect(stopsEpochAsked(SEED), `${label}: epoch at ${p.z}`).toBe(w === null ? 0 : 1);
    const pads = padsFor(SEED);
    expect(pads.n, `${label}: pads at ${p.z}`).toBe(t === null ? 0 : t.n);
    ASK[0] = NaN;
    const surface = padSurfaceAtU(SEED, p.u, p.z) || stationSurfaceAtU(SEED, p.u, p.z);
    if (want < 0) expect(surface, `${label}: no stop, no surface at ${p.u},${p.z}`).toBe(false);
    const steps = stopStepsNear(SEED, x, p.z);
    if (steps !== null) expect(w, `${label}: steps only in a window`).not.toBeNull();
  }
  // Along the line of each far way, to either side and a little past its ends: the way's boxes are narrow.
  for (const w of windowsOf(SEED)) {
    const t = w.table;
    for (let i = 0; i < t.n; i++) {
      if ((t.wayForm[i] as number) === 0) continue;
      const o = i * WAY_STRIDE;
      for (const [fx, fz] of [[W_CX, W_CZ], [W_HX, W_HZ], [W_FX, W_FZ]] as const) {
        for (const [dx, dz] of [[0, 0], [2, 0], [-5, 3], [0, 11], [13, 0], [-11, -9], [30, 30]] as const) {
          const x = (t.wayAt[o + fx] as number) + dx;
          const z = (t.wayAt[o + fz] as number) + dz;
          const holdsIt = holder(z);
          const want = holdsIt === null ? Infinity : scanWay(holdsIt.table, x, z);
          expect(wayNear(SEED, x, z), `${label}: way of stop ${i} at ${dx},${dz}`).toBe(want !== Infinity);
          if (want !== Infinity) {
            expect(WAY_R[0] as number).toBeCloseTo(want, 9);
            onWay++;
          }
          const steps = stopStepsNear(SEED, x, z);
          if (dx === 0 && dz === 0 && fx === W_HX) expect(steps, `${label}: the head of stop ${i}'s way has steps`).not.toBeNull();
        }
      }
    }
  }
  expect(missed(), `${label}: no miss: a place no window holds is no stop, not a miss`).toBe(before);
  return { inPad, farInPad, nothing, onWay };
}

describe("the registry with the home window and far windows held", () => {
  it("answers every lookup as a scan of the window that holds the place does, across the edges between windows and in the gaps, and nothing after a window is dropped", () => {
    stopsFor(SEED);
    const wins: StopWindow[] = [];
    for (const w of HELD) {
      const win = holdFarWindow(SEED, w);
      expect(win, `window ${w}`).not.toBeNull();
      wins.push(win as StopWindow);
    }
    expect(windowsOf(SEED).length).toBe(1 + HELD.length);
    expect(windowsOf(SEED)[0]).toBe(homeWindow(SEED));
    let stops = 0;
    for (const w of wins) stops += w.table.n;
    expect(stops, "the held windows hold stops").toBeGreaterThan(6);

    const all = checkAll("three windows and one more held");
    expect(all.inPad).toBeGreaterThan(500);
    expect(all.farInPad, "places in far windows' pads").toBeGreaterThan(200);
    expect(all.onWay, "places on a far window's way").toBeGreaterThan(0);
    expect(all.nothing).toBeGreaterThan(1000);

    // The window with the most stops goes; right after, the very z of a stop of it: nothing, though the lookups held it in their registers.
    let gone = wins[0] as StopWindow;
    for (const w of wins) if (w.table.n > gone.table.n) gone = w;
    const t = gone.table;
    const zStop = t.z[0] as number;
    const uStop = (t.near[0] as number) + (t.depth[0] as number) / 2;
    expect(padAtU(SEED, uStop, zStop)).toBe(0);
    const digest = stopsDigest(t);
    const key = gone.key;
    expect(dropWindow(SEED, key)).toBe(true);
    expect(padAtU(SEED, uStop, zStop), "the dropped window's stop: nothing").toBe(-1);
    expect(padAtU(SEED, uStop, zStop + 3)).toBe(-1);
    expect(padAt(SEED, 100, zStop)).toBe(-1);
    expect(wayNear(SEED, 100, zStop)).toBe(false);
    ASK[0] = zStop;
    expect(windowFor(SEED)).toBeNull();
    expect(padsFor(SEED).n).toBe(0);
    ASK[0] = NaN;
    expect(mouthSpansAt(SEED, zStop)).toBeNull();
    expect(windowsOf(SEED).length).toBe(HELD.length);
    expect(dropWindow(SEED, key), "dropped once").toBe(false);
    expect(dropWindow(SEED, HOME_KEY), "the home window is not let go").toBe(false);
    expect(dropWindow(12345, key)).toBe(false);

    const after = checkAll("after the drop");
    expect(after.inPad).toBeLessThan(all.inPad);
    expect(after.farInPad).toBeLessThan(all.farInPad);

    // Dropped and made again: the same table, held again, and the lookups answer for it again.
    const w = (key - farKey(0)) as number;
    const again = holdFarWindow(SEED, w);
    expect(again).not.toBeNull();
    expect(again).not.toBe(gone);
    expect(stopsDigest((again as StopWindow).table)).toBe(digest);
    expect(padAtU(SEED, uStop, zStop)).toBe(0);
    const whole = checkAll("held again");
    expect(whole.inPad).toBe(all.inPad);

    // Let every far window go: the home one answers alone, as it did.
    for (const h of HELD) expect(dropFarWindow(SEED, h)).toBe(true);
    expect(windowsOf(SEED).length).toBe(1);
    expect(padAtU(SEED, uStop, zStop)).toBe(-1);
    const alone = stopsFor(SEED);
    expect(padAtU(SEED, (alone.near[3] as number) + 1, alone.z[3] as number)).toBe(3);
  }, 240_000);
});
