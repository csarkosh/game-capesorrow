import { describe, expect, it } from "vitest";
import { AIR_FROM, AIR_LENGTH, AIR_TO, ROUGH_HZ, renderAir } from "../../../src/game/coldOpen/sound/air.js";
import { bandShare, db, envelope, hashOf, mono, rmsOf, spectrumOf } from "./measure.js";

const RATE = 48_000;
const at48 = renderAir(RATE);

/** The air: the finish's high layer, rough and fluttering, a second long. */
describe("the air", () => {
  it("is a second at either rate, and ends in exact silence", () => {
    expect(AIR_LENGTH).toBe(1);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderAir(rate);
      expect(s.left.length).toBe(rate);
      expect(s.left[s.left.length - 1]).toBe(0);
      expect(s.right[s.right.length - 1]).toBe(0);
    }
  });

  it("is high: nine tenths of it from 3 to 10 kHz, almost none under 2 kHz; the same in both ears", () => {
    expect([AIR_FROM, AIR_TO]).toEqual([3000, 10_000]);
    for (const rate of [44_100, 48_000]) {
      const s = rate === RATE ? at48 : renderAir(rate);
      const sp = spectrumOf([s.left], rate, 0, s.left.length, 4096);
      expect(bandShare(sp, AIR_FROM * 0.9, AIR_TO * 1.1), `${rate}`).toBeGreaterThan(0.9);
      expect(bandShare(sp, 0, 2000), `${rate}`).toBeLessThan(0.01);
      expect(Array.from(s.right)).toEqual(Array.from(s.left));
    }
  });

  it("is rough at about 73 Hz: its level's shake strongest there", () => {
    expect(ROUGH_HZ).toBe(73);
    // The level, rectified over a millisecond: its spectrum's peak within 3 Hz of the roughness, far over its neighbours.
    const ch = mono(at48);
    const step = RATE / 1000, n = Math.floor(ch.length / step);
    const env = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let s = 0;
      for (let i = 0; i < step; i++) s += Math.abs(ch[k * step + i] as number);
      env[k] = s / step;
    }
    let mean = 0;
    for (const v of env) mean += v / n;
    for (let k = 0; k < n; k++) env[k] = (env[k] as number) - mean;
    const sp = spectrumOf([env], 1000, 0, n, 1024);
    let best = 0, bestHz = 0;
    for (let k = 5; k < sp.power.length; k++) if ((sp.power[k] as number) > best) [best, bestHz] = [sp.power[k] as number, k * sp.binHz];
    expect(Math.abs(bestHz - ROUGH_HZ)).toBeLessThan(3);
  });

  it("flutters slowly: its 50 ms levels move by some dB over the second, but never thin out", () => {
    const env = envelope(mono(at48), RATE, 0.05);
    const top = Math.max(...env), low = Math.min(...Array.from(env).slice(0, -1));
    expect(db(top / low)).toBeGreaterThan(1);
    expect(db(top / low)).toBeLessThan(5);
  });

  it("is as loud at either rate", () => {
    expect(Math.abs(db(rmsOf(at48) / rmsOf(renderAir(44_100))))).toBeLessThan(0.5);
  });

  it("is the same every time", () => {
    expect(hashOf(renderAir(RATE))).toBe(hashOf(at48));
    expect(hashOf(renderAir(RATE, 3))).not.toBe(hashOf(at48));
  });
});
