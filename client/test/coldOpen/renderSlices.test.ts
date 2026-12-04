import { afterEach, describe, expect, it } from "vitest";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";
import { motifCues } from "../../src/game/coldOpen/coldCues.js";
import { COLD_JOBS, CREAK_RUNGS, coldSound } from "../../src/game/coldOpen/coldSound.js";
import { MOTIF_VARIANTS, motifScore } from "../../src/game/coldOpen/motif.js";
import { motifSound } from "../../src/game/coldOpen/motifSound.js";
import { motifWork } from "../../src/game/coldOpen/motifVoice.js";
import { airWork } from "../../src/game/coldOpen/sound/air.js";
import { blastWork } from "../../src/game/coldOpen/sound/blast.js";
import { breathWork } from "../../src/game/coldOpen/sound/breath.js";
import { crackWork } from "../../src/game/coldOpen/sound/crack.js";
import { crackleWork } from "../../src/game/coldOpen/sound/crackle.js";
import { creakNearness, creakWork } from "../../src/game/coldOpen/sound/creak.js";
import { GRAIN, LARGE, large, whole, type Stereo, type Work } from "../../src/game/coldOpen/sound/dsp.js";
import { echoIRWork, echoWork } from "../../src/game/coldOpen/sound/echo.js";
import { gutterWork } from "../../src/game/coldOpen/sound/gutter.js";
import { roarWork } from "../../src/game/coldOpen/sound/roar.js";
import { shriekWork } from "../../src/game/coldOpen/sound/shriek.js";
import { SLICE_MS, slices, useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { hitWork, riserWork } from "../../src/game/coldOpen/sound/sting.js";
import { STEP_VARIANTS, renderStep, stepWork } from "../../src/game/coldOpen/sound/steps.js";
import { stringsWork } from "../../src/game/coldOpen/sound/strings.js";
import { swellWork } from "../../src/game/coldOpen/sound/swell.js";
import { tearWork } from "../../src/game/coldOpen/sound/tear.js";
import { zipWork } from "../../src/game/coldOpen/sound/zip.js";
import { pinsOf } from "./fingerprint.js";
import { SceneContext, sceneHost } from "./sceneAudio.js";
import { FakeContext } from "../car/fakeAudio.js";

/**
 * The scene's sounds rendered a slice a frame (`renderSlices.ts`): no slice longer than `SLICE_MS` by the page's clock, and the same
 * samples as a whole render, so that rendering never holds a frame and nothing is heard differently for it.
 */

/** A clock that moves only by what a slice reports: `perSample` ms for each sample. */
function chargingClock(perSample: number): { now: () => number; charge: (samples: number) => void; spent: () => number } {
  let t = 0;
  return { now: () => t, charge: (samples) => void (t += samples * perSample), spent: () => t };
}

afterEach(() => useSliceClock(null));

/** A render run a slice at a time to its end, on a clock that makes the slices small; and how many slices it took. */
function sliced<T>(work: Work<T>): { value: T; count: number } {
  useSliceClock(chargingClock(SLICE_MS / (4 * GRAIN)));
  const s = slices(work);
  let count = 1;
  while (!s.step()) count++;
  useSliceClock(null);
  return { value: s.result(), count };
}

const same = (a: Stereo, b: Stereo): boolean =>
  a.sampleRate === b.sampleRate && a.left.length === b.left.length && a.right.length === b.right.length && a.left.every((x, i) => Object.is(x, b.left[i])) && a.right.every((x, i) => Object.is(x, b.right[i]));

describe("a render in slices", () => {
  it("stops a slice before the next grain would take it past SLICE_MS, and returns what the work made", () => {
    function* work(): Work<string> {
      for (let k = 0; k < 1000; k++) yield k % 3 === 0 ? GRAIN : 17;
      return "made";
    }
    // A slow clock: a grain of `GRAIN` samples costs a millisecond.
    const slow = chargingClock(1 / GRAIN);
    useSliceClock(slow);
    const s = slices(work());
    let before = 0, calls = 0;
    while (!s.step()) {
      calls++;
      expect(slow.spent() - before).toBeLessThanOrEqual(SLICE_MS);
      before = slow.spent();
    }
    expect(slow.spent() - before).toBeLessThanOrEqual(SLICE_MS);
    expect(calls).toBeGreaterThan(10);
    expect(s.result()).toBe("made");
  });

  it("has no cap on samples: on a clock that never moves, the whole is one slice", () => {
    useSliceClock(chargingClock(0));
    function* work(): Work<number> {
      for (let k = 0; k < 4000; k++) yield GRAIN;
      return 1;
    }
    const f = slices(work());
    expect(f.step()).toBe(true);
    expect(f.result()).toBe(1);
  });

  it("starts a slice of its own for a step that makes or copies a large array, and runs it first in that slice", () => {
    const clock = chargingClock(SLICE_MS / (40 * GRAIN));
    useSliceClock(clock);
    /** How much each large step found spent in its slice when it ran. */
    const found: number[] = [];
    let sliceStart = 0;
    function* work(): Work<string> {
      for (let k = 0; k < 6; k++) {
        for (let g = 0; g < 7; g++) yield GRAIN;
        yield* large(LARGE);
        found.push(clock.spent() - sliceStart);
        yield GRAIN;
      }
      return "made";
    }
    const s = slices(work());
    let calls = 0;
    for (;;) {
      sliceStart = clock.spent();
      calls++;
      if (s.step()) break;
    }
    expect(found).toEqual([0, 0, 0, 0, 0, 0]);
    expect(calls).toBe(7);
    expect(s.result()).toBe("made");
    // A small array asks for nothing, and whole runs straight through a large one's mark.
    function* small(): Work<number> {
      yield GRAIN;
      yield* large(LARGE - 1);
      yield* large(LARGE);
      return 2;
    }
    const one = slices(small());
    expect(one.step()).toBe(false);
    expect(one.step()).toBe(true);
    expect(whole(small())).toBe(2);
  });

  it("whole runs the same work to its end at once", () => {
    function* work(): Work<number> {
      let sum = 0;
      for (let k = 0; k < 100; k++) {
        sum += k;
        yield GRAIN;
      }
      return sum;
    }
    expect(whole(work())).toBe(4950);
    expect(sliced(work()).value).toBe(4950);
  });
});

/** Each instrument as its pin has it (`sound/pins.test.ts`), as work. */
const PINNED: Record<string, (rate: number) => Work<Stereo>> = {
  step: (r) => stepWork({ variant: 5, foot: "right", weight: 1 }, r),
  echo: (r) => echoWork(renderStep({ variant: 1, foot: "left", weight: 0 }, r)),
  echoIR: (r) => echoIRWork(r),
  breathSettled: (r) => breathWork("settled", r),
  breathFrightened: (r) => breathWork("frightened", r),
  creak: (r) => creakWork({ variant: 3, nearness: creakNearness(60) }, r),
  gutter: (r) => gutterWork(r),
  riser: (r) => riserWork(r),
  hit: (r) => hitWork(r),
  tear: (r) => tearWork(r),
  swell: (r) => swellWork(r),
  crackle: (r) => crackleWork(r),
  roar: (r) => roarWork(r),
  zip: (r) => zipWork(r),
  crack: (r) => crackWork(r),
  air: (r) => airWork(r),
  shriek: (r) => shriekWork(r),
  blast: (r) => blastWork(r),
};

/** What the scene renders that no pin holds as it is rendered: each step, each creak's rung and the bright swell at the catch's length. */
const UNPINNED: Record<string, (rate: number) => Work<Stereo>> = {
  ...Object.fromEntries(
    [0, 1].flatMap((weight) => (["left", "right"] as const).flatMap((foot) => Array.from({ length: STEP_VARIANTS }, (_, variant) => [`step ${weight} ${foot} ${variant}`, (r: number) => stepWork({ variant, foot, weight }, r)]))),
  ),
  ...Object.fromEntries(CREAK_RUNGS.map((rung, i) => [`creak${i}`, (r: number) => creakWork({ variant: rung.variant, nearness: creakNearness(rung.at) }, r)])),
  zipCatch: (r) => zipWork(r, CATCH_SWELL_MS / 1000),
};

describe("sliced and whole give the same samples", () => {
  it("each instrument's pin unchanged, rendered a slice at a time, at 48 kHz and at 44.1 kHz", () => {
    const pins = pinsOf("scene.json");
    const problems: string[] = [];
    for (const rate of [48_000, 44_100]) {
      for (const name of Object.keys(PINNED).sort()) {
        const { value, count } = sliced(PINNED[name]!(rate));
        expect(count, name).toBeGreaterThan(1);
        problems.push(...pins.check(`${name} ${rate}`, value));
        expect(same(value, whole(PINNED[name]!(rate))), name).toBe(true);
      }
      // The card's music.
      const strings = sliced(stringsWork(rate));
      expect(strings.count).toBeGreaterThan(1);
      problems.push(...pins.check(`strings ${rate}`, strings.value));
    }
    expect(problems).toEqual([]);
  });

  it("each motif's pin unchanged, rendered a slice at a time", () => {
    const pins = pinsOf("motif.json");
    const problems: string[] = [];
    for (const v of MOTIF_VARIANTS) problems.push(...pins.check(`${v} 48000`, sliced(motifWork(motifScore(v), 48_000)).value));
    problems.push(...pins.check("a0 dry 48000", sliced(motifWork(motifScore("a0"), 48_000, { reverb: false })).value));
    problems.push(...pins.check("catch 44100", sliced(motifWork(motifScore("catch"), 44_100)).value));
    expect(problems).toEqual([]);
  });

  it("what the scene renders that no pin holds is the same sliced as whole, at 48 kHz and at 44.1 kHz", () => {
    for (const rate of [48_000, 44_100]) {
      for (const name of Object.keys(UNPINNED).sort()) expect(same(sliced(UNPINNED[name]!(rate)).value, whole(UNPINNED[name]!(rate))), `${name} ${rate}`).toBe(true);
    }
  });
});

describe("nothing waits on a slice", () => {
  /** A clock on which each call is a slice of a few grains. */
  const small = (): void => useSliceClock(chargingClock(SLICE_MS / (4 * GRAIN)));

  it("a beat whose sound is not yet whole is skipped, as one not rendered is: the creak, the frightened breath", () => {
    const bus = sceneHost();
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    small();
    expect(s.api.coldPrepare("creak1")).toBe("again");
    expect(s.api.coldPrepare("breathFrightened")).toBe("again");
    expect(s.api.coldReady("creak1")).toBe(false);
    expect(s.api.coldReady("breathFrightened")).toBe(false);
    const sources = (): number => bus.ctx.nodesOf("source").length;
    // The first visit: its creak not whole, and the frightened breath not looping.
    s.api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 30, head: { x: 0, y: 9.6, z: 30 }, distance: 30, turn: 1 });
    expect(sources()).toBe(0);
    // Rendered to its end, the next beat plays it.
    while (s.api.coldPrepare("creak1") === "again");
    expect(s.api.coldReady("creak1")).toBe(true);
    s.api.coldBeat({ kind: "visit", n: 1, x: 0, y: 0, z: 30, head: { x: 0, y: 9.6, z: 30 }, distance: 30, turn: 1 });
    expect(sources()).toBe(1);
    while (s.api.coldPrepare("breathFrightened") === "again");
    expect(sources()).toBe(2);
    expect(bus.ctx.nodesOf("source").at(-1)!.loop).toBe(true);
  });

  it("a motif's phrase whose variant is not yet whole is skipped by its cue", () => {
    const ctx = new BufferContext();
    const host = { ctx, noise: null, world: ctx.createGain(), scene: ctx.createGain(), master: ctx.createGain(), ear: null, random: () => 0.5, muffle() {} };
    const m = motifSound();
    m.side.unlocked(host as never);
    const cue = motifCues(m.api);
    small();
    expect(m.api.prepareMotif("a0")).toBe("again");
    expect(m.api.motifReady("a0")).toBe(false);
    cue({ kind: "voice", n: 1 });
    expect(ctx.of("source").length).toBe(0);
    while (m.api.prepareMotif("a0") === "again");
    expect(m.api.motifReady("a0")).toBe(true);
    expect(m.api.prepareMotif("a0")).toBe(false);
    cue({ kind: "voice", n: 1 });
    expect(ctx.of("source").length).toBe(1);
  });

  it("every job of the scene is rendered in more than one slice on a slow clock, none whole in a call", () => {
    const bus = sceneHost(Object.assign(new SceneContext(), { sampleRate: 48_000 }));
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    small();
    for (const job of COLD_JOBS) {
      expect(s.api.coldPrepare(job), job).toBe("again");
      expect(s.api.coldReady(job), job).toBe(false);
      while (s.api.coldPrepare(job) === "again");
      expect(s.api.coldReady(job), job).toBe(true);
    }
  });
});

/** The fake context with buffers (`motifSound.test.ts`'s): each keeps its channels. */
class BufferContext extends FakeContext {
  sampleRate = 8_000;
  createBuffer = (channels: number, length: number, sampleRate: number) => ({
    channels: Array.from({ length: channels }, () => new Float32Array(length)),
    length,
    sampleRate,
    copyToChannel(data: Float32Array, c: number) {
      (this.channels[c] as Float32Array).set(data);
    },
  });
}
