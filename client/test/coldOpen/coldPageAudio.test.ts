import { DEFAULT_VOLUME } from "@csarkosh/engine/game/ambientAudio";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CARD_IN_FROM, CARD_IN_S, CARD_OUT_S, STOP_S, cardRise, createColdPageAudio } from "../../src/game/coldOpen/coldPageAudio.js";
import { STRINGS_LENGTH } from "../../src/game/coldOpen/sound/strings.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { LARGE } from "../../src/game/coldOpen/sound/dsp.js";
import { CARD_MS } from "../../src/game/coldOpen/titleCard.js";
import { reaches } from "../car/fakeAudio.js";
import { SceneContext, sceneHost, type SceneNode } from "./sceneAudio.js";

/**
 * The scene's audio that outlives its session: the title card's music, on the page's own context (the session's bus goes with the
 * session), and the measuring hook's stream of everything heard.
 */

/** A stand-in for the strings: two seconds of a steady level, rendered in three slices. */
const tiny = (rate: number) => {
  let steps = 0;
  return {
    step: () => ++steps >= 3,
    result: () => ({ left: new Float32Array(rate * 2).fill(0.1), right: new Float32Array(rate * 2).fill(0.1), sampleRate: rate }),
  };
};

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

/** Renders the music whole, as the queue does a slice a frame. */
const prepare = (audio: ReturnType<typeof page>["audio"]): void => {
  while (audio.prepareCard() === "again");
};
const musicSource = (ctx: SceneContext): SceneNode | undefined => ctx.nodesOf("source")[0];

