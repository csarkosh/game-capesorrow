import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderBreath } from "../../../src/game/coldOpen/sound/breath.js";
import { CREAK_VARIANTS, renderCreak } from "../../../src/game/coldOpen/sound/creak.js";
import { capHz, knee, loopSeam, SOUND_PEAK, seeded, unknee } from "../../../src/game/coldOpen/sound/dsp.js";
import { streetEcho, streetEchoIR } from "../../../src/game/coldOpen/sound/echo.js";
import { renderGutter } from "../../../src/game/coldOpen/sound/gutter.js";
import { renderHit, renderRiser } from "../../../src/game/coldOpen/sound/sting.js";
import { STEP_VARIANTS, renderStep } from "../../../src/game/coldOpen/sound/steps.js";
import { renderTear } from "../../../src/game/coldOpen/sound/tear.js";
import { renderSwell } from "../../../src/game/coldOpen/sound/swell.js";
import { renderCrackle } from "../../../src/game/coldOpen/sound/crackle.js";
import { renderRoar } from "../../../src/game/coldOpen/sound/roar.js";
import { renderZip } from "../../../src/game/coldOpen/sound/zip.js";
import { renderCrack } from "../../../src/game/coldOpen/sound/crack.js";
import { renderAir } from "../../../src/game/coldOpen/sound/air.js";
import { renderShriek } from "../../../src/game/coldOpen/sound/shriek.js";
import { renderBlast } from "../../../src/game/coldOpen/sound/blast.js";
import { renderStrings } from "../../../src/game/coldOpen/sound/strings.js";
import { renderHitF, renderHitFSwell } from "../../../src/game/coldOpen/sound/hitF.js";
import { renderHitG } from "../../../src/game/coldOpen/sound/hitG.js";
import { VISITS as TIMETABLE } from "../../../src/game/coldOpen/visits.js";
import { SNAP_VARIANTS, renderSnap } from "../../../src/game/coldOpen/sound/snap.js";
import { bandShare, centroid, db, hashOf, peakOf, rmsOf, spectrumOf, type Samples } from "./measure.js";

/** Every instrument, as one render at a rate, and whether it loops. */
const INSTRUMENTS: readonly { name: string; render: (rate: number) => Samples; loops: boolean }[] = [
  { name: "step", render: (r) => renderStep({ variant: 5, foot: "right", weight: 1 }, r), loops: false },
  { name: "echo", render: (r) => streetEcho(renderStep({ variant: 1, foot: "left", weight: 0.3 }, r)), loops: false },
  { name: "echo IR", render: (r) => streetEchoIR(r), loops: false },
  { name: "breath settled", render: (r) => renderBreath("settled", r), loops: true },
  { name: "breath frightened", render: (r) => renderBreath("frightened", r), loops: true },
  { name: "creak", render: (r) => renderCreak({ variant: 2, nearness: 1 }, r), loops: false },
  { name: "gutter", render: (r) => renderGutter(r), loops: true },
  { name: "riser", render: (r) => renderRiser(r), loops: false },
  { name: "hit", render: (r) => renderHit(r), loops: false },
  { name: "tear", render: (r) => renderTear(r), loops: false },
  { name: "swell", render: (r) => renderSwell(r), loops: true },
  { name: "crackle", render: (r) => renderCrackle(r), loops: false },
  { name: "roar", render: (r) => renderRoar(r), loops: false },
  { name: "zip", render: (r) => renderZip(r), loops: false },
  { name: "crack", render: (r) => renderCrack(r), loops: false },
  { name: "air", render: (r) => renderAir(r), loops: false },
  { name: "shriek", render: (r) => renderShriek(r), loops: false },
  { name: "blast", render: (r) => renderBlast(r), loops: false },
  { name: "strings", render: (r) => renderStrings(r), loops: false },
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((v) => [
    { name: `hit F ${v}`, render: (r: number) => renderHitF(v, r), loops: false },
    { name: `hit F swell ${v}`, render: (r: number) => renderHitFSwell(v, TIMETABLE[v - 1]!.turn, r), loops: false },
    { name: `hit G ${v}`, render: (r: number) => renderHitG(v, r), loops: false },
  ]),
  ...Array.from({ length: SNAP_VARIANTS }, (_, v) => ({ name: `snap ${v}`, render: (r: number) => renderSnap(v, r), loops: false })),
];

