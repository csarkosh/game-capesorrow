import { describe, expect, it } from "vitest";
import { JOINTS, createTwitch, type Joint } from "../../src/game/coldOpen/twitch.js";

/**
 * The creature's twitching, by played time alone: each joint on its own clock, snapping 10 to 60 degrees in 30 to 80 ms, holding, and
 * snapping back or on; one joint at a time at the first visit, several at once and without rest by the sixth; slow under the calm
 * choice; the head back on the eye within 0.3 s; and the same seed twitching the same way.
 */

const DEG = Math.PI / 180;

type Frame = { angles: Record<Joint, [number, number, number]>; snapped: Joint[] };

/** `seconds` of the twitch at `visit`, a step of `dt` (or the step's own from `dts`), each step's angles copied. */
function run(seed: number, visit: number, calm: boolean, seconds: number, dt: number | ((k: number) => number)): Frame[] {
  const t = createTwitch(seed);
  const out: Frame[] = [];
  let k = 0;
  for (let played = 0; played < seconds; k++) {
    const d = typeof dt === "number" ? dt : dt(k);
    played += d;
    const s = t.step(d, visit, calm);
    const angles = {} as Record<Joint, [number, number, number]>;
    for (const j of JOINTS) angles[j] = [s.angles[j].yaw, s.angles[j].pitch, s.angles[j].roll];
    out.push({ angles, snapped: [...s.snapped] });
  }
  return out;
}

const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** Whether joint `j` moved in step `k` (from the step before). */
const moved = (f: Frame[], k: number, j: Joint): boolean => k > 0 && dist(f[k]!.angles[j], f[k - 1]!.angles[j]) > 1e-9;
/** How many joints moved in step `k`. */
const movingAt = (f: Frame[], k: number): number => JOINTS.filter((j) => moved(f, k, j)).length;

/** Each run of steps in which joint `j` kept moving, ended before the record ends: its first step, its length in steps, and how far it went. */
function runsOf(f: Frame[], j: Joint): { first: number; steps: number; size: number }[] {
  const out: { first: number; steps: number; size: number }[] = [];
  let first = -1;
  for (let k = 1; k < f.length; k++) {
    const on = moved(f, k, j);
    if (on && first < 0) first = k;
    if (!on && first >= 0) {
      out.push({ first, steps: k - first, size: dist(f[k - 1]!.angles[j], f[first - 1]!.angles[j]) });
      first = -1;
    }
  }
  return out;
}

