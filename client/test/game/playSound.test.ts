import { describe, expect, it } from "vitest";
import { fakeCtx, param } from "@csarkosh/engine/testing/fakeAudio";
import { PORTASHTON_LOOK } from "../../src/look.js";
import { createPlaySound, FADE_IN_S, type GestureTarget } from "../../src/game/playSound.js";

/** A context with a state and `resume`, as a browser's: `resume` runs it unless told to refuse. */
function context(start: "running" | "suspended" = "suspended") {
  const { ctx, created, clock } = fakeCtx();
  const heard: (() => void)[] = [];
  // The car's engine note detunes an oscillator, which the engine's fake has no param for.
  const oscillator = ctx.createOscillator.bind(ctx);
  ctx.createOscillator = () => Object.assign(oscillator(), { detune: param(0) as unknown as AudioParam });
  const made = { state: start as string, resumes: 0, refuse: false };
  const c = Object.assign(ctx as unknown as Record<string, unknown>, {
    resume: () => {
      made.resumes++;
      if (made.refuse) return Promise.reject(new Error("not allowed"));
      set("running");
      return Promise.resolve();
    },
    addEventListener: (_type: string, fn: () => void) => void heard.push(fn),
    removeEventListener: (_type: string, fn: () => void) => void heard.splice(heard.indexOf(fn), 1),
  });
  Object.defineProperty(c, "state", { get: () => made.state, configurable: true });
  function set(state: string): void {
    made.state = state;
    for (const fn of [...heard]) fn();
  }
  return { ctx: c as unknown as AudioContext, created, clock, made, set };
}

/** The page's gestures and visibility, as a list of listeners. */
function page() {
  const listeners = new Map<string, Set<() => void>>();
  const target: GestureTarget = {
    addEventListener: (type, fn) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
    removeEventListener: (type, fn) => void listeners.get(type)?.delete(fn),
  };
  return {
    target,
    fire: (type: string) => {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    count: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

function setUp(start: "running" | "suspended" = "suspended") {
  const contexts: ReturnType<typeof context>[] = [];
  const on = page();
  const sound = createPlaySound({
    createCtx: () => {
      contexts.push(context(start));
      return contexts.at(-1)!.ctx;
    },
    page: () => on.target,
  });
  return { sound, contexts, on };
}

/** The bus's gains in the order the engine makes them: the master first; the scene's is the one the fade is on. */
const faded = (c: ReturnType<typeof context>) => c.created.gains.filter((g) => g.gain.ramps.some((r) => r.kind === "linear" && r.value === 1 && r.time === c.clock.currentTime + FADE_IN_S));
const master = (c: ReturnType<typeof context>) => c.created.gains[0]!;

describe("the sound Play starts", () => {
  it("makes and runs the context inside the press itself, and fades the world in from silence", () => {
    const { sound, contexts } = setUp();
    expect(contexts.length).toBe(0);
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    expect(contexts.length).toBe(1);
    const c = contexts[0]!;
    expect(c.made.state).toBe("running");
    expect(faded(c).length).toBe(1);
    expect(faded(c)[0]!.gain.ramps.slice(-2)).toEqual([
      { kind: "set", value: 0, time: 0 },
      { kind: "linear", value: 1, time: FADE_IN_S },
    ]);
    expect(FADE_IN_S).toBeGreaterThanOrEqual(1.5);
    expect(FADE_IN_S).toBeLessThanOrEqual(3);
    // The fade is not the master's: the volume and the mute stay theirs.
    expect(faded(c)[0]).not.toBe(master(c));
    expect(master(c).gain.value).toBe(0.5);
  });

  it("is silent from the first sample for a muted page, and follows the mute while the load runs", () => {
    const { sound, contexts } = setUp();
    sound.pressed(true, PORTASHTON_LOOK.weather!);
    const c = contexts[0]!;
    expect(master(c).gain.value).toBe(0);
    sound.muted(false);
    expect(master(c).gain.targets.at(-1)!.value).toBe(0.5);
    sound.muted(true);
    expect(master(c).gain.targets.at(-1)!.value).toBe(0);
  });

  it("hands the running bus to the session Play starts, once; the next session has its own", () => {
    const { sound, contexts } = setUp();
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    const first = sound.session();
    let ran = false;
    first.onUnlock(() => (ran = true));
    expect(ran).toBe(true);
    first.unlock();
    expect(contexts.length).toBe(1);
    expect(typeof first.car).toBe("function");
    const second = sound.session();
    expect(second).not.toBe(first);
  });

  it("lets go of a bus no session took: back to the title, or pressed again", () => {
    const { sound, contexts, on } = setUp();
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    sound.drop();
    expect(on.count()).toBe(0);
    let ran = false;
    sound.session().onUnlock(() => (ran = true));
    expect(ran).toBe(false);
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    expect(contexts.length).toBe(3);
    expect(on.count()).toBeGreaterThan(0);
  });

  it("leaves a session no Play started locked until the engine's own pointer press, and in at its own level", () => {
    const { sound, contexts, on } = setUp();
    const bus = sound.session();
    for (const type of ["keydown", "touchend", "pointerdown", "click"]) on.fire(type);
    expect(contexts.length).toBe(0);
    expect(on.count()).toBe(0);
    bus.unlock();
    // It comes in as the engine has it: the fade is Play's alone.
    expect(faded(contexts[0]!).length).toBe(0);
  });

  it("asks a stopped context to run again at a gesture or the tab's return, and fades in again from there", async () => {
    const { sound, contexts, on } = setUp();
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    const bus = sound.session();
    const c = contexts[0]!;
    for (const type of ["pointerdown", "keydown", "touchend", "click", "visibilitychange"]) {
      c.clock.currentTime += 10;
      const before = c.made.resumes;
      c.set("interrupted");
      on.fire(type);
      expect(c.made.resumes).toBeGreaterThan(before);
      expect(c.made.state).toBe("running");
      expect(faded(c).length).toBe(1);
    }
    // A running context is left as it is: no gesture starts a fade over it.
    const ramps = faded(c)[0]!.gain.ramps.length;
    on.fire("pointerdown");
    expect(faded(c)[0]!.gain.ramps.length).toBe(ramps);
    bus.dispose();
    expect(on.count()).toBe(0);
  });

  it("takes a refused resume quietly, and tries again at the next gesture", async () => {
    const { sound, contexts, on } = setUp();
    sound.pressed(false, PORTASHTON_LOOK.weather!);
    const c = contexts[0]!;
    c.set("suspended");
    c.made.refuse = true;
    on.fire("keydown");
    await Promise.resolve();
    expect(c.made.state).toBe("suspended");
    c.made.refuse = false;
    on.fire("keydown");
    expect(c.made.state).toBe("running");
  });

  it("goes on without sound where no context can be made", () => {
    const sound = createPlaySound({
      createCtx: () => {
        throw new Error("no audio");
      },
      page: () => page().target,
    });
    expect(() => sound.pressed(false, PORTASHTON_LOOK.weather!)).not.toThrow();
  });
});
