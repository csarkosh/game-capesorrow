/**
 * The pole sign clears the power line: its box and post stand 1 m or more from every wire (as `game/town/railGeometry.ts` draws them: the three wires of each span between a pole and the next, with the span's sag), the crossarms
 * and the poles, at every station of the 41 worlds. The wires' heights are worked out here from the line's own drawing constants and the ground, not from the station's: the station's `lowestWireAt` is held to them. The sign that
 * the first stage drew (its box from 6.4 to 9.9 m) is the control: it does not clear.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CROSSARM, POLE_RADIUS, SAG_PER_SQUARE, WIRE_SEGMENTS } from "../../src/game/town/railGeometry.js";
import { POLE_HEIGHT, nextPole, polesIn } from "../../src/sim/town/powerLine.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { padsOf, padX, tangentOf } from "../../src/sim/roadside/pad.js";
import { LINE_ARM_WIRE, LINE_FOOT, LINE_SAG, LINE_SAG_SPAN, SIGN_HIGH, SIGN_LOW_MIN, SIGN_WIRE_CLEAR, lowestWireAt } from "../../src/sim/roadside/station.js";
import { SIGN_POST_U } from "../../src/sim/roadside/tunables.js";
import { WORLDS, walked } from "./worlds.js";

type P3 = readonly [number, number, number];

/** The distance from a point to an oriented box: centre (x, z), unit `along` (ux, uz), half along, half across, and the height range y0 to y1. */
function toBox(p: P3, cx: number, cz: number, ux: number, uz: number, ha: number, hv: number, y0: number, y1: number): number {
  const dx = p[0] - cx;
  const dz = p[2] - cz;
  const a = Math.abs(dx * ux + dz * uz) - ha;
  const b = Math.abs(dx * uz - dz * ux) - hv;
  const c = p[1] < y0 ? y0 - p[1] : p[1] > y1 ? p[1] - y1 : 0;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), c);
}

/** The points of the wires of the spans about `z` (within 6 m of it along z), every 5 cm of a span's length, as the line draws them (a parabola, finer than its eight segments). */
function wirePoints(seed: number, z: number): P3[] {
  const out: P3[] = [];
  const poles = polesIn(seed, z - 150, z + 150);
  for (const p of poles) {
    const q = nextPole(seed, p.k);
    if (q.z < z - 8 || p.z > z + 8) continue;
    const gp = elevationSampleAt(seed, p.x, p.z).h - LINE_FOOT;
    const gq = elevationSampleAt(seed, q.x, q.z).h - LINE_FOOT;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz);
    const ux = dz / len;
    const uz = -dx / len;
    const sag = Math.min(SAG_PER_SQUARE * len * len, SAG_PER_SQUARE * 100 * 100);
    const topP = gp + POLE_HEIGHT;
    const topQ = gq + POLE_HEIGHT;
    const ends: [number, number, number, number][] = [
      [-CROSSARM / 2 + 0.12, topP - 0.7 + 0.3, -CROSSARM / 2 + 0.12, topQ - 0.7 + 0.3],
      [CROSSARM / 2 - 0.12, topP - 0.7 + 0.3, CROSSARM / 2 - 0.12, topQ - 0.7 + 0.3],
      [0, topP + 0.12, 0, topQ + 0.12],
    ];
    for (const [oa, ya, ob, yb] of ends) {
      const n = Math.ceil(len / 0.05);
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const x = p.x + ux * oa + (q.x + ux * ob - (p.x + ux * oa)) * t;
        const zz = p.z + uz * oa + (q.z + uz * ob - (p.z + uz * oa)) * t;
        if (Math.abs(zz - z) <= 6) out.push([x, ya + (yb - ya) * t - sag * 4 * t * (1 - t), zz]);
      }
    }
  }
  return out;
}

