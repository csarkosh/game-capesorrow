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
    m.api.prepareMotif("catch");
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

  it("says whether a variant is rendered, without rendering it", () => {
    const m = motifSound();
    expect(m.api.motifReady("a0")).toBe(false);
    const ctx = new BufferContext();
    const { host } = hostOn(ctx);
    m.side.unlocked(host);
    expect(m.api.motifReady("a0")).toBe(false);
    expect(ctx.buffers.length).toBe(0);
    m.api.prepareMotif("a0");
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
