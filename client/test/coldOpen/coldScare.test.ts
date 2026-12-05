import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { WALK_SIDE } from "../../src/game.js";
import { CATCH_BLACK_MS, CATCH_STRIKE_MS, createCatch, type CatchFinish } from "../../src/game/coldOpen/coldCatch.js";
import { coldSoundCues, motifCues, type ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { coldDebug } from "../../src/game/coldOpen/coldDebug.js";
import { coldOpenGame } from "../../src/game/coldOpen/coldGame.js";
import { COLD_MIX, dbGain } from "../../src/game/coldOpen/coldMix.js";
import { FINISH, catchFinish, type ColdScareDeps } from "../../src/game/coldOpen/coldScare.js";
import { COLD_SCORE, coldScore, setColdScore } from "../../src/game/coldOpen/coldScore.js";
import { createColdOpenSide } from "../../src/game/coldOpen/coldSide.js";
import type { SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import type { SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { createScare, type Scare } from "../../src/game/scare/scare.js";
import type { ScareLook } from "../../src/game/scare/score.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK } from "../../src/titleLook.js";
import { fakeDoc, fakeWin } from "../scare/fakeDom.js";
import { coldSound } from "../../src/game/coldOpen/coldSound.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { reaches } from "../car/fakeAudio.js";
import { sceneHost, type SceneNode } from "./sceneAudio.js";

/** The cold open's catch with its scare: the catch's finish, the scene's sound, the side, the measuring hook and the game's factory. */

/** Time and timers by hand, ms. */
function handTime() {
  let t = 0;
  const due: { at: number; fn: () => void; off: boolean }[] = [];
  return {
    now: () => t,
    later: (ms: number, fn: () => void) => {
      const e = { at: t + ms, fn, off: false };
      due.push(e);
      return () => void (e.off = true);
    },
    advance(ms: number): void {
      const until = t + ms;
      for (;;) {
        const next = due.filter((d) => !d.off && d.at <= until).sort((a, b) => a.at - b.at)[0];
        if (next === undefined) break;
        t = next.at;
        next.off = true;
        next.fn();
      }
      t = until;
    },
    pending: () => due.filter((d) => !d.off).map((d) => d.at - t),
  };
}

describe("the catch with its finish", () => {
  const deps = (log: string[], time: ReturnType<typeof handTime>, finish?: CatchFinish | null) => ({
    markSeen: () => log.push("seen"),
    hold: () => log.push("hold"),
    dark: () => log.push("dark"),
    sting: (f: boolean) => log.push(`sting ${f}`),
    black: () => log.push("black"),
    later: time.later,
    end: () => log.push("end"),
    reducedMotion: () => false,
    ...(finish === undefined ? {} : { finish }),
  });
  /** A finish that plays (or not) and ends when told, writing what it is asked into `log`. */
  function standIn(log: string[], plays = true) {
    let done: (() => void) | null = null;
    const finish: CatchFinish = {
      expect: (ms) => void log.push(`expect ${ms}`),
      sting(d) {
        log.push("first frame");
        if (!plays) return false;
        done = d;
        return true;
      },
    };
    return { finish, end: () => done?.() };
  }

  it("with no finish, is exactly the old catch: black and the sting at the strike, the end a second on", () => {
    for (const finish of [undefined, null]) {
      const log: string[] = [];
      const time = handTime();
      createCatch(deps(log, time, finish)).begin();
      time.advance(CATCH_STRIKE_MS);
      expect(log).toEqual(["seen", "hold", "dark", "sting false"]);
      expect(time.pending()).toEqual([CATCH_BLACK_MS]);
      time.advance(CATCH_BLACK_MS);
      expect(log.at(-1)).toBe("end");
    }
  });

  it("tells the finish the sting's time as the catch begins, and on the sting: black, the first frame, then the hit, in one callback", () => {
    const log: string[] = [];
    const time = handTime();
    const s = standIn(log);
    createCatch(deps(log, time, s.finish)).begin();
    expect(log).toEqual(["seen", "hold", `expect ${CATCH_STRIKE_MS}`]);
    time.advance(CATCH_STRIKE_MS - 1);
    expect(log.length).toBe(3);
    time.advance(1);
    expect(log).toEqual(["seen", "hold", `expect ${CATCH_STRIKE_MS}`, "dark", "first frame", "sting true"]);
  });

  it("times the held black and the end from the finish's last frame", () => {
    const log: string[] = [];
    const time = handTime();
    const s = standIn(log);
    createCatch(deps(log, time, s.finish)).begin();
    time.advance(CATCH_STRIKE_MS);
    expect(time.pending()).toEqual([]);
    time.advance(60_000);
    expect(log).not.toContain("end");
    s.end();
    expect(log.at(-1)).toBe("black");
    expect(time.pending()).toEqual([CATCH_BLACK_MS]);
    time.advance(CATCH_BLACK_MS);
    expect(log.slice(-2)).toEqual(["black", "end"]);
    s.end();
    time.advance(10_000);
    expect(log.filter((l) => l === "end" || l === "black")).toEqual(["black", "end"]);
  });

  it("holds the black on the finish's own clock where the finish says how (paused with it), and cancels it on the way out", () => {
    const log: string[] = [];
    const time = handTime();
    const s = standIn(log);
    const held: { ms: number; fn: () => void; off: boolean }[] = [];
    const finish: CatchFinish = { ...s.finish, hold: (ms, fn) => {
      const h = { ms, fn, off: false };
      held.push(h);
      log.push(`hold ${ms}`);
      return () => void (h.off = true);
    } };
    const c = createCatch(deps(log, time, finish));
    c.begin();
    time.advance(CATCH_STRIKE_MS);
    s.end();
    // The black's 1.6 s asked of the finish's clock, not of the page's timers.
    expect(log.slice(-2)).toEqual(["black", `hold ${CATCH_BLACK_MS}`]);
    expect(time.pending()).toEqual([]);
    time.advance(60_000);
    expect(log).not.toContain("end");
    held[0]!.fn();
    expect(log.at(-1)).toBe("end");
    // The session going before it: cancelled.
    const gone: string[] = [];
    const t2 = handTime();
    const s2 = standIn(gone);
    const holds: { off: boolean }[] = [];
    const c2 = createCatch(deps(gone, t2, { ...s2.finish, hold: () => {
      const h = { off: false };
      holds.push(h);
      return () => void (h.off = true);
    } }));
    c2.begin();
    t2.advance(CATCH_STRIKE_MS);
    s2.end();
    c2.dispose();
    expect(holds[0]!.off).toBe(true);
  });

  it("keeps the old time where the finish does not play, and never ends a session that has gone", () => {
    const log: string[] = [];
    const time = handTime();
    createCatch(deps(log, time, standIn(log, false).finish)).begin();
    time.advance(CATCH_STRIKE_MS + CATCH_BLACK_MS);
    expect(log.slice(-3)).toEqual(["first frame", "sting false", "end"]);
    const gone: string[] = [];
    const t2 = handTime();
    const s = standIn(gone);
    const c = createCatch(deps(gone, t2, s.finish));
    c.begin();
    t2.advance(CATCH_STRIKE_MS);
    c.dispose();
    s.end();
    t2.advance(10_000);
    expect(gone.at(-1)).toBe("sting true");
  });

  it("puts the sting before the black even where the finish ends inside the sting's callback", () => {
    const log: string[] = [];
    const time = handTime();
    const early: CatchFinish = { expect: () => undefined, sting: (done) => (done(), true) };
    createCatch(deps(log, time, early)).begin();
    time.advance(CATCH_STRIKE_MS);
    expect(log).toEqual(["seen", "hold", "dark", "sting true", "black"]);
  });

  it("on a scare: the sting's anchor at the sting and its end the finish's", () => {
    const calls: string[] = [];
    const scare = {
      expect: (a: string, ms: number) => void calls.push(`expect ${a} ${ms}`),
      anchor: (a: string) => void calls.push(`anchor ${a}`),
      whenOver: (sec: string) => (calls.push(`whenOver ${sec}`), true),
    } as unknown as Scare;
    const f = catchFinish(scare);
    f.expect(CATCH_STRIKE_MS);
    expect(f.sting(() => undefined)).toBe(true);
    expect(FINISH).toBe("finish");
    expect(calls).toEqual([`expect sting ${CATCH_STRIKE_MS}`, "anchor sting", "whenOver finish"]);
  });
});

describe("the scene's sound with the finish", () => {
  function bus() {
    const log: string[] = [];
    const ambient = { coldStart: () => undefined, coldBeat: (b: ColdBeat) => void log.push(`coldBeat ${b.kind}`), coldMix: () => ({ ...COLD_MIX }), fadeWorld: (s: number) => void log.push(`fadeWorld ${s}`) };
    const page = { cardAhead: (level: number) => void log.push(`cardAhead ${level}`) };
    return { ambient, page, log };
  }
  const ahead = `cardAhead ${dbGain(COLD_MIX.card)}`;

  it("takes the world out on the sting either way, and makes the card's music ready then at the mix's level; nothing more on the black", () => {
    const plain = bus();
    coldSoundCues(plain.ambient as never, plain.page as never)({ kind: "sting" });
    expect(plain.log).toEqual(["coldBeat sting", `fadeWorld ${COLD_MIX.cut}`, ahead]);
    const b = bus();
    const cue = coldSoundCues(b.ambient as never, b.page as never);
    cue({ kind: "sting", finish: true, end: 1.9 });
    expect(b.log).toEqual(["coldBeat sting", `fadeWorld ${COLD_MIX.cut}`, ahead]);
    cue({ kind: "black" });
    expect(b.log).toEqual(["coldBeat sting", `fadeWorld ${COLD_MIX.cut}`, ahead, "coldBeat black"]);
  });

  it("plays and cuts no motif on the black", () => {
    const calls: string[] = [];
    motifCues({ motif: (v: string) => void calls.push(`motif ${v}`), cutMotif: () => void calls.push("cut") } as never)({ kind: "black" });
    expect(calls).toEqual([]);
  });
});

describe("the scene's sound: the tear and the duck", () => {
  // A clock that stands still: a slice is then never stopped by time, so the tear is one slice however loaded the machine is.
  afterEach(() => useSliceClock(null));
  function rig() {
    useSliceClock({ now: () => 0, charge: () => undefined });
    const bus = sceneHost();
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    const out = (): SceneNode => bus.ctx.nodesOf("gain").find((g) => g.outputs.has(bus.scene))!;
    const sources = (): SceneNode[] => bus.ctx.nodesOf("source");
    return { ...bus, api: s.api, out, sources };
  }

  it("plays the tear on the scene's bus at the state's level times the mix's, once it is rendered, and nothing after the sting", () => {
    const r = rig();
    r.api.coldTear(1);
    expect(r.sources()).toEqual([]);
    expect(r.api.coldPrepare("tear")).toBe(true);
    expect(r.api.coldReady("tear")).toBe(true);
    r.ctx.now = 3;
    r.api.coldTear(0.5);
    const src = r.sources().at(-1)!;
    expect(src.startedAt).toBe(3);
    expect(reaches(src, r.out())).toBe(true);
    const gain = [...src.outputs][0] as SceneNode;
    expect(gain.gain.value).toBeCloseTo(0.5 * dbGain(COLD_MIX.tear), 12);
    r.api.coldBeat({ kind: "sting" });
    const n = r.sources().length;
    r.api.coldTear(1);
    expect(r.sources().length).toBe(n);
  });

  it("holds the scene's whole bus (the bus's scene: its own sounds, the motif and the world) at a duck's share, its edge eased, gives it back whole, and leaves the sting's cut alone", () => {
    const r = rig();
    r.ctx.now = 2;
    r.api.coldDuck(0.3);
    expect(r.scene.gain.target(2)).toBe(0.3);
    r.ctx.now = 2.1;
    r.api.coldDuck(1);
    expect(r.scene.gain.target(2.1)).toBe(1);
    // Its own bus is not held twice.
    expect(r.out().gain.calls).toEqual([]);
    r.api.coldBeat({ kind: "sting" });
    r.api.coldDuck(0.5);
    expect(r.out().gain.target(5)).toBe(0);
    expect(r.scene.gain.target(5)).toBe(1);
  });

  it("never holds the bus deeper than the mix's duck", () => {
    const r = rig();
    r.api.coldDuck(0);
    expect(r.scene.gain.target()).toBe(dbGain(COLD_MIX.duck));
    r.api.coldMix({ duck: -40 });
    r.api.coldDuck(0);
    expect(r.scene.gain.target()).toBeCloseTo(dbGain(-40), 12);
  });
});

const SEED = 20261121;
const hooks = () => ({ catchBegun: vi.fn(), end: vi.fn(), endBare: vi.fn(), party: vi.fn(() => false), started: vi.fn(), stopped: vi.fn() });

function fakeHost() {
  const live = { engaged: true, suppressed: false };
  const sound: string[] = [];
  const fed: boolean[] = [];
  const swells: string[] = [];
  const host = {
    base: { hour: 18, weather: TITLE_LOOK.weather },
    appliedHour: 18,
    appliedWeather: TITLE_LOOK.weather,
    debugOn: true,
    seed: SEED,
    canvas: { clientWidth: 1280, clientHeight: 720, width: 1280, height: 720 },
    renderer: { setView: () => undefined, project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
    hud: { setPrompt: () => undefined, setMap: () => undefined, setLampKind: () => undefined, setReveal: () => undefined, setSpeech: () => undefined, setHeard: () => undefined, setDark: () => undefined, flash: () => undefined },
    input: {
      get engaged() {
        return live.engaged;
      },
      get suppressed() {
        return live.suppressed;
      },
      // As the engine's: the catch holds the player by it.
      setSuppressed: (on: boolean) => void (live.suppressed = on),
    },
    ambient: {
      thud: () => undefined, car: () => undefined, indoor: () => undefined, setHush: () => undefined, prepareMotif: () => undefined, motif: () => undefined, cutMotif: () => undefined,
      // The scene's sound, as far as the scare reaches it.
      coldStart: () => undefined, coldUnlocked: () => false, coldPrepare: () => false, coldReady: () => false, coldGutterAt: () => undefined, coldFrame: (f: { playing: boolean }) => void fed.push(f.playing),
      coldBeat: () => undefined, coldMix: () => ({ ...COLD_MIX }), coldMaster: () => null, unlock: () => undefined, fadeWorld: () => undefined,
      // As the scene's sound: nothing is played or held once the scene's sound has ended.
      coldEnd: () => void sound.push("end"),
      coldTear: (l: number) => void (sound.includes("end") || sound.push(`tear ${l}`)),
      coldDuck: (s: number) => void (sound.includes("end") || sound.push(`duck ${s}`)),
      coldCrackle: (l: number) => void (sound.includes("end") || sound.push(`crackle ${l}`)),
      coldRoar: (l: number) => void (sound.includes("end") || sound.push(`roar ${l}`)),
      coldSwell: () => void swells.push("swell"),
      coldZip: () => void swells.push("zip"),
      coldRoarPlan: () => undefined,
    },
  };
  return { host, live, sound, swells, fed };
}

function scripted(at: Record<number, SceneBeat[]> = {}) {
  let frame = 0;
  const director: SceneDirector = {
    stage: { creature: null, fade: 1, card: null, eye: { x: 0, y: 0, z: 0 } },
    step: () => at[frame++] ?? [],
    state: () => ({ phase: "wait", played: 0, visits: 0, on: null, distance: null, fade: 0, searching: null, how: null, record: [], calm: false }),
    next: () => undefined,
  };
  const heard: ColdBeat[] = [];
  return { heard, scene: { director: () => director, listeners: [(b: ColdBeat) => void heard.push(b)] } };
}

const state = (tick: number, players: Map<number, Walker> = new Map()): WalkState => ({ tick, players, nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });
const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });

/** The real scare on the scene's score in use, its frames and layers stood in for, on hand time; what it is handed is kept. */
function realScare(time: ReturnType<typeof handTime>, decoded = 52) {
  const shown: string[] = [];
  const disposed: string[] = [];
  const handed: ColdScareDeps[] = [];
  let made: Scare | null = null;
  const frames = { count: 52, decoded, width: 640, height: 360, failed: false, step: () => undefined, image: (i: number) => (i < decoded ? `img${i}` : null), dispose: () => void disposed.push("frames") };
  const layers = {
    show: (l: ScareLook) => void shown.push(l.black ? "black" : l.static > 0 ? "static" : l.solid ? "solid" : l.tint !== null ? "R" : "T"),
    clear: () => void shown.push("clear"),
    size: () => undefined,
    warm: () => undefined,
    composite: () => undefined,
    dispose: () => void disposed.push("layers"),
  };
  const maker = (d: ColdScareDeps): Scare => {
    handed.push(d);
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    made = createScare({ url: "clip.mp4", doc: doc as never, win: win as never, score: coldScore, calm: () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true, sounds: d.sounds, gains: d.gains, ...(d.gainPlans === undefined ? {} : { gainPlans: d.gainPlans }), duck: d.duck, game: d.game, now: time.now, later: time.later, frames: frames as never, layers: layers as never });
    return made;
  };
  return { maker, shown, disposed, handed, scare: () => made };
}

describe("the cold open's side with its scare", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setColdScore(COLD_SCORE);
    delete (globalThis as { __portAshtonCold?: unknown }).__portAshtonCold;
  });

  /** A side whose director brings the lull at `lullAt` and the catch at `catchAt` (frames), on hand time, a frame a sixtieth of a second. */
  function sideWith(maker: ((d: ColdScareDeps) => Scare | null) | null, time: ReturnType<typeof handTime>, o: { lullAt?: number; catchAt?: number; h?: ReturnType<typeof hooks> } = {}) {
    const { host, live, sound, swells, fed } = fakeHost();
    const beats: Record<number, SceneBeat[]> = {};
    if (o.lullAt !== undefined) beats[o.lullAt] = [{ kind: "lull" }];
    beats[o.catchAt ?? 1] = [...(beats[o.catchAt ?? 1] ?? []), { kind: "catch", x: 5, z: 6 }];
    const s = scripted(beats);
    const h = o.h ?? hooks();
    /** When (hand time) each beat was heard. */
    const stamps: number[] = [];
    const side = createColdOpenSide(host as never, WALK_SIDE, h, { ...s.scene, listeners: [...s.scene.listeners, () => void stamps.push(time.now())], scare: maker }, time.later);
    const players = new Map([[1, walker()]]);
    let tick = 0;
    /** `n` frames, each a sixtieth of a second of hand time (or `1 / fps`). */
    const frames = (n: number, fps = 60): void => {
      for (let i = 0; i < n; i++, tick++) {
        time.advance(1000 / fps);
        side.beforeSync(undefined as never, state(tick, players), 1, 1 / fps);
        side.afterSync(undefined as never, state(tick, players), 1, walker(), null);
      }
    };
    side.atRest();
    return { side, frames, heard: s.heard, stamps, h, live, host, sound, swells, fed };
  }

  it("stands the scare's clock and the sound still while the controls are held before the catch, though a touch player is engaged", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 1, catchAt: 100_000 });
    s.frames(31);
    s.live.suppressed = true;
    // The frame that tells it is the last whose time it has, as in a pause.
    s.frames(1);
    const left = r.scare()!.endsIn("build")!;
    expect(left).toBeGreaterThan(2);
    s.frames(60);
    expect(r.scare()!.endsIn("build")).toBe(left);
    expect(s.fed.slice(-60)).toEqual(Array(60).fill(false));
    s.live.suppressed = false;
    s.frames(10);
    expect(r.scare()!.endsIn("build")).toBeLessThan(left);
    expect(s.fed.at(-1)).toBe(true);
    s.side.dispose();
  });

  it("runs the scare's clock to its end from the catch on, which holds the controls itself, and stands it still in a pause", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time);
    s.frames(2);
    expect(s.live.suppressed).toBe(true);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    s.frames(20);
    const at = r.scare()!.readout().frame!;
    expect(at).toBeGreaterThan(5);
    expect(s.fed.at(-1)).toBe(true);
    s.live.engaged = false;
    s.frames(60);
    expect(r.scare()!.readout().frame).toBe(at);
    expect(s.fed.at(-1)).toBe(false);
    s.live.engaged = true;
    s.frames(240);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    s.side.dispose();
  });

  it("makes the scare as its session starts, handing it the scene's sounds, its duck and the game's canvas", () => {
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time);
    expect(r.handed.length).toBe(1);
    expect(Object.keys(r.handed[0]!.sounds)).toEqual(["tear", "crackle"]);
    expect(Object.keys(r.handed[0]!.gains)).toEqual(["roar"]);
    r.handed[0]!.sounds.tear!(0.5);
    r.handed[0]!.sounds.crackle!(0.4);
    r.handed[0]!.gains.roar!(1);
    r.handed[0]!.duck(0.25);
    expect(s.sound).toEqual(["tear 0.5", "crackle 0.4", "roar 1", "duck 0.25"]);
    expect(r.handed[0]!.game).toBe(s.host.canvas);
    s.side.dispose();
  });

  it("plays the build from the lull, then on the sting black, the first frame and the hit together, with the finish's end; the end 3.5 s after the sting", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 2, catchAt: 200 });
    s.frames(3);
    expect(r.scare()!.readout()).toMatchObject({ section: "build", frame: 0 });
    expect(r.shown).toEqual(["R"]);
    // The build plays on through the lull (it ends at its frame 107, 3.6 s).
    s.frames(120);
    expect(r.shown).toContain("T");
    s.frames(80);
    // The catch came at frame 200: the finish's warnings before the sting.
    expect(s.heard.map((b) => b.kind)).toEqual(["lull", "catch"]);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    // The finish's end with it: its section's 57 frames (1.9 s), as the scare's score has them.
    expect(s.heard.at(-1)).toEqual({ kind: "sting", finish: true, end: expect.closeTo(1.9, 9) });
    expect(r.scare()!.readout()).toMatchObject({ section: "finish" });
    expect(r.shown).toContain("black");
    const sting = time.now();
    // Played: the black beat at the finish's last frame (after the patterned stretch), the end 1.6 s after it.
    while (!s.heard.some((b) => b.kind === "black")) s.frames(1);
    expect(time.now() - sting).toBeGreaterThanOrEqual(1900 - 1000 / 60);
    expect(time.now() - sting).toBeLessThanOrEqual(1900 + 2000 / 60);
    expect(s.h.end).not.toHaveBeenCalled();
    s.frames(Math.ceil(CATCH_BLACK_MS / (1000 / 60)) + 1);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    const endAfter = time.now() - sting;
    expect(endAfter).toBeGreaterThanOrEqual(3500 - 1000 / 60);
    expect(endAfter).toBeLessThanOrEqual(3500 + 4000 / 60);
    // The scene's own black is under the held black: the layers keep it to the session's end.
    expect(r.shown.at(-1)).toBe("black");
    expect(r.disposed).toEqual([]);
    s.side.dispose();
    expect(r.disposed).toEqual(["frames", "layers"]);
  });

  it("plays the warnings before the sting where the scare knows it ahead, and cuts the build short where the catch comes early", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 1, catchAt: 60 });
    s.frames(61);
    // Frames of a thirtieth from the lull: the catch at about 30, its sting expected at about 40.5: -10 is about 30.5.
    const seen: string[] = [];
    while (!s.heard.some((b) => b.kind === "sting")) {
      s.frames(1);
      const ro = r.scare()!.readout();
      seen.push(`${ro.section}:${ro.frame}`);
    }
    expect(seen).toContain("finish:-10");
    expect(seen).toContain("finish:-6");
    expect(seen).toContain("finish:-3");
    s.frames(10);
    // The build is over: its frames 41 on are never shown.
    for (let i = 0; i < 120; i++) {
      s.frames(1);
      expect(r.scare()!.readout().section).toBe("finish");
    }
    s.side.dispose();
  });

  it("asks for the swell at the lull and the bright swell at the catch where the scare plays its full variant, and says the sting is calm where it plays its calm one", () => {
    for (const calm of [false, true]) {
      vi.stubGlobal("matchMedia", () => ({ matches: calm }));
      const time = handTime();
      const r = realScare(time);
      const s = sideWith(r.maker, time, { lullAt: 2, catchAt: 60 });
      s.frames(3);
      expect(s.swells, `${calm}`).toEqual(calm ? [] : ["swell"]);
      while (!s.heard.some((b) => b.kind === "catch")) s.frames(1);
      expect(s.swells, `${calm}`).toEqual(calm ? [] : ["swell", "zip"]);
      while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
      expect(s.swells, `${calm}`).toEqual(calm ? [] : ["swell", "zip"]);
      expect(s.heard.at(-1), `${calm}`).toEqual(calm ? { kind: "sting", finish: true, calm: true, end: expect.closeTo(0.5, 9) } : { kind: "sting", finish: true, end: expect.closeTo(1.9, 9) });
      // The roar held at full on the finish's first frame.
      expect(s.sound, `${calm}`).toContain("roar 1");
      s.side.dispose();
    }
    // No scare, no swell.
    const time = handTime();
    const none = sideWith(() => null, time, { lullAt: 2, catchAt: 60 });
    none.frames(3);
    expect(none.swells).toEqual([]);
    while (!none.heard.some((b) => b.kind === "catch")) none.frames(1);
    expect(none.swells).toEqual([]);
    none.side.dispose();
  });

  /**
   * The scene to its sting at 60 frames a second, then `then` (handed the side, the time, the sting's own moment and the scare: frames
   * at `fps`, pauses, stalls); when the scene ended, from the sting (ms).
   */
  function endAfter(
    fps: number,
    then: (s: ReturnType<typeof sideWith>, time: ReturnType<typeof handTime>, sting: number, scare: Scare) => void,
  ): { ended: number; s: ReturnType<typeof sideWith> } {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time);
    s.frames(2);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    // The sting's own moment (its timer, inside a frame's time).
    const sting = s.stamps[s.heard.findIndex((b) => b.kind === "sting")]!;
    let ended = Number.NaN;
    s.h.end.mockImplementation(() => void (ended = time.now() - sting));
    then(s, time, sting, r.scare()!);
    for (let k = 0; k < 20 * fps && Number.isNaN(ended); k++) s.frames(1, fps);
    return { ended, s };
  }
  /** The finish's 1.9 s and the black's 1.6 s. */
  const PLAYED = 1900 + CATCH_BLACK_MS;
  /**
   * Plays on at `fps` until `at` ms after the sting, and says where the scene is as the pause or the stall begins: the score's frame
   * the time since the sting is on (nothing has been paused before it), and the scare's own section and frame on screen.
   */
  const playTo = (side: ReturnType<typeof sideWith>, time: ReturnType<typeof handTime>, sting: number, scare: Scare, fps: number, at: number): { frame: number; shown: number | null; section: string | null } => {
    while (time.now() - sting < at) side.frames(1, fps);
    const ro = scare.readout();
    return { frame: Math.floor(((time.now() - sting) / 1000) * 30 + 1e-6), shown: ro.frame, section: ro.section };
  };
  /** Where each pause and stall begins: in the patterned stretch (frames 30 to 56) or in the black (57 to the card's beat, 105). */
  const WHERE = [["the patterned stretch", 1300, 30, 56], ["the black", 2600, 57, 104]] as const;
  const begun: string[] = [];
  // Where each began, written out for a report where asked (a file named by `SCARE_FRAMES_TO`).
  afterAll(() => {
    const to = process.env["SCARE_FRAMES_TO"];
    if (to !== undefined) writeFileSync(to, `${begun.join("\n")}\n`);
  });

  for (const fps of [60, 30, 20, 15]) {
    it(`ends the scene 3.5 s of play after the sting, at the end of the black's 1.6 s, at ${fps} frames a second, and cuts the finish's sound there`, () => {
      const { ended, s } = endAfter(fps, () => undefined);
      expect(s.heard.filter((b) => b.kind === "black").length).toBe(1);
      expect(ended).toBeGreaterThanOrEqual(PLAYED - 1);
      expect(ended).toBeLessThanOrEqual(PLAYED + 1000 / fps + 1);
      // Whatever of the blast is left is cut at the card's beat, at once.
      expect(s.sound.at(-1)).toBe("roar 0");
      s.side.dispose();
    });

    for (const [where, at, first, last] of WHERE) {
      it(`holds the black's end through a pause in ${where} for as long as the pause, as the fade under it is held (${fps} frames a second)`, () => {
        const { ended, s } = endAfter(fps, (side, time, sting, scare) => {
          const was = playTo(side, time, sting, scare, fps, at);
          begun.push(`pause in ${where} at ${fps} fps: frame ${was.frame} (on screen ${was.section}:${was.shown})`);
          // Begun where it says: inside the pattern's frames, or in the black (its held frame on screen, the finish ended).
          expect(was.frame, `${fps}`).toBeGreaterThanOrEqual(first);
          expect(was.frame, `${fps}`).toBeLessThanOrEqual(last);
          expect(was.section).toBe("finish");
          if (first >= 57) expect([was.shown, side.heard.filter((b) => b.kind === "black").length]).toEqual([57, 1]);
          else expect(side.heard.some((b) => b.kind === "black")).toBe(false);
          side.live.engaged = false;
          side.frames(Math.round(2 * fps), fps);
          side.live.engaged = true;
        });
        // The 2 s held, and at most a frame either side of it (the pause begins and ends on a frame).
        expect(ended).toBeGreaterThanOrEqual(PLAYED + 2000 - 1000 / fps - 1);
        expect(ended).toBeLessThanOrEqual(PLAYED + 2000 + 2 * (1000 / fps) + 1);
        s.side.dispose();
      });

      it(`counts a stall in ${where} as time played, as the audio clock does (${fps} frames a second)`, () => {
        const { ended, s } = endAfter(fps, (side, time, sting, scare) => {
          const was = playTo(side, time, sting, scare, fps, at);
          begun.push(`stall in ${where} at ${fps} fps: frame ${was.frame} (on screen ${was.section}:${was.shown})`);
          expect(was.frame, `${fps}`).toBeGreaterThanOrEqual(first);
          expect(was.frame, `${fps}`).toBeLessThanOrEqual(last);
          // No frame for 0.4 s: the page's time and the audio clock go on.
          time.advance(400);
        });
        expect(ended).toBeGreaterThanOrEqual(PLAYED - 1);
        expect(ended).toBeLessThanOrEqual(PLAYED + 1000 / fps + 1);
        s.side.dispose();
      });
    }
  }

  it("holds the finish on Escape: the frame stays and the end waits for play", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time);
    s.frames(2);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    s.frames(6);
    const at = r.scare()!.readout().frame;
    s.live.engaged = false;
    s.frames(600);
    expect(r.scare()!.readout().frame).toBe(at);
    expect(s.heard.map((b) => b.kind)).not.toContain("black");
    expect(s.h.end).not.toHaveBeenCalled();
    s.live.engaged = true;
    // The rest of the finish (to frame 57) and the held black's 1.6 s.
    s.frames(240);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    s.side.dispose();
  });

  it("under reduced motion plays no build and ends 2.1 s after the sting", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 2, catchAt: 60 });
    s.frames(61);
    expect(r.shown).toEqual([]);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    const sting = time.now();
    expect(r.shown).toEqual(["solid"]);
    while (!s.heard.some((b) => b.kind === "black")) s.frames(1);
    // The still for half a second, then black, and the end 1.6 s after.
    expect(time.now() - sting).toBeGreaterThanOrEqual(500 - 1000 / 60);
    expect(time.now() - sting).toBeLessThanOrEqual(500 + 2000 / 60);
    s.frames(Math.ceil(CATCH_BLACK_MS / (1000 / 60)) + 1);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    expect(r.shown).toEqual(["solid", "black"]);
    s.side.dispose();
  });

  it("is bounded where frames stop after the sting: its end, half a second of play, then the held black", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const s = sideWith(r.maker, time);
    s.frames(2);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    // No frame after the sting: a hidden page's frames stop, as a stall's.
    time.advance(1900 + 500 - 20);
    expect(s.heard.map((b) => b.kind)).not.toContain("black");
    time.advance(40);
    expect(s.heard.map((b) => b.kind)).toContain("black");
    time.advance(CATCH_BLACK_MS);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    s.side.dispose();
  });

  it("gives a held duck back as the session goes before the sting, before the scene's sound ends", () => {
    const time = handTime();
    const held = { name: "build", anchor: "lull", cues: [{ at: 0, states: [{ duck: 0.4 }], held: true }] };
    const finish = { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] };
    expect(setColdScore({ sections: [held, finish], calm: [finish] })).toEqual([]);
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 1, catchAt: 500 });
    s.frames(3);
    expect(s.sound).toEqual(["duck 0.4"]);
    s.side.dispose();
    expect(s.sound).toEqual(["duck 0.4", "duck 1", "end"]);
  });

  it("with no file, is the old catch exactly: no scare, the end the held black's 1.6 s after the sting", () => {
    const time = handTime();
    const s = sideWith(() => null, time);
    s.frames(2);
    time.advance(CATCH_STRIKE_MS);
    expect(s.heard).toEqual([{ kind: "catch", x: 5, z: 6 }, { kind: "sting" }]);
    time.advance(CATCH_BLACK_MS);
    expect(s.h.end).toHaveBeenCalledTimes(1);
    s.side.dispose();
    const none = sideWith(null, time);
    none.frames(2);
    time.advance(CATCH_STRIKE_MS + CATCH_BLACK_MS);
    expect(none.h.end).toHaveBeenCalledTimes(1);
    none.side.dispose();
  });

  it("lets the scare go by every way out: the session's going (before or after the sting), and the party path with or without the card", () => {
    const time = handTime();
    const r = realScare(time);
    sideWith(r.maker, time).side.dispose();
    expect(r.disposed).toEqual(["frames", "layers"]);
    // Mid-finish: the catch goes first, so the scare's last word starts no fall and ends no scene.
    const m = realScare(time);
    const s = sideWith(m.maker, time);
    s.frames(2);
    while (!s.heard.some((b) => b.kind === "sting")) s.frames(1);
    s.side.dispose();
    expect(m.disposed).toEqual(["frames", "layers"]);
    time.advance(60_000);
    expect(s.heard.map((b) => b.kind)).toEqual(["catch", "sting"]);
    expect(s.h.end).not.toHaveBeenCalled();
    for (const engaged of [true, false]) {
      const p = realScare(time);
      const h = hooks();
      const t = sideWith(p.maker, time, { catchAt: 1000, h });
      t.live.engaged = engaged;
      h.party.mockImplementation(() => true);
      t.frames(1);
      time.advance(30_000);
      expect(h.end.mock.calls.length + h.endBare.mock.calls.length).toBe(1);
      expect(p.disposed).toEqual(["frames", "layers"]);
      t.side.dispose();
    }
  });

  it("says the scare's section and frame and its frames' readiness on the hook, takes a score for the next play, and gives the picture as a stream", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time, 10);
    const g = globalThis as { __portAshtonCold?: { state(): Record<string, unknown> | null; scare(s?: unknown): unknown; picture(on?: boolean): unknown } };
    const s = sideWith(r.maker, time, { lullAt: 1, catchAt: 500 });
    s.frames(3);
    expect(g.__portAshtonCold!.state()).toMatchObject({ scare: { section: "build", frame: 0, ready: false, decoded: 10, frames: 52 } });
    // The score: a copy of the one in use; a bad one refused whole; a good one taken for the next play.
    expect(g.__portAshtonCold!.scare()).toEqual(COLD_SCORE);
    const refused = g.__portAshtonCold!.scare({ sections: [], calm: [] }) as { refused: string[] };
    expect(refused.refused.join()).toMatch(/finish/);
    expect(coldScore().score).toEqual(COLD_SCORE);
    const one = { sections: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }], calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }] };
    expect(g.__portAshtonCold!.scare(one)).toEqual(one);
    expect(coldScore().score).toEqual(one);
    // This play goes on with the score it began with: its frame 34, a glimpse.
    s.frames(68);
    expect(g.__portAshtonCold!.state()).toMatchObject({ scare: { section: "build" } });
    // The picture: the scare's, asked for and stopped.
    const asked: boolean[] = [];
    const scare = r.scare()!;
    const real = scare.picture.bind(scare);
    scare.picture = (on: boolean) => (asked.push(on), on ? ({ id: "stream" } as unknown as MediaStream) : real(false));
    expect(g.__portAshtonCold!.picture()).toEqual({ id: "stream" });
    expect(g.__portAshtonCold!.picture(false)).toBeNull();
    expect(asked).toEqual([true, false]);
    s.side.dispose();
    // With no scare: none on the hook.
    const n = sideWith(null, time);
    n.frames(1);
    expect(g.__portAshtonCold!.state()).toMatchObject({ scare: { section: null, frame: null, ready: false, decoded: 0, frames: 0, pictureLit: null } });
    expect(g.__portAshtonCold!.picture()).toBeNull();
    n.side.dispose();
  });

  it("keeps a log of the scare's sound on the hook only while asked: each screen frame's time, frame, frames passed, sounds, duck, swell and roar", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const r = realScare(time);
    const g = globalThis as { __portAshtonCold?: { sounds(on?: boolean): unknown[] | null } };
    const s = sideWith(r.maker, time, { lullAt: 2, catchAt: 500 });
    (s.host.ambient as Record<string, unknown>).coldLevels = () => ({ audio: 7, swell: 0.25, roar: 0 });
    s.frames(3);
    // Not asked: nothing kept.
    expect(g.__portAshtonCold!.sounds()).toEqual([]);
    expect(g.__portAshtonCold!.sounds(true)).toEqual([]);
    s.frames(80);
    const log = g.__portAshtonCold!.sounds() as { t: number; audio: number; section: string | null; frame: number | null; passed: number; sounds: { name: string; level: number }[]; duck: number; swell: number; roar: number }[];
    expect(log.length).toBe(80);
    expect(log[0]).toMatchObject({ audio: 7, section: "build", duck: 1, swell: 0.25, roar: 0 });
    // Sixty screen frames a second: a score frame passed every other one.
    expect(log.reduce((n, e) => n + e.passed, 0)).toBe(40);
    // The glimpse at the build's frame 34: its tear and crackle, in the entry for the screen frame that played them.
    const glimpse = log.find((e) => e.sounds.some((x) => x.name === "crackle"))!;
    expect(glimpse.frame).toBe(34);
    expect(glimpse.sounds.map((x) => x.name)).toEqual(["tear", "crackle"]);
    // The last 300 at most.
    s.frames(400);
    expect(g.__portAshtonCold!.sounds()!.length).toBe(300);
    // Stopped: what was kept is given, and nothing more is kept.
    expect(g.__portAshtonCold!.sounds(false)!.length).toBe(300);
    s.frames(5);
    expect(g.__portAshtonCold!.sounds()).toEqual([]);
    s.side.dispose();
    // With no scare: none.
    const n = sideWith(null, time);
    n.frames(1);
    expect(g.__portAshtonCold!.sounds(true)).toBeNull();
    n.side.dispose();
  });

  it("plays a score handed to the hook before the lull on this session's scare, and one handed after it on the next session's", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const g = globalThis as { __portAshtonCold?: { state(): Record<string, unknown> | null; scare(s?: unknown): unknown } };
    const black = { name: "build", anchor: "lull", cues: [{ at: 0, states: [{ black: true }], held: true }] };
    const finish = { name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] };
    const r = realScare(time);
    const s = sideWith(r.maker, time, { lullAt: 5, catchAt: 500 });
    s.frames(2);
    // Before the lull: taken for this session's scare.
    expect(g.__portAshtonCold!.scare({ sections: [black, finish], calm: [finish] })).toEqual({ sections: [black, finish], calm: [finish] });
    s.frames(6);
    expect(r.shown).toEqual(["black"]);
    // After the lull: this scare plays on with it; the next session's would take the new one.
    g.__portAshtonCold!.scare(COLD_SCORE);
    s.frames(30);
    expect(r.shown).toEqual(["black"]);
    s.side.dispose();
  });

  it("says nothing of a scare on a hook whose source has none", () => {
    const hook = coldDebug({ director: () => scripted().scene.director(), player: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), eye: () => ({ x: 0, y: 0, z: 0 }), home: () => null, route: () => null });
    expect(hook.state()).toMatchObject({ scare: { section: null, frame: null, ready: false, decoded: 0, frames: 0 } });
    expect(hook.picture()).toBeNull();
  });
});