/** The least distance from a sign (its box, `low` to `low + high` over the ground at its foot; its post from the foot to `low`) to the line's wires, crossarms and poles. */
function clearance(seed: number, t: ReturnType<typeof walked>["table"], u: number, z: number, low: number, high: number): { wires: number; arms: number; poles: number } {
  const x = padX(t, u, z);
  const tan = tangentOf(t, z);
  const foot = elevationSampleAt(seed, x, z).h;
  let wires = Infinity;
  for (const w of wirePoints(seed, z)) {
    wires = Math.min(wires, toBox(w, x, z, tan[0], tan[1], 0.15, 1.5, foot + low, foot + low + high), toBox(w, x, z, 1, 0, 0.2, 0.2, foot - 0.1, foot + low));
  }
  let arms = Infinity;
  let poles = Infinity;
  for (const p of polesIn(seed, z - 30, z + 30)) {
    const gp = elevationSampleAt(seed, p.x, p.z).h - LINE_FOOT;
    const q = nextPole(seed, p.k);
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz);
    const ux = dz / len;
    const uz = -dx / len;
    const top = gp + POLE_HEIGHT;
    // The sign's box and post against the crossarm (a box 2.4 by 0.12 by 0.12 at the pole's top less 0.7) and against the pole (a post of radius 0.16 as a box).
    const sample: P3[] = [];
    for (let a = -1; a <= 1; a += 0.1) for (let b = -1; b <= 1; b += 0.1) for (const c of [0, 1]) sample.push([x + tan[0] * a * 0.15 + tan[1] * b * 1.5, foot + low + c * high, z + tan[1] * a * 0.15 - tan[0] * b * 1.5]);
    for (const s of sample) {
      arms = Math.min(arms, toBox(s, p.x, p.z, ux, uz, CROSSARM / 2, 0.06, top - 0.7, top - 0.58));
      poles = Math.min(poles, toBox(s, p.x, p.z, 1, 0, POLE_RADIUS, POLE_RADIUS, gp, top));
    }
  }
  return { wires: wires, arms, poles };
}

describe("the pole sign and the power line", () => {
  it("holds the station's own wire height to the line's drawing constants", () => {
    expect(LINE_FOOT).toBe(0.3);
    expect(LINE_SAG).toBe(SAG_PER_SQUARE);
    expect(LINE_SAG_SPAN).toBe(100);
    expect(LINE_ARM_WIRE).toBeCloseTo(-0.7 + 0.12 + 0.18, 12);
    expect(WIRE_SEGMENTS).toBe(8);
    expect(POLE_HEIGHT).toBe(9.5);
  });

  it("stands 1 m or more clear of every wire, crossarm and pole at every station of the 41 worlds; the first stage's sign did not", () => {
    let stations = 0;
    let worst = Infinity;
    let worstArm = Infinity;
    let worstPole = Infinity;
    let oldFails = 0;
    let lowest = Infinity;
    let highest = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      for (const st of padsOf(seed).stations) {
        stations++;
        const sg = st.sign;
        expect(sg, `world ${seed} stop ${st.stop}: a sign`).not.toBeNull();
        if (sg === null) continue;
        const c = clearance(seed, t, sg.u, sg.z, sg.low, sg.high);
        worst = Math.min(worst, c.wires);
        worstArm = Math.min(worstArm, c.arms);
        worstPole = Math.min(worstPole, c.poles);
        expect(c.wires, `world ${seed} stop ${st.stop}: a wire ${c.wires.toFixed(2)} m from the sign`).toBeGreaterThanOrEqual(1);
        expect(c.arms, `a crossarm ${c.arms.toFixed(2)} m from the sign`).toBeGreaterThanOrEqual(1);
        expect(c.poles, `a pole ${c.poles.toFixed(2)} m from the sign`).toBeGreaterThanOrEqual(1);
        expect(sg.low, "a sign's bottom is over a person's reach").toBeGreaterThanOrEqual(SIGN_LOW_MIN - 1e-9);
        expect(sg.high).toBeGreaterThan(1.2);
        expect(sg.high).toBeLessThanOrEqual(SIGN_HIGH + 1e-9);
        lowest = Math.min(lowest, sg.low + sg.high);
        highest = Math.max(highest, sg.low + sg.high);
        // The control: the first stage's sign (6.4 to 9.9 m).
        if (clearance(seed, t, SIGN_POST_U, sg.z, 6.4, 3.5).wires < 0.5) oldFails++;
        // And the station's wire height is the line's: the lowest wire at the sign's z, as drawn.
        const foot = elevationSampleAt(seed, padX(t, sg.u, sg.z), sg.z).h;
        expect(lowestWireAt(seed, sg.z) - foot - SIGN_WIRE_CLEAR + 1e-6).toBeGreaterThanOrEqual(sg.low + sg.high);
      }
    }
    expect(stations).toBe(198);
    expect(oldFails, "the first stage's sign passes through or near a wire at most stations").toBeGreaterThan(stations * 0.8);
    expect(worst).toBeGreaterThanOrEqual(1);
    // (The worst clearances over the 41 worlds are reported in the stage's notes.)
    expect(`${worst.toFixed(2)} ${worstArm.toFixed(2)} ${worstPole.toFixed(2)} ${lowest.toFixed(2)} ${highest.toFixed(2)}`).toMatchInlineSnapshot(`"1.03 4.44 4.23 6.74 7.50"`);
  }, 600_000);
});
