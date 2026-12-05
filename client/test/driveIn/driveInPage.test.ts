/**
 * The page from the cold open's end to the drive in's first frame, and out of it again: the real page, title card, game, session, side and
 * sound, with the shell's steps run by hand in its own order (the opening, the game, the sound, the side, the launch).
 */
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { fakeCtx, param } from "@csarkosh/engine/testing/fakeAudio";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { createForest } from "@csarkosh/engine/sim/forest";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { EMPTY_GAME } from "../../src/game.js";
import { CAR_HELD } from "../../src/game/car/carHeld.js";
import { VIEW_SCRIPT } from "../../src/game/car/viewKeys.js";
import { COLD_LOOK } from "../../src/game/coldOpen/coldGame.js";
import type { ColdOpenHooks } from "../../src/game/coldOpen/coldOpen.js";
import { CARD_BLACK_MS, CARD_MS } from "../../src/game/coldOpen/titleCard.js";
import { DRIVE_LOOK } from "../../src/game/driveIn/driveInGame.js";
import type { DriveInHooks } from "../../src/game/driveIn/driveInSide.js";
import { driveBed } from "../../src/game/driveIn/driveMusic.js";
import { DRIVE_LINES, HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { modelsAhead } from "../../src/game/town/modelsAhead.js";
import { PERSON_MODELS } from "../../src/game/town/people.js";
import { CAR_MODEL } from "../../src/game/car/carParts.js";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import "../../src/assets.js";
import { AWAY, resetAway } from "../../src/game/town/away.js";
import { STILL_LOADING } from "../../src/game/words.js";
import { filmTurn } from "../../src/game/filmTurn.js";
import { playSound } from "../../src/game/playSound.js";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../../src/page.js";
import { driveRun } from "../../src/sim/car/driveRun.js";
import type { Car } from "../../src/sim/car/types.js";

const cold = vi.hoisted(() => ({ hooks: null as ColdOpenHooks | null, filesIn: null as (() => void) | null, spare: null as (() => boolean) | null }));
vi.mock("../../src/game/coldOpen/coldGame.js", async (original) => {
  const real = await original<typeof import("../../src/game/coldOpen/coldGame.js")>();
  return { ...real, coldOpenGame: (...args: Parameters<typeof real.coldOpenGame>) => ((cold.hooks = args[0]), (cold.filesIn = args[4] ?? null), (cold.spare = args[5] ?? null), real.coldOpenGame(...args)) };
});

// What the page gives the drive in's game and the hand-off, to call them by hand.
const drive = vi.hoisted(() => ({ hooks: null as DriveInHooks | null, cut: null as (() => void) | null }));
vi.mock("../../src/game/driveIn/driveInGame.js", async (original) => {
  const real = await original<typeof import("../../src/game/driveIn/driveInGame.js")>();
  return { ...real, driveInGame: (...args: Parameters<typeof real.driveInGame>) => ((drive.hooks = args[0]), real.driveInGame(...args)) };
});
vi.mock("../../src/game/coldOpen/handOff.js", async (original) => {
  const real = await original<typeof import("../../src/game/coldOpen/handOff.js")>();
  return { ...real, createHandOff: (deps: Parameters<typeof real.createHandOff>[0]) => ((drive.cut = deps.cut ?? null), real.createHandOff(deps)) };
});

// The runs asked of the worlds since a test cleared it: the first ask of one is the one that works it out, the rest read what was kept.
const runs = vi.hoisted(() => ({ asked: new Set<string>(), firsts: [] as string[] }));
vi.mock("../../src/sim/car/driveRun.js", async (original) => {
  const real = await original<typeof import("../../src/sim/car/driveRun.js")>();
  return {
    ...real,
    driveRun: (seed: number, seconds: number) => {
      const key = `${seed}:${seconds}`;
      if (!runs.asked.has(key)) runs.firsts.push(key);
      runs.asked.add(key);
      return real.driveRun(seed, seconds);
    },
  };
});

const TOKEN = "wall-shade";
const SEED = seedFromToken(TOKEN);
const forest = createForest(SEED);
const run = driveRun(SEED, HANDOVER_S)!;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  VIEW_SCRIPT.set(null);
  VIEW_SCRIPT.lockKeys(false);
  resetAway("free");
  CAR_HELD.on = false;
  playSound.free();
  playSound.drop();
  filmTurn.end();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The page with the cold open played to its card, and the session under the card made as the shell makes it. */
function carded(listen?: (type: string, fn: () => void) => void, during: () => void = () => undefined) {
  const doc = installStandInDom();
  if (listen !== undefined) vi.spyOn(doc as unknown as { addEventListener(t: string, f: () => void): void }, "addEventListener").mockImplementation(listen);
  let contexts = 0;
  vi.stubGlobal("AudioContext", function () {
    contexts++;
    const { ctx } = fakeCtx();
    const oscillator = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => Object.assign(oscillator(), { detune: param(0) as unknown as AudioParam });
    let state = "running";
    const to = (next: string) => () => ((state = next), Promise.resolve());
    const made = Object.assign(ctx as unknown as object, { resume: to("running"), suspend: to("suspended"), close: to("closed"), addEventListener: () => undefined, removeEventListener: () => undefined });
    Object.defineProperty(made, "state", { get: () => state, configurable: true });
    return made;
  });
  vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  const restart = vi.fn();
  vi.stubGlobal("window", Object.assign(doc.window, { dispatchEvent: restart }));
  vi.stubGlobal("PopStateEvent", class {});
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no files here")));
  vi.stubGlobal("location", { href: `http://localhost:5174/game/${TOKEN}`, search: "", pathname: `/game/${TOKEN}` });
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
  // The page's calls to the session's sound, whose owner each is for, and how many contexts there then were.
  const log: string[] = [];
  let scene: unknown = null;
  for (const call of ["hold", "free", "on"] as const) {
    const real = playSound[call].bind(playSound);
    vi.spyOn(playSound, call).mockImplementation((owner?: unknown) => {
      if (owner !== undefined) scene = owner;
      real(owner);
      log.push(`${call} ${owner === undefined ? "card" : "scene"} ${contexts}`);
    });
  }
  const page = createPortAshtonPage({ telemetry: { event: () => undefined }, lobby: null, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null } as never);
  page.played();
  expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
  const old = PORTASHTON_PAGE.game.audio();
  cold.hooks!.started();
  during();
  cold.hooks!.catchBegun();
  cold.hooks!.end();
  // The shell: the old session goes, then the new one's opening, its game, its sound and its side, in this order.
  old.dispose();
  const opening = page.openingFor(undefined as never, false)!;
  const game = PORTASHTON_PAGE.game;
  expect(game.look).toBe(DRIVE_LOOK);
  const bus = game.audio();
  const heard: (string | null)[] = [];
  const input = { engaged: false, suppressed: false, setSuppressed: () => undefined, setLook: () => undefined };
  const nothing = (): undefined => undefined;
  const hud = { setHorn: nothing, setSport: nothing, setDrive: nothing, setLampKind: nothing, setReveal: nothing, setPrompt: nothing, setMap: nothing, setDark: nothing, setBlur: nothing, setWet: nothing, setSpeech: nothing, flash: nothing, setHeard: (l: string | null) => void heard.push(l) };
  const own = { ...hud };
  const side = game.side({
    made: nothing, seed: SEED, base: { hour: 11, weather: DRIVE_LOOK.weather }, appliedHour: 11, appliedWeather: DRIVE_LOOK.weather, renderer: { setView: nothing }, touchStart: false, debugOn: false,
    touchModel: { interactDown: nothing, interactUp: nothing }, input, hud, ambient: bus, activeWorld: null,
  } as never);
  const session = game.host(undefined as never, SEED, () => 0, { levelId: forest.levelId, forest, mode: "walk" } as never);
  side.hostStarted(session);
  side.atRest();
  side.worldIn(session.world);
  let seq = 0;
  const frame = (): void => {
    vi.advanceTimersByTime(1000 * TICK_DT);
    side.beforeTicks();
    const me = session.world.state.players.get(session.localEntityId)!;
    const cmd = side.command({ seq: ++seq, yaw: me.yaw, pitch: 0, moveX: 0, moveZ: 0, buttons: 0 }, me, session.world);
    session.tick(cmd);
    side.beforeSync(session.world, session.world.state, session.localEntityId, TICK_DT);
    side.afterSync(session.world, session.world.state, session.localEntityId, me, cmd);
  };
  const took = { mouse: true };
  // The renderer of this session, which is not made here, has all it waits for.
  AWAY.stands = true;
  opening.launched({ ready: Promise.resolve(), cover: () => () => void log.push("uncovered"), engage: () => Promise.resolve((input.engaged = took.mouse)) } as never);
  const card = () => doc.body.querySelector("div.cold-card");
  return { restart, opening, game, doc, page, side, session, car: session.world.state.cars[0] as Car, bus, input, hud, own, heard, log, frame, took, card, stored, scene: () => scene, contexts: () => contexts };
}

describe("the cut from the card to the drive in", () => {
  it("begins the scene in the cut itself: nothing is heard or moves under the card, and the next frame is the car's at its speed", async () => {
    const p = carded();
    expect(p.log).toEqual(["hold card 0", "hold scene 0"]);
    const from = performance.now();
    for (let i = 0; i < 30; i++) p.frame();
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS - 1 - Math.ceil(performance.now() - from));
    expect([p.car.speed, p.contexts(), VIEW_SCRIPT.active(), p.card() === null]).toEqual([0, 0, false, false]);
    await vi.advanceTimersByTimeAsync(2);
    expect([p.card() === null, VIEW_SCRIPT.active()]).toEqual([true, true]);
    // The card's letting go opens nothing, nor does its own call: the scene's does, in the same call.
    expect(p.log).toEqual(["hold card 0", "hold scene 0", "uncovered", "free card 0", "on card 0", "on scene 1"]);
    expect(p.contexts()).toBe(1);
    expect(p.car.speed).toBe(0);
    p.frame();
    expect(Math.abs(p.car.speed - run.speed)).toBeLessThan(0.05);
    p.side.dispose();
    p.bus.dispose();
  }, timeLimit(120_000));

  it("waits for the click where the mouse was refused, however long, and begins on it", async () => {
    const p = carded();
    p.took.mouse = false;
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS + 1);
    for (let i = 0; i < 15 * 60; i++) p.frame();
    expect([p.car.speed, p.contexts(), p.card() === null]).toEqual([0, 0, false]);
    p.took.mouse = true;
    // A press unlocks the session's bus under both holds: silent still.
    p.bus.unlock();
    p.card()!.dispatch("click");
    await vi.advanceTimersByTimeAsync(0);
    expect([p.card() === null, VIEW_SCRIPT.active()]).toEqual([true, true]);
    expect(p.log.slice(-3)).toEqual(["free card 1", "on card 1", "on scene 1"]);
    p.frame();
    expect(p.car.speed).toBeGreaterThan(20);
    p.side.dispose();
    p.bus.dispose();
  }, timeLimit(120_000));

  it("starts the session again as the detective's where the town could not be made: the same black and its line, and no scene", async () => {
    const p = carded();
    await vi.advanceTimersByTimeAsync(1000);
    const restart = p.restart;
    restart.mockClear();
    AWAY.failed = true;
    await vi.advanceTimersByTimeAsync(CARD_MS + 500);
    expect([restart.mock.calls.length, p.card() === null, VIEW_SCRIPT.active()]).toEqual([1, false, false]);
    p.side.dispose();
    p.bus.dispose();
    expect(p.page.openingFor(undefined as never, false)).toBe(p.opening);
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.card()!.textContent).toContain(STILL_LOADING);
    const bus = PORTASHTON_PAGE.game.audio();
    p.opening.launched({ ready: Promise.resolve(), cover: () => () => undefined, engage: () => Promise.resolve(true) } as never);
    await vi.advanceTimersByTimeAsync(200);
    expect([p.card(), VIEW_SCRIPT.active(), p.contexts()]).toEqual([null, false, 1]);
    bus.dispose();
  }, timeLimit(120_000));

  it("takes the context a press in the cold open made: one in all, no press needed at the cut", async () => {
    const presses: Record<string, (() => void)[]> = {};
    const p = carded((type, fn) => void (presses[type] ??= []).push(fn), () => presses.keydown?.[0]?.());
    expect(p.contexts()).toBe(1);
    AWAY.stands = true;
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS);
    expect([p.card() === null, p.contexts(), playSound.running()]).toEqual([true, 1, true]);
    p.side.dispose();
    p.bus.dispose();
  }, timeLimit(120_000));

  it("left for the title page in the middle of a line, leaves nothing of itself, and the next Play is the detective's", async () => {
    const p = carded();
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS);
    for (let i = 0; i < 5 * 60; i++) p.frame();
    expect(DRIVE_LINES.map((l) => l.words)).toContain(p.heard.at(-1));
    p.side.dispose();
    p.bus.dispose();
    p.page.showLanding(asHtml(p.doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
    expect([p.heard.at(-1), VIEW_SCRIPT.active(), CAR_HELD.on, playSound.holding(p.scene()), playSound.holding()]).toEqual([null, false, false, false, false]);
    expect(p.hud).toEqual(p.own);
    expect(p.stored.get("capesorrow.coldOpen.seen")).toBe("1");
    p.page.played();
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
  }, timeLimit(120_000));
});