describe("the title card's music", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the strings, the card's 6.3 s and its half second to silence long", () => {
    expect(STRINGS_LENGTH).toBeCloseTo(CARD_MS / 1000 + CARD_OUT_S, 12);
    expect(CARD_OUT_S).toBe(0.5);
  });

  it("is rendered on the page's own context, once, from the scene's unlock, a slice a call; nothing before", () => {
    const { audio, made } = page();
    expect(audio.prepareCard()).toBe(false);
    audio.playCard();
    expect(made).toEqual([]);
    audio.open();
    audio.open();
    expect(made.length).toBe(1);
    expect(audio.prepareCard()).toBe("again");
    expect(audio.prepareCard()).toBe("again");
    expect(made[0]!.buffers).toEqual([]);
    expect(audio.prepareCard()).toBe(true);
    expect(audio.prepareCard()).toBe(false);
    expect(made[0]!.buffers.length).toBe(1);
    expect(made[0]!.buffers[0]!.sampleRate).toBe(8_000);
  });

  it("makes a large buffer of the music and fills each ear in calls of their own, after the render's last slice", () => {
    useSliceClock({ now: () => 0, charge: () => undefined });
    try {
      const made: SceneContext[] = [];
      const n = LARGE + 10;
      let steps = 0;
      const audio = createColdPageAudio({
        muted: () => false,
        every: () => () => undefined,
        createCtx: () => {
          const c = new SceneContext();
          made.push(c);
          return c as unknown as AudioContext;
        },
        render: (rate) => ({ step: () => ++steps >= 2, result: () => ({ left: new Float32Array(n).fill(0.1), right: new Float32Array(n).fill(0.2), sampleRate: rate }) }),
      });
      audio.open();
      const ctx = made[0]!;
      expect(audio.prepareCard()).toBe("again");
      // The render's last slice: nothing made in the same call.
      expect(audio.prepareCard()).toBe("again");
      expect(ctx.buffers).toEqual([]);
      expect(audio.prepareCard()).toBe("again");
      expect(ctx.buffers.length).toBe(1);
      expect(ctx.buffers[0]!.channels[0]![0]).toBe(0);
      expect(audio.prepareCard()).toBe("again");
      expect(ctx.buffers[0]!.channels[0]![0]).toBeCloseTo(0.1, 6);
      expect(ctx.buffers[0]!.channels[1]![0]).toBe(0);
      expect(audio.prepareCard()).toBe(true);
      expect(ctx.buffers[0]!.channels[1]![0]).toBeCloseTo(0.2, 6);
      expect(audio.prepareCard()).toBe(false);
      // Handed the samples (rendered elsewhere): no render of its own, the buffer made and filled the same way.
      const given = page();
      given.audio.open();
      const samples = { left: new Float32Array(n), right: new Float32Array(n), sampleRate: 8_000 };
      const calls = [given.audio.prepareCard([samples]), given.audio.prepareCard([samples]), given.audio.prepareCard([samples])];
      expect(calls).toEqual(["again", "again", true]);
      expect(given.ctx().buffers.length).toBe(1);
    } finally {
      useSliceClock(null);
    }
  });

  it("starts at once on the card's first frame at its level, under the page's volume and mute, once", () => {
    const { audio, ctx, setMute } = page();
    audio.open();
    prepare(audio);
    const c = ctx();
    audio.cardAhead(0.8);
    c.now = 10;
    audio.playCard();
    audio.playCard();
    const sources = c.nodesOf("source");
    expect(sources.length).toBe(1);
    expect(sources[0]!.startedAt).toBe(10);
    expect(sources[0]!.startOffset).toBe(0);
    expect(reaches(sources[0]!, c.destination)).toBe(true);
    const level = [...sources[0]!.outputs][0]!;
    // Quiet at its first frame, at its full level 200 ms later.
    expect(level.gain.target(10)).toBeCloseTo(0.8 * 0.05, 9);
    expect(level.gain.target(10.2)).toBeCloseTo(0.8, 9);
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
    setMute(true);
    expect(out.gain.target()).toBe(0);
    setMute(false);
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
  });

  it("rises in: from CARD_IN_FROM of its level at its first frame to its full level CARD_IN_S later, a straight ramp on the audio clock, written once, never above full", () => {
    expect([CARD_IN_S, CARD_IN_FROM]).toEqual([0.2, 0.05]);
    const { audio, ctx, setMute } = page();
    audio.open();
    prepare(audio);
    const c = ctx();
    audio.cardAhead(0.8);
    c.now = 7;
    audio.playCard();
    const gain = [...musicSource(c)!.outputs][0]!.gain;
    const rise = gain.calls.filter((x) => x.at <= 7.2 + 1e-9).map((x) => [x.kind, x.at, x.value]);
    expect(rise).toEqual([["set", 7, 0.8 * 0.05], ["ramp", 7 + 0.2, 0.8]]);
    expect(gain.bare).toBe(0);
    // Mute and the page's volume are the output's, so they move none of the rise; a change during it ends at the new full level.
    c.now = 7.1;
    setMute(true);
    c.now = 7.15;
    setMute(false);
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
    expect(gain.calls.filter((x) => x.at <= 7.2 + 1e-9).length).toBe(2);
    expect(gain.target(7.2)).toBeCloseTo(0.8, 9);
    // The curve as the tests of the rendered card apply it: straight, at its start and at full 200 ms on, held there after.
    expect(cardRise(0)).toBeCloseTo(0.05, 12);
    expect(cardRise(0.1)).toBeCloseTo(0.525, 12);
    expect(cardRise(0.2)).toBe(1);
    for (const t of [-1, 0.21, 1, 6]) expect(cardRise(t)).toBeLessThanOrEqual(1);
    expect(cardRise(3)).toBe(1);
  });

  it("is scaled to silence over half a second from the card's cut, on the audio clock, and stopped there: nothing of it after", () => {
    const { audio, ctx } = page();
    audio.open();
    prepare(audio);
    const c = ctx();
    audio.cardAhead(1);
    c.now = 4;
    audio.playCard();
    const src = musicSource(c)!;
    const gain = [...src.outputs][0]!.gain;
    const cut = 4 + CARD_MS / 1000;
    expect(gain.target(cut - 0.01)).toBe(1);
    expect(gain.calls.filter((x) => x.kind === "set" || x.kind === "ramp").map((x) => [x.kind, x.at, x.value])).toEqual([["set", 4, 0.05], ["ramp", 4.2, 1], ["set", cut, 1], ["ramp", cut + 0.5, 0]]);
    expect(src.stoppedAt).toBeCloseTo(cut + 0.5, 9);
    // All of it written as it starts: a stalled page under the card moves none of it.
    expect(gain.target(cut + 1)).toBe(0);
  });

  it("is taken away at once by every way out of the card, and only once", () => {
    const { audio, ctx } = page();
    audio.open();
    prepare(audio);
    const c = ctx();
    audio.cardAhead(1);
    c.now = 2;
    audio.playCard();
    c.now = 3;
    audio.stopCard();
    const src = musicSource(c)!;
    const gain = [...src.outputs][0]!.gain;
    expect(gain.target(3)).toBe(0);
    expect(gain.calls.at(-1)!.constant! * 4.6).toBeLessThanOrEqual(STOP_S + 1e-12);
    expect(src.stoppedAt).toBeCloseTo(3 + 2 * STOP_S, 9);
    c.now = 4;
    audio.stopCard();
    expect(src.stoppedAt).toBeCloseTo(3 + 2 * STOP_S, 9);
  });

  it("follows the page's mute while it plays, reading it where the page keeps it", () => {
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
    while (audio.prepareCard() === "again");
    expect(ticks).toEqual([]);
    audio.playCard();
    expect(ticks.length).toBe(1);
    const c = made[0]!;
    const out = c.nodesOf("gain").find((g) => g.outputs.has(c.destination))!;
    muted = true;
    ticks[0]!();
    expect(out.gain.target()).toBe(0);
    muted = false;
    ticks[0]!();
    expect(out.gain.target()).toBeCloseTo(DEFAULT_VOLUME, 9);
    // Watched no longer once it has ended.
    c.nodesOf("source")[0]!.onended?.();
    expect(stopped).toBe(1);
  });

  it("starts muted where the page is muted", () => {
    const { audio, ctx } = page(true);
    audio.open();
    const out = ctx().nodesOf("gain").find((g) => g.outputs.has(ctx().destination))!;
    expect(out.gain.target()).toBe(0);
  });

  it("is silent where it was not rendered by the card's beat: the card is never late for it", () => {
    const { audio, ctx } = page();
    audio.open();
    expect(audio.prepareCard()).toBe("again");
    audio.cardAhead(1);
    audio.playCard();
    expect(ctx().nodesOf("source")).toEqual([]);
    expect(ctx().buffers).toEqual([]);
  });

  it("lets its context go once nothing of it is owed: at once without the music, after it otherwise", () => {
    const { audio, ctx, made } = page();
    audio.open();
    audio.release();
    expect(ctx().closed).toBe(1);
    audio.open();
    expect(made.length).toBe(2);
    prepare(audio);
    audio.playCard();
    audio.release();
    expect(ctx().closed).toBe(0);
    musicSource(ctx())!.onended?.();
    expect(ctx().closed).toBe(1);
  });

  it("plays a second scene's music on a context kept for the page, and an old one's end does not close what a new scene holds", () => {
    const { audio, ctx, made } = page();
    const session = sceneHost();
    audio.open();
    prepare(audio);
    audio.stream(session.master as unknown as AudioNode);
    audio.playCard();
    musicSource(ctx())!.onended?.();
    audio.release();
    audio.open();
    expect(made.length).toBe(1);
    expect(audio.prepareCard()).toBe(false);
    audio.playCard();
    expect(ctx().nodesOf("source").length).toBe(2);
    const other = page();
    other.audio.open();
    prepare(other.audio);
    other.audio.playCard();
    other.audio.release();
    other.audio.open();
    musicSource(other.ctx())!.onended?.();
    expect(other.ctx().closed).toBe(0);
    other.audio.release();
    expect(other.ctx().closed).toBe(1);
  });

  it("is suspended while it waits with nothing owed, and runs again on the sting, ahead of the card", () => {
    const { audio, ctx } = page();
    audio.open();
    expect(ctx().state).toBe("running");
    prepare(audio);
    expect(ctx().state).toBe("suspended");
    audio.cardAhead(1);
    expect(ctx().state).toBe("running");
    expect(ctx().resumed).toBe(1);
    audio.playCard();
    expect(ctx().resumed).toBe(1);
    // With a stream taken it is never suspended: the recording runs through the wait.
    const taken = page();
    taken.audio.open();
    taken.audio.stream(sceneHost().master as unknown as AudioNode);
    prepare(taken.audio);
    expect(taken.ctx().state).toBe("running");
  });

  it("asks on the next gesture where the browser will not let the waiting context run again for the card", async () => {
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("addEventListener", (type: string, fn: () => void) => void listeners.set(type, fn));
    vi.stubGlobal("removeEventListener", (type: string) => void listeners.delete(type));
    const { audio, ctx } = page();
    audio.open();
    prepare(audio);
    const c = ctx();
    expect(c.state).toBe("suspended");
    c.resume = () => Promise.reject(new Error("not allowed"));
    audio.cardAhead(1);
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
  it("is null before the unlock, made once, the same stream after, and carries the session's master and the card's music without changing what is heard", () => {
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
    // The card's music, after the page's volume and mute, is in it too; and still reaches the speakers.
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
