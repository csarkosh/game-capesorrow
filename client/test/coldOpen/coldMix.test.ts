import { describe, expect, it } from "vitest";
import { COLD_MIX, bearingPan, creakCutoff, creakDb, dbGain, gutterLevel, setMix, strideOf, type ColdMix } from "../../src/game/coldOpen/coldMix.js";
import { createStride, type StepCue } from "../../src/game/coldOpen/coldStride.js";
import { STEP_VARIANTS } from "../../src/game/coldOpen/sound/steps.js";

/** The scene's mix as one record of named numbers, and the laws it is read through: the creak's by distance, the gutter's fade, the stride. */

describe("the scene's mix", () => {
  it("holds what it is set to within sane bounds: every time a small positive least, every level a range, every rate and frequency their own", () => {
    const live: ColdMix = { ...COLD_MIX };
    const set = setMix(live, { breathFade: 0, hold: -1, cut: -0.5, lullFade: 0, creakCut: -2, fallFade: 0, fallAfter: -3, creakAfterOmen: -1, lullDrop: -1000, steps: 200, breathPace: 0, creakDarkHz: 1e6, creakOpenHz: 1, strideWalk: 0, gutterNear: 50, gutterGone: 10, breathSprint: Number.POSITIVE_INFINITY } as never);
    expect(set).not.toContain("breathSprint");
    for (const key of ["breathFade", "hold", "cut", "lullFade", "creakCut", "fallFade", "fallAfter", "creakAfterOmen"] as const) expect(live[key], key).toBeGreaterThan(0);
    expect(live.lullDrop).toBeGreaterThanOrEqual(-60);
    expect(live.steps).toBeLessThanOrEqual(12);
    expect(live.breathPace).toBeGreaterThan(0.4);
    expect(live.creakDarkHz).toBeLessThanOrEqual(20_000);
    expect(live.creakOpenHz).toBeGreaterThanOrEqual(20);
    expect(live.strideWalk).toBeGreaterThan(0.2);
    expect(live.gutterGone).toBeGreaterThan(live.gutterNear);
    // Every law reads a finite number through them.
    for (const d of [0, 10, 45, 100, 400]) {
      expect(Number.isFinite(creakDb(d, live)), `creak ${d}`).toBe(true);
      expect(Number.isFinite(creakCutoff(d, live)), `cutoff ${d}`).toBe(true);
      expect(Number.isFinite(gutterLevel(d, live)), `gutter ${d}`).toBe(true);
    }
    expect(Number.isFinite(strideOf(6, live))).toBe(true);
  });

  it("says the motif is the reference: its numbers are cuts only, the player never raising it over its own level", () => {
    const live: ColdMix = { ...COLD_MIX };
    setMix(live, { motifA4: 6, motifFall: -3 });
    expect(live.motifA4).toBe(0);
    expect(live.motifFall).toBe(-3);
  });

  it("starts from the mock's levels", () => {
    expect(COLD_MIX).toMatchObject({ worldShare: 0.5, worldLowpassHz: 5000, steps: -7, echo: 0, breathSettled: -5, breathFrightened: -5, gutter: -6, riser: -6, hit: 0, lullDrop: -6 });
    expect([COLD_MIX.creak160, COLD_MIX.creak110, COLD_MIX.creak80, COLD_MIX.creak60]).toEqual([-5.7, -5.2, -3.6, -1.2]);
    // The motif at the levels motifCues has always played it: its variants' own.
    for (const key of ["motifOmen", "motifA0", "motifA1", "motifA2", "motifA3", "motifA4", "motifCatch", "motifFall"] as const) expect(COLD_MIX[key], key).toBe(0);
    expect(Object.isFrozen(COLD_MIX)).toBe(true);
    for (const [k, v] of Object.entries(COLD_MIX)) expect(Number.isFinite(v), k).toBe(true);
  });

  it("levels the creak by its distance: louder as it nears, through the mock's points, and falling on past the omen's", () => {
    expect(creakDb(160, COLD_MIX)).toBeCloseTo(-5.7, 9);
    expect(creakDb(110, COLD_MIX)).toBeCloseTo(-5.2, 9);
    expect(creakDb(60, COLD_MIX)).toBeCloseTo(-1.2, 9);
    expect(creakDb(95, COLD_MIX)).toBeCloseTo((-5.2 + -3.6) / 2, 9);
    expect(creakDb(20, COLD_MIX)).toBe(creakDb(32, COLD_MIX));
    expect(creakDb(320, COLD_MIX)).toBeCloseTo(-5.7 - 6.0206, 3);
    let last = -Infinity;
    for (let d = 400; d >= 20; d -= 5) {
      expect(creakDb(d, COLD_MIX), `${d} m`).toBeGreaterThanOrEqual(last);
      last = creakDb(d, COLD_MIX);
    }
    // No louder than its own samples at the nearest: the motif stays the loudest musical thing.
    expect(creakDb(30, COLD_MIX)).toBeLessThanOrEqual(0);
  });

  it("darkens the creak by its distance: the low-pass opens as it nears", () => {
    expect(creakCutoff(160, COLD_MIX)).toBeCloseTo(COLD_MIX.creakDarkHz, 6);
    expect(creakCutoff(400, COLD_MIX)).toBeCloseTo(COLD_MIX.creakDarkHz, 6);
    expect(creakCutoff(30, COLD_MIX)).toBeCloseTo(COLD_MIX.creakOpenHz, 6);
    expect(creakCutoff(110, COLD_MIX)).toBeLessThan(creakCutoff(80, COLD_MIX));
    expect(creakCutoff(80, COLD_MIX)).toBeLessThan(creakCutoff(60, COLD_MIX));
  });

  it("fades the gutter with distance to nothing by about 40 m", () => {
    const full = dbGain(COLD_MIX.gutter);
    expect(gutterLevel(0, COLD_MIX)).toBeCloseTo(full, 9);
    expect(gutterLevel(COLD_MIX.gutterNear, COLD_MIX)).toBeCloseTo(full, 9);
    expect(gutterLevel(20, COLD_MIX)).toBeLessThan(full / 2);
    expect(gutterLevel(20, COLD_MIX)).toBeGreaterThan(0);
    expect(gutterLevel(COLD_MIX.gutterGone, COLD_MIX)).toBe(0);
    expect(gutterLevel(200, COLD_MIX)).toBe(0);
    expect(COLD_MIX.gutterGone).toBe(40);
  });

  it("pans equal-power by bearing from the facing: ahead centred, right to the right, left to the left", () => {
    // Facing +z (yaw 0): +x is to the right.
    expect(bearingPan(0, 50, 0)).toBeCloseTo(0, 9);
    expect(bearingPan(50, 0, 0)).toBeCloseTo(1, 9);
    expect(bearingPan(-50, 0, 0)).toBeCloseTo(-1, 9);
    // Facing +x (a right turn): -z is to the right.
    expect(bearingPan(0, -50, Math.PI / 2)).toBeCloseTo(1, 9);
    expect(bearingPan(30, 30, 0)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(bearingPan(0, 0, 0)).toBe(0);
  });

  it("strides a run's 1.25 m walking and 1.45 m sprinting, by the speed", () => {
    expect(strideOf(5.25, COLD_MIX)).toBeCloseTo(1.25, 9);
    expect(strideOf(7, COLD_MIX)).toBeCloseTo(1.45, 9);
    expect(strideOf(6.125, COLD_MIX)).toBeCloseTo(1.35, 9);
    expect(strideOf(2, COLD_MIX)).toBeCloseTo(1.25, 9);
  });

  it("sets any of its numbers, and only its numbers, on a live copy", () => {
    const live: ColdMix = { ...COLD_MIX };
    const set = setMix(live, { steps: -3, nonsense: 4, gutter: Number.NaN, creak60: -2 } as never);
    expect(set).toEqual(["steps", "creak60"]);
    expect(live.steps).toBe(-3);
    expect(live.creak60).toBe(-2);
    expect(live.gutter).toBe(COLD_MIX.gutter);
    expect(COLD_MIX.steps).toBe(-7);
    expect(dbGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbGain(0)).toBe(1);
  });
});

/** Walks a path: `speedAt(t)` m/s straight along +z for `seconds` at 60 frames a second; the steps it brings. */
function walk(seconds: number, speedAt: (t: number) => number, opts: { grounded?: (t: number) => boolean; playing?: (t: number) => boolean } = {}): (StepCue & { t: number })[] {
  const stride = createStride();
  const out: (StepCue & { t: number })[] = [];
  const dt = 1 / 60;
  let z = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i * dt;
    const playing = opts.playing?.(t) ?? true;
    if (playing) z += speedAt(t) * dt;
    const cue = stride.step(dt, 10, z, opts.grounded?.(t) ?? true, playing, COLD_MIX);
    if (cue !== null) out.push({ ...cue, t });
  }
  return out;
}

