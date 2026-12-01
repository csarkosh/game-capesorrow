import { describe, expect, it } from "vitest";
import type { Stereo } from "../../../src/game/coldOpen/sound/dsp.js";
import { ECHO_FIRST, ECHO_LAST, ECHO_TAIL, streetEcho, streetEchoIR } from "../../../src/game/coldOpen/sound/echo.js";
import { renderStep } from "../../../src/game/coldOpen/sound/steps.js";
import { centroid, db, envelope, hashOf, mono, peakOf, rmsOf, type Samples } from "./measure.js";

const RATE = 48_000;
const dryStep = (rate = RATE) => renderStep({ variant: 2, foot: "left", weight: 0.6 }, rate);

/** The reflections alone: the wet render less the dry, over the wet's length. */
function reflections(dry: Samples, wet: Samples): Samples {
  const left = new Float32Array(wet.left.length), right = new Float32Array(wet.right.length);
  for (let i = 0; i < left.length; i++) {
    left[i] = (wet.left[i] as number) - (i < dry.left.length ? (dry.left[i] as number) : 0);
    right[i] = (wet.right[i] as number) - (i < dry.right.length ? (dry.right[i] as number) : 0);
  }
  return { left, right, sampleRate: wet.sampleRate };
}

describe("the street's echo", () => {
  it("is the dry sound plus its reflections, as its impulse response gives them", () => {
    const dry = dryStep();
    const wet = streetEcho(dry);
    const ir = streetEchoIR(RATE);
    expect(wet.left.length).toBe(dry.left.length + Math.round(ECHO_TAIL * RATE));
    // The same as the dry sound plus its mid convolved with the impulse response, to float precision.
    const mid = mono(dry);
    for (const [w, d, h] of [[wet.left, dry.left, ir.left], [wet.right, dry.right, ir.right]] as const) {
      for (let i = 0; i < w.length - Math.round(0.02 * RATE); i += 37) {
        let sum = i < d.length ? (d[i] as number) : 0;
        for (let k = 0; k <= i && k < h.length; k++) if (i - k < mid.length) sum += (h[k] as number) * (mid[i - k] as number);
        expect(Math.abs((w[i] as number) - sum)).toBeLessThan(2e-5);
      }
    }
  });

  it("reflects from 40 to 180 ms after the sound, nothing sooner and nothing much later", () => {
    expect(ECHO_FIRST).toBeGreaterThanOrEqual(0.04);
    expect(ECHO_LAST).toBeLessThanOrEqual(0.18);
    const ir = streetEchoIR(RATE);
    const top = peakOf(ir);
    const ms = (t: number) => Math.round(t * RATE);
    for (let i = 0; i < ms(0.04); i++) {
      expect(ir.left[i]).toBe(0);
      expect(ir.right[i]).toBe(0);
    }
    // After 200 ms the reflections have died to 60 dB under their loudest.
    let late = 0;
    for (let i = ms(0.2); i < ir.left.length; i++) late = Math.max(late, Math.abs(ir.left[i] as number), Math.abs(ir.right[i] as number));
    expect(db(late / top)).toBeLessThan(-60);
    expect(ir.left[ir.left.length - 1]).toBe(0);
  });

  it("is darker and quieter than what it reflects, from both sides of the street", () => {
    const dry = dryStep();
    const wet = streetEcho(dry);
    const refl = reflections(dry, wet);
    expect(centroid(refl)).toBeLessThan(centroid(dry) * 0.75);
    const ratio = db(rmsOf(refl) * Math.sqrt(refl.left.length) / (rmsOf(dry) * Math.sqrt(dry.left.length)));
    expect(ratio).toBeLessThan(-3);
    expect(ratio).toBeGreaterThan(-15);
    expect(rmsOf(refl.left)).toBeGreaterThan(0);
    expect(rmsOf(refl.right)).toBeGreaterThan(0);
    // The first 40 ms of the wet render are the dry step untouched.
    for (let i = 0; i < Math.round(0.04 * RATE); i++) expect(wet.left[i]).toBe(dry.left[i]);
  });

  it("is heard as separate slaps, not a wash: its envelope has gaps between reflections", () => {
    const click: Stereo = { left: new Float32Array(RATE / 10), right: new Float32Array(RATE / 10), sampleRate: RATE };
    click.left[0] = 0.5;
    click.right[0] = 0.5;
    const refl = reflections(click, streetEcho(click));
    const env = envelope(mono(refl), RATE, 0.004);
    let top = 0;
    for (const v of env) top = Math.max(top, v);
    let quiet = 0;
    for (let k = Math.round(0.04 / 0.004); k < Math.round(0.18 / 0.004); k++) if ((env[k] as number) < top * 0.05) quiet++;
    expect(quiet).toBeGreaterThan(10);
  });

  it("ends in exact silence and keeps its timing at either rate", () => {
    for (const rate of [44_100, 48_000]) {
      const wet = streetEcho(dryStep(rate));
      expect(wet.left[wet.left.length - 1]).toBe(0);
      expect(wet.right[wet.right.length - 1]).toBe(0);
      expect(peakOf(wet)).toBeLessThan(0.98);
      expect(streetEchoIR(rate).left.length).toBe(Math.round(ECHO_TAIL * rate));
    }
    expect(hashOf(streetEcho(dryStep()))).toBe(hashOf(streetEcho(dryStep())));
  });
});
