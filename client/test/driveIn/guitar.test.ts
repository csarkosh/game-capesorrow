/** The guitar under the drive, as a sound: its round, its level and its colour, its seam, and that it is the same every time. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { BLOCK, loopThrough } from "../../src/game/driveIn/sound/convolve.js";
import { BED_DB, GUITAR_BPM, GUITAR_RATE, LOOP_SAMPLES, ROUND, createGuitar, hzOf, renderGuitar } from "../../src/game/driveIn/sound/guitar.js";
import { pinsOf } from "../coldOpen/fingerprint.js";
import { stageOf } from "../coldOpen/finish.js";
import { hashOf, seamOf, type Samples } from "../coldOpen/sound/measure.js";

const bed = renderGuitar();
const BAR = LOOP_SAMPLES / 8;
/** The loop played round, from `from` for `count` samples. */
const round = (from: number, count: number): Samples => ({
  left: Float32Array.from({ length: count }, (_, i) => bed.left[(from + i) % LOOP_SAMPLES] as number),
  right: Float32Array.from({ length: count }, (_, i) => bed.right[(from + i) % LOOP_SAMPLES] as number),
  sampleRate: GUITAR_RATE,
});
/** How much of `hz` there is in the mono sum over `seconds` from `at` (s), under a Hann window. */
function toneAt(hz: number, at: number, seconds: number): number {
  const s = round(Math.round(at * GUITAR_RATE), Math.round(seconds * GUITAR_RATE));
  let re = 0, im = 0;
  for (let i = 0; i < s.left.length; i++) {
    const x = ((s.left[i] as number) + (s.right[i] as number)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / s.left.length));
    re += x * Math.cos((2 * Math.PI * hz * i) / GUITAR_RATE);
    im += x * Math.sin((2 * Math.PI * hz * i) / GUITAR_RATE);
  }
  return Math.hypot(re, im);
}

