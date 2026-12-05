/**
 * The stands of a beach access's way (`wayStops.ts`) meet the ground, at every beach access of the 41 worlds: no gap over 5 cm between the stair, the boards and the bank at the head, nor between them and the beach at the
 * foot, no tread buried more than a hand's breadth and none under water, and the walked top is the one drawn (the stand's top is the treads' tops, a riser's run between). Read from the stands themselves, with no walker.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { WAY_STAIR } from "../../src/sim/roadside/stair.js";
import { WAY_CLEAR, WAY_RISE, WET } from "../../src/sim/roadside/tunables.js";
import { flightOf, waysOf } from "../../src/sim/roadside/wayStops.js";
import { topOf } from "../../src/sim/town/steps/field.js";
import { walked, WORLDS } from "./worlds.js";

/** The most a stand's end may stand over or under the ground it meets, metres. */
const GAP = 0.05;

describe("the stands of the ways down meet the ground", () => {
  it("has no gap over 5 cm at either end of the boards or the stair's aprons, none of the treads is buried or under water, and the last tread is within a riser of the beach", () => {
    let stairs = 0;
    let ends = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const ways = waysOf(seed);
      const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
      for (const src of ways.sources) {
        if (src.kind !== "way") continue;
        const where = `world ${seed} stop ${src.stop}`;
        for (const st of src.steps.stands) {
          const o0 = (st.top[0] as readonly [number, number])[0];
          const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
          // Along the middle of the stand, at each end of its top: the walked top is no further from the ground than a hand.
          for (const o of [o0, o1]) {
            const x = st.w.ax + st.w.nx * o;
            const z = st.w.az + st.w.nz * o;
            const gap = topOf(st, o) - ground(x, z);
            expect(gap, `${where}: ${st.kind} at ${o.toFixed(2)} m from its wall: the top over the ground`).toBeLessThanOrEqual(GAP);
            // (An apron ends where it dips under the ground, which is walked there: a top under the ground is no gap.)
            ends++;
          }
        }
        const flight = flightOf(t, src.stop);
        if (t.wayForm[src.stop] !== WAY_STAIR || flight === null) continue;
        stairs++;
        const tr = flight.treads;
        const first = tr[0] as (typeof tr)[number];
        const last = tr[tr.length - 1] as (typeof tr)[number];
        // The highest ground across the first tread, as the treads are laid over it: the bench's (a lean along the road lifts one side of a stair's width by a few centimetres).
        let high = -Infinity;
        for (const c of [-1, -0.5, 0, 0.5, 1]) high = Math.max(high, ground(flight.ax - flight.uz * flight.half * c, flight.az + flight.ux * flight.half * c));
        expect(first.top - high, `${where}: the first tread over the bench`).toBeLessThanOrEqual(WAY_CLEAR + 1e-9);
        expect(first.top - high).toBeGreaterThanOrEqual(0);
        // The highest ground across the foot, as the planner reads it.
        const fx = flight.ax + flight.ux * last.to;
        const fz = flight.az + flight.uz * last.to;
        let footGround = -Infinity;
        for (const c of [-1, -0.5, 0, 0.5, 1]) footGround = Math.max(footGround, ground(fx - flight.uz * flight.half * c, fz + flight.ux * flight.half * c));
        expect(last.top - footGround, `${where}: the last tread within a riser of the beach`).toBeLessThanOrEqual(WAY_RISE + WAY_CLEAR + 1e-9);
        expect(footGround, `${where}: the foot is not water`).toBeGreaterThan(WET);
        for (const q of tr) {
          const mid = (q.from + q.to) / 2;
          const g = ground(flight.ax + flight.ux * mid, flight.az + flight.uz * mid);
          expect(q.top, `${where}: a tread buried`).toBeGreaterThanOrEqual(g - 1e-9);
          expect(q.top, `${where}: a tread under water`).toBeGreaterThan(WET);
        }
      }
    }
    expect(stairs).toBeGreaterThan(100);
    expect(ends).toBeGreaterThan(400);
  }, 600_000);
});
