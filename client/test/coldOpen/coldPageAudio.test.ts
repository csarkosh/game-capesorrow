import { DEFAULT_VOLUME } from "@csarkosh/engine/game/ambientAudio";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createColdPageAudio } from "../../src/game/coldOpen/coldPageAudio.js";
import { reaches } from "../car/fakeAudio.js";
import { SceneContext, sceneHost, type SceneNode } from "./sceneAudio.js";

/**
 * The scene's audio that outlives its session: the motif's fall under the title card, on the page's own context (the session's bus goes
 * with the session), and the measuring hook's stream of everything heard.
 */

const tiny = (rate: number) => ({ left: new Float32Array(rate * 2).fill(0.1), right: new Float32Array(rate * 2).fill(0.1), sampleRate: rate });

function page(muted = false) {
  const made: SceneContext[] = [];
  let mute = muted;
  const audio = createColdPageAudio({
    muted: () => mute,
    every: () => () => undefined,
    createCtx: () => {
      const c = new SceneContext();
      made.push(c);
      return c as unknown as AudioContext;
    },
    render: tiny,
  });
  return { audio, made, ctx: () => made.at(-1)!, setMute: (on: boolean) => ((mute = on), audio.setMuted(on)) };
}

const fallSource = (ctx: SceneContext): SceneNode | undefined => ctx.nodesOf("source")[0];

describe("the title card's fall", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is made on the page's own context, once, at the scene's unlock; nothing before", () => {
    const { audio, made } = page();
    expect(audio.prepareFall()).toBe(false);
    audio.playFall(1, 1, 0.5);
    expect(made).toEqual([]);
    audio.open();
    audio.open();
    expect(made.length).toBe(1);
    expect(audio.prepareFall()).toBe(true);
    expect(audio.prepareFall()).toBe(false);
    expect(made[0]!.buffers.length).toBe(1);
    expect(made[0]!.buffers[0]!.sampleRate).toBe(8_000);
  });

  it("plays once, about a second after black, at its level, under the page's volume and mute, whatever becomes of the session", () => {
    const { audio, ctx, setMute } = page();
    audio.open();
    audio.prepareFall();
    const c = ctx();
    c.now = 10;
    audio.playFall(1, 0.8, 0.5);
    audio.playFall(1, 0.8, 0.5);
    const sources = c.nodesOf("source");
    expect(sources.length).toBe(1);
    expect(sources[0]!.startedAt).toBe(11);
    expect(reaches(sources[0]!, c.destination)).toBe(true);
    const level = [...sources[0]!.outputs][0]!;
    expect(level.gain.target()).toBeCloseTo(0.8, 9);
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
    setMute(true);
    expect(out.gain.target()).toBe(0);
    setMute(false);
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
  });

  it("follows the page's mute while the fall is owed, reading it where the page keeps it", () => {
    let muted = false;
    const ticks: (() => void)[] = [];
    let stopped = 0;
    const made: SceneContext[] = [];
    const audio = createColdPageAudio({
      muted: () => muted,
      every: (ms, fn) => {
        expect(ms).toBeLessThanOrEqual(100);
        ticks.push(fn);
        return () => void stopped++;
      },
      createCtx: () => {
        const c = new SceneContext();
        made.push(c);
        return c as unknown as AudioContext;
      },
      render: tiny,
    });
    audio.open();
    audio.prepareFall();
    expect(ticks).toEqual([]);
    audio.playFall(1, 1, 0.5);
    expect(ticks.length).toBe(1);
    const c = made[0]!;
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    muted = true;
    ticks[0]!();
    expect(out.gain.target()).toBe(0);
    muted = false;
    ticks[0]!();
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
    // Watched no longer once the fall has ended.
    c.nodesOf("source")[0]!.onended?.();
    expect(stopped).toBe(1);
  });

  it("starts muted where the page is muted", () => {
    const { audio, ctx } = page(true);
    audio.open();
    const out = ctx().nodesOf("gain").find((g) => g.outputs.has(ctx().destination))!;
    expect(out.gain.target()).toBe(0);
  });

  it("fades over half a second as the card goes, and never plays under the detective's play", () => {
    const { audio, ctx } = page();
    audio.open();
    audio.prepareFall();
    const c = ctx();
    c.now = 5;
    audio.playFall(1, 1, 0.5);
    c.now = 7;
    audio.fadeFall();
    const src = fallSource(c)!;
    const level = [...src.outputs][0]!;
    expect(level.gain.target(7)).toBe(1);
    expect(level.gain.target(7.5)).toBe(0);
    expect(src.stoppedAt).toBeCloseTo(7.5, 9);
    // A card that goes before the fall begins: it never begins.
    const early = page();
    early.audio.open();
    early.audio.prepareFall();
    early.ctx().now = 5;
    early.audio.playFall(1, 1, 0.5);
    early.ctx().now = 5.2;
    early.audio.fadeFall();
    expect(fallSource(early.ctx())!.stoppedAt).toBeLessThanOrEqual(6);
  });

  it("is skipped where it was not rendered in time", () => {
    const { audio, ctx } = page();
    audio.open();
    audio.playFall(1, 1, 0.5);
    expect(ctx().nodesOf("source")).toEqual([]);
    expect(ctx().buffers).toEqual([]);
  });

  it("lets its context go once nothing of it is owed: at once without a fall, after the fall otherwise", () => {
    const { audio, ctx, made } = page();
    audio.open();
    audio.release();
    expect(ctx().closed).toBe(1);
    audio.open();
    expect(made.length).toBe(2);
    audio.prepareFall();
    audio.playFall(1, 1, 0.5);
    audio.release();
    expect(ctx().closed).toBe(0);
    fallSource(ctx())!.onended?.();
    expect(ctx().closed).toBe(1);
  });

  it("plays a second scene's fall on a context kept for the page, and an old fall's end does not close what a new scene holds", () => {
    const { audio, ctx, made } = page();
    const session = sceneHost();
    audio.open();
    audio.prepareFall();
    audio.stream(session.master as unknown as AudioNode);
    audio.playFall(1, 1, 0.5);
    fallSource(ctx())!.onended?.();
    audio.release();
    // The scene played again (coldopen): the same context, the fall again.
    audio.open();
    expect(made.length).toBe(1);
    expect(audio.prepareFall()).toBe(false);
    audio.playFall(1, 1, 0.5);
    expect(ctx().nodesOf("source").length).toBe(2);
    // Without a stream: the first scene's fall still sounding as the second opens the same context.
    const other = page();
    other.audio.open();
    other.audio.prepareFall();
    other.audio.playFall(1, 1, 0.5);
    other.audio.release();
    other.audio.open();
    fallSource(other.ctx())!.onended?.();
    expect(other.ctx().closed).toBe(0);
    other.audio.release();
    expect(other.ctx().closed).toBe(1);
  });

  it("is suspended while it waits with nothing owed, and runs again for the fall", () => {
    const { audio, ctx } = page();
    audio.open();
    expect(ctx().state).toBe("running");
    audio.prepareFall();
    expect(ctx().state).toBe("suspended");
    audio.playFall(1, 1, 0.5);
    expect(ctx().state).toBe("running");
    expect(ctx().resumed).toBe(1);
    // With a stream taken it is never suspended: the recording runs through the wait.
    const taken = page();
    taken.audio.open();
    taken.audio.stream(sceneHost().master as unknown as AudioNode);
    taken.audio.prepareFall();
    expect(taken.ctx().state).toBe("running");
  });

  it("asks on the next gesture where the browser will not let the waiting context run again for the fall", async () => {
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("addEventListener", (type: string, fn: () => void) => void listeners.set(type, fn));
    vi.stubGlobal("removeEventListener", (type: string) => void listeners.delete(type));
    const { audio, ctx } = page();
    audio.open();
    audio.prepareFall();
    const c = ctx();
    expect(c.state).toBe("suspended");
    // A resume outside a gesture that does not take.
    c.resume = () => Promise.reject(new Error("not allowed"));
    audio.playFall(1, 1, 0.5);
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect([...listeners.keys()].sort()).toEqual(["keydown", "pointerdown", "touchend"]);
    c.resume = () => ((c.state = "running"), Promise.resolve());
    listeners.get("pointerdown")!();
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(c.state).toBe("running");
    expect(listeners.size).toBe(0);
  });

  it("asks for the context to be let run on the next key or click where the browser holds it suspended", async () => {
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("addEventListener", (type: string, fn: () => void) => void listeners.set(type, fn));
    vi.stubGlobal("removeEventListener", (type: string) => void listeners.delete(type));
    const made: SceneContext[] = [];
    const audio = createColdPageAudio({
      muted: () => false,
      createCtx: () => {
        const c = new SceneContext();
        c.state = "suspended";
        made.push(c);
        return c as unknown as AudioContext;
      },
      render: tiny,
    });
    audio.open();
    expect([...listeners.keys()].sort()).toEqual(["keydown", "pointerdown", "touchend"]);
    listeners.get("keydown")!();
    expect(made[0]!.resumed).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(listeners.size).toBe(0);
  });
});

