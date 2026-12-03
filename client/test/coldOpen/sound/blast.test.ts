import { describe, expect, it } from "vitest";
import {
  BEAT_FROM, BEAT_TO, FALL_CYCLE, FALL_OCTAVES, fallAt, fallHz, fallWindow, BLAST_FADE, BLAST_FADES_AT, BLAST_HELD, BLAST_JOIN, BLAST_LENGTH, CLOSE_FROM, CLOSE_TO, COMB_FROM, COMB_HZ, COMB_TO, FADE_DB, FALL_HZ,
  ROUGH_HZ, closeHz, fadeLevel, renderBlast,
} from "../../../src/game/coldOpen/sound/blast.js";
import { bandShare, db, hashOf, modulationShare, mono, rmsOf, spectrumOf, type Samples } from "./measure.js";

const RATE = 48_000;
const at48 = renderBlast(RATE);
const at44 = renderBlast(44_100);
const span = (s: Samples, from: number, to: number): [number, number] => [Math.round(from * s.sampleRate), Math.round(to * s.sampleRate)];
const level = (s: Samples, from: number, to: number): number => db(rmsOf(s, ...span(s, from, to)));

/** The blast held: the finish's last run carried on through the patterned stretch, then faded over the black, closing from the top. */
describe("the blast held", () => {
  it("is a join, the patterned stretch and the black's fade long, at either rate, and ends in exact silence", () => {
    expect([BLAST_JOIN, BLAST_HELD, BLAST_FADE]).toEqual([0.008, 0.9, 1.6]);
    expect(BLAST_LENGTH).toBeCloseTo(2.508, 12);
    expect(BLAST_FADES_AT).toBeCloseTo(0.908, 12);
    for (const s of [at48, at44]) {
      expect(s.left.length).toBe(Math.round(BLAST_LENGTH * s.sampleRate));
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("comes in from nothing over its join, so the run it carries on from can go out over the same with no gap and no click", () => {
    for (const s of [at48, at44]) {
      expect(Math.abs(s.left[0] as number)).toBe(0);
      expect(Math.abs(s.right[0] as number)).toBe(0);
      const held = level(s, 0.1, 0.9);
      // Its first two milliseconds far under what it holds, its join's last two near it.
      expect(level(s, 0, 0.002) - held).toBeLessThan(-12);
      // ... and its join's last 2 ms within the held stretch's own 2 ms windows (which swing with its gate and its beat).
      let lo = 0, hi = -200;
      for (let t = 0.05; t + 0.002 <= BLAST_FADES_AT; t += 0.002) {
        lo = Math.min(lo, level(s, t, t + 0.002));
        hi = Math.max(hi, level(s, t, t + 0.002));
      }
      const end = level(s, BLAST_JOIN - 0.002, BLAST_JOIN);
      expect(end).toBeGreaterThanOrEqual(lo);
      expect(end).toBeLessThanOrEqual(hi);
      // No sample's step in the join as big as the held stretch's ordinary ones.
      let step = 0, typical = 0;
      for (let i = 1; i < Math.round(BLAST_JOIN * s.sampleRate); i++) step = Math.max(step, Math.abs((s.left[i] as number) - (s.left[i - 1] as number)));
      for (let i = Math.round(0.3 * s.sampleRate); i < Math.round(0.8 * s.sampleRate); i++) typical = Math.max(typical, Math.abs((s.left[i] as number) - (s.left[i - 1] as number)));
      expect(step).toBeLessThan(typical);
    }
  });

  it("holds level through the patterned stretch: each tenth of a second within 2 dB of the whole held stretch", () => {
    for (const s of [at48, at44]) {
      const held = level(s, BLAST_JOIN, BLAST_FADES_AT);
      for (let t = BLAST_JOIN; t + 0.1 <= BLAST_FADES_AT; t += 0.1) expect(Math.abs(level(s, t, t + 0.1) - held), `${s.sampleRate} ${t}`).toBeLessThan(2);
    }
  });

  it("is wide as the last run is, its ears alike but not the same", () => {
    for (const s of [at48, at44]) {
      const [a, b] = span(s, 0.05, BLAST_FADES_AT);
      let lr = 0, ll = 0, rr = 0;
      for (let i = a; i < b; i++) {
        lr += (s.left[i] as number) * (s.right[i] as number);
        ll += (s.left[i] as number) ** 2;
        rr += (s.right[i] as number) ** 2;
      }
      const corr = lr / Math.sqrt(ll * rr);
      expect(corr).toBeGreaterThan(0.45);
      expect(corr).toBeLessThan(0.75);
    }
  });

  it("is rough at 73 Hz, as the run is", () => {
    expect(ROUGH_HZ).toBe(73);
    const [a, b] = span(at48, 0.05, BLAST_FADES_AT);
    // The envelope's fluctuation round 73 Hz stands over that of the octave round it.
    expect(modulationShare(mono(at48), RATE, 65, 81, a, b)).toBeGreaterThan(2 * modulationShare(mono(at48), RATE, 100, 116, a, b));
  });

  it("carries the shriek's cluster an octave down, falling: the cluster's tones heard at the start, and gone from their places by the fade", () => {
    expect(FALL_HZ).toEqual([465, 585, 745, 940, 1185]);
    const sp = spectrumOf([at48.left], RATE, ...span(at48, 0.01, 0.15), 8192);
    let heard = 0;
    for (const hz of FALL_HZ) {
      // Its power a hertz at the tone over that of the stretch just above it.
      if (bandShare(sp, hz * 0.97, hz * 1.03) / 0.06 > 1.5 * (bandShare(sp, hz * 1.04, hz * 1.2) / 0.16)) heard++;
    }
    expect(heard).toBeGreaterThanOrEqual(4);
    // Falling on and on: each copy down three octaves in 7.2 s, from silence at its top to silence at its bottom, where the copy an octave
    // over it takes its place; at any moment the copies of a tone are an octave apart and their levels add to the same.
    expect([FALL_OCTAVES, FALL_CYCLE]).toEqual([3, 7.2]);
    for (const t of [0, 0.3, 0.9, 2.5, 7.1]) {
      const pos = [0, 1, 2].map((o) => fallAt(o, t)).sort((x, y) => x - y);
      expect(pos[1]! - pos[0]!).toBeCloseTo(1 / 3, 9);
      expect(pos[2]! - pos[1]!).toBeCloseTo(1 / 3, 9);
      expect([0, 1, 2].reduce((sum, o) => sum + fallWindow(fallAt(o, t)), 0)).toBeCloseTo(1.5, 9);
    }
    // At the start the copies stand where the shriek left the cluster, an octave down, and the octaves either side.
    expect([0, 1, 2].map((o) => fallHz(465, fallAt(o, 0)))).toEqual([930, 465, 232.5]);
    expect(fallWindow(0)).toBe(0);
    for (let t = 0; t < 2.5; t += 0.01) expect(fallHz(465, fallAt(1, t + 0.01))).toBeLessThan(fallHz(465, fallAt(1, t)));
    expect(fallHz(465, fallAt(1, 0.9))).toBeCloseTo(465 * Math.pow(2, -0.375), 6);
  });

  it("moves: the two ears beat against each other, quicker as it goes, and a comb sweeps through it", () => {
    expect([BEAT_FROM, BEAT_TO]).toEqual([4, 11]);
    expect([COMB_FROM, COMB_TO, COMB_HZ]).toEqual([0.0008, 0.0034, 0.9]);
    // The ears' balance (left's level over right's, in 10 ms windows) swings at about 4 Hz at first and about 11 Hz late.
    const swings = (from: number, to: number): number => {
      const w = Math.round(0.015 * RATE);
      const ratios: number[] = [];
      for (let i = Math.round(from * RATE); i + w <= Math.round(to * RATE); i += w) ratios.push(db(rmsOf(at48.left, i, i + w) / rmsOf(at48.right, i, i + w)));
      // Swings from one ear 2 dB louder to the other 2 dB louder and back: a cycle each two.
      let side = 0, swings = 0;
      for (const r of ratios) {
        const now = r > 2 ? 1 : r < -2 ? -1 : side;
        if (now !== side && side !== 0) swings++;
        side = now;
      }
      return swings / 2 / (to - from);
    };
    const early = swings(0.02, 0.5), late = swings(1.5, 2.0);
    expect(early).toBeGreaterThan(3);
    expect(early).toBeLessThan(8);
    expect(late).toBeGreaterThan(early + 2);
    expect(late).toBeLessThan(14);
  });

  it("fades over the black about 60 dB, closing from the top, to exact silence at its end", () => {
    expect(FADE_DB).toBeGreaterThanOrEqual(55);
    expect(fadeLevel(0)).toBe(1);
    expect(fadeLevel(1)).toBe(0);
    expect(db(fadeLevel(0.99))).toBeLessThan(-FADE_DB);
    expect([closeHz(0), closeHz(1)]).toEqual([CLOSE_FROM, CLOSE_TO]);
    expect([CLOSE_FROM, CLOSE_TO]).toEqual([12_000, 200]);
    for (const s of [at48, at44]) {
      const held = level(s, 0.1, BLAST_FADES_AT);
      const q = [0, 1, 2, 3].map((k) => level(s, BLAST_FADES_AT + (k * BLAST_FADE) / 4, BLAST_FADES_AT + ((k + 1) * BLAST_FADE) / 4) - held);
      for (let k = 1; k < 4; k++) expect(q[k]!, `${s.sampleRate} ${k}`).toBeLessThan(q[k - 1]! - 12);
      expect(q[3]!).toBeLessThan(-55);
      // Closing from the top: nothing over 4 kHz in its second quarter, nothing over 2 kHz in its third (40 dB under the quarter).
      const share = (k: number, hz: number): number => bandShare(spectrumOf([s.left, s.right], s.sampleRate, ...span(s, BLAST_FADES_AT + (k * BLAST_FADE) / 4, BLAST_FADES_AT + ((k + 1) * BLAST_FADE) / 4), 4096), hz, s.sampleRate / 2);
      expect(10 * Math.log10(share(1, 5000) + 1e-30)).toBeLessThan(-40);
      expect(10 * Math.log10(share(2, 2500) + 1e-30)).toBeLessThan(-40);
    }
  });

  it("is as loud at 44.1 kHz as at 48 kHz, and the same every time", () => {
    expect(Math.abs(db(rmsOf(at48) / rmsOf(at44)))).toBeLessThan(0.5);
    expect(hashOf(renderBlast(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderBlast(RATE, 3))).not.toBe(hashOf(at48));
  });
});
