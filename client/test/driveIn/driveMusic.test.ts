/** The guitar under the drive, as it is made ready and as it plays on the session's bus. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Stereo } from "../../src/game/coldOpen/sound/dsp.js";
import { createDriveBed, driveMusicSound, MUSIC_AFTER_S, MUSIC_HOLD_S, MUSIC_IN_S, MUSIC_LEVEL, MUSIC_OUT_S, MUSIC_STOP_S, type DriveMusic } from "../../src/game/driveIn/driveMusic.js";
import { gameSound } from "../../src/game/sound.js";
import { reaches } from "../car/fakeAudio.js";
import { SceneContext, sceneHost, type SceneNode } from "../coldOpen/sceneAudio.js";

const LOOP_S = 20;
const buffer = { duration: LOOP_S } as AudioBuffer;

describe("the loop made ready", () => {
  const tiny: Stereo = { left: new Float32Array(4).fill(0.25), right: new Float32Array(4).fill(0.5), sampleRate: 48_000 };
  /** The buffer the browser would have made, and what was done to it. */
  let made: object | null = null;
  afterEach(() => void vi.unstubAllGlobals());
  function bed(slices = 3, fails: "render" | "buffer" | null = null) {
    const log: string[] = [];
    let at = 0;
    vi.stubGlobal("AudioBuffer", function (o: { numberOfChannels: number; length: number; sampleRate: number }) {
      if (fails === "buffer") throw new Error("no buffers");
      log.push(`buffer ${o.numberOfChannels} ${o.length} ${o.sampleRate}`);
      return (made = { copyToChannel: (data: Float32Array, ear: number) => void log.push(`ear ${ear} ${data[0]}`) });
    });
    const loop = createDriveBed(() => (log.push("begun"), (at = 0), { step: () => { if (fails === "render") throw new Error("no samples"); return (log.push("slice"), ++at >= slices); }, result: () => tiny }));
    return { made: loop, log };
  }

  it("is one slice a step, then its buffer and each ear of it a step of their own, and then no more work", () => {
    const { made: loop, log } = bed();
    const steps: string[][] = [];
    const worked: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      const before = log.length;
      worked.push(loop.step());
      steps.push(log.slice(before));
    }
    expect(worked).toEqual([true, true, true, true, true, true, false]);
    expect(steps).toEqual([["begun", "slice"], ["slice"], ["slice"], ["buffer 2 4 48000"], ["ear 0 0.25"], ["ear 1 0.5"], []]);
    const taken = loop.take();
    expect(taken).not.toBeNull();
    expect(taken).toBe(made);
  });

  it("is nothing while an ear of it is still to come", () => {
    for (const steps of [4, 5]) {
      const { made: loop } = bed();
      for (let i = 0; i < steps; i++) loop.step();
      expect(loop.take()).toBeNull();
    }
  });

  it("is nothing until it is whole, and what was begun is then forgotten: never late", () => {
    const { made, log } = bed();
    made.step();
    made.step();
    expect(made.take()).toBeNull();
    made.step();
    expect(log.filter((l) => l === "begun")).toHaveLength(2);
  });

  it("is taken once, and kept by nothing after; a drop forgets it, whole or begun", () => {
    const { made: loop } = bed();
    while (loop.step());
    const taken = loop.take();
    expect(taken).not.toBeNull();
    expect(taken).toBe(made);
    expect(loop.take()).toBeNull();
    while (loop.step());
    loop.drop();
    expect(loop.take()).toBeNull();
  });

  it("is none, with a word and no second try, where it cannot be made", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const fails of ["render", "buffer"] as const) {
      const { made } = bed(1, fails);
      for (let i = 0; i < 5; i++) made.step();
      expect(made.step()).toBe(false);
      expect(made.take()).toBeNull();
    }
    expect(warned).toHaveBeenCalledTimes(2);
    warned.mockRestore();
  });
});