describe("the steps from the player's own stride", () => {
  it("steps each time the ground covered passes the stride, feet in turn, never the same variant twice running", () => {
    const steps = walk(10, () => 5.25);
    // 52.5 m at 1.25 m a stride.
    expect(steps.length).toBeGreaterThanOrEqual(41);
    expect(steps.length).toBeLessThanOrEqual(42);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.foot).not.toBe(steps[i - 1]!.foot);
      expect(steps[i]!.variant).not.toBe(steps[i - 1]!.variant);
    }
    const used = new Set(steps.map((s) => s.variant));
    expect(used.size).toBeGreaterThan(STEP_VARIANTS / 2);
    for (const s of steps) {
      expect(s.variant).toBeGreaterThanOrEqual(0);
      expect(s.variant).toBeLessThan(STEP_VARIANTS);
    }
    // About 4.2 a second at the walk (a run's cadence), the gaps even.
    const gaps = steps.slice(2).map((s, i) => s.t - steps[i + 1]!.t);
    for (const g of gaps) expect(g).toBeCloseTo(1.25 / 5.25, 1);
  });

  it("weighs each step by the speed, not the Sprint bit: a sprint's steps heavier and further apart", () => {
    const sprint = walk(10, () => 7);
    // 70 m at 1.45 m a stride.
    expect(sprint.length).toBeGreaterThanOrEqual(47);
    expect(sprint.length).toBeLessThanOrEqual(48);
    expect(sprint.slice(5).every((s) => s.weight > 0.95)).toBe(true);
    expect(walk(10, () => 5.25).slice(5).every((s) => s.weight < 0.05)).toBe(true);
  });

  it("brings none while standing, while not playing, or in the air", () => {
    expect(walk(5, () => 0)).toEqual([]);
    expect(walk(5, () => 5.25, { playing: () => false })).toEqual([]);
    expect(walk(5, () => 5.25, { grounded: () => false })).toEqual([]);
    // A jump of half a second in a walk of four: about the 2.6 m in the air short.
    const all = walk(4, () => 5.25).length;
    const jumped = walk(4, () => 5.25, { grounded: (t) => !(t > 2 && t < 2.5) }).length;
    expect(all - jumped).toBeGreaterThanOrEqual(1);
    expect(all - jumped).toBeLessThanOrEqual(3);
    // A put (a teleport) is not a stride.
    const stride = createStride();
    stride.step(1 / 60, 0, 0, true, true, COLD_MIX);
    expect(stride.step(1 / 60, 0, 300, true, true, COLD_MIX)).toBeNull();
  });
});
