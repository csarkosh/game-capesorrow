import { afterEach, describe, expect, it, vi } from "vitest";
import { MOTIF_PLAYED } from "../../src/game/coldOpen/coldCues.js";
import { createColdPageAudio } from "../../src/game/coldOpen/coldPageAudio.js";
import { COLD_RENDERS, createRenderQueue, renderName, type ColdRender } from "../../src/game/coldOpen/coldQueue.js";
import { COLD_JOBS, coldSound } from "../../src/game/coldOpen/coldSound.js";
import { motifSound } from "../../src/game/coldOpen/motifSound.js";
import { SLICE_MS, useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { SceneContext, sceneHost } from "./sceneAudio.js";

/** The one queue every buffer of the scene is rendered from while the scene loads, one a frame, what is needed first first. */

const names = COLD_RENDERS.map(renderName);
const at = (name: string): number => names.indexOf(name);

describe("the scene's render queue", () => {
  it("holds every sound of the scene once, every motif variant the scene plays once, and the title card's music last", () => {
    expect(names.filter((n) => n.startsWith("scene:")).sort()).toEqual(COLD_JOBS.map((j) => `scene:${j}`).sort());
    expect(names.filter((n) => n.startsWith("motif:"))).toEqual(MOTIF_PLAYED.map((v) => `motif:${v}`));
    expect(new Set(names).size).toBe(names.length);
    expect(names.at(-1)).toBe("card");
    expect(names).not.toContain("fall");
  });

  it("puts what the walk needs first first: the echo, the steps, the settled breath, the gutter, then the omen's creak and the omen", () => {
    expect(names.slice(0, 6)).toEqual(["scene:echo", "scene:stepsWalk", "scene:stepsSprint", "scene:breathSettled", "scene:gutter", "scene:creak0"]);
    expect(names[6]).toBe("motif:omen");
    // Each beat's own sounds before the next beat's, and each appearance's creak before its phrase.
    expect(at("motif:omen")).toBeLessThan(at("scene:breathFrightened"));
    expect(at("scene:breathFrightened")).toBeLessThan(at("motif:a0"));
    expect(at("scene:creak1")).toBeLessThan(at("motif:a0"));
    expect(at("motif:a0")).toBeLessThan(at("scene:creak2"));
    expect(at("scene:creak2")).toBeLessThan(at("motif:a1"));
    expect(at("scene:creak3")).toBeLessThan(at("motif:a2"));
    expect(at("scene:creak4")).toBeLessThan(at("motif:a3"));
    expect(at("scene:creak5")).toBeLessThan(at("motif:a4"));
    expect(at("scene:hit")).toBeLessThan(at("motif:catch"));
    expect(at("motif:catch")).toBeLessThan(at("card"));
    // The blast held after the finish's own layers.
    expect(at("scene:shriek")).toBeLessThan(at("scene:blast"));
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
    expect(frames).toEqual([...MOTIF_PLAYED.map((v) => `motif:${v}`), "card", null, null, null, null]);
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
 * four times the motif's a sample on a laptop, so every sample is charged at four times that.
 */
const SLOW_SAMPLE_MS = 0.0005;

describe("the scene's render queue: a slice a frame", () => {
  afterEach(() => useSliceClock(null));

  it("every job yields within SLICE_MS: the scene's sounds, the motif's variants and the card's music, each a slice a frame", () => {
    let t = 0;
    useSliceClock({ now: () => t, charge: (samples) => void (t += samples * SLOW_SAMPLE_MS) });
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const bus = sceneHost(Object.assign(new SceneContext(), { sampleRate: 48_000 }));
      const scene = coldSound();
      scene.side.unlocked(bus.host);
      scene.api.coldStart();
      const motif = motifSound();
      motif.side.unlocked(bus.host);
      const pageCtx = Object.assign(new SceneContext(), { sampleRate: 48_000 });
      const page = createColdPageAudio({ muted: () => false, every: () => () => undefined, createCtx: () => pageCtx as unknown as AudioContext });
      page.open();
      /** What each call to a job cost on the slow clock. */
      const calls = new Map<string, number[]>();
      const queue = createRenderQueue({
        ready: () => scene.api.coldUnlocked(),
        run: (r) => {
          const before = t;
          const did = r.kind === "scene" ? scene.api.coldPrepare(r.job) : r.kind === "motif" ? motif.api.prepareMotif(r.variant) : page.prepareCard();
          const name = renderName(r);
          calls.set(name, [...(calls.get(name) ?? []), t - before]);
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
      for (const job of COLD_JOBS) expect(scene.api.coldReady(job), job).toBe(true);
      for (const v of MOTIF_PLAYED) expect(motif.api.motifReady(v), v).toBe(true);
      expect(page.prepareCard()).toBe(false);
      expect(pageCtx.buffers.length).toBe(1);
    } finally {
      warned.mockRestore();
    }
  });
});
