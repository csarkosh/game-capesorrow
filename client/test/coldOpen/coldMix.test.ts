import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";
import {
  BREATH_FRIGHTENED_PEAK, BREATH_HELD_DB, BREATH_SETTLED_PEAK, COLD_MIX, CRACKLE_PEAK, EASE_MOST_DB, HER_OVER_LEAST, LEAVE_TICK, MOTIF_UNDER_VOICE, overLevels, RATTLE_SUM, SUM_CEILING_DB, SUM_MARGIN_DB, VISIT_VOICE_MOST_DB, bearingPan, creakCutoff, creakDb, dbGain,
  gutterLevel, herLevel, setMix, snapDb, strideOf, swellLevel, visitVoiceDb, voiceLevel, type ColdMix,
} from "../../src/game/coldOpen/coldMix.js";
import { DIRECTOR } from "../../src/game/coldOpen/director.js";
import { createStride, type StepCue } from "../../src/game/coldOpen/coldStride.js";
import { STEP_VARIANTS } from "../../src/game/coldOpen/sound/steps.js";

/** The scene's mix as one record of named numbers, and the laws it is read through: the creak's by distance, the gutter's fade, the stride. */

describe("the scene's mix", () => {
  it("holds what it is set to within sane bounds: every time a small positive least, every level a range, every rate and frequency their own", () => {
    const live: ColdMix = { ...COLD_MIX };
    const set = setMix(live, { breathFade: 0, hold: -1, cut: -0.5, lullFade: 0, creakCut: -2, creakAfterOmen: -1, lullDrop: -1000, steps: 200, breathPace: 0, creakDarkHz: 1e6, creakOpenHz: 1, strideWalk: 0, gutterNear: 50, gutterGone: 10, breathSprint: Number.POSITIVE_INFINITY } as never);
    expect(set).not.toContain("breathSprint");
    for (const key of ["breathFade", "hold", "cut", "lullFade", "creakCut", "creakAfterOmen"] as const) expect(live[key], key).toBeGreaterThan(0);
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

  it("says the motif is the reference: its numbers are cuts only, the player never raising it over its own level; the card's music a cut only too", () => {
    const live: ColdMix = { ...COLD_MIX };
    setMix(live, { motifA4: 6, motifCatch: -3, card: 4 });
    expect(live.motifA4).toBe(0);
    expect(live.motifCatch).toBe(-3);
    expect(live.card).toBe(0);
    setMix(live, { card: -6 });
    expect(live.card).toBe(-6);
    // No fall under the card any more: the card's music has its place.
    for (const gone of ["motifFall", "fallAfter", "fallFade"]) expect(gone in COLD_MIX, gone).toBe(false);
  });

  it("starts from the mock's levels", () => {
    expect(COLD_MIX).toMatchObject({ worldShare: 0.5, worldLowpassHz: 5000, steps: -7, echo: 0, breathSettled: -5, breathFrightened: -5, gutter: -6, hit: 0, lullDrop: -6 });
    // No riser: the bright swell is the riser now.
    expect("riser" in COLD_MIX).toBe(false);
    expect([COLD_MIX.creak160, COLD_MIX.creak110, COLD_MIX.creak80, COLD_MIX.creak60]).toEqual([-5.7, -5.2, -3.6, -1.2]);
    // The motif at the levels motifCues has always played it: its variants' own.
    for (const key of ["motifOmen", "motifA0", "motifA1", "motifA2", "motifA3", "motifA4", "motifCatch"] as const) expect(COLD_MIX[key], key).toBe(0);
    expect(COLD_MIX.card).toBe(0);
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

describe("the scare's numbers in the mix", () => {
  it("names every level and time of the scare's sound, held within sane bounds", () => {
    for (const key of ["swellFrom", "swellIn", "swellFloor", "swellPeak", "crackle", "tear", "roar", "calmDrop", "duck", "duckEdge", "roarEdge"] as const) expect(Number.isFinite(COLD_MIX[key]), key).toBe(true);
    // The swell rises about 20 dB from its floor to its peak; the duck is near nothing; the calm variant 6 dB less.
    expect(COLD_MIX.swellPeak - COLD_MIX.swellFloor).toBeGreaterThanOrEqual(18);
    expect(COLD_MIX.swellPeak - COLD_MIX.swellFloor).toBeLessThanOrEqual(22);
    expect(COLD_MIX.swellFrom).toBe(2);
    // A true swell: 20 dB or more from under the lull's rain.
    expect(COLD_MIX.swellPeak - COLD_MIX.swellFloor).toBeGreaterThanOrEqual(20);
    expect(COLD_MIX.duck).toBeLessThanOrEqual(-20);
    expect(COLD_MIX.calmDrop).toBe(-6);
    // Each edge within 5 ms.
    expect(COLD_MIX.duckEdge).toBeLessThanOrEqual(0.005);
    expect(COLD_MIX.roarEdge).toBeLessThanOrEqual(0.005);
    const live: ColdMix = { ...COLD_MIX };
    setMix(live, { duck: 20, duckEdge: 0, roarEdge: -1, swellIn: 0, swellFrom: -3, calmDrop: 12 });
    expect(live.duck).toBeLessThanOrEqual(0);
    expect(live.calmDrop).toBeLessThanOrEqual(0);
    for (const key of ["duckEdge", "roarEdge", "swellIn"] as const) expect(live[key], key).toBeGreaterThan(0);
    expect(live.swellFrom).toBeGreaterThanOrEqual(0);
  });
});

describe("the swell's level, from the lull's clock", () => {
  const peak = dbGain(COLD_MIX.swellPeak);
  /** The catch's swell: the low swell's last rise, cut at its end where the silence begins. */
  const strike = CATCH_SWELL_MS / 1000;
  /** The level each millisecond from 0 to `to` seconds of the lull, the catch at `caught`. */
  const curve = (to: number, caught: number | null): number[] => Array.from({ length: Math.round(to * 1000) + 1 }, (_, i) => swellLevel(i / 1000, caught !== null && i / 1000 >= caught ? caught : null, COLD_MIX));

  it("is nothing over the lull's first two seconds (its first two flickers), and rises from the third burst", () => {
    for (const t of [0, 0.5, 1, 1.99]) expect(swellLevel(t, null, COLD_MIX), `${t}`).toBe(0);
    expect(swellLevel(2, null, COLD_MIX)).toBe(0);
    expect(swellLevel(2 + COLD_MIX.swellIn, null, COLD_MIX)).toBeCloseTo(dbGain(COLD_MIX.swellFloor), 2);
  });

  it("over a full lull rises about 20 dB to the strike's end, steepest at the end, and never a click", () => {
    const lull = DIRECTOR.catchWait;
    const c = curve(lull + strike, lull);
    expect(c.at(-1)!).toBeCloseTo(peak, 9);
    // Rising all the way.
    for (let i = 2001; i < c.length; i++) expect(c[i]!, `${i} ms`).toBeGreaterThanOrEqual(c[i - 1]!);
    // Steeper in dB each half second from its floor on, and steepest in the strike's last tenth.
    const dbAt = (ms: number): number => 20 * Math.log10(c[ms]!);
    const slopes = [2250, 2750, 3250, 3750].map((ms) => dbAt(ms + 250) - dbAt(ms));
    for (let k = 1; k < slopes.length; k++) expect(slopes[k]!).toBeGreaterThan(slopes[k - 1]!);
    expect((dbAt(c.length - 1) - dbAt(c.length - 101)) * 10).toBeGreaterThan(slopes.at(-1)! * 4);
    // From within a decibel of its floor, as its fade ends, to its peak.
    expect(dbAt(2000 + Math.round(COLD_MIX.swellIn * 1000))).toBeLessThan(COLD_MIX.swellFloor + 1);
    expect(dbAt(c.length - 1)).toBeCloseTo(COLD_MIX.swellPeak, 9);
    // No step of a millisecond moves it by more than 1 % of its peak: no click.
    for (let i = 1; i < c.length; i++) expect(Math.abs(c[i]! - c[i - 1]!), `${i} ms`).toBeLessThan(0.01 * peak);
  });

  it("takes the rest of the way in the strike when the catch comes early, and is the strike's rise alone before two seconds", () => {
    for (const caught of [3, 2.4, 1.2, 0.3]) {
      const c = curve(caught + strike, caught);
      expect(c.at(-1)!, `${caught}`).toBeCloseTo(peak, 9);
      for (let i = 1; i < c.length; i++) expect(Math.abs(c[i]! - c[i - 1]!), `${caught}: ${i} ms`).toBeLessThan(0.01 * peak);
      // Nothing before the catch where it comes before the swell would have begun.
      if (caught < COLD_MIX.swellFrom) expect(swellLevel(caught, null, COLD_MIX)).toBe(0);
    }
    // Held at its peak after the catch's swell by its law (the scene cuts it there, at the silence).
    expect(swellLevel(5, 3, COLD_MIX)).toBeCloseTo(peak, 9);
  });
});

describe("the swell's law at the edges", () => {
  it("is continuous through a catch at exactly two seconds: the catch's swell's rise from the floor", () => {
    expect(swellLevel(2, 2, COLD_MIX)).toBe(0);
    let was = 0;
    for (let ms = 1; ms <= CATCH_SWELL_MS; ms++) {
      const v = swellLevel(2 + ms / 1000, 2, COLD_MIX);
      expect(Math.abs(v - was), `${ms}`).toBeLessThan(0.01 * dbGain(COLD_MIX.swellPeak));
      was = v;
    }
    expect(was).toBeCloseTo(dbGain(COLD_MIX.swellPeak), 9);
  });
});

describe("the creature's voice and her reaction, in the mix", () => {
  const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);
  const breath = (BREATH_FRIGHTENED_PEAK * dbGain(COLD_MIX.breathFrightened) + BREATH_SETTLED_PEAK * dbGain(COLD_MIX.breathSettled)) * dbGain(COLD_MIX.breathSprint + BREATH_HELD_DB);
  const motif = (n: number): number => (n <= 4 ? dbGain(visitVoiceDb(n, COLD_MIX) - MOTIF_UNDER_VOICE) : 0);

  it("plays the creature's line at -14 dBFS peak at the first visit, 1.5 dB louder each visit, to -5 at the seventh, never over -3", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => visitVoiceDb(n, COLD_MIX))).toEqual([-14, -12.5, -11, -9.5, -8, -6.5, -5]);
    expect(visitVoiceDb(7, { ...COLD_MIX, visitVoice: 0, visitVoiceRise: 3 })).toBe(VISIT_VOICE_MOST_DB);
    expect(VISIT_VOICE_MOST_DB).toBe(-3);
    // Its file levelled by its own peak: a file at 0.7 played at the visit's peak.
    for (let n = 1; n <= 7; n++) expect(voiceLevel(n, 0.7, COLD_MIX) * 0.7, `visit ${n}`).toBeCloseTo(dbGain(visitVoiceDb(n, COLD_MIX)), 9);
    expect("visitHit" in COLD_MIX).toBe(false);
    expect("visitSwellUnder" in COLD_MIX).toBe(false);
  });

  it("brings the creature's line down where it would sum with the motif, her held breath, the rattle, and under the last's hold the swell and the build, over the ceiling", () => {
    for (let n = 1; n <= 7; n++) {
      const reserve = { swell: n === 7 ? 0.2 : 0, build: n === 7 ? dbGain(COLD_MIX.burst) : 0, rattle: RATTLE_SUM * dbGain(snapDb(n, COLD_MIX)) };
      const level = voiceLevel(n, 0.7, COLD_MIX, reserve);
      const sum = level * 0.7 + motif(n) + breath + reserve.swell + reserve.build + reserve.rattle + LEAVE_TICK * dbGain(COLD_MIX.crackle) * CRACKLE_PEAK;
      expect(sum, `visit ${n}`).toBeLessThanOrEqual(ceiling + 1e-9);
      expect(level * 0.7, `visit ${n}`).toBeLessThanOrEqual(dbGain(visitVoiceDb(n, COLD_MIX)) + 1e-9);
      expect(level, `visit ${n}`).toBeGreaterThan(0.2);
    }
  });

  it("speaks her reaction at full where nothing sums over the ceiling with it, and counts what is left of the creature's line under it", () => {
    expect(herLevel(3, 0.5, COLD_MIX, { voiceAfter: 0, swell: 0 })).toBe(1);
    const reserve = { voiceAfter: 0.2, swell: 0.1, build: dbGain(COLD_MIX.burst), rattle: RATTLE_SUM * dbGain(snapDb(7, COLD_MIX)) };
    const level = herLevel(7, 1, COLD_MIX, reserve);
    const tick = LEAVE_TICK * dbGain(COLD_MIX.crackle) * CRACKLE_PEAK;
    const sum = level + dbGain(visitVoiceDb(7, COLD_MIX)) * reserve.voiceAfter + breath + reserve.swell + reserve.build + reserve.rattle + tick;
    expect(sum).toBeCloseTo(ceiling, 9);
    expect(herLevel(7, 1, COLD_MIX, { ...reserve, voiceAfter: 0 })).toBeGreaterThan(level);
    expect(herLevel(0, 1, COLD_MIX)).toBe(1);
  });
});

describe("her reaction over the creature's line, and what else sounds", () => {
  const ceiling = dbGain(SUM_CEILING_DB - SUM_MARGIN_DB);

  it("reserves the tick of static a visit leaves with, at its loudest, under every voice", () => {
    const pins = JSON.parse(readFileSync(new URL("./pins/scene.json", import.meta.url), "utf8")) as Record<string, { left: { peak: number }; right: { peak: number } }>;
    for (const rate of [48_000, 44_100]) expect(CRACKLE_PEAK).toBeGreaterThanOrEqual(Math.max(pins[`crackle ${rate}`]!.left.peak, pins[`crackle ${rate}`]!.right.peak));
    expect(LEAVE_TICK).toBe(0.4);
    const tick = LEAVE_TICK * dbGain(COLD_MIX.crackle) * CRACKLE_PEAK;
    const breath = (BREATH_FRIGHTENED_PEAK * dbGain(COLD_MIX.breathFrightened) + BREATH_SETTLED_PEAK * dbGain(COLD_MIX.breathSettled)) * dbGain(COLD_MIX.breathSprint + BREATH_HELD_DB);
    // Visit 7's voice under a hold whose build leaves it less than its own peak: the room left with the tick taken out too.
    expect(voiceLevel(7, 1, COLD_MIX, { build: 0.4 })).toBeCloseTo(ceiling - breath - 0.4 - tick, 9);
    expect(herLevel(7, 1, COLD_MIX, { voiceAfter: 0, build: 0.4 })).toBeCloseTo(ceiling - breath - 0.4 - tick, 9);
  });

  it("speaks her reaction over the creature's line in the room left, bringing the creature's line down under it, never more than 10 dB, where both would pass the ceiling", () => {
    for (let n = 5; n <= 7; n++) {
      const reserve = { swell: n === 7 ? 0.15 : 0, build: n >= 6 ? dbGain(COLD_MIX.burst) : 0, rattle: RATTLE_SUM * dbGain(snapDb(n, COLD_MIX)) };
      const theirLevel = voiceLevel(n, 1, COLD_MIX, reserve);
      const r = overLevels(n, 1, { theirPeak: 1, theirLevel, after: 1 }, COLD_MIX, reserve);
      const breath = (BREATH_FRIGHTENED_PEAK * dbGain(COLD_MIX.breathFrightened) + BREATH_SETTLED_PEAK * dbGain(COLD_MIX.breathSettled)) * dbGain(COLD_MIX.breathSprint + BREATH_HELD_DB);
      const tick = LEAVE_TICK * dbGain(COLD_MIX.crackle) * CRACKLE_PEAK;
      // The creature's line never more than `EASE_MOST_DB` (10 dB) under its own level; she takes the rest of the room, up to
      // `HER_OVER_LEAST` before the creature's line is eased at all.
      const room = ceiling - breath - tick - reserve.swell - reserve.build - reserve.rattle;
      expect(EASE_MOST_DB).toBe(-10);
      expect(r.creature, `visit ${n}`).toBeGreaterThanOrEqual(theirLevel * dbGain(EASE_MOST_DB) - 1e-12);
      expect(r.creature, `visit ${n}`).toBeLessThanOrEqual(theirLevel + 1e-12);
      expect(r.level, `visit ${n}`).toBeCloseTo(Math.max(0, Math.min(1, room - r.creature)), 9);
      expect(r.level, `visit ${n}`).toBeGreaterThan(0);
      if (r.creature < theirLevel - 1e-12) expect(r.level, `visit ${n}`).toBeLessThanOrEqual(HER_OVER_LEAST + 1e-9);
      expect(r.level + r.creature + breath + reserve.swell + reserve.build + reserve.rattle + tick, `visit ${n}`).toBeLessThanOrEqual(ceiling + 1e-9);
    }
    // With room for both, neither is brought down.
    const roomy = overLevels(5, 0.3, { theirPeak: 0.3, theirLevel: 0.5, after: 0.2 }, COLD_MIX, {});
    expect(roomy).toEqual({ level: 1, creature: 0.5 });
  });
});
