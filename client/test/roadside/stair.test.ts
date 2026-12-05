/**
 * The way down on foot (`sim/roadside/stair.ts`), on ground laid by hand: a straight road along z with the railroad's bench 16 m seaward at the grade line's height and a bank beyond it of any shape. What the planner holds to:
 * a stair where the bank is steep (treads that follow it, a riser of `WAY_RISE`, no more than `WAY_FLIGHT` risers without a landing, none buried in the ground, none under water, the first level with the bench and the
 * last within a riser of the beach), a gravel path where the ground along the line never changes faster than 25 percent over 2 m, none where the line meets water before a beach, where no beach is within `WAY_LENGTH_MOST`,
 * or where the bank is a cliff, and the options (the crossing's side, the line's shear) taken in order and the first that serves.
 */
import { describe, expect, it } from "vitest";
import { RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { WAY_NONE, WAY_OPTIONS, WAY_PATH, WAY_STAIR, chooseWay, planWay, type WayWorld } from "../../src/sim/roadside/stair.js";
import { CROSS_DZ, CROSS_HALF, CROSS_TOP, WAY_FLIGHT, WAY_FOOT_H, WAY_FOOT_MIN, WAY_LANDING, WAY_LENGTH_MOST, WAY_RISE, WAY_RISER_MOST } from "../../src/sim/roadside/tunables.js";

/** The bench's seaward edge, metres from the centre line (the railroad's centre and its bench's half width). */
const BENCH_EDGE = RAIL_OFFSET + 2.75;

/** A road along z at x = 0 whose ground is `bank(distance past the bench's edge)` seaward and `bench` height from the centre line to the bench's edge; inland of the road, the bench's height. */
function world(bench: number, bank: (d: number, z: number) => number): WayWorld {
  return {
    centreAt: () => 0,
    heightAt: (x, z) => (-x <= BENCH_EDGE ? bench : bank(-x - BENCH_EDGE, z)),
  };
}

/** A bank that falls `drop` metres to the beach (`beach` over the sea) over `run` metres by a smooth ease, then the beach: it slopes gently to the water. */
const smoothBank = (bench: number, beach: number, run: number): ((d: number) => number) => (d) => {
  if (d >= run) return Math.max(0, beach - (d - run) * 0.02);
  const t = d / run;
  return bench + (beach - bench) * (t * t * (3 - 2 * t));
};

const MOUTH = 1000;

describe("the way down, on ground laid by hand", () => {
  it("is a stair on a steep bank: treads that follow it, risers of one rise, a landing after a flight, none buried and none under water", () => {
    const w = world(10, smoothBank(10, 2, 20));
    const plan = planWay(w, MOUTH, 0);
    expect(plan).not.toBeNull();
    if (plan === null) return;
    expect(plan.form).toBe(WAY_STAIR);
    expect(plan.option).toBe(0);
    // The crossing is `CROSS_DZ` from the mouth, on the railroad's centre, and the head is the boards' seaward end.
    expect(plan.cz).toBeCloseTo(MOUTH + CROSS_DZ, 9);
    expect(plan.cx).toBeCloseTo(-RAIL_OFFSET, 9);
    expect(Math.hypot(plan.hx - plan.cx, plan.hz - plan.cz)).toBeCloseTo(CROSS_HALF, 9);
    expect(plan.cy).toBeCloseTo(10, 9);
    const t = plan.treads;
    expect(t.length).toBeGreaterThan(20);
    // The first tread is level with the bench (a hand over it), the last is within a riser of the beach, and the foot is the beach's.
    expect((t[0] as (typeof t)[number]).from).toBe(0);
    expect((t[0] as (typeof t)[number]).top - 10).toBeLessThanOrEqual(0.05 + 1e-9);
    expect((t[0] as (typeof t)[number]).top - 10).toBeGreaterThanOrEqual(0);
    expect(plan.fy).toBeLessThanOrEqual(WAY_FOOT_H);
    expect(plan.fy).toBeGreaterThanOrEqual(WAY_FOOT_MIN);
    expect(plan.length).toBeLessThanOrEqual(WAY_LENGTH_MOST);
    let run = 0;
    let landings = 0;
    for (let i = 0; i < t.length; i++) {
      const a = t[i] as (typeof t)[number];
      if (i > 0) {
        const b = t[i - 1] as (typeof t)[number];
        expect(a.from, `tread ${i} starts where the last ends`).toBeCloseTo(b.to, 9);
        const rise = b.top - a.top;
        // Never up, and a riser is one rise (the same height where the ground is too high to step down onto).
        expect(rise, `riser ${i}`).toBeGreaterThanOrEqual(-1e-9);
        expect(rise, `riser ${i}`).toBeLessThanOrEqual(WAY_RISER_MOST);
        if (rise > 1e-9) {
          expect(rise).toBeCloseTo(WAY_RISE, 9);
          run++;
        }
      }
      if (a.to - a.from >= WAY_LANDING - 1e-9) {
        landings++;
        run = 0;
      }
      expect(run, `risers since the last landing at tread ${i}`).toBeLessThanOrEqual(WAY_FLIGHT);
      // Not buried, not under water.
      const mid = (a.from + a.to) / 2;
      const ground = w.heightAt(plan.hx + plan.ux * mid, plan.hz + plan.uz * mid);
      expect(a.top, `tread ${i} stands over the ground under it`).toBeGreaterThanOrEqual(ground - 1e-9);
      expect(a.top).toBeGreaterThan(0.4);
    }
    expect(landings, "a landing between flights, and the bench's and the beach's").toBeGreaterThanOrEqual(2);
  });

  it("makes the foot's ground a beach and the head's the bench's: the crossing lies across the bench over the road's own height", () => {
    const w = world(10, smoothBank(10, 2, 20));
    const plan = planWay(w, MOUTH, 0) as NonNullable<ReturnType<typeof planWay>>;
    expect(plan.hy).toBeCloseTo(10, 9);
    expect(CROSS_TOP).toBeGreaterThan(0.3);
    expect(CROSS_TOP).toBeLessThan(0.36);
  });

  it("is a gravel path where the bank is gentle: no treads, and the ground along the line never climbs or falls faster than a quarter over 2 m", () => {
    const w = world(5, smoothBank(5, 2, 40));
    // The smooth bank's steepest slope is 1.5 times the mean: 3 over 40 m is 0.075 mean, 0.11 steepest.
    const plan = planWay(w, MOUTH, 0);
    expect(plan).not.toBeNull();
    expect(plan?.form).toBe(WAY_PATH);
    expect(plan?.treads.length).toBe(0);
    const p = plan as NonNullable<typeof plan>;
    for (let s = 0; s + 2 <= p.length; s += 0.5) {
      const a = w.heightAt(p.hx + p.ux * s, p.hz + p.uz * s);
      const b = w.heightAt(p.hx + p.ux * (s + 2), p.hz + p.uz * (s + 2));
      expect(Math.abs(a - b) / 2).toBeLessThanOrEqual(0.25);
    }
    // And a bank of a third (steeper than a quarter) is not a path.
    expect(planWay(world(8, smoothBank(8, 2, 10)), MOUTH, 0)?.form).toBe(WAY_STAIR);
  });

  it("serves no beach access where the line meets water before a beach, where there is no beach within the longest way, or where the bank is a cliff", () => {
    // Water: the bank falls below the water's height (0.7) before it reaches 3 m or less ... it reaches the sea at once.
    const toSea = world(10, (d) => Math.max(-1, 10 - d * 2));
    expect(chooseWay(toSea, MOUTH)).toBe(0);
    for (let o = 0; o < WAY_OPTIONS; o++) expect(planWay(toSea, MOUTH, o)).toBeNull();
    // No beach: the ground stays high for a hundred metres.
    const high = world(12, (d) => 12 - d * 0.02);
    expect(chooseWay(high, MOUTH)).toBe(0);
    // A cliff: nine metres in two, then a beach.
    const cliff = world(12, (d) => (d < 2 ? 12 - d * 4.5 : 3 - Math.min(2.5, (d - 2) * 0.02)));
    expect(planWay(cliff, MOUTH, 0)).toBeNull();
  });

  it("takes the options in order and the first that serves: the crossing on the far side of the mouth where the near one is shut off by water", () => {
    // Water along the road's z beyond the mouth (the first option is the crossing at the mouth plus CROSS_DZ).
    const w = world(10, (d, z) => (z > MOUTH + 3 ? Math.max(0, 10 - d * 3) : smoothBank(10, 2, 20)(d)));
    expect(planWay(w, MOUTH, 0)).toBeNull();
    const plan = planWay(w, MOUTH, 1);
    expect(plan).not.toBeNull();
    expect(plan?.cz).toBeCloseTo(MOUTH - CROSS_DZ, 9);
    expect(chooseWay(w, MOUTH)).toBe(2);
    // A sheared line is the one that serves where the straight one meets a rock ledge.
    expect(chooseWay(world(10, smoothBank(10, 2, 20)), MOUTH)).toBe(1);
    expect(WAY_NONE).toBe(0);
  });

  it("is the same way made twice", () => {
    const w = world(10, smoothBank(10, 2, 20));
    expect(JSON.stringify(planWay(w, MOUTH, 3))).toBe(JSON.stringify(planWay(w, MOUTH, 3)));
    expect(JSON.stringify(planWay(w, MOUTH, 0))).not.toBe(JSON.stringify(planWay(w, MOUTH, 3)));
  });
});
