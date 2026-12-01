import { describe, expect, it } from "vitest";
import {
  SPRINT_SPEED,
  STEP_VARIANTS,
  WALK_SPEED,
  renderStep,
  stepLength,
  stepOrder,
  stepWeight,
  stepsPerSecond,
  type Foot,
} from "../../../src/game/coldOpen/sound/steps.js";
import { bandShare, centroid, db, hashOf, mono, peakOf, rmsOf, soundingFor, spectrumOf } from "./measure.js";

const RATE = 48_000;
const step = (variant: number, foot: Foot = "left", weight = 0, rate = RATE) => renderStep({ variant, foot, weight }, rate);

describe("a footstep on wet pavement", () => {
  it("sounds for 90 to 140 ms and ends in exact silence, at either rate", () => {
    for (const rate of [44_100, 48_000]) {
      for (const weight of [0, 0.5, 1]) {
        for (let v = 0; v < STEP_VARIANTS; v++) {
          const s = step(v, v % 2 === 0 ? "left" : "right", weight, rate);
          expect(s.left.length).toBe(stepLength(weight, rate));
          expect(s.sampleRate).toBe(rate);
          const t = soundingFor(s, -40);
          expect(t, `${rate} ${weight} ${v}`).toBeGreaterThanOrEqual(0.085);
          expect(t, `${rate} ${weight} ${v}`).toBeLessThanOrEqual(0.145);
          expect(s.left[s.left.length - 1]).toBe(0);
          expect(s.right[s.right.length - 1]).toBe(0);
        }
      }
    }
  });

  it("has eight variants, no two alike", () => {
    expect(STEP_VARIANTS).toBeGreaterThanOrEqual(8);
    const all = Array.from({ length: STEP_VARIANTS }, (_, v) => step(v));
    expect(new Set(all.map(hashOf)).size).toBe(STEP_VARIANTS);
    // Each pair differs as a sound, not by a rounding: their correlation, at the best of small shifts, stays under 0.9.
    const m = all.map(mono);
    for (let a = 0; a < m.length; a++) {
      for (let b = a + 1; b < m.length; b++) {
        const x = m[a] as Float32Array, y = m[b] as Float32Array;
        let best = 0;
        for (let lag = -48; lag <= 48; lag += 4) {
          let c = 0, ex = 0, ey = 0;
          for (let i = 0; i < x.length; i++) {
            const j = i + lag;
            const yv = j >= 0 && j < y.length ? (y[j] as number) : 0;
            c += (x[i] as number) * yv;
            ex += (x[i] as number) ** 2;
            ey += yv * yv;
          }
          best = Math.max(best, c / Math.sqrt(ex * ey + 1e-30));
        }
        expect(best, `${a} ${b}`).toBeLessThan(0.9);
      }
    }
  });

  it("never plays the same variant twice running, and uses them all", () => {
    const order = stepOrder(400, 7);
    expect(order).toHaveLength(400);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
    for (let v = 0; v < STEP_VARIANTS; v++) expect(order.filter((x) => x === v).length).toBeGreaterThan(20);
    expect(stepOrder(400, 7)).toEqual(order);
    expect(stepOrder(400, 8)).not.toEqual(order);
    for (const v of order) expect(Number.isInteger(v) && v >= 0 && v < STEP_VARIANTS).toBe(true);
  });

  it("is a little different on each foot, and heard on its own side", () => {
    for (let v = 0; v < STEP_VARIANTS; v++) {
      const l = step(v, "left"), r = step(v, "right");
      expect(hashOf(l)).not.toBe(hashOf(r));
      expect(rmsOf(l.left)).toBeGreaterThan(rmsOf(l.right));
      expect(rmsOf(r.right)).toBeGreaterThan(rmsOf(r.left));
      expect(Math.abs(db(rmsOf(l) / rmsOf(r)))).toBeLessThan(2.5);
      expect(Math.abs(centroid(l) / centroid(r) - 1)).toBeLessThan(0.2);
    }
  });

  it("is harder, brighter and shorter at a sprint than at the walk's pace", () => {
    for (let v = 0; v < STEP_VARIANTS; v++) {
      const walk = step(v, "left", 0), sprint = step(v, "left", 1);
      expect(peakOf(sprint), `${v}`).toBeGreaterThan(peakOf(walk) * 1.25);
      expect(centroid(sprint), `${v}`).toBeGreaterThan(centroid(walk) * 1.15);
      expect(sprint.left.length).toBeLessThan(walk.left.length);
      expect(soundingFor(sprint), `${v}`).toBeLessThan(soundingFor(walk));
    }
  });

  it("begins with a low thud and ends in a bright, wet spit", () => {
    for (let v = 0; v < STEP_VARIANTS; v++) {
      const s = step(v, "left", 0.5);
      const ms = (t: number) => Math.round(t * RATE);
      // The first 12 ms: most of the power under 250 Hz (the heel).
      const head = spectrumOf([mono(s)], RATE, 0, ms(0.012), 2048);
      expect(bandShare(head, 30, 250), `${v}`).toBeGreaterThan(0.5);
      // From 40 ms on: the film of water, its centroid above 2.5 kHz.
      expect(centroid(s, ms(0.04)), `${v}`).toBeGreaterThan(2500);
    }
  });

  it("is deterministic", () => {
    expect(hashOf(step(3, "right", 0.7))).toBe(hashOf(step(3, "right", 0.7)));
    expect(hashOf(renderStep({ variant: 3, foot: "right", weight: 0.7, seed: 99 }, RATE))).not.toBe(hashOf(step(3, "right", 0.7)));
  });
});

describe("the step's weight and pace from the player's speed", () => {
  it("is the walk's at 5.25 m/s and the sprint's at 7 m/s", () => {
    expect(stepWeight(WALK_SPEED)).toBe(0);
    expect(stepWeight(SPRINT_SPEED)).toBe(1);
    expect(stepWeight(0)).toBe(0);
    expect(stepWeight(20)).toBe(1);
    expect(stepWeight((WALK_SPEED + SPRINT_SPEED) / 2)).toBeCloseTo(0.5, 9);
    expect(stepsPerSecond(WALK_SPEED)).toBeCloseTo(2.75, 9);
    expect(stepsPerSecond(SPRINT_SPEED)).toBeCloseTo(3, 9);
    // A run's stride: about two metres a step.
    expect(WALK_SPEED / stepsPerSecond(WALK_SPEED)).toBeGreaterThan(1.7);
    expect(SPRINT_SPEED / stepsPerSecond(SPRINT_SPEED)).toBeLessThan(2.5);
  });
});