describe("the guitar on the session's bus", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function playing(at = 100) {
    const s = sceneHost();
    const sound = driveMusicSound();
    sound.side.unlocked(s.host);
    s.ctx.now = at;
    const music = sound.api.driveMusic(buffer) as DriveMusic;
    const sources = (): SceneNode[] => s.ctx.nodesOf("source");
    const gainOf = (n: SceneNode): SceneNode => [...n.outputs][0] as SceneNode;
    /** The level the newest source is at, its ramps drawn as the browser draws them. */
    const last = gainOf(sources().at(-1)!);
    const levelOf = (g: SceneNode, t: number): number => {
      const calls = g.gain.calls.filter((c) => c.kind !== "target");
      const before = calls.filter((c) => c.at <= t).at(-1), after = calls.find((c) => c.at > t);
      if (before === undefined) return g.gain.value;
      if (after === undefined || after.kind === "set") return before.value;
      return before.value + ((after.value - before.value) * (t - before.at)) / (after.at - before.at);
    };
    /** The sources that have stopped by now, told so, as the browser tells them. */
    const tell = (): void => { for (const n of sources()) if (n.stoppedAt !== null && n.stoppedAt <= s.ctx.now) n.onended?.(); };
    /** No source still sounding, and none of the music's nodes joined to another. */
    const nothing = (): void => {
      for (const n of sources()) expect([n.stopped > 0, n.disconnected > 0]).toEqual([true, true]);
      expect(s.ctx.connects).toBe(s.ctx.disconnects);
      expect(vi.getTimerCount()).toBe(0);
    };
    return { ...s, sound, music, sources, gainOf, last, levelOf, tell, nothing };
  }

  it("has its own numbers", () => {
    expect([MUSIC_LEVEL, MUSIC_IN_S, MUSIC_AFTER_S, MUSIC_OUT_S, MUSIC_STOP_S]).toEqual([1.34, 1.5, 8, 4, 0.3]);
    expect(MUSIC_HOLD_S).toBeLessThanOrEqual(0.1);
    expect(MUSIC_HOLD_S).toBeGreaterThan(0.01);
  });

  it("is silent and makes nothing on a locked bus", () => {
    const sound = driveMusicSound();
    expect(sound.api.driveMusic(buffer)).toBeNull();
  });

  it("goes round without end, joined to the master alone: under the page's volume and mute, and under no fade of the world's", () => {
    const p = playing();
    const [src] = p.sources();
    expect([src!.buffer, src!.loop, src!.startedAt, src!.startOffset]).toEqual([buffer, true, 100, 0]);
    expect([reaches(src!, p.master), reaches(src!, p.scene), reaches(src!, p.world)]).toEqual([true, false, false]);
    expect(p.music.live()).toBe(true);
  });

  it("comes in over a second and a half from the cut, and is one level from there on", () => {
    const p = playing();
    expect([100, 100.75, 101.5, 110, 130, 160].map((t) => Math.round(1000 * p.levelOf(p.last, t)) / 1000)).toEqual([0, 0.5 * MUSIC_LEVEL, MUSIC_LEVEL, MUSIC_LEVEL, MUSIC_LEVEL, MUSIC_LEVEL]);
    expect(p.levelOf(p.last, 130)).toBe(MUSIC_LEVEL);
    expect(p.last.gain.calls.every((c) => c.kind !== "target")).toBe(true);
  });

  it("after the hand-over goes on for 8 s and is gone over 4, on the audio's own clock", () => {
    const p = playing();
    p.ctx.now = 137;
    p.music.end(MUSIC_AFTER_S, MUSIC_OUT_S);
    expect([137, 141, 145, 147, 149].map((t) => p.levelOf(p.last, t))).toEqual([1, 1, 1, 0.5, 0].map((share) => share * MUSIC_LEVEL));
    expect(p.sources()[0]!.stoppedAt).toBe(149);
    expect(p.music.live()).toBe(true);
    p.ctx.now = 149;
    p.tell();
    expect(p.music.live()).toBe(false);
    p.nothing();
  });

  it("by any other way out is gone over 0.3 s from where it is: in full, coming in, or going already", () => {
    for (const [at, share] of [[120, 1], [100.75, 0.5], [147, 0.5]] as const) {
      const from = share * MUSIC_LEVEL;
      const p = playing();
      if (at > 137) {
        p.ctx.now = 137;
        p.music.end(MUSIC_AFTER_S, MUSIC_OUT_S);
      }
      p.ctx.now = at;
      p.music.end(0, MUSIC_STOP_S);
      expect(p.levelOf(p.last, at)).toBeCloseTo(from, 9);
      expect(p.levelOf(p.last, at + 0.15)).toBeCloseTo(from / 2, 9);
      expect(p.levelOf(p.last, at + 0.3)).toBe(0);
      expect(p.sources()[0]!.stoppedAt).toBeCloseTo(at + 0.3, 9);
      // Told again, and held and let go: nothing more.
      p.music.end(MUSIC_AFTER_S, MUSIC_OUT_S);
      p.music.hold(true);
      p.music.hold(false);
      expect(p.sources()).toHaveLength(1);
      expect(p.sources()[0]!.stoppedAt).toBeCloseTo(at + 0.3, 9);
      p.ctx.now = at + 0.4;
      p.tell();
      p.nothing();
      expect(p.music.live()).toBe(false);
    }
  });

  it("is held where it is and goes on from there, round the loop's end, its coming in with it", () => {
    const p = playing();
    p.ctx.now = 100.9;
    p.music.hold(true);
    p.music.hold(true);
    expect(p.sources()[0]!.stoppedAt).toBeCloseTo(100.9 + MUSIC_HOLD_S, 9);
    expect(p.levelOf(p.last, 100.9 + MUSIC_HOLD_S)).toBe(0);
    p.ctx.now = 200;
    p.tell();
    expect([p.ctx.connects - p.ctx.disconnects, p.music.live()]).toEqual([0, true]);
    p.music.hold(false);
    p.music.hold(false);
    expect(p.sources()).toHaveLength(2);
    const second = p.sources()[1]!, g = p.gainOf(second);
    expect([second.startedAt, second.loop]).toEqual([200, true]);
    expect(second.startOffset).toBeCloseTo(0.9, 9);
    expect(p.levelOf(g, 200)).toBe(0);
    expect(p.levelOf(g, 200.3)).toBeCloseTo(0.8 * MUSIC_LEVEL, 9);
    expect(p.levelOf(g, 200.6)).toBeCloseTo(MUSIC_LEVEL, 9);
    expect(p.levelOf(g, 230)).toBe(MUSIC_LEVEL);
    // Held again after a whole round and a quarter second more.
    p.ctx.now = 200 + LOOP_S + 0.25;
    p.music.hold(true);
    p.ctx.now = 300;
    p.tell();
    p.music.hold(false);
    expect(p.sources()[2]!.startOffset).toBeCloseTo(1.15, 9);
    expect(p.levelOf(p.gainOf(p.sources()[2]!), 300 + MUSIC_HOLD_S)).toBeCloseTo(MUSIC_LEVEL, 9);
  });

  it("held in the call that starts it, before any of it is heard, comes in from its own start when it is let go", () => {
    const p = playing();
    p.music.hold(true);
    for (const t of [100, 100.02, 101, 110]) expect(p.levelOf(p.last, t)).toBe(0);
    expect(p.sources()[0]!.stoppedAt).toBeCloseTo(100 + MUSIC_HOLD_S, 9);
    p.ctx.now = 160;
    p.tell();
    p.music.hold(false);
    const second = p.sources()[1]!, g = p.gainOf(second);
    expect([second.startedAt, second.startOffset]).toEqual([160, 0]);
    expect([160, 160.75, 161.5].map((t) => Math.round(1e9 * p.levelOf(g, t)) / 1e9)).toEqual([0, 0.5 * MUSIC_LEVEL, MUSIC_LEVEL]);
  });

  it("ended while it is held is gone at once, and comes back by nothing", () => {
    const p = playing();
    p.ctx.now = 110;
    p.music.hold(true);
    p.ctx.now = 111;
    p.tell();
    p.music.end(0, MUSIC_STOP_S);
    p.music.hold(false);
    expect([p.sources().length, p.music.live()]).toEqual([1, false]);
    p.nothing();
  });

  it("ended on a context that does not run is let go there and then, where nothing would tell of its end", () => {
    const p = playing();
    p.ctx.state = "suspended";
    p.music.end(0, MUSIC_STOP_S);
    expect(p.music.live()).toBe(false);
    p.nothing();
  });

  it("goes with the bus, at any time of it", () => {
    for (const before of [() => undefined, (m: DriveMusic) => m.hold(true), (m: DriveMusic) => m.end(MUSIC_AFTER_S, MUSIC_OUT_S), (m: DriveMusic) => m.end(0, MUSIC_STOP_S)]) {
      const p = playing();
      p.ctx.now = 110;
      before(p.music);
      p.sound.side.disposed();
      expect(p.music.live()).toBe(false);
      p.nothing();
      p.music.hold(false);
      p.music.end(0, MUSIC_STOP_S);
      expect(p.sources()).toHaveLength(1);
      expect(p.sound.api.driveMusic(buffer)).toBeNull();
    }
  });

  it("is worn by the game's bus, and adds no node to it until it plays", () => {
    const s = sceneHost(new SceneContext());
    const bare = driveMusicSound();
    const n = s.ctx.nodes.length;
    bare.side.unlocked(s.host);
    expect(s.ctx.nodes).toHaveLength(n);
    expect(typeof (gameSound().api as { driveMusic?: unknown }).driveMusic).toBe("function");
  });
});
