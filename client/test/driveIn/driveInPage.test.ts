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
import { DRIVE_LINES, HANDOVER_S } from "../../src/game/driveIn/lines.js";
import { filmTurn } from "../../src/game/filmTurn.js";
import { playSound } from "../../src/game/playSound.js";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../../src/page.js";
import { driveRun } from "../../src/sim/car/driveRun.js";
import type { Car } from "../../src/sim/car/types.js";

const cold = vi.hoisted(() => ({ hooks: null as ColdOpenHooks | null }));
vi.mock("../../src/game/coldOpen/coldGame.js", async (original) => {
  const real = await original<typeof import("../../src/game/coldOpen/coldGame.js")>();
  return { ...real, coldOpenGame: (...args: Parameters<typeof real.coldOpenGame>) => ((cold.hooks = args[0]), real.coldOpenGame(...args)) };
});

const TOKEN = "wall-shade";
const SEED = seedFromToken(TOKEN);
const forest = createForest(SEED);
const run = driveRun(SEED, HANDOVER_S)!;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  VIEW_SCRIPT.set(null);
  VIEW_SCRIPT.lockKeys(false);
  CAR_HELD.on = false;
  playSound.free();
  playSound.drop();
  filmTurn.end();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The page with the cold open played to its card, and the session under the card made as the shell makes it. */
function carded() {
  const doc = installStandInDom();
  let contexts = 0;
  vi.stubGlobal("AudioContext", function () {
    contexts++;
    const { ctx } = fakeCtx();
    const oscillator = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => Object.assign(oscillator(), { detune: param(0) as unknown as AudioParam });
    return Object.assign(ctx as unknown as object, { resume: () => Promise.resolve(), addEventListener: () => undefined, removeEventListener: () => undefined, close: () => Promise.resolve() });
  });
  vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", () => 0);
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
  const hud = { setHorn: nothing, setDrive: nothing, setLampKind: nothing, setPrompt: nothing, setMap: nothing, setDark: nothing, setSpeech: nothing, flash: nothing, setHeard: (l: string | null) => void heard.push(l) };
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
  opening.launched({ ready: Promise.resolve(), cover: () => () => void log.push("uncovered"), engage: () => Promise.resolve((input.engaged = took.mouse)) } as never);
  const card = () => doc.body.querySelector("div.cold-card");
  return { doc, page, side, session, car: session.world.state.cars[0] as Car, bus, input, hud, own, heard, log, frame, took, card, stored, scene: () => scene, contexts: () => contexts };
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
