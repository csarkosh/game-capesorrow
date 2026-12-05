import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom, StandInElement } from "@csarkosh/engine/testing/standInDom";
import { fakeCtx, param } from "@csarkosh/engine/testing/fakeAudio";
import { EMPTY_GAME, walkSide } from "../../src/game.js";
import { CARD_BLACK_MS, CARD_MS } from "../../src/game/coldOpen/titleCard.js";
import { COLD_LOOK } from "../../src/game/coldOpen/coldGame.js";
import { sayColdOpen } from "../../src/game/coldOpen/coldOpenCommand.js";
import { filmTurn } from "../../src/game/filmTurn.js";
import { playSound } from "../../src/game/playSound.js";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../../src/page.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import { newRide } from "../../src/sim/car/rules.js";
import type { WalkState, Walker } from "../../src/sim.js";

/**
 * Play's sound (`game/playSound.ts`) and the turn of the load's footage (`game/filmTurn.ts`) beside the cold open: the bus is made in Play's
 * press for every Play but the one that starts the scene, whose session has its own; and the turn is the footage's alone.
 */

const SEEN = { "capesorrow.coldOpen.seen": "1" };

/** A page with its audio contexts counted, its storage, and a lobby or none. */
function page(stored: Record<string, string> = {}, lobby: unknown = null, turning = false) {
  const doc = installStandInDom();
  const contexts: { state: string; master: () => number }[] = [];
  vi.stubGlobal("AudioContext", function () {
    const { ctx, created } = fakeCtx();
    const made = { state: "running", master: () => created.gains[0]!.gain.value };
    contexts.push(made);
    const oscillator = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => Object.assign(oscillator(), { detune: param(0) as unknown as AudioParam });
    Object.assign(ctx as unknown as Record<string, unknown>, { resume: () => Promise.resolve(), addEventListener: () => undefined, removeEventListener: () => undefined, close: () => ((made.state = "closed"), Promise.resolve()) });
    Object.defineProperty(ctx, "state", { get: () => made.state, configurable: true });
    return ctx;
  });
  vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
  vi.stubGlobal("matchMedia", () => ({ matches: !turning }));
  vi.stubGlobal("location", { href: "http://localhost:5174/", search: "", pathname: "/" });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  const map = new Map(Object.entries(stored));
  vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
  const host = { telemetry: { event: () => undefined }, lobby, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null };
  const side = createPortAshtonPage(host as never);
  const title = () => side.showLanding(asHtml(doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
  return { doc, side, host, map, title, contexts, running: () => contexts.filter((c) => c.state === "running").length };
}

afterEach(() => {
  playSound.drop();
  filmTurn.end();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Play's press and the sound it makes", () => {
  it("makes no bus at a Play that starts the cold open: nothing would take it", () => {
    const p = page();
    const pressed = vi.spyOn(playSound, "pressed");
    p.side.played();
    expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
    expect(pressed).not.toHaveBeenCalled();
    expect(p.running()).toBe(0);
  });

  it("makes it inside every other Play's press: seen, or in a party, or with the scene skipped", () => {
    for (const [stored, lobby, search] of [
      [SEEN, null, ""],
      [{}, { state: { role: "host", members: [1, 2] } }, ""],
      [{}, null, "?cmd=debug;coldskip"],
    ] as const) {
      const p = page(stored, lobby);
      vi.stubGlobal("location", { href: "http://localhost:5174/", search });
      const before = p.running();
      p.side.played();
      // Made and running as the call returns, with no wait between.
      expect(p.running()).toBe(before + 1);
      expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    }
  });

  it("leaves no bus running when Play for the detective's game is left for the title, and the next Play is the cold open's", () => {
    const p = page(SEEN);
    p.title();
    p.side.played();
    expect(p.running()).toBe(1);
    p.title();
    expect(p.running()).toBe(0);
    p.map.clear();
    p.side.played();
    expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
    expect(p.running()).toBe(0);
  });

  it("lets go of a bus an earlier press left, at a cold open's Play as at any other", () => {
    const p = page(SEEN);
    p.side.played();
    expect(p.running()).toBe(1);
    p.map.clear();
    p.side.played();
    expect(p.running()).toBe(0);
  });

  it("makes none for the console's replay, whose session has the scene's own bus", () => {
    const p = page(SEEN);
    p.side.played();
    const pressed = vi.spyOn(playSound, "pressed");
    // The session Play started has taken its bus, and goes with it at the replay's restart.
    const session = EMPTY_GAME.audio();
    expect(sayColdOpen(true)).toBeNull();
    session.dispose();
    expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
    expect(pressed).not.toHaveBeenCalled();
    expect(p.running()).toBe(0);
  });

  it("leaves the session after the scene a bus of its own, locked and silent until the session's pointer press, and then under the mute", () => {
    const p = page();
    p.side.played();
    const bus = EMPTY_GAME.audio();
    expect(p.contexts).toHaveLength(0);
    bus.setMuted(true);
    bus.unlock();
    expect(p.running()).toBe(1);
    expect(p.contexts[0]!.master()).toBe(0);
    bus.dispose();
  });

  it("starts the scene's own bus silent where the page was muted at the title", () => {
    const p = page({ "capesorrow.muted": "1" });
    p.side.played();
    const bus = PORTASHTON_PAGE.game.audio();
    // The shell binds the page's mute to the session's bus before it is unlocked.
    bus.setMuted(true);
    bus.unlock();
    expect(p.contexts[0]!.master()).toBe(0);
    bus.dispose();
  });
});

describe("the detective's session after the scene, with no pointer press in it", () => {
  afterEach(() => vi.useRealTimers());
  const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });
  const state = (tick: number, peers = 0): WalkState => ({ tick, players: new Map(Array.from({ length: 1 + peers }, (_, i) => [i + 1, { ...walker(), id: i + 1 }])), nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });
  const fakeHost = (engaged: boolean) => {
    const rec = () => () => undefined;
    return {
      base: { hour: 18, weather: {} }, appliedHour: 18, appliedWeather: {}, debugOn: false, seed: 20261121, canvas: { clientWidth: 1280, clientHeight: 720 },
      renderer: { setView: rec(), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
      hud: { setPrompt: rec(), setMap: rec(), setLampKind: rec(), setReveal: rec(), setSpeech: rec(), setHeard: rec(), setDark: rec(), flash: rec() },
      input: { engaged, suppressed: false, setSuppressed: rec() },
      ambient: { thud: rec(), car: rec(), indoor: rec(), setHush: rec(), prepareMotif: rec(), motif: rec(), cutMotif: rec() },
    };
  };
  type Handed = { launched(h: unknown): void; live(): boolean; end(): void };

  /** The scene ended for a party, with the card where the host was playing and with none where a peer came in: the next session's opening. */
  function ended(card: boolean) {
    vi.useFakeTimers();
    const p = page();
    p.side.played();
    const cold = PORTASHTON_PAGE.game.side(fakeHost(card) as never);
    cold.atRest();
    p.host.lobby = { state: { role: "host", members: [1] } };
    cold.beforeSync(undefined as never, state(1, card ? 0 : 1), 1, 1 / 60);
    const handed = p.side.openingFor(undefined as never, false) as unknown as Handed;
    expect(p.doc.body.querySelector("div.cold-card") !== null).toBe(card);
    expect(PORTASHTON_PAGE.game).toBe(EMPTY_GAME);
    const bus = PORTASHTON_PAGE.game.audio();
    cold.dispose();
    return { p, handed, bus };
  }

  it("is silent under the card and the black, and comes on by itself at the cut, once", async () => {
    const { p, handed, bus } = ended(true);
    handed.launched({ ready: Promise.resolve(), cover: () => () => undefined, engage: () => Promise.resolve(true) });
    await vi.advanceTimersByTimeAsync(CARD_MS + CARD_BLACK_MS - 1);
    expect(handed.live()).toBe(true);
    expect(p.contexts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(handed.live()).toBe(false);
    expect(p.running()).toBe(1);
    bus.unlock();
    playSound.on();
    expect(p.contexts).toHaveLength(1);
    bus.dispose();
    expect(p.running()).toBe(0);
  });

  it("comes on at the session's first frame where the scene ended with no card, and not before", () => {
    const { p, handed, bus } = ended(false);
    expect(p.contexts).toHaveLength(0);
    const next = walkSide(fakeHost(false) as never);
    expect(p.contexts).toHaveLength(0);
    next.beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(p.running()).toBe(1);
    handed.end();
    bus.dispose();
  });

  it("leaves any other session that no Play started as it was: locked at its first frame", () => {
    const p = page(SEEN);
    const handed = p.side.openingFor(undefined as never, true) as unknown as Handed;
    const bus = EMPTY_GAME.audio();
    walkSide(fakeHost(true) as never).beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(p.contexts).toHaveLength(0);
    handed.end();
    bus.dispose();
  });
});

describe("the footage's turn and the cold open", () => {
  const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });
  const state = (tick: number): WalkState => ({ tick, players: new Map([[1, walker()]]), nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });

  it("turns the footage's layers and nothing of the scene or its title card, and is let go with them", () => {
    const runs: { el: StandInElement; live: boolean }[] = [];
    const proto = StandInElement.prototype as unknown as { animate?: unknown };
    proto.animate = function (this: StandInElement) {
      const run = { el: this, live: true };
      runs.push(run);
      return { startTime: null, cancel: () => void (run.live = false) };
    };
    try {
      const p = page({}, null, true);
      vi.stubGlobal("window", Object.assign(p.doc.window, { innerWidth: 1280, innerHeight: 720 }));
      (p.doc as unknown as { timeline: unknown }).timeline = { currentTime: 0 };
      p.title();
      p.side.played();
      const opening = p.doc.body.querySelector("div.opening")!;
      const live = () => runs.filter((r) => r.live);
      expect(live().length).toBeGreaterThan(0);
      expect(live().every((r) => opening.descendants().includes(r.el))).toBe(true);
      const rec = () => () => undefined;
      const session = PORTASHTON_PAGE.game.side({
        base: { hour: 18, weather: {} }, appliedHour: 18, appliedWeather: {}, debugOn: false, seed: 20261121, canvas: { clientWidth: 1280, clientHeight: 720 },
        renderer: { setView: rec(), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
        hud: { setPrompt: rec(), setMap: rec(), setLampKind: rec(), setReveal: rec(), setSpeech: rec(), setHeard: rec(), setDark: rec(), flash: rec() },
        input: { engaged: true, setSuppressed: rec() },
        ambient: { thud: rec(), car: rec(), indoor: rec(), setHush: rec(), prepareMotif: rec(), motif: rec(), cutMotif: rec() },
      } as never);
      session.atRest();
      // The scene's end (here for a party, with the card): the card goes up and is handed to the next session.
      p.host.lobby = { state: { role: "host", members: [1] } };
      session.beforeSync(undefined as never, state(1), 1, 1 / 60);
      const before = runs.length;
      const handed = p.side.openingFor(undefined as never, false) as unknown as { live(): boolean; end(): void };
      expect(p.doc.body.querySelector("div.cold-card")).not.toBeNull();
      expect(runs.length).toBe(before);
      expect(live()).toEqual([]);
      session.dispose();
      handed.end();
      expect(live()).toEqual([]);
    } finally {
      delete proto.animate;
    }
  });
});