describe("the twitch", () => {
  it("names its joints: head, neck, chest, the arms' upper and lower parts, the hands, the thighs and the shins", () => {
    expect([...JOINTS]).toEqual([
      "head", "neck", "chest", "arm.upper.left", "arm.upper.right", "arm.lower.left", "arm.lower.right", "hand.left", "hand.right",
      "thigh.left", "thigh.right", "shin.left", "shin.right",
    ]);
  });

  it("snaps a joint 10 to 60 degrees, reached within 30 to 80 ms, each snap begun in the step before it moves", () => {
    const dt = 1 / 1000;
    for (let visit = 1; visit <= 7; visit++) {
      const f = run(7 + visit, visit, false, visit <= 2 ? 40 : 15, dt);
      let snaps = 0;
      for (const j of JOINTS) {
        for (const r of runsOf(f, j)) {
          snaps++;
          expect(r.steps * dt, `${j} at visit ${visit}`).toBeGreaterThanOrEqual(0.03 - 1e-9);
          expect(r.steps * dt, `${j} at visit ${visit}`).toBeLessThanOrEqual(0.08 + 1e-9);
          expect(r.size / DEG, `${j} at visit ${visit}`).toBeGreaterThanOrEqual(10);
          expect(r.size / DEG, `${j} at visit ${visit}`).toBeLessThanOrEqual(60);
          expect(f[r.first - 1]!.snapped, `${j} at visit ${visit}`).toContain(j);
        }
      }
      expect(snaps, `visit ${visit}`).toBeGreaterThan(4);
      // Every joint said to snap moves in the next step.
      for (let k = 0; k + 1 < f.length; k++) for (const j of f[k]!.snapped) expect(moved(f, k + 1, j), `${j} at visit ${visit}`).toBe(true);
    }
  });

  it("moves one joint at a time at the first visit", () => {
    const f = run(3, 1, false, 90, 1 / 60);
    let any = 0;
    for (let k = 0; k < f.length; k++) {
      const n = movingAt(f, k);
      expect(n, `step ${k}`).toBeLessThanOrEqual(1);
      any += n;
    }
    expect(any).toBeGreaterThan(20);
  });

  it("moves several at once by the sixth, with no rest over 0.5 s", () => {
    for (const visit of [6, 7]) {
      for (const seed of [1, 2, 99]) {
        const dt = 1 / 60;
        const f = run(seed, visit, false, 60, dt);
        let most = 0;
        let still = 0;
        let longest = 0;
        for (let k = 1; k < f.length; k++) {
          const n = movingAt(f, k);
          most = Math.max(most, n);
          still = n === 0 ? still + dt : 0;
          longest = Math.max(longest, still);
        }
        expect(most, `visit ${visit} seed ${seed}`).toBeGreaterThanOrEqual(3);
        expect(longest, `visit ${visit} seed ${seed}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("keeps a foot on the ground: never both legs turned from rest at once", () => {
    const left: Joint[] = ["thigh.left", "shin.left"];
    const right: Joint[] = ["thigh.right", "shin.right"];
    const away = (fr: Frame, js: Joint[]): boolean => js.some((j) => Math.hypot(...fr.angles[j]) > 1e-9);
    for (const calm of [false, true]) {
      for (let visit = 1; visit <= 7; visit++) {
        const f = run(31 + visit, visit, calm, 60, 1 / 60);
        let legs = 0;
        for (const fr of f) {
          expect(away(fr, left) && away(fr, right), `visit ${visit}${calm ? ", calm" : ""}`).toBe(false);
          if (away(fr, left) || away(fr, right)) legs++;
        }
        if (visit >= 3) expect(legs, `visit ${visit}${calm ? ", calm" : ""}`).toBeGreaterThan(0);
      }
    }
  });

  it("calm: no joint moves faster than 30 degrees a second, and they still move", () => {
    for (const dt of [1 / 60, 1 / 240]) {
      for (let visit = 1; visit <= 7; visit++) {
        const f = run(11, visit, true, 40, dt);
        let travel = 0;
        for (let k = 1; k < f.length; k++) {
          for (const j of JOINTS) {
            const d = dist(f[k]!.angles[j], f[k - 1]!.angles[j]);
            travel += d;
            expect(d / dt / DEG, `${j} at visit ${visit}, step ${k}`).toBeLessThanOrEqual(30);
          }
        }
        expect(travel / DEG, `visit ${visit}`).toBeGreaterThan(30);
      }
    }
  });

  it("brings the head back to face the eye within 0.3 s of any snap", () => {
    for (const dt of [1 / 60, 1 / 30, 1 / 240]) {
      for (let visit = 1; visit <= 7; visit++) {
        const f = run(5, visit, false, 60, dt);
        let away = 0;
        let longest = 0;
        let snaps = 0;
        for (const fr of f) {
          const off = Math.hypot(...fr.angles.head) > 1e-9;
          away = off ? away + dt : 0;
          longest = Math.max(longest, away);
          if (fr.snapped.includes("head")) snaps++;
        }
        expect(longest, `visit ${visit}, dt ${dt}`).toBeLessThanOrEqual(0.3);
        expect(snaps, `visit ${visit}, dt ${dt}`).toBeGreaterThan(0);
      }
    }
  });

  it("twitches the same way for the same seed and played time, and another way for another seed", () => {
    // Uneven frames, as a browser hands them.
    const dts = (k: number): number => [1 / 60, 1 / 144, 1 / 30, 0.1, 1 / 90][k % 5]!;
    const plan = (seed: number): Frame[] => [...run(seed, 1, false, 8, dts), ...run(seed, 6, false, 8, dts), ...run(seed, 4, true, 8, dts)];
    expect(plan(20261204)).toEqual(plan(20261204));
    expect(plan(20261204)).not.toEqual(plan(20261205));
  });

  it("counts played time only: a step of nothing moves nothing, and with no visit on the stage no snap begins", () => {
    const t = createTwitch(4);
    for (let k = 0; k < 600; k++) t.step(1 / 60, 7, false);
    const before = JSON.stringify(t.step(0, 7, false).angles);
    const held = t.step(0, 7, false);
    expect(JSON.stringify(held.angles)).toBe(before);
    expect(held.snapped).toEqual([]);
    // No visit: what is under way finishes and goes back to rest, and nothing new begins.
    for (let k = 0; k < 600; k++) t.step(1 / 60, 0, false);
    const rest = t.step(1 / 60, 0, false);
    expect(rest.snapped).toEqual([]);
    for (const j of JOINTS) expect(Math.hypot(rest.angles[j].yaw, rest.angles[j].pitch, rest.angles[j].roll), j).toBe(0);
  });
});
