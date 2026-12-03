import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTIF_PLAYED } from "../../src/game/coldOpen/coldCues.js";
import { createColdPageAudio } from "../../src/game/coldOpen/coldPageAudio.js";
import { COLD_RENDERS, createRenderQueue, renderName, sceneRunner, type ColdRender } from "../../src/game/coldOpen/coldQueue.js";
import { serveRenders, type RenderReply, type RenderRequest } from "../../src/game/coldOpen/coldRenders.js";
import type { RenderWorker } from "../../src/game/coldOpen/coldRenderWorker.js";
import { COLD_JOBS, coldSound } from "../../src/game/coldOpen/coldSound.js";
import { motifSound } from "../../src/game/coldOpen/motifSound.js";
import { SLICE_MS, useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { LARGE } from "../../src/game/coldOpen/sound/dsp.js";
import { SceneContext, sceneHost } from "./sceneAudio.js";

/**
 * The one queue every buffer of the scene is rendered from while the scene loads, a slice a frame, what is heard first first: the walk's
 * first sounds, the motif's four phrases, the finale, then what the walk does not play.
 */

const names = COLD_RENDERS.map(renderName);
const at = (name: string): number => names.indexOf(name);
/** The finale's sounds: the scare's, the hit and its finish, the blast held, the catch's chord and the card's music. */
const FINALE = ["scene:tear", "scene:crackle", "scene:swell", "scene:hit", "scene:roar", "scene:zip", "scene:crack", "scene:air", "scene:shriek", "scene:blast", "motif:catch", "card"];

describe("the scene's render queue", () => {
  it("holds every sound of the scene once, every motif variant the scene plays once, and the title card's music", () => {
    expect(names.filter((n) => n.startsWith("scene:")).sort()).toEqual(COLD_JOBS.map((j) => `scene:${j}`).sort());
    expect(names.filter((n) => n.startsWith("motif:")).sort()).toEqual(MOTIF_PLAYED.map((v) => `motif:${v}`).sort());
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("card");
    expect(names).not.toContain("fall");
  });

  it("puts what is heard first first: the walk's first sounds, the motif's four phrases, the finale, then what the walk does not play", () => {
    expect(names).toEqual([
      // The walk's first: the street's echo, the steps, the settled breath, the gutter, the frightened breath and the first creak.
      "scene:echo", "scene:stepsWalk", "scene:stepsSprint", "scene:breathSettled", "scene:gutter", "scene:breathFrightened", "scene:creak1",
      // The motif at the four visits that play it.
      "motif:a0", "motif:a1", "motif:a2", "motif:a3",
      ...FINALE,
      // Not played by the walk, kept: the omen's creak and phrase, the fifth phrase and the creaks after the first.
      "scene:creak0", "motif:omen", "motif:a4", "scene:creak2", "scene:creak3", "scene:creak4", "scene:creak5",
    ]);
  });

  it("runs one job a frame, none before the bus is ready, and a job with nothing to do costs no frame", () => {
    let ready = false;
    const ran: string[] = [];
    const queue = createRenderQueue({
      ready: () => ready,
      // The scene's sounds absent, as on a bus that is not the scene's: only the motif's and the card's music do work.
      run: (r: ColdRender) => {
        if (r.kind === "scene") return false;
        ran.push(renderName(r));
        return true;
      },
    });
    expect(queue.step()).toBeNull();
    expect(ran).toEqual([]);
    ready = true;
    const frames: (string | null)[] = [];
    for (let i = 0; i < 12; i++) {
      const r = queue.step();
      frames.push(r === null ? null : renderName(r));
    }
    expect(frames).toEqual(["motif:a0", "motif:a1", "motif:a2", "motif:a3", "motif:catch", "card", "motif:omen", "motif:a4", null, null, null, null]);
    expect(ran.length).toBe(8);
    expect(queue.done()).toBe(true);
  });
});

describe("the scene's render queue: the scare's sounds", () => {
  it("renders the swell's drone and the crackle with the tear, ahead of the lull, and the roar with the hit, ahead of the catch: three frames more", () => {
    expect(at("scene:crackle")).toBe(at("scene:tear") + 1);
    expect(at("scene:swell")).toBe(at("scene:tear") + 2);
    expect(at("scene:swell")).toBeLessThan(at("scene:hit"));
    // No riser: the bright swell is the riser now.
    expect(names).not.toContain("scene:riser");
    expect(at("scene:roar")).toBe(at("scene:hit") + 1);
    expect(at("scene:roar")).toBeLessThan(at("motif:catch"));
    // The finish's own after the roar, ahead of the catch: the bright swell, the crack, the air and the shriek.
    expect(["scene:zip", "scene:crack", "scene:air", "scene:shriek"].map(at)).toEqual([1, 2, 3, 4].map((k) => at("scene:roar") + k));
    expect(at("scene:shriek")).toBeLessThan(at("motif:catch"));
    // The blast held right after them, ahead of the catch.
    expect(at("scene:blast")).toBe(at("scene:shriek") + 1);
    expect(at("scene:blast")).toBeLessThan(at("motif:catch"));
    // The scene's own sounds: the walk's, six creaks, the breaths, the tear and the hit, the three of the scare, the four of its
    // finish and the blast held.
    expect(names.filter((n) => n.startsWith("scene:")).length).toBe(14 + 3 + 4 + 1);
    expect(COLD_RENDERS.length).toBe(14 + 3 + 4 + 1 + 7 + 1);
  });

  it("stays on a job rendered in slices, a slice a frame, until it is done, and nothing of the scene waits on it", () => {
    let slices = 0;
    const list: ColdRender[] = [{ kind: "motif", variant: "catch" }, { kind: "card" }];
    const queue = createRenderQueue({ ready: () => true, run: (r) => (r.kind === "card" ? (++slices < 4 ? "again" : true) : true) }, list);
    const frames: (string | null)[] = [];
    for (let i = 0; i < 7; i++) {
      const r = queue.step();
      frames.push(r === null ? null : renderName(r));
    }
    // One slice a frame: the card's music the last four frames of it, and the queue done once it says so.
    expect(frames).toEqual(["motif:catch", "card", "card", "card", "card", null, null]);
    expect(slices).toBe(4);
    expect(queue.done()).toBe(true);
  });

  it("drops a job that throws, whole or at a slice, and goes on: it is not run again", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const ran: string[] = [];
      const list: ColdRender[] = [{ kind: "scene", job: "echo" }, { kind: "motif", variant: "omen" }, { kind: "card" }, { kind: "scene", job: "hit" }];
      const queue = createRenderQueue(
        {
          ready: () => true,
          run: (r) => {
            ran.push(renderName(r));
            if (r.kind === "motif" || (r.kind === "card" && ran.filter((n) => n === "card").length === 2)) throw new Error("no samples");
            return r.kind === "card" ? "again" : true;
          },
        },
        list,
      );
      let threw = 0;
      for (let i = 0; i < 8; i++) {
        try {
          queue.step();
        } catch {
          threw++;
        }
      }
      expect(threw).toBe(0);
      expect(ran).toEqual(["scene:echo", "motif:omen", "card", "card", "scene:hit"]);
      expect(queue.done()).toBe(true);
      expect(warned).toHaveBeenCalledTimes(2);
    } finally {
      warned.mockRestore();
    }
  });
});

