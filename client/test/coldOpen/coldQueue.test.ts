import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTIF_PLAYED } from "../../src/game/coldOpen/coldCues.js";
import { createColdPageAudio } from "../../src/game/coldOpen/coldPageAudio.js";
import { COLD_RENDERS, createRenderQueue, renderName, sceneRunner, type ColdRender } from "../../src/game/coldOpen/coldQueue.js";
import { BUSY_MS, serveRenders, type RenderReply, type RenderRequest } from "../../src/game/coldOpen/coldRenders.js";
import { RENDER_DEADLINE_MS, WORKER_LOAD_MS, WORKER_SILENT_MS, createRenders, type RenderWorker } from "../../src/game/coldOpen/coldRenderWorker.js";
import { COLD_JOBS, coldSound } from "../../src/game/coldOpen/coldSound.js";
import { motifSound } from "../../src/game/coldOpen/motifSound.js";
import { SLICE_MS, useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { LARGE } from "../../src/game/coldOpen/sound/dsp.js";
import { SceneContext, sceneHost } from "./sceneAudio.js";

/**
 * The one queue every buffer of the scene is rendered from while the scene loads, a slice a frame, what is heard first first: the visits'
 * hit and the joints' snaps, the walk's first sounds, the motif's four phrases, the finale, then what the walk does not play.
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

  it("puts what is heard first first: the snaps, the walk's first sounds, the motif's four phrases, the finale, then what the walk does not play", () => {
    expect(names).toEqual([
      // At its head, before everything else: the joints' snaps.
      "scene:snap",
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
    // finish and the blast held; and the snaps.
    expect(names.filter((n) => n.startsWith("scene:")).length).toBe(14 + 3 + 4 + 1 + 1);
    expect(COLD_RENDERS.length).toBe(14 + 3 + 4 + 1 + 1 + 7 + 1);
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
/**
 * The walk's frames a second; the frame of the last visit's hold, where the finale's build begins (1:20), and of the catch's beat after it,
 * the hold being the old lull's length (4 s), with no loading cover.
 */
const FPS = 30, HOLD_FRAME = 80 * FPS, CATCH_FRAME = Math.floor((80 + 4) * FPS);
/** The build's own sounds: the swell under it and the tear and the crackle of its frames, wanted from the hold. */
const BUILD = ["scene:swell", "scene:tear", "scene:crackle"];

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
 * A worker as the scene's renders make one, on its own clock: its module loaded at `readyAt` ms of that clock (its ready word then,
 * whether or not it has been asked; never, for `Infinity`), it renders what it is asked, in order, from the later of that and the ask, as
 * the real one does (`serveRenders`, on the worker's clock: each sample of work `perSample` ms), and hands each word over once its clock
 * reaches it, through `structuredClone` with its transfer list as a browser's
 * message is (so a reply that transfers a buffer twice, or keeps using one it handed over, fails here as there). After `failAfter` words
 * it fails (`how`: an error, a message that cannot be read, or silence: it never answers again); `lose` is a job whose reply is lost.
 */
class FakeRenderWorker {
  onmessage: ((e: { data: RenderReply }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onmessageerror: ((e: unknown) => void) | null = null;
  terminated = false;
  asked = 0;
  /** When, on its clock, the lost reply would have been sent (ms). */
  lostAt = Number.NaN;
  private due: { at: number; data: RenderReply }[] = [];
  private handed = 0;
  /** Its clock, as far as it has been advanced (ms). */
  private now = 0;
  constructor(
    private readonly perSample: number,
    private readonly failAfter = Number.POSITIVE_INFINITY,
    private readonly how: "error" | "messageerror" | "silence" = "error",
    private readonly opts: { readonly readyAt?: number; readonly lose?: number } = {},
  ) {
    // Its ready word, at a time of its own: on its module's load, asked or not.
    const readyAt = this.opts.readyAt ?? 0;
    if (Number.isFinite(readyAt)) this.due.push({ at: readyAt, data: { at: -1, samples: null, work: 0, ready: true } });
  }
  postMessage(request: RenderRequest): void {
    this.asked++;
    const readyAt = this.opts.readyAt ?? 0;
    if (!Number.isFinite(readyAt)) return;
    let t = Math.max(readyAt, this.now);
    serveRenders(
      structuredClone(request),
      (reply, transfer) => {
        if (reply.at === this.opts.lose && reply.busy !== true) {
          this.lostAt = t;
          return;
        }
        this.due.push({ at: t, data: structuredClone(reply, { transfer }) });
      },
      { now: () => t, charge: (samples) => void (t += samples * this.perSample) },
    );
  }
  /** Its clock now at `t` ms. */
  advance(t: number): void {
    this.now = Math.max(this.now, t);
    while (!this.terminated && this.due.length > 0 && (this.due[0] as { at: number }).at <= t) {
      if (this.handed >= this.failAfter) {
        if (this.how === "silence") return;
        this.terminated = true;
        if (this.how === "error") this.onerror?.(new Error("the worker failed"));
        else this.onmessageerror?.(new Error("a reply that cannot be read"));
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
function scenePartsAt(rate: number, worker: (() => FakeRenderWorker) | null, atStart: () => boolean = () => true, now?: () => number) {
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
  const runner = sceneRunner({ sound: scene.api, motif: motif.api, page, worker: worker as (() => RenderWorker) | null, ...(now === undefined ? {} : { now }) });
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
      /** The frame each job was done on, and the most a frame cost the page. */
      const doneAt = new Map<string, number>();
      let frame = 0, dearest = 0;
      // The page's clock for the worker's deadline: the frames' (a motif's variant is some 3.3 s of the worker's work, over the deadline,
      // and is waited for while the worker says it is busy).
      const { ctx, pageCtx, runner } = scenePartsAt(48_000, () => worker, () => t === sliceStart, () => (frame * 1000) / FPS);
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
      // The build's sounds by the hold, where it begins.
      for (const name of BUILD) expect(doneAt.get(name), name).toBeLessThanOrEqual(HOLD_FRAME);
      // The visits' phrases before their visits (1:20 at the latest, 0:20 the first); the snaps before the first visit.
      expect(doneAt.get("motif:a0")).toBeLessThanOrEqual(20 * FPS);
      expect(doneAt.get("scene:snap")).toBeLessThanOrEqual(20 * FPS);
      expect(dearest).toBeLessThanOrEqual(SLICE_MS);
      expect([...ctx.late, ...pageCtx.late]).toEqual([]);
      runner.end();
      expect(worker.terminated).toBe(true);
    } finally {
      warned.mockRestore();
    }
  });

  it("makes the worker once, asks it once the bus is ready, ends it with the scene, and renders on the page what a failed worker did not hand over", () => {
    useSliceClock({ now: () => 0, charge: () => undefined });
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      let made = 0;
      const worker = new FakeRenderWorker(0.001, 5);
      const { scene, motif, page, runner } = scenePartsAt(8_000, () => (made++, worker));
      let ready = false;
      const queue = createRenderQueue({ ready: () => ready && runner.ready(), run: runner.run });
      queue.step();
      expect(made).toBe(1);
      expect(worker.asked).toBe(0);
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

describe("the scene's render queue: the hit at its head", () => {
  afterEach(() => useSliceClock(null));

  it("has the snaps ready by 0:20 of play on the page alone, on a slow machine's clock, before anything else", () => {
    let t = 0;
    useSliceClock({ now: () => t, charge: (samples) => void (t += samples * SLOW_SAMPLE_MS) });
    const { scene, runner } = scenePartsAt(48_000, null);
    const queue = createRenderQueue(runner);
    const order: string[] = [];
    let frame = 0;
    for (; frame < 20 * FPS && !scene.api.coldReady("snap"); frame++) {
      const r = queue.step();
      if (r !== null && order.at(-1) !== renderName(r)) order.push(renderName(r));
    }
    expect(scene.api.coldReady("snap")).toBe(true);
    expect(frame).toBeLessThan(20 * FPS);
    expect(order).toEqual(["scene:snap"]);
    runner.end();
  });
});

describe("the scene's render queue: a worker that stops answering", () => {
  afterEach(() => useSliceClock(null));

  /** The whole queue run, a frame each `frameMs` of the page's clock, the worker on the same clock. */
  function runAll(worker: FakeRenderWorker, frameMs = 1000 / FPS) {
    useSliceClock({ now: () => 0, charge: () => undefined });
    let clock = 0;
    const made = { n: 0 };
    const parts = scenePartsAt(8_000, () => (made.n++, worker), () => true, () => clock);
    const queue = createRenderQueue(parts.runner);
    let frames = 0;
    for (; frames < 200_000 && !queue.done(); frames++) {
      clock = frames * frameMs;
      worker.advance(clock);
      queue.step();
    }
    return { ...parts, made, frames, clock: () => clock };
  }

  it("says the scene's deadline: 2 s", () => {
    expect(RENDER_DEADLINE_MS).toBe(2000);
  });

  it("a reply that cannot be read: the page renders the rest, the worker ended, said once", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const worker = new FakeRenderWorker(0.001, 4, "messageerror");
      const { scene, motif, page, made } = runAll(worker);
      expect(made.n).toBe(1);
      expect(worker.terminated).toBe(true);
      expect(warned).toHaveBeenCalledTimes(1);
      for (const job of COLD_JOBS) expect(scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(motif.api.motifReady(v), v).toBe(true);
      expect(page.prepareCard()).toBe(false);
    } finally {
      warned.mockRestore();
    }
  });

  it("a reply that never comes holds the queue no longer than the deadline: that job and the rest rendered by the page, the worker no longer used", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      // It answers four times, then never again, and never fails.
      const worker = new FakeRenderWorker(0.001, 4, "silence");
      let waitedFrom = -1, longest = 0;
      useSliceClock({ now: () => 0, charge: () => undefined });
      let clock = 0;
      const parts = scenePartsAt(8_000, () => worker, () => true, () => clock);
      const queue = createRenderQueue({
        ready: parts.runner.ready,
        run: (r) => {
          const did = parts.runner.run(r);
          // How long the queue stood on one job with nothing done.
          if (did === "again" && waitedFrom < 0) waitedFrom = clock;
          if (did !== "again") waitedFrom = -1;
          else longest = Math.max(longest, clock - waitedFrom);
          return did;
        },
      });
      for (let frame = 0; frame < 200_000 && !queue.done(); frame++) {
        clock = (frame * 1000) / FPS;
        worker.advance(clock);
        queue.step();
      }
      expect(queue.done()).toBe(true);
      expect(worker.terminated).toBe(true);
      expect(longest).toBeLessThanOrEqual(RENDER_DEADLINE_MS + 1000 / FPS);
      expect(warned).toHaveBeenCalledTimes(1);
      for (const job of COLD_JOBS) expect(parts.scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(parts.motif.api.motifReady(v), v).toBe(true);
      expect(parts.page.prepareCard()).toBe(false);
    } finally {
      warned.mockRestore();
    }
  });

  it("a page that stalls (a frame seconds long, its replies not yet read) does not take a working worker for lost", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      useSliceClock({ now: () => 0, charge: () => undefined });
      // Slow enough that the queue waits on it.
      const worker = new FakeRenderWorker(0.001);
      let clock = 0;
      const parts = scenePartsAt(8_000, () => worker, () => true, () => clock);
      const queue = createRenderQueue(parts.runner);
      for (let frame = 0; frame < 200_000 && !queue.done(); frame++) {
        // Every hundredth frame the page is held three seconds (the worker's replies come only after it, as a held page reads them).
        clock += frame % 100 === 99 ? 3000 : 1000 / FPS;
        queue.step();
        worker.advance(clock);
      }
      expect(queue.done()).toBe(true);
      expect(warned).not.toHaveBeenCalled();
      expect(worker.terminated).toBe(false);
      parts.runner.end();
    } finally {
      warned.mockRestore();
    }
  });

  it.each([
    ["the profile's", PROFILE_SAMPLE_MS],
    ["the dearest job's (SLOW_SAMPLE_MS)", SLOW_SAMPLE_MS],
    ["four times the dearest job's", 4 * SLOW_SAMPLE_MS],
  ])("a long render is waited for while the worker says it is busy: a word at least every 500 ms of the worker's own clock, at %s rate", (_, perSample) => {
    // The dearest motif variant and the gutter at 48 kHz: many times the deadline at any of these rates.
    const words: { t: number; reply: RenderReply }[] = [];
    let t = 0;
    serveRenders(
      { jobs: [{ r: { kind: "motif", variant: "a0" }, rate: 48_000 }, { r: { kind: "scene", job: "gutter" }, rate: 48_000 }] },
      (reply) => void words.push({ t, reply }),
      { now: () => t, charge: (samples) => void (t += samples * perSample) },
    );
    expect(t).toBeGreaterThan(RENDER_DEADLINE_MS);
    expect(BUSY_MS).toBeLessThanOrEqual(500);
    let last = 0;
    for (const w of words) {
      expect(w.t - last).toBeLessThanOrEqual(500);
      last = w.t;
    }
    // Busy words while a render is under way, then the render: two carry samples, one a job.
    expect(words.filter((w) => w.reply.busy !== true).map((w) => w.reply.at)).toEqual([0, 1]);
    expect(words.filter((w) => w.reply.busy === true).every((w) => w.reply.samples === null)).toBe(true);
    expect(words.filter((w) => w.reply.busy === true).length).toBeGreaterThan(3);
  });
});

/** The page's warnings kept, not printed, until `restore`. */
function hushWarnings(): { said: unknown[][]; restore(): void } {
  const warn = console.warn;
  const said: unknown[][] = [];
  console.warn = (...words: unknown[]) => void said.push(words);
  return { said, restore: () => void (console.warn = warn) };
}

describe("the scene's render queue: a worker slow to start or slow to work is kept", () => {
  afterEach(() => useSliceClock(null));

  /**
   * What the page rendered itself (a job first asked of its part with no samples handed), by name; and, given a clock, when (ms) the page
   * first rendered each, in `firstAt`.
   */
  function pageRendered(parts: ReturnType<typeof scenePartsAt>, clock?: () => number, firstAt?: Map<string, number>): Set<string> {
    const own = new Set<string>();
    const mark = (name: string): void => {
      if (clock !== undefined && firstAt !== undefined && !firstAt.has(name)) firstAt.set(name, clock());
      own.add(name);
    };
    const prepare = parts.scene.api.coldPrepare;
    parts.scene.api.coldPrepare = (job, given) => (given === undefined && mark(`scene:${job}`), prepare(job, given));
    const motif = parts.motif.api.prepareMotif;
    parts.motif.api.prepareMotif = (v, given) => (given === undefined && mark(`motif:${v}`), motif(v, given));
    const card = parts.page.prepareCard;
    parts.page.prepareCard = (given) => (given === undefined && mark("card"), card(given));
    return own;
  }

  /** The queue run at 30 fps on the frames' clock, the worker on the same; the frame each job was done on. */
  function walk(worker: FakeRenderWorker, perSample: number, frames: number) {
    let t = 0, sliceStart = 0, frame = 0;
    useSliceClock({ now: () => t, charge: (samples) => void (t += samples * perSample) });
    const parts = scenePartsAt(48_000, () => worker, () => t === sliceStart, () => (frame * 1000) / FPS);
    const ownAt = new Map<string, number>();
    const own = pageRendered(parts, () => (frame * 1000) / FPS, ownAt);
    const doneAt = new Map<string, number>();
    const queue = createRenderQueue({
      ready: parts.runner.ready,
      run: (r) => {
        sliceStart = t;
        const did = parts.runner.run(r);
        if (did !== "again") doneAt.set(renderName(r), frame);
        return did;
      },
    });
    for (; frame <= frames && !queue.done(); frame++) {
      worker.advance((frame * 1000) / FPS);
      queue.step();
    }
    return { parts, own, ownAt, doneAt, queue };
  }

  it("a worker whose first word comes 3 s after it is made is kept, and the finale is ready by the catch", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect(WORKER_LOAD_MS).toBeGreaterThan(3000);
      const worker = new FakeRenderWorker(PROFILE_SAMPLE_MS, Number.POSITIVE_INFINITY, "error", { readyAt: 3000 });
      const { parts, own, doneAt } = walk(worker, PROFILE_SAMPLE_MS, CATCH_FRAME);
      expect(warned).not.toHaveBeenCalled();
      expect(worker.terminated).toBe(false);
      expect([...own]).toEqual([]);
      for (const name of FINALE) expect(doneAt.get(name), name).toBeLessThanOrEqual(CATCH_FRAME);
      for (const name of BUILD) expect(doneAt.get(name), name).toBeLessThanOrEqual(HOLD_FRAME);
      expect(doneAt.get("scene:snap")).toBeLessThanOrEqual(20 * FPS);
      parts.runner.end();
      expect(worker.terminated).toBe(true);
    } finally {
      warned.mockRestore();
    }
  });

  it("a worker working at four times SLOW_SAMPLE_MS is kept to the end, nothing taken from it, its busy words holding each job", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const worker = new FakeRenderWorker(4 * SLOW_SAMPLE_MS);
      const { parts, own, doneAt, queue } = walk(worker, PROFILE_SAMPLE_MS, 40 * 60 * FPS);
      expect(queue.done()).toBe(true);
      expect(warned).not.toHaveBeenCalled();
      expect(worker.terminated).toBe(false);
      expect([...own]).toEqual([]);
      // The snaps before the first visit even so.
      expect(doneAt.get("scene:snap")).toBeLessThanOrEqual(20 * FPS);
      parts.runner.end();
    } finally {
      warned.mockRestore();
    }
  });

  it("a lost reply to the job awaited is noticed by that job's own deadline though the worker talks on: the page renders that job, the worker the rest", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const lost = COLD_RENDERS.findIndex((r) => renderName(r) === "scene:gutter");
      const worker = new FakeRenderWorker(PROFILE_SAMPLE_MS, Number.POSITIVE_INFINITY, "error", { lose: lost });
      let waitedFrom = -1, takenAt = -1, frame = 0, t = 0;
      useSliceClock({ now: () => t, charge: (samples) => void (t += samples * PROFILE_SAMPLE_MS) });
      const parts = scenePartsAt(48_000, () => worker, () => true, () => (frame * 1000) / FPS);
      const own = pageRendered(parts);
      const queue = createRenderQueue({
        ready: parts.runner.ready,
        run: (r) => {
          const did = parts.runner.run(r);
          const clock = (frame * 1000) / FPS;
          // The first ask of it, and the page's first slice of it.
          if (renderName(r) === "scene:gutter") {
            if (waitedFrom < 0) waitedFrom = clock;
            if (takenAt < 0 && own.has("scene:gutter")) takenAt = clock;
          }
          return did;
        },
      });
      for (; frame <= 60 * 60 * FPS && !queue.done(); frame++) {
        worker.advance((frame * 1000) / FPS);
        queue.step();
      }
      expect(queue.done()).toBe(true);
      expect([...own]).toEqual(["scene:gutter"]);
      // Taken over within the deadline (and a frame) of the later of its first ask and its reply's loss: the words after it hid nothing.
      expect(worker.lostAt).toBeGreaterThan(0);
      expect(takenAt).toBeGreaterThan(0);
      expect(takenAt - Math.max(waitedFrom, worker.lostAt)).toBeLessThanOrEqual(RENDER_DEADLINE_MS + 1000 / FPS + 1e-6);
      expect(worker.terminated).toBe(false);
      expect(warned).not.toHaveBeenCalled();
      parts.runner.end();
    } finally {
      warned.mockRestore();
    }
  });

  it("a worker done with all it was asked is not taken for lost while the page renders a job it took over, however long that takes", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      // Two short jobs: the second's reply is lost; the first comes at once, and then the worker has nothing more to say.
      const jobs: ColdRender[] = [{ kind: "scene", job: "tear" }, { kind: "scene", job: "crackle" }];
      const worker = new FakeRenderWorker(0.001, Number.POSITIVE_INFINITY, "error", { lose: 1 });
      let clock = 0;
      const renders = createRenders(() => worker as unknown as RenderWorker, () => clock)!;
      expect(renders.ask({ jobs: jobs.map((r) => ({ r, rate: 8_000 })) })).toBe(true);
      worker.advance(60_000);
      expect(renders.take(jobs[0]!)).not.toBeNull();
      const r = jobs[1]!;
      // Waited on to its deadline, then the page's: and the page takes slices of it, a frame at a time, for twenty seconds.
      let took = 0;
      for (let frame = 0; frame < 20 * FPS + RENDER_DEADLINE_MS / (1000 / FPS) + 2; frame++) {
        clock = (frame * 1000) / FPS;
        if (renders.take(r) === undefined) took++;
      }
      expect(took).toBeGreaterThan(20 * FPS);
      expect(worker.terminated).toBe(false);
      expect(warned).not.toHaveBeenCalled();
      renders.end();
    } finally {
      warned.mockRestore();
    }
  });

  it("a worker that never says a word is kept past its load's allowance and ended with the scene: the page renders it all, and says so once", () => {
    const warned = hushWarnings();
    try {
      expect(WORKER_SILENT_MS).toBe(5000);
      expect(WORKER_LOAD_MS).toBeGreaterThanOrEqual(WORKER_SILENT_MS);
      const worker = new FakeRenderWorker(0.001, Number.POSITIVE_INFINITY, "error", { readyAt: Number.POSITIVE_INFINITY });
      useSliceClock({ now: () => 0, charge: () => undefined });
      let clock = 0, firstOwn = -1;
      const parts = scenePartsAt(8_000, () => worker, () => true, () => clock);
      const own = pageRendered(parts);
      const queue = createRenderQueue(parts.runner);
      for (let frame = 0; frame < 200_000 && !queue.done(); frame++) {
        clock = (frame * 1000) / FPS;
        worker.advance(clock);
        queue.step();
        if (own.size > 0 && firstOwn < 0) firstOwn = clock;
      }
      expect(queue.done()).toBe(true);
      // The page waited out the load's allowance, then took every job.
      expect(firstOwn).toBeGreaterThan(WORKER_LOAD_MS - 1000 / FPS);
      expect(firstOwn).toBeLessThanOrEqual(WORKER_LOAD_MS + 1000 / FPS);
      expect(own.size).toBe(COLD_RENDERS.length);
      expect(worker.terminated).toBe(false);
      expect(warned.said.length).toBe(1);
      expect(warned.said[0]).toEqual(["The opening's render worker has not started within 10 s: the page renders until it does."]);
      for (const job of COLD_JOBS) expect(parts.scene.api.coldReady(job), job).toBe(true);
      parts.runner.end();
      expect(worker.terminated).toBe(true);
    } finally {
      warned.restore();
    }
  });

  it("a worker whose first word comes 15 s after it is asked renders the rest: the page took only the jobs awaited before it spoke", () => {
    const warned = hushWarnings();
    try {
      const SPOKE_MS = 15_000;
      expect(SPOKE_MS).toBeGreaterThan(WORKER_LOAD_MS);
      const worker = new FakeRenderWorker(PROFILE_SAMPLE_MS, Number.POSITIVE_INFINITY, "error", { readyAt: SPOKE_MS });
      const { parts, own, ownAt, doneAt, queue } = walk(worker, PROFILE_SAMPLE_MS, 40 * 60 * FPS);
      expect(queue.done()).toBe(true);
      expect(doneAt.size).toBe(COLD_RENDERS.length);
      // Every job the page took, it took after the load's allowance and before the worker's first word.
      expect(Math.min(...ownAt.values())).toBeGreaterThan(WORKER_LOAD_MS - 1000 / FPS);
      expect(Math.max(...ownAt.values())).toBeLessThan(SPOKE_MS);
      expect(worker.terminated).toBe(false);
      // The page's jobs: the queue's head up to where the worker spoke, at least one; the worker's: every one after them, at least one.
      const pages = COLD_RENDERS.map((r) => own.has(renderName(r)));
      const first = pages.indexOf(false);
      expect(first).toBeGreaterThan(0);
      expect(pages.slice(first)).toEqual(pages.slice(first).map(() => false));
      for (const job of COLD_JOBS) expect(parts.scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(parts.motif.api.motifReady(v), v).toBe(true);
      expect(parts.page.prepareCard()).toBe(false);
      expect(warned.said.length).toBe(1);
      parts.runner.end();
      expect(worker.terminated).toBe(true);
    } finally {
      warned.restore();
    }
  });

  it("makes the worker when the scene's runner is made, before the bus is ready, and asks it once at the first job", () => {
    useSliceClock({ now: () => 0, charge: () => undefined });
    let made = 0;
    const worker = new FakeRenderWorker(0.001);
    const parts = scenePartsAt(8_000, () => (made++, worker));
    let ready = false;
    const queue = createRenderQueue({ ready: () => ready && parts.runner.ready(), run: parts.runner.run });
    // Made with the runner; its ready word comes before it is asked, and is heard.
    expect(made).toBe(1);
    expect(worker.asked).toBe(0);
    worker.advance(0);
    for (let frame = 0; frame < 10; frame++) queue.step();
    expect(worker.asked).toBe(0);
    ready = true;
    for (let frame = 0; frame < 100; frame++) {
      worker.advance(frame * 10);
      queue.step();
    }
    expect(made).toBe(1);
    expect(worker.asked).toBe(1);
    expect(parts.runner.holds()).toBe(true);
    parts.runner.end();
    expect(worker.terminated).toBe(true);
    expect(parts.runner.holds()).toBe(false);
    // Ended before it was ever asked: it is ended all the same, and a second end (a failed start's undo, then the scene's) does nothing.
    const never = new FakeRenderWorker(0.001);
    const cut = scenePartsAt(8_000, () => never);
    expect(never.asked).toBe(0);
    expect(cut.runner.holds()).toBe(true);
    cut.runner.end();
    expect(never.terminated).toBe(true);
    expect(() => cut.runner.end()).not.toThrow();
    expect(never.asked).toBe(0);
    // No worker to make: none held, so none for a failed start to end.
    expect(scenePartsAt(8_000, null).runner.holds()).toBe(false);
  });

  it("hears a ready word sent before it is asked, and counts nothing between its making and the first ask toward a deadline", () => {
    const hushed = hushWarnings();
    try {
      useSliceClock({ now: () => 0, charge: () => undefined });
      /** The bus unlocked 20 s after the worker is made; the clock (ms) when the page first rendered a job of its own. */
      const UNLOCK_MS = 20_000;
      const firstOwnAfter = (worker: FakeRenderWorker): number => {
        let clock = 0;
        const parts = scenePartsAt(8_000, () => worker, () => true, () => clock);
        const ownAt = new Map<string, number>();
        pageRendered(parts, () => clock, ownAt);
        const queue = createRenderQueue({ ready: () => clock >= UNLOCK_MS && parts.runner.ready(), run: parts.runner.run });
        for (let frame = 0; frame < 200_000 && ownAt.size === 0; frame++) {
          clock = (frame * 1000) / FPS;
          worker.advance(clock);
          queue.step();
        }
        expect(worker.asked).toBe(1);
        parts.runner.end();
        return Math.min(...ownAt.values()) - UNLOCK_MS;
      };
      // Its ready word at once, before the ask, then nothing: the job awaited is the page's at its deadline, not at the load's allowance.
      const spoke = firstOwnAfter(new FakeRenderWorker(0.001, 1, "silence"));
      expect(spoke).toBeGreaterThan(RENDER_DEADLINE_MS - 1000 / FPS);
      expect(spoke).toBeLessThanOrEqual(RENDER_DEADLINE_MS + 2000 / FPS);
      // Never a word: the 20 s before the ask count for nothing, and the page waits out the whole load's allowance after it.
      const silent = firstOwnAfter(new FakeRenderWorker(0.001, Number.POSITIVE_INFINITY, "error", { readyAt: Number.POSITIVE_INFINITY }));
      expect(silent).toBeGreaterThan(WORKER_LOAD_MS - 1000 / FPS);
      expect(silent).toBeLessThanOrEqual(WORKER_LOAD_MS + 2000 / FPS);
    } finally {
      hushed.restore();
    }
  });
});