describe("the measuring hook's stream", () => {
  it("is null before the unlock, made once, the same stream after, and carries the session's master and the fall without changing what is heard", () => {
    const { audio, ctx } = page();
    const session = sceneHost();
    expect(audio.stream(session.master as unknown as AudioNode)).toBeNull();
    audio.open();
    expect(audio.stream(null)).toBeNull();
    const first = audio.stream(session.master as unknown as AudioNode);
    expect(first).not.toBeNull();
    expect(audio.stream(session.master as unknown as AudioNode)).toBe(first);
    const c = ctx();
    const tap = c.nodesOf("streamOut")[0]!;
    expect(first).toBe(tap.stream);
    expect(c.nodesOf("streamOut").length).toBe(1);
    // The session's master into a stream of its own context, read into the page's and on to the tap: bridged once.
    const bridge = session.ctx.nodesOf("streamOut");
    expect(bridge.length).toBe(1);
    expect(session.master.outputs.has(bridge[0]!)).toBe(true);
    const into = c.nodesOf("streamIn");
    expect(into.length).toBe(1);
    expect(into[0]!.mediaStream).toBe(bridge[0]!.stream);
    expect(reaches(into[0]!, tap)).toBe(true);
    // The fall, after the page's volume and mute, is in it too; and still reaches the speakers.
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    expect(out.outputs.has(tap)).toBe(true);
    expect(reaches(into[0]!, c.destination)).toBe(false);
    // A later session's master (the scene played again) is bridged into the same stream.
    const again = sceneHost();
    expect(audio.stream(again.master as unknown as AudioNode)).toBe(first);
    expect(c.nodesOf("streamIn").length).toBe(2);
    // Kept for the page's life: its context is not let go.
    audio.release();
    expect(c.closed).toBe(0);
  });
});