/**
 * A slow machine's clock: each sample a render reports costs this (ms), and nothing else moves the clock. On the medium tier the motif's
 * variants took 2 to 3.3 s each, some 0.12 µs for each of the 13 to 29 million samples they report; the scene's other jobs cost up to
 * four times the motif's a sample on a laptop, so here every sample is charged at four times that.
 */
const SLOW_SAMPLE_MS = 0.0005;
/** The medium tier's own rate, as the profile measured it: the dearest motif variant, 3.3 s for its 28.7 million samples (ms). */
const PROFILE_SAMPLE_MS = 0.000115;
/** The walk's frames a second, and the frame of the catch's beat with no loading cover: the last visit at 1:20, held 1.4 s. */
const FPS = 30, CATCH_FRAME = Math.floor((80 + 1.4) * FPS);

/** The fake context, checking that a large buffer is made or filled only at the start of a slice (`atStart` says whether it is). */
class FillingContext extends SceneContext {
  late: string[] = [];
  constructor(rate: number, atStart: () => boolean) {
    super();
    this.sampleRate = rate;
    const make = this.createBuffer;
    this.createBuffer = (channels: number, length: number, sampleRate: number) => {
      if (length >= LARGE && !atStart()) this.late.push(`made ${length}`);
      const b = make(channels, length, sampleRate);
      const copy = b.copyToChannel;
      b.copyToChannel = (data: Float32Array, c: number) => {
        if (data.length >= LARGE && !atStart()) this.late.push(`filled ${data.length}`);
        copy.call(b, data, c);
      };
      return b;
    };
  }
}

