// A walker's own time (`walkerTime.ts`): one the player stops is not carried on by the day's clock, stands while held, and goes on late.
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { HOUR_S } from "../../src/game/dayClock.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { alongAt, walkHours, walkersFor } from "../../src/game/town/walkers.js";
import { newWalkerTimes, stepWalkerTimes, walkerDone, walkerHour, walkerStill } from "../../src/game/town/walkerTime.js";

const FRAME = 1 / 60 / HOUR_S;

describe("a walker's own time", () => {
  it("is the day's for one never stopped", () => {
    const set = newWalkerTimes();
    stepWalkerTimes(set, [{ id: 7, held: false, still: false }], 12);
    expect(walkerHour(set, 7, 12.3)).toBe(12.3);
    expect(walkerStill(set, 7)).toBe(false);
    expect(set.late.size).toBe(0);
  });

  it("stands still while they are held, and runs again late by as long as that was", () => {
    const set = newWalkerTimes();
    let hour = 12;
    // Held for 400 frames: their hour is the hour they were stopped at, whatever the day's is.
    for (let i = 0; i < 400; i++) {
      stepWalkerTimes(set, [{ id: 7, held: true, still: i > 30 }], hour);
      expect(walkerHour(set, 7, hour)).toBe(12);
      hour += FRAME;
    }
    expect(walkerStill(set, 7)).toBe(true);
    // Let go: late by the 400 frames, and their hour runs with the day's from there.
    stepWalkerTimes(set, [{ id: 7, held: false, still: false }], hour);
    expect(walkerStill(set, 7)).toBe(false);
    expect(walkerHour(set, 7, hour)).toBeCloseTo(12, 9);
    expect(walkerHour(set, 7, hour + 0.01)).toBeCloseTo(12.01, 9);
    // Stopped again later, the two holds add.
    hour += 0.01;
    for (let i = 0; i < 200; i++) {
      stepWalkerTimes(set, [{ id: 7, held: true, still: true }], hour);
      hour += FRAME;
    }
    stepWalkerTimes(set, [{ id: 7, held: false, still: false }], hour);
    expect(hour - walkerHour(set, 7, hour)).toBeCloseTo(600 * FRAME, 9);
  });

  it("keeps a real walker on their path while held past the end of their trip, and brings them to their door late", () => {
    const ground = townGround(seedFromToken("sorrow"));
    const w = walkersFor(ground.plan, ground.anchor).find((q) => q.length > 60) as NonNullable<ReturnType<typeof walkersFor>[number]>;
    const set = newWalkerTimes();
    const mid = w.t0 + walkHours(w) / 2;
    const half = alongAt(w, mid);
    expect(half).toBeGreaterThan(0);
    // Stopped half way, and held until long after the day's clock has their trip over.
    let hour = mid;
    while (hour < w.t0 + walkHours(w) * 2) {
      stepWalkerTimes(set, [{ id: w.id, held: true, still: true }], hour);
      hour += FRAME * 20;
    }
    expect(alongAt(w, hour)).toBe(-1);
    expect(alongAt(w, walkerHour(set, w.id, hour))).toBeCloseTo(half, 6);
    // Let go, they walk the rest of it from where they stopped, at their own speed, and are done as long after as the half took.
    stepWalkerTimes(set, [{ id: w.id, held: false, still: false }], hour);
    const quarter = hour + walkHours(w) / 4;
    expect(alongAt(w, walkerHour(set, w.id, quarter))).toBeCloseTo(w.length * 0.75, 3);
    const after = hour + walkHours(w) / 2 + FRAME * 2;
    expect(alongAt(w, walkerHour(set, w.id, after))).toBe(-1);
    // Their lateness is forgotten with the trip: the next day's is on time.
    walkerDone(set, w.id);
    expect(set.late.size).toBe(0);
    expect(walkerHour(set, w.id, w.t0 + 24.01)).toBe(w.t0 + 24.01);
  });

  it("does not forget one who is held when their trip would be over", () => {
    const set = newWalkerTimes();
    stepWalkerTimes(set, [{ id: 3, held: true, still: true }], 9);
    walkerDone(set, 3);
    expect(walkerHour(set, 3, 15)).toBe(9);
  });
});