describe("the scene's begin, as the page keeps it", () => {
  it("is let go once used, and by every way out: a later cut never calls an old one", async () => {
    const ways: [string, (p: ReturnType<typeof carded>) => void][] = [
      ["the cut", () => undefined],
      ["the title page", (p) => void p.page.showLanding(asHtml(p.doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never)],
      ["turned away", (p) => p.page.turnedAway()],
      ["a failed start", (p) => p.opening.failed()],
      ["another launch", (p) => (p.page.openingFor(undefined as never, false) as unknown as { end(): void }).end()],
    ];
    for (const [way, out] of ways) {
      const p = carded();
      const begin = vi.fn();
      drive.hooks!.onCut(begin);
      if (way === "the cut") await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS);
      expect(begin.mock.calls.length, way).toBe(way === "the cut" ? 1 : 0);
      out(p);
      drive.cut!();
      expect(begin.mock.calls.length, way).toBe(way === "the cut" ? 1 : 0);
      p.side.dispose();
      p.bus.dispose();
      (p.opening as unknown as { end(): void }).end();
      vi.restoreAllMocks();
    }
  }, timeLimit(120_000));
});

describe("the files fetched in the cold open for the session after it", () => {
  /** The page in the cold open, under a party, a connection or an address, as its scene says its own files are in. */
  function inScene(o: { lobby?: unknown; connection?: object; pathname?: string } = {}) {
    installStandInDom();
    vi.stubGlobal("navigator", { connection: o.connection });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const pathname = o.pathname ?? `/game/${TOKEN}`;
    vi.stubGlobal("location", { href: `http://localhost:5174${pathname}`, search: "", pathname });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    const queue = vi.spyOn(modelsAhead, "queue").mockImplementation(() => undefined);
    queue.mockClear();
    const host = { telemetry: { event: () => undefined }, lobby: null as unknown, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null };
    const page = createPortAshtonPage(host as never);
    page.played();
    host.lobby = o.lobby ?? null;
    cold.filesIn!();
    page.turnedAway();
    return queue.mock.calls.map((c) => c[0]);
  }

  it("are the car's and the people's, in that order, with any of the vehicles' its own town missed", () => {
    const urls = [CAR_MODEL, ...PERSON_MODELS].map((id) => modelUrl(`models/${id}.glb`));
    expect(inScene()).toEqual([urls]);
    modelsAhead.began();
    modelsAhead.ended("/assets/vehicle.van.glb", false);
    expect(inScene({ connection: { effectiveType: "4g", saveData: false } })).toEqual([[...urls, "/assets/vehicle.van.glb"]]);
    modelsAhead.began();
    modelsAhead.ended("/assets/vehicle.van.glb", true);
  });

  it("are none in a party, on save-data, on a slow connection, or where the session to come has no run", () => {
    const party = { state: { role: "host", members: [1] } };
    for (const o of [{ lobby: party }, { connection: { saveData: true, effectiveType: "4g" } }, { connection: { effectiveType: "3g" } }, { connection: { effectiveType: "2g" } }, { pathname: "/" }]) expect(inScene(o), JSON.stringify(o)).toEqual([]);
  });

  it("ask nothing of the world in the scene: its run is worked out as the session's side is made, before it has had a frame, and is the one the session after reads", () => {
    installStandInDom();
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("location", { href: `http://localhost:5174/game/${TOKEN}`, search: "", pathname: `/game/${TOKEN}` });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    const queue = vi.spyOn(modelsAhead, "queue").mockImplementation(() => undefined);
    queue.mockClear();
    const page = createPortAshtonPage({ telemetry: { event: () => undefined }, lobby: null, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null } as never);
    page.played();
    runs.asked.clear();
    runs.firsts.length = 0;
    const rec = () => () => undefined;
    // The scene's own side, made as the engine makes it: in the call that builds the session, with no frame yet.
    const side = PORTASHTON_PAGE.game.side({
      base: { hour: 18, weather: {} }, appliedHour: 18, appliedWeather: {}, debugOn: false, seed: SEED, canvas: { clientWidth: 1280, clientHeight: 720 },
      renderer: { setView: rec(), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
      hud: { setPrompt: rec(), setMap: rec(), setLampKind: rec(), setReveal: rec(), setSpeech: rec(), setHeard: rec(), setDark: rec(), flash: rec() },
      input: { engaged: true, suppressed: false, setSuppressed: rec() },
      ambient: { thud: rec(), car: rec(), indoor: rec(), setHush: rec(), prepareMotif: rec(), motif: rec(), cutMotif: rec() },
    } as never);
    expect(runs.firsts).toEqual([`${SEED}:${HANDOVER_S}`]);
    cold.filesIn!();
    expect(queue).toHaveBeenCalledTimes(1);
    cold.hooks!.catchBegun();
    cold.hooks!.end();
    side.dispose();
    const opening = page.openingFor(undefined as never, false) as unknown as { end(): void };
    const game = PORTASHTON_PAGE.game;
    expect(game.look).toBe(DRIVE_LOOK);
    expect(game.startOf(SEED)).not.toBeNull();
    expect(runs.firsts).toEqual([`${SEED}:${HANDOVER_S}`]);
    opening.end();
    page.turnedAway();
  }, timeLimit(120_000));

  it("go on to the drive in with the one under way, and stop as the scene's session goes with none to come", () => {
    const rest = vi.spyOn(modelsAhead, "rest");
    const stop = vi.spyOn(modelsAhead, "stop");
    const p = carded();
    p.side.dispose();
    stop.mockClear();
    p.bus.dispose();
    cold.hooks!.stopped();
    expect([rest.mock.calls.length, stop.mock.calls.length]).toEqual([1, 0]);
    (p.opening as unknown as { end(): void }).end();
    p.page.turnedAway();
    cold.hooks!.stopped();
    expect([rest.mock.calls.length, stop.mock.calls.length]).toEqual([1, 1]);
  }, timeLimit(120_000));
});

describe("the music made ready in the cold open's spare frames", () => {
  function inScene(o: { lobby?: unknown; pathname?: string } = {}) {
    installStandInDom();
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const pathname = o.pathname ?? `/game/${TOKEN}`;
    vi.stubGlobal("location", { href: `http://localhost:5174${pathname}`, search: "", pathname });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    const host = { telemetry: { event: () => undefined }, lobby: null as unknown, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null };
    const page = createPortAshtonPage(host as never);
    page.played();
    host.lobby = o.lobby ?? null;
    return page;
  }

  it("is a slice a call, until there is none to do; and none in a party or where the session to come has no run", () => {
    let left = 3;
    const step = vi.spyOn(driveBed, "step").mockImplementation(() => left-- > 0);
    const page = inScene();
    expect([cold.spare!(), cold.spare!(), cold.spare!(), cold.spare!()]).toEqual([true, true, true, false]);
    page.turnedAway();
    step.mockClear();
    left = 3;
    for (const o of [{ lobby: { state: { role: "host", members: [1] } } }, { pathname: "/" }]) {
      const next = inScene(o);
      expect(cold.spare!()).toBe(false);
      next.turnedAway();
    }
    expect(step).not.toHaveBeenCalled();
  });

  it("goes on to the drive in, and is let go by every road that does not lead there", () => {
    const drop = vi.spyOn(driveBed, "drop");
    const p = carded();
    // The old session has gone with the drive in to come.
    cold.hooks!.stopped();
    expect(drop).not.toHaveBeenCalled();
    p.opening.failed();
    expect(drop).toHaveBeenCalledTimes(1);
    p.page.showLanding(asHtml(p.doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
    expect(drop).toHaveBeenCalledTimes(2);
    p.page.turnedAway();
    expect(drop).toHaveBeenCalledTimes(3);
    cold.hooks!.stopped();
    expect(drop).toHaveBeenCalledTimes(4);
    p.side.dispose();
    p.bus.dispose();
  }, timeLimit(120_000));

  it("plays from the cut on the session's own bus, and nothing of it is left as the session goes", async () => {
    const p = carded();
    const music = { hold: vi.fn(), end: vi.fn(), live: () => true };
    const played = vi.spyOn(p.bus, "driveMusic").mockReturnValue(music);
    vi.spyOn(driveBed, "take").mockReturnValue("loop" as never);
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS);
    expect([p.card(), played.mock.calls]).toEqual([null, [["loop"]]]);
    p.side.dispose();
    expect(music.end).toHaveBeenCalledWith(0, 0.3);
    p.bus.dispose();
  }, timeLimit(120_000));
});