describe("every instrument of the scene", () => {
  const renders = new Map<string, Samples>();
  const render = (name: string, rate: number): Samples => {
    const key = `${name} ${rate}`;
    let s = renders.get(key);
    if (!s) {
      const inst = INSTRUMENTS.find((i) => i.name === name)!;
      renders.set(key, (s = inst.render(rate)));
    }
    return s;
  };

  it("gives the same samples for the same input", () => {
    for (const inst of INSTRUMENTS) expect(hashOf(inst.render(48_000)), inst.name).toBe(hashOf(render(inst.name, 48_000)));
  });

  it("never reaches 0.98, and holds only numbers", () => {
    expect(SOUND_PEAK).toBeLessThanOrEqual(0.98);
    for (const inst of INSTRUMENTS) {
      for (const rate of [44_100, 48_000]) {
        const s = render(inst.name, rate);
        expect(peakOf(s), inst.name).toBeLessThan(0.98);
        expect(peakOf(s), inst.name).toBeGreaterThan(0.01);
        expect(s.left.every(Number.isFinite) && s.right.every(Number.isFinite), inst.name).toBe(true);
        expect(s.sampleRate).toBe(rate);
      }
    }
  });

  it("lasts as long and sounds as bright at 44.1 kHz as at 48 kHz, with nothing near the top of the rate", () => {
    for (const inst of INSTRUMENTS) {
      const a = render(inst.name, 48_000), b = render(inst.name, 44_100);
      expect(Math.abs(a.left.length / 48_000 - b.left.length / 44_100), inst.name).toBeLessThan(0.001);
      expect(Math.abs(centroid(a) / centroid(b) - 1), inst.name).toBeLessThan(0.08);
      for (const s of [a, b]) {
        const sp = spectrumOf([s.left, s.right], s.sampleRate);
        expect(10 * Math.log10(bandShare(sp, 0.45 * s.sampleRate, s.sampleRate) + 1e-30), inst.name).toBeLessThan(-40);
      }
    }
  });

  it("meets the ceiling only as a safety: every variant goes into it at under 1.05, and it takes under 0.5 dB off", () => {
    // The ceiling is a soft knee from 0.7; a peak into it of 1.05 would come out at about 0.94. (Until now only the output was bounded,
    // and a sound could be driven deep into the knee and flattened there.)
    const all: { name: string; s: Samples }[] = [];
    for (const rate of [44_100, 48_000]) {
      for (let v = 0; v < STEP_VARIANTS; v++) {
        for (const foot of ["left", "right"] as const) {
          for (const weight of [0, 0.5, 1]) {
            const s = renderStep({ variant: v, foot, weight }, rate);
            all.push({ name: `step ${v} ${foot} ${weight} ${rate}`, s });
            if (weight === 1) all.push({ name: `echoed step ${v} ${foot} ${rate}`, s: streetEcho(s) });
          }
        }
      }
      for (let v = 0; v < CREAK_VARIANTS; v++) {
        for (const nearness of [0, 0.25, 0.5, 0.75, 0.9, 1]) all.push({ name: `creak ${v} ${nearness} ${rate}`, s: renderCreak({ variant: v, nearness }, rate) });
      }
      for (const inst of INSTRUMENTS) if (!inst.name.startsWith("step") && !inst.name.startsWith("creak")) all.push({ name: `${inst.name} ${rate}`, s: render(inst.name, rate) });
    }
    for (const { name, s } of all) {
      const out = peakOf(s), into = Math.abs(unknee(out));
      expect(into, name).toBeLessThan(1.05);
      expect(db(into / out), name).toBeLessThan(0.5);
    }
    // The measure reads the ceiling back: what went in at 0.9, 1 and 1.2 is read as that from what came out.
    for (const x of [0.5, 0.9, 1, 1.2]) expect(unknee(knee(x))).toBeCloseTo(x, 9);
  });

  it("is as loud at 44.1 kHz as at 48 kHz, within 0.5 dB", () => {
    // (Not the echo's impulse response itself: an impulse response's own level is per sample. What it does to a sound at either rate is
    // the "echo" render's.)
    for (const inst of INSTRUMENTS) {
      if (inst.name === "echo IR") continue;
      expect(Math.abs(db(rmsOf(render(inst.name, 48_000)) / rmsOf(render(inst.name, 44_100)))), inst.name).toBeLessThan(0.5);
    }
  });

  it("ends in exact silence when it ends", () => {
    for (const inst of INSTRUMENTS) {
      if (inst.loops) continue;
      for (const rate of [44_100, 48_000]) {
        const s = render(inst.name, rate);
        expect(s.left[s.left.length - 1], inst.name).toBe(0);
        expect(s.right[s.right.length - 1], inst.name).toBe(0);
      }
    }
  });

  it("draws only from a seeded generator: no Math.random and no clock in the sources", () => {
    const dir = new URL("../../../src/game/coldOpen/sound/", import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    expect(files.sort()).toEqual(["air.ts", "beat.ts", "blast.ts", "breath.ts", "crack.ts", "crackle.ts", "creak.ts", "dsp.ts", "echo.ts", "gutter.ts", "hitF.ts", "hitG.ts", "rise.ts", "roar.ts", "shriek.ts", "snap.ts", "steps.ts", "sting.ts", "strings.ts", "swell.ts", "tear.ts", "zip.ts"]);
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\b|performance\.now|AudioContext/);
    }
  });
});

describe("the shared arithmetic", () => {
  it("draws the same numbers from the same seed", () => {
    const a = seeded(42), b = seeded(42), c = seeded(43);
    const xs = Array.from({ length: 5 }, a), ys = Array.from({ length: 5 }, b);
    expect(xs).toEqual(ys);
    expect(Array.from({ length: 5 }, c)).not.toEqual(xs);
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });

  it("caps a frequency at 0.45 of the rate", () => {
    expect(capHz(30_000, 48_000)).toBe(21_600);
    expect(capHz(1000, 48_000)).toBe(1000);
  });

  it("bends only what passes 0.7, and never past 0.98", () => {
    expect(knee(0.5)).toBe(0.5);
    expect(knee(-0.7)).toBe(-0.7);
    expect(knee(0)).toBe(0);
    expect(knee(5)).toBeLessThanOrEqual(0.98);
    expect(knee(-5)).toBeGreaterThanOrEqual(-0.98);
    expect(knee(0.9)).toBeLessThan(0.9);
    expect(knee(0.9)).toBeGreaterThan(knee(0.8));
  });

  it("joins a loop's overhang onto its head so the seam continues the sound", () => {
    // A ramp rendered past its loop: the seam goes from the last sample to what followed it.
    const raw = Float64Array.from({ length: 120 }, (_, i) => i);
    const loop = loopSeam(raw, 100);
    expect(loop.length).toBe(100);
    expect(loop[0]).toBe(100);
    expect(loop[99]).toBe(99);
    expect(loop[50]).toBe(50);
  });
});
