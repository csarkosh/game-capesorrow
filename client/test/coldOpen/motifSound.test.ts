import type { SoundHost } from "@csarkosh/engine/game/ambientAudio";
import { describe, expect, it } from "vitest";
import { motifScore } from "../../src/game/coldOpen/motif.js";
import { motifSound } from "../../src/game/coldOpen/motifSound.js";
import { motifLength } from "../../src/game/coldOpen/motifVoice.js";
import { gameSound } from "../../src/game/sound.js";
import { FakeContext, FakeNode, reaches } from "../car/fakeAudio.js";

/** The fake context with buffers: each keeps its channels, as an AudioBuffer does. */
class BufferContext extends FakeContext {
  sampleRate = 8_000;
  buffers: { channels: Float32Array[]; length: number; sampleRate: number }[] = [];
  createBuffer = (channels: number, length: number, sampleRate: number) => {
    const b = {
      channels: Array.from({ length: channels }, () => new Float32Array(length)),
      length,
      sampleRate,
      copyToChannel(data: Float32Array, c: number) {
        (this.channels[c] as Float32Array).set(data);
      },
    };
    this.buffers.push(b);
    return b;
  };
}

function hostOn(ctx: BufferContext): { host: SoundHost; scene: FakeNode; world: FakeNode } {
  const scene = ctx.createGain(), world = ctx.createGain(), master = ctx.createGain();
  const host = { ctx, noise: null, world, scene, master, ear: null, random: () => 0.5, muffle() {} } as unknown as SoundHost;
  return { host, scene, world };
}

describe("the motif played in the game", () => {
  it("does nothing before the browser unlocks audio", () => {
    const m = motifSound();
    m.api.prepareMotif("a0");
    m.api.motif("a0");
    m.api.cutMotif();
    m.side.disposed();
  });

  it("plays a variant as a buffer of its samples through the scene's bus, beside the world's muffle and hush", () => {
    const ctx = new BufferContext();
    const { host, scene, world } = hostOn(ctx);
    const m = motifSound();
    m.side.unlocked(host);
    m.api.motif("a1", 0.5);
    expect(ctx.buffers.length).toBe(1);
    const buf = ctx.buffers[0]!;
    expect(buf.sampleRate).toBe(8_000);
    expect(buf.length).toBe(motifLength(motifScore("a1"), 8_000));
    expect(buf.channels.length).toBe(2);
    expect(buf.channels[0]!.some((x) => x !== 0)).toBe(true);
    const source = ctx.of("source")[0]!;
    expect(source.buffer).toBe(buf);
    expect(source.started).toBe(1);
    expect(reaches(source, scene)).toBe(true);
    expect(reaches(source, world)).toBe(false);
    const gain = ctx.of("gain").find((g) => source.outputs.has(g))!;
    expect(gain.gain.target()).toBe(0.5);
  });

  it("renders each variant once, ahead when asked, and cuts what plays", () => {
    const ctx = new BufferContext();
    const { host } = hostOn(ctx);
    const m = motifSound();
    m.side.unlocked(host);
    // Ahead, a slice a call, as the scene's render queue asks.
    while (m.api.prepareMotif("catch") === "again");
    expect(ctx.buffers.length).toBe(1);
    m.api.motif("catch");
    m.api.motif("catch", 2);
    expect(ctx.buffers.length).toBe(1);
    const sources = ctx.of("source");
    expect(sources.length).toBe(2);
    // A level is never above the samples' own.
    const second = ctx.of("gain").find((g) => sources[1]!.outputs.has(g))!;
    expect(second.gain.target()).toBe(1);
    ctx.now = 3;
    m.api.cutMotif(0.05);
    for (const s of sources) expect(s.stopped).toBe(1);
    m.side.disposed();
    m.side.unlocked(host);
    m.api.motif("catch");
    expect(ctx.buffers.length).toBe(2);
  });

  it("cuts what plays at a time to come where asked: whole until then, down within the span from it; a sooner cut and the bus's going still reach it", () => {
    const ctx = new BufferContext();
    const { host } = hostOn(ctx);
    const m = motifSound();
    m.side.unlocked(host);
    ctx.now = 2;
    m.api.motif("catch");
    const source = ctx.of("source")[0]!;
    const stops: number[] = [];
    source.stop = (at?: number) => void stops.push(at ?? ctx.now);
    const gain = ctx.of("gain").find((g) => source.outputs.has(g))!;
    m.api.cutMotif(0.012, 0.32);
    expect(gain.gain.target(2.3199)).toBe(1);
    const cut = gain.gain.calls.at(-1)!;
    expect([cut.value, cut.at, cut.kind, cut.constant]).toEqual([0, 2.32, "target", 0.012 / 4]);
    expect(stops).toEqual([2.32 + 0.012]);
    // Asked again later for the same time or after it: nothing more.
    m.api.cutMotif(0.012, 0.32);
    expect(stops.length).toBe(1);
    // A cut now, before it: it is taken down now, and stopped sooner.
    ctx.now = 2.1;
    m.api.cutMotif();
    expect(gain.gain.calls.filter((c) => c.at > 2.1 + 1e-9)).toEqual([]);
    expect(gain.gain.target(2.1)).toBe(0);
    expect(stops.at(-1)).toBeCloseTo(2.1 + 0.03, 12);
    // A cut to come, then the bus's going: stopped at once.
    ctx.now = 3;
    m.api.motif("catch");
    const again = ctx.of("source")[1]!;
    m.api.cutMotif(0.012, 0.32);
    m.side.disposed();
    expect(again.stopped).toBeGreaterThanOrEqual(2);
  });

  it("says whether a variant is rendered, without rendering it", () => {
    const m = motifSound();
    expect(m.api.motifReady("a0")).toBe(false);
    const ctx = new BufferContext();
    const { host } = hostOn(ctx);
    m.side.unlocked(host);
    expect(m.api.motifReady("a0")).toBe(false);
    expect(ctx.buffers.length).toBe(0);
    while (m.api.prepareMotif("a0") === "again");
    expect(m.api.motifReady("a0")).toBe(true);
    expect(m.api.motifReady("a1")).toBe(false);
  });

  it("is part of the game's sound", () => {
    const whole = gameSound();
    expect(typeof whole.api.motif).toBe("function");
    expect(typeof whole.api.prepareMotif).toBe("function");
    expect(typeof whole.api.cutMotif).toBe("function");
    whole.side.disposed();
  });
});