describe("the cold-open game and its scare", () => {
  afterEach(() => {
    delete (globalThis as { __portAshtonCold?: unknown }).__portAshtonCold;
  });

  it("makes the scare only when a session's side starts, once a session, and lets it go with the session", () => {
    const time = handTime();
    const r = realScare(time);
    const factory = vi.fn(r.maker);
    const game = coldOpenGame(hooks(), null, undefined, factory);
    expect(factory).not.toHaveBeenCalled();
    const { host } = fakeHost();
    const side = game.side(host as never);
    expect(factory).toHaveBeenCalledTimes(1);
    side.dispose();
    expect(r.disposed).toEqual(["frames", "layers"]);
    game.side(host as never).dispose();
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

describe("the cold open's scare and the game's picture", () => {
  it("reads the game's picture from the lull until the build's last torn frame, and lets it go there, before the catch", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const time = handTime();
    const log: string[] = [];
    const { doc } = fakeDoc();
    const { win } = fakeWin();
    const layers = { show: () => undefined, clear: () => undefined, size: () => undefined, warm: () => undefined, fit: () => undefined, composite: () => undefined, dispose: () => undefined };
    const frames = { count: 52, decoded: 52, width: 640, height: 360, failed: false, step: () => undefined, image: () => null, dispose: () => undefined };
    const feed = { image: () => null, width: 0, height: 0, dispose: () => void log.push(`let go ${time.now()}`) };
    const scare = createScare({ url: "u", doc: doc as never, win: win as never, score: coldScore, calm: () => false, game: { width: 1280, height: 720 } as never, now: time.now, later: time.later, frames: frames as never, layers: layers as never, makeFeed: () => (log.push(`made ${time.now()}`), feed as never) });
    scare.step(true);
    scare.anchor("lull");
    expect(log).toEqual(["made 0"]);
    // The build's last torn frame is its 105th; it ends at 107 (3.6 s): let go on the first frame past it.
    for (let k = 0; k < 6 * 60; k++) {
      time.advance(1000 / 60);
      scare.step(true);
    }
    expect(log.length).toBe(2);
    const at = Number(log[1]!.split(" ")[2]);
    expect(at).toBeGreaterThan((105 * 1000) / 30);
    expect(at).toBeLessThanOrEqual((107 * 1000) / 30 + 1000 / 60 + 1e-6);
    vi.unstubAllGlobals();
    scare.dispose();
  });
});

describe("the cold open's distortion and the captions", () => {
  it("never draws over the HUD on the last's split frames: the picture's own layers lie under it, and nothing opaque over it in the hold", async () => {
    const { FakeEl } = await import("../scare/fakeDom.js");
    const { createScareLayers, SCARE_Z } = await import("../../src/game/scare/layers.js");
    const { doc, body, made } = fakeDoc();
    const container = new FakeEl("div");
    const game = new FakeEl("canvas");
    game.width = 1280;
    game.height = 720;
    /** The HUD, its caption in it. */
    const hud = new FakeEl("div");
    body.append(container);
    container.append(game, hud);
    const picture = { image: () => game, width: 1280, height: 720 };
    const layers = createScareLayers(doc as never, SCARE_Z, picture as never, { under: game as never });
    const el = (name: string) => made.find((e) => e.getAttribute("data-scare") === name)!;
    const over = ["tint", "light", "black", "clip"].map(el);
    // The picture's own lie between the game and the HUD, stacked in the page's order.
    expect(container.children.indexOf(hud)).toBeGreaterThan(container.children.indexOf(el("edge")));
    const parts = coldScore().full;
    const seen7 = parts.find((p) => p.name === "seen7")!;
    const build = parts.find((p) => p.name === "build")!;
    let splits = 0;
    for (const l of seen7.looks) {
      layers.show(l!, null);
      if (l!.split > 0) splits++;
      // Over the HUD: nothing at all on the last's own frames.
      for (const e of over) expect(e.style.visibility, `${e.getAttribute("data-scare")}`).not.toBe("visible");
    }
    expect(splits).toBe(seen7.looks.length);
    // The build's frames over it: only the blends (the tint, the light, a glimpse screened), never the black.
    for (const l of build.looks) {
      if (l === null) continue;
      layers.show(l, { width: 640, height: 360 } as never);
      expect(el("black").style.visibility).not.toBe("visible");
      expect(el("torn").parent).toBe(container);
    }
    layers.dispose();
  });
});