/**
 * A worker as the scene's renders make one, on its own clock: it renders what it is asked, in order, as the real one does
 * (`serveRenders`), and hands each job over once its work is done at `perSample` ms a sample; after `failAfter` jobs it fails.
 */
class FakeRenderWorker {
  onmessage: ((e: { data: RenderReply }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  terminated = false;
  asked = 0;
  private due: { at: number; data: RenderReply }[] = [];
  private handed = 0;
  constructor(private readonly perSample: number, private readonly failAfter = Number.POSITIVE_INFINITY) {}
  postMessage(request: RenderRequest): void {
    this.asked++;
    let at = 0;
    serveRenders(request, (reply) => {
      at += reply.work * this.perSample;
      this.due.push({ at, data: reply });
    });
  }
  /** Its clock now at `t` ms. */
  advance(t: number): void {
    while (!this.terminated && this.due.length > 0 && (this.due[0] as { at: number }).at <= t) {
      if (this.handed >= this.failAfter) {
        this.terminated = true;
        this.onerror?.(new Error("the worker failed"));
        return;
      }
      this.handed++;
      this.onmessage?.({ data: (this.due.shift() as { data: RenderReply }).data });
    }
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** The scene's three sound parts on fake contexts at `rate`, and the runner the side makes over them. */
function scenePartsAt(rate: number, worker: (() => FakeRenderWorker) | null, atStart: () => boolean = () => true) {
  const ctx = new FillingContext(rate, atStart);
  const bus = sceneHost(ctx);
  const scene = coldSound();
  scene.side.unlocked(bus.host);
  scene.api.coldStart();
  const motif = motifSound();
  motif.side.unlocked(bus.host);
  const pageCtx = new FillingContext(rate, atStart);
  const page = createColdPageAudio({ muted: () => false, every: () => () => undefined, createCtx: () => pageCtx as unknown as AudioContext });
  page.open();
  const runner = sceneRunner({ sound: scene.api, motif: motif.api, page, worker: worker as (() => RenderWorker) | null });
  return { ctx, pageCtx, scene, motif, page, runner };
}

describe("the scene's render queue: a slice a frame", () => {
  afterEach(() => useSliceClock(null));

  it("every job yields within SLICE_MS on the page, with no worker: each a slice a frame, a large buffer made or filled only first in a slice", () => {
    let t = 0, sliceStart = 0;
    useSliceClock({ now: () => t, charge: (samples) => void (t += samples * SLOW_SAMPLE_MS) });
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { ctx, pageCtx, scene, motif, page, runner } = scenePartsAt(48_000, null, () => t === sliceStart);
      /** What each call to a job cost on the slow clock. */
      const calls = new Map<string, number[]>();
      const queue = createRenderQueue({
        ready: runner.ready,
        run: (r) => {
          sliceStart = t;
          const did = runner.run(r);
          const name = renderName(r);
          calls.set(name, [...(calls.get(name) ?? []), t - sliceStart]);
          return did;
        },
      });
      let frames = 0;
      while (!queue.done() && frames < 1_000_000) {
        queue.step();
        frames++;
      }
      expect(queue.done()).toBe(true);
      expect(warned).not.toHaveBeenCalled();
      for (const r of COLD_RENDERS) {
        const cost = calls.get(renderName(r)) ?? [];
        // More than one slice each: none rendered whole in a frame; and none longer than a slice.
        expect(cost.length, renderName(r)).toBeGreaterThan(1);
        expect(Math.max(...cost), renderName(r)).toBeLessThanOrEqual(SLICE_MS);
      }
      expect([...ctx.late, ...pageCtx.late]).toEqual([]);
      for (const job of COLD_JOBS) expect(scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(motif.api.motifReady(v), v).toBe(true);
      expect(page.prepareCard()).toBe(false);
      expect(pageCtx.buffers.length).toBe(1);
      runner.end();
    } finally {
      warned.mockRestore();
    }
  });

  it("has every finale job done by the catch's beat at 30 frames a second with no cover frames, its arithmetic in the worker at the profile's rate", () => {
    let t = 0, sliceStart = 0;
    useSliceClock({ now: () => t, charge: (samples) => void (t += samples * PROFILE_SAMPLE_MS) });
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const worker = new FakeRenderWorker(PROFILE_SAMPLE_MS);
      const { ctx, pageCtx, runner } = scenePartsAt(48_000, () => worker, () => t === sliceStart);
      /** The frame each job was done on, and the most a frame cost the page. */
      const doneAt = new Map<string, number>();
      let frame = 0, dearest = 0;
      const queue = createRenderQueue({
        ready: runner.ready,
        run: (r) => {
          sliceStart = t;
          const did = runner.run(r);
          dearest = Math.max(dearest, t - sliceStart);
          if (did !== "again") doneAt.set(renderName(r), frame);
          return did;
        },
      });
      for (; frame <= CATCH_FRAME && !queue.done(); frame++) {
        worker.advance((frame * 1000) / FPS);
        queue.step();
      }
      expect(warned).not.toHaveBeenCalled();
      expect(worker.asked).toBe(1);
      for (const name of FINALE) expect(doneAt.get(name), name).toBeLessThanOrEqual(CATCH_FRAME);
      // The visits' phrases before their visits (1:20 at the latest, 0:20 the first).
      expect(doneAt.get("motif:a0")).toBeLessThanOrEqual(20 * FPS);
      expect(dearest).toBeLessThanOrEqual(SLICE_MS);
      expect([...ctx.late, ...pageCtx.late]).toEqual([]);
      runner.end();
      expect(worker.terminated).toBe(true);
    } finally {
      warned.mockRestore();
    }
  });

  it("makes the worker once the bus is ready, once, ends it with the scene, and renders on the page what a failed worker did not hand over", () => {
    useSliceClock({ now: () => 0, charge: () => undefined });
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      let made = 0;
      const worker = new FakeRenderWorker(0.001, 5);
      const { scene, motif, page, runner } = scenePartsAt(8_000, () => (made++, worker));
      let ready = false;
      const queue = createRenderQueue({ ready: () => ready && runner.ready(), run: runner.run });
      queue.step();
      expect(made).toBe(0);
      ready = true;
      for (let frame = 0; frame < 100_000 && !queue.done(); frame++) {
        worker.advance(frame * 10);
        queue.step();
      }
      expect(queue.done()).toBe(true);
      expect(made).toBe(1);
      expect(worker.asked).toBe(1);
      expect(worker.terminated).toBe(true);
      // The failure said once, and nothing of the queue dropped for it.
      expect(warned).toHaveBeenCalledTimes(1);
      for (const job of COLD_JOBS) expect(scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(motif.api.motifReady(v), v).toBe(true);
      expect(page.prepareCard()).toBe(false);
      // A worker that cannot be made: all of it on the page.
      const none = scenePartsAt(8_000, () => {
        throw new Error("no workers here");
      });
      const again = createRenderQueue({ ready: none.runner.ready, run: none.runner.run });
      for (let frame = 0; frame < 100_000 && !again.done(); frame++) again.step();
      for (const job of COLD_JOBS) expect(none.scene.api.coldReady(job), job).toBe(true);
      // Ended before it was done: the worker is ended with it.
      const early = new FakeRenderWorker(1);
      const cut = scenePartsAt(8_000, () => early);
      createRenderQueue({ ready: cut.runner.ready, run: cut.runner.run }).step();
      cut.runner.end();
      expect(early.terminated).toBe(true);
    } finally {
      warned.mockRestore();
    }
  });
});