describe("the guitar's eight-bar loop", () => {
  it("is in G at 92 beats a minute, four to the bar: G G C G G D C G, 20.87 s of it, to the sample", () => {
    expect([GUITAR_BPM, GUITAR_RATE]).toEqual([92, 48_000]);
    expect(LOOP_SAMPLES).toBe(Math.round((8 * 4 * 60 * 48_000) / 92));
    expect(LOOP_SAMPLES / GUITAR_RATE).toBeCloseTo(20.87, 2);
    expect([bed.left.length, bed.right.length, bed.sampleRate]).toEqual([LOOP_SAMPLES, LOOP_SAMPLES, 48_000]);
    expect(ROUND.map((c) => c.bass[0]).join(" ")).toBe("G G C G G D C G");
    const major = ["B D G", "C E G", "A D F#"];
    for (const c of ROUND) expect(major).toContain(c.treble.map((t) => t.slice(0, -1)).sort().join(" "));
    expect([hzOf("A4"), hzOf("G2"), hzOf("F#4")].map((h) => Math.round(100 * h) / 100)).toEqual([440, 98, 369.99]);
  });

  it("is heard so: in every bar the bass on the first beat and its alternate on the third, each begun there", () => {
    const beat = 60 / 92, bar = BAR / GUITAR_RATE;
    expect(ROUND).toHaveLength(8);
    ROUND.forEach((c, k) => {
      const before = ROUND[(k + 7) % 8]!;
      // Where the same note was ringing in from the bar before, it is struck again.
      const struck = (note: string, at: number): number => toneAt(hzOf(note), at, 0.3) / Math.max(1e-9, toneAt(hzOf(note), at + 8 * bar - 0.31, 0.3));
      expect(struck(c.bass, k * bar), `bar ${k}, ${c.bass} after ${before.bass}`).toBeGreaterThan(1.15);
      expect(struck(c.alternate, k * bar + 2 * beat), `bar ${k}, ${c.alternate}`).toBeGreaterThan(1.15);
    });
  });

  it("has its level and its colour: RMS, peak, the two ears' likeness and the nine bands, from 5 s on", () => {
    const m = stageOf(round(5 * GUITAR_RATE, 30 * GUITAR_RATE), 0, 30 * GUITAR_RATE);
    const say = `RMS ${m.both.toFixed(2)}, peak ${m.peak.toFixed(2)}, ears ${m.corr.toFixed(3)}, bands ${m.bands.map((b) => b.toFixed(1)).join(" ")}`;
    expect(Math.abs(m.both + 42), say).toBeLessThan(1);
    expect(Math.abs(m.peak + 26), say).toBeLessThan(2);
    expect(Math.abs(m.corr - 0.97), say).toBeLessThan(0.015);
    expect(m.bands[0], say).toBeLessThan(-100);
    [-55, -46, -52, -50, -52, -53, -53, -68].forEach((want, b) => expect(Math.abs((m.bands[b + 1] as number) - want), `${say}: band ${b + 1}`).toBeLessThanOrEqual(3));
  }, timeLimit(60_000));

  it("is one level throughout: no bar 2 dB off the whole", () => {
    expect(BED_DB).toBeLessThan(-41);
    for (let k = 0; k < 8; k++) {
      const at = Math.round(k * BAR), s = round(at, Math.floor(BAR));
      let sum = 0;
      for (let i = 0; i < s.left.length; i++) sum += (s.left[i] as number) ** 2 + (s.right[i] as number) ** 2;
      expect(Math.abs(10 * Math.log10(sum / (2 * s.left.length)) - BED_DB), `bar ${k}`).toBeLessThan(2);
    }
  });

  it("has no seam: what rings past its end is at its start, and the join is no different from the rest", () => {
    for (const ch of [bed.left, bed.right]) {
      const seam = seamOf(ch);
      expect(seam.caught).toBeGreaterThan(0.5);
      expect(seam.score).toBeLessThan(seam.typicalScore);
      expect(seam.step).toBeLessThan(seam.typicalStep);
    }
    // The B3 of the last bar (struck on its third beat and a half, and no harmonic of the bass that begins the loop) rings on over the join as
    // it does over the same one in the middle of the loop, from the fourth bar to the fifth.
    const bar = BAR / GUITAR_RATE;
    const over = (at: number): number => toneAt(hzOf("B3"), at + 0.02, 0.3) / toneAt(hzOf("B3"), at + 8 * bar - 0.32, 0.3);
    expect(over(0)).toBeGreaterThan(0.5);
    expect(over(0)).toBeLessThan(1.1);
    expect(Math.abs(over(0) / over(4 * bar) - 1)).toBeLessThan(0.15);
  }, timeLimit(60_000));

  it("is rendered in slices, the same samples as whole, few enough for the title card's time", () => {
    const r = createGuitar();
    expect(() => r.result()).toThrow();
    let steps = 1;
    while (!r.step()) steps++;
    expect(steps).toBeGreaterThan(LOOP_SAMPLES / BLOCK);
    // Few enough for the title card's time alone, a slice a frame.
    expect(steps).toBeLessThan(400);
    expect(hashOf(r.result())).toBe(hashOf(bed));
    expect(r.step()).toBe(true);
  });

  it("is the same every time: no clock and no chance of the machine's, and its fingerprint is pinned", () => {
    for (const file of ["guitar", "convolve"]) {
      const text = readFileSync(new URL(`../../src/game/driveIn/sound/${file}.ts`, import.meta.url), "utf8");
      expect(text).not.toMatch(/Math\.random|performance|Date\b/);
    }
    expect(hashOf(renderGuitar())).toBe(hashOf(bed));
    expect(hashOf(renderGuitar(1))).not.toBe(hashOf(bed));
    // Re-pin only on purpose, when the sound is meant to change: UPDATE_SOUND_PINS=1 npx vitest run test/driveIn/guitar.test.ts
    expect(pinsOf("driveMusic.json").check("guitar 48000", bed)).toEqual([]);
  });
});

describe("a loop through a kernel", () => {
  it("is the sum it stands for, round the loop's join, each ear by its own kernel", () => {
    const n = BLOCK + 1234, rand = (() => { let a = 1; return () => ((a = (a * 48271) % 2147483647) / 2147483647) * 2 - 1; })();
    const from = { left: Float32Array.from({ length: n }, rand), right: Float32Array.from({ length: n }, rand) };
    const kernel = { left: new Float64Array(BLOCK + 99), right: new Float64Array(BLOCK + 99) };
    for (const [ear, i, g] of [["left", 0, 1], ["left", 70, -0.5], ["left", BLOCK + 98, 0.25], ["right", 3, 0.7], ["right", BLOCK, 0.4]] as const) kernel[ear][i] = g;
    const to = { left: new Float32Array(n), right: new Float32Array(n) };
    const slices = loopThrough(from, to, kernel, 10);
    while (slices.next().done !== true);
    const at = (ch: Float32Array, i: number): number => ch[((i % n) + n) % n] as number;
    for (let i = 0; i < n; i += 37) {
      expect(to.left[i]).toBeCloseTo(at(from.left, i + 10) - 0.5 * at(from.left, i - 60) + 0.25 * at(from.left, i + 10 - BLOCK - 98), 5);
      expect(to.right[i]).toBeCloseTo(0.7 * at(from.right, i + 7) + 0.4 * at(from.right, i + 10 - BLOCK), 5);
    }
  });
});
