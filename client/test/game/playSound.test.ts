import { describe, expect, it } from "vitest";
import { fakeCtx, param } from "@csarkosh/engine/testing/fakeAudio";
import { PORTASHTON_LOOK } from "../../src/look.js";
import { createPlaySound, FADE_IN_S, type GestureTarget } from "../../src/game/playSound.js";

/** Every context refuses to run while this is so, as a browser's does outside a gesture. */
let refusing = false;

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
      if (made.refuse || refusing) return Promise.reject(new Error("not allowed"));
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

describe("the sound of a session that is seen with no press in it", () => {
  const scene = (c: ReturnType<typeof context>) => faded(c)[0]?.gain;

  it("comes on at the call, with no pointer press: unlocked once, in from silence as Play's does, under the mute and the volume", () => {
    const { sound, contexts } = setUp();
    const bus = sound.session();
    bus.setMuted(true);
    sound.on();
    expect(contexts.length).toBe(1);
    expect(scene(contexts[0]!)?.ramps.slice(-2)).toEqual([
      { kind: "set", value: 0, time: 0 },
      { kind: "linear", value: 1, time: FADE_IN_S },
    ]);
    expect(master(contexts[0]!).gain.value).toBe(0);
    // Again, and the engine's own pointer press after it: nothing more, and no second fade.
    const ramps = scene(contexts[0]!)!.ramps.length;
    sound.on();
    bus.unlock();
    expect(contexts.length).toBe(1);
    expect(scene(contexts[0]!)!.ramps.length).toBe(ramps);
  });

  it("runs at the next key where the browser holds its context", async () => {
    const { sound, contexts, on } = setUp();
    sound.session();
    // Refused outside a gesture, as a browser does.
    refusing = true;
    sound.on();
    refusing = false;
    await Promise.resolve();
    expect(contexts.map((c) => c.made.state)).toEqual(["suspended"]);
    on.fire("keydown");
    expect(contexts[0]!.made.state).toBe("running");
  });

  it("is silent while held though a press unlocks it, and comes in as it is let on, or freed", () => {
    for (const how of ["on", "free"] as const) {
      const { sound, contexts } = setUp();
      sound.hold();
      const bus = sound.session();
      bus.unlock();
      const c = contexts[0]!;
      c.clock.currentTime = 3;
      const silenced = c.created.gains.filter((g) => g.gain.ramps.length > 0 && g.gain.ramps.at(-1)!.value === 0);
      expect(silenced.length).toBe(1);
      expect(faded(c).length).toBe(0);
      sound[how]();
      expect(faded(c)).toEqual(silenced);
    }
  });

  it("stays locked where the hold is freed with no press, until the engine's own, at its own level", () => {
    const { sound, contexts } = setUp();
    sound.hold();
    const bus = sound.session();
    sound.free();
    expect(contexts.length).toBe(0);
    bus.unlock();
    expect(contexts.length).toBe(1);
    expect(faded(contexts[0]!).length).toBe(0);
  });

  it("stays silent until the last of those that hold it lets go, whoever asks for it to be on before that", () => {
    const { sound, contexts } = setUp();
    const scene = {};
    sound.hold();
    sound.session();
    sound.hold(scene);
    expect([sound.holding(), sound.holding(scene), sound.holding({})]).toEqual([true, true, false]);
    // The card goes and its cut asks for the sound: the scene still holds it.
    sound.free();
    sound.on();
    expect(contexts.length).toBe(0);
    expect([sound.holding(), sound.holding(scene), sound.running()]).toEqual([false, true, false]);
    sound.on(scene);
    expect(contexts.length).toBe(1);
    expect(faded(contexts[0]!).length).toBe(1);
    expect(sound.running()).toBe(true);
    contexts[0]!.set("interrupted");
    expect(sound.running()).toBe(false);
  });

  it("is the card's cut that opens it where the scene let go first", () => {
    const { sound, contexts } = setUp();
    const scene = {};
    sound.hold();
    sound.session();
    sound.hold(scene);
    sound.on(scene);
    expect(contexts.length).toBe(0);
    sound.free();
    expect(contexts.length).toBe(0);
    sound.on();
    expect(contexts.length).toBe(1);
  });

  it("keeps a bus a press unlocked under two holds silent until both are gone, and one freed by its owner locked if it was", () => {
    const { sound, contexts } = setUp();
    const scene = {};
    sound.hold();
    sound.hold(scene);
    const bus = sound.session();
    bus.unlock();
    const c = contexts[0]!;
    sound.free();
    expect(faded(c).length).toBe(0);
    sound.free(scene);
    expect(faded(c).length).toBe(1);
    const again = setUp();
    again.sound.hold(scene);
    again.sound.session();
    again.sound.free(scene);
    expect(again.contexts.length).toBe(0);
  });

  it("makes nothing where the session has gone, or none has a bus", () => {
    const { sound, contexts } = setUp();
    sound.on();
    sound.session().dispose();
    sound.on();
    expect(contexts.length).toBe(0);
  });

  it("comes on at the next session's first frame where that was asked, once, and at no other's", () => {
    const { sound, contexts } = setUp();
    sound.session();
    sound.framed();
    expect(contexts.length).toBe(0);
    sound.onAtFirstFrame();
    sound.session();
    expect(contexts.length).toBe(0);
    sound.framed();
    expect(contexts.length).toBe(1);
    sound.session();
    sound.framed();
    expect(contexts.length).toBe(1);
    // Back on the title, what was asked is over.
    sound.onAtFirstFrame();
    sound.drop();
    sound.session();
    sound.framed();
    expect(contexts.length).toBe(1);
  });
});
