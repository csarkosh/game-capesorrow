import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { flashChoice } from "../../src/game/flashing.js";
import { WALK_SIDE } from "../../src/game.js";
import type { ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { makeColdScare } from "../../src/game/coldOpen/coldScare.js";
import { createColdOpenSide } from "../../src/game/coldOpen/coldSide.js";
import type { SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import type { SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { COLD_LOOK } from "../../src/game/coldOpen/coldGame.js";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../../src/page.js";
import type { ScareLook } from "../../src/game/scare/score.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { fakeDoc, fakeWin } from "../scare/fakeDom.js";

/**
 * How the scare's calm variant is chosen: by `flashChoice.calm()` (`game/flashing.ts`), the device's reduced motion or the title page's
 * checkbox, asked once as the scare begins, for the picture and the sound together. The scare is the page's own (`makeColdScare`), with
 * its clip's frames, its layers and its time stood in for.
 */

/** Time by hand, and the looks the layers were shown, shared with the stood-in scare below. */
const stage = vi.hoisted(() => ({ t: 0, due: [] as { at: number; fn: () => void; off: boolean }[], looks: [] as unknown[], handlers: null as null | { onReplay(): void; onCalmFlashing(on: boolean): void } }));
const later = (ms: number, fn: () => void): (() => void) => {
  const e = { at: stage.t + ms, fn, off: false };
  stage.due.push(e);
  return () => void (e.off = true);
};
const advance = (ms: number): void => {
  stage.t += ms;
  for (const e of stage.due.filter((d) => !d.off && d.at <= stage.t)) {
    e.off = true;
    e.fn();
  }
};

vi.mock("../../src/game/coldOpen/catchClipFile.js", () => ({ catchClipUrl: () => "clip.mp4" }));
vi.mock("../../src/game/landing.js", async (original) => ({
  ...(await original<object>()),
  renderLanding: (_c: unknown, _v: unknown, h: never) => {
    stage.handlers = h;
    return { dispose: () => undefined, setView: () => undefined, setPanel: () => undefined };
  },
}));
vi.mock("../../src/game/scare/scare.js", async (original) => {
  const real = await original<typeof import("../../src/game/scare/scare.js")>();
  return {
    ...real,
    createScare: (d: Parameters<typeof real.createScare>[0]) =>
      real.createScare({
        ...d, doc: fakeDoc().doc as never, win: fakeWin().win as never, now: () => stage.t, later,
        frames: { count: 52, decoded: 52, width: 640, height: 360, failed: false, step: () => undefined, image: (i: number) => `img${i}`, dispose: () => undefined } as never,
        layers: { show: (l: unknown) => void stage.looks.push(l), clear: () => undefined, size: () => undefined, warm: () => undefined, composite: () => undefined, dispose: () => undefined } as never,
      }),
  };
});

const state = (tick: number, players: Map<number, Walker>): WalkState => ({ tick, players, nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });
const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });

/** The scene from its lull to the card's beat with the page's own scare: what it showed, what it asked of the sound, and the sting's beat. */
function play(during: () => void = () => undefined) {
  stage.t = 0;
  stage.due = [];
  stage.looks = [];
  const sound: string[] = [];
  const heard: ColdBeat[] = [];
  const beats: Record<number, SceneBeat[]> = { 1: [{ kind: "lull" }], 130: [{ kind: "catch", x: 5, z: 6 }] };
  let frame = 0;
  const director = { stage: { creature: null, fade: 1, card: null, eye: { x: 0, y: 0, z: 0 } }, step: () => beats[frame++] ?? [], state: () => null, next: () => undefined } as unknown as SceneDirector;
  const no = () => undefined;
  const host = {
    base: { hour: 18, weather: COLD_LOOK.weather }, appliedHour: 18, appliedWeather: COLD_LOOK.weather, debugOn: false, seed: 20261121,
    canvas: { clientWidth: 1280, clientHeight: 720, width: 1280, height: 720 },
    renderer: { setView: no, project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
    hud: { setPrompt: no, setMap: no, setLampKind: no, setReveal: no, setSpeech: no, setHeard: no, setDark: no, flash: no },
    input: { engaged: true, suppressed: false, setSuppressed: no },
    ambient: {
      thud: no, car: no, indoor: no, setHush: no, prepareMotif: no, motif: no, cutMotif: no, unlock: no, fadeWorld: no,
      coldStart: no, coldUnlocked: () => false, coldPrepare: () => false, coldReady: () => false, coldGutterAt: no, coldFrame: no, coldBeat: no, coldMix: () => ({}), coldMaster: () => null, coldEnd: no,
      coldDuck: no, coldRoar: no, coldRoarPlan: no, coldTear: no, coldCrackle: () => void sound.push("crackle"), coldSwell: () => void sound.push("swell"), coldZip: () => void sound.push("zip"),
    },
  };
  const hooks = { catchBegun: no, end: no, endBare: no, party: () => false, started: no, stopped: no };
  const side = createColdOpenSide(host as never, WALK_SIDE, hooks, { director: () => director, listeners: [(b) => void heard.push(b)], scare: makeColdScare }, later);
  const players = new Map([[1, walker()]]);
  side.atRest();
  for (let i = 0; i < 400; i++) {
    advance(1000 / 60);
    if (i === 60) during();
    side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
    side.afterSync(undefined as never, state(i, players), 1, walker(), null);
  }
  side.dispose();
  const looks = stage.looks as ScareLook[];
  const sting = heard.find((b) => b.kind === "sting") as { calm?: true; finish?: true };
  expect(sting.finish).toBe(true);
  return { flashes: looks.some((l) => l.static > 0 || l.tint !== null), still: looks.some((l) => l.solid), sound: [...new Set(sound)].sort(), stingCalm: sting.calm === true };
}

const CALM = { flashes: false, still: true, sound: [], stingCalm: true };

/** The device's own setting, and a page that keeps what it is given. */
function device(reduced: boolean): Map<string, string> {
  installStandInDom();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
  return map;
}

describe("the scare's calm variant is chosen by the device or the player", () => {
  beforeEach(() => void device(false));
  afterEach(() => {
    flashChoice.choose(false);
    vi.unstubAllGlobals();
  });

  it("is calm in picture and sound where the player chose it, on a device that asks for nothing", () => {
    flashChoice.choose(true);
    expect(play()).toEqual(CALM);
  });

  it("is full in picture and sound where the player did not", () => {
    flashChoice.choose(false);
    const full = play();
    expect(full).toMatchObject({ flashes: true, stingCalm: false });
    expect(full.sound).toEqual(expect.arrayContaining(["swell", "zip"]));
  });

  it("is calm wherever the device asks for reduced motion, whatever the choice", () => {
    device(true);
    for (const chosen of [false, true]) {
      flashChoice.choose(chosen);
      expect(play()).toEqual(CALM);
    }
  });

  it("is asked once, as the scare begins: a change after it splits neither the picture nor the sound", () => {
    flashChoice.choose(true);
    expect(play(() => flashChoice.choose(false))).toEqual(CALM);
    flashChoice.choose(false);
    expect(play(() => flashChoice.choose(true))).toMatchObject({ flashes: true, stingCalm: false });
  });

  it("honours the choice made on the title page when the opening is played again from Settings, each time", () => {
    const doc = installStandInDom();
    const kept = device(false);
    kept.set("capesorrow.coldOpen.seen", "1");
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    const side = createPortAshtonPage({ telemetry: { event: () => undefined }, lobby: null, launching: false, currentChoice: () => "auto", autoSummary: () => "", choiceStored: () => false, choiceNotice: null } as never);
    for (const calm of [true, false, true]) {
      side.showLanding(asHtml(doc.createElement("div")) as HTMLDivElement, { kind: "home" } as never, { play: () => undefined, toPanel: () => undefined } as never);
      stage.handlers!.onReplay();
      stage.handlers!.onCalmFlashing(calm);
      side.played();
      expect(PORTASHTON_PAGE.game.look).toBe(COLD_LOOK);
      expect(play().stingCalm).toBe(calm);
    }
    side.turnedAway();
  });

  it("is the device's setting, and throws nothing, where the browser keeps nothing: blocked or full", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    for (const reduced of [true, false]) {
      device(reduced);
      vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
      expect(() => flashChoice.choose(false)).not.toThrow();
      expect(play().stingCalm).toBe(reduced);
    }
    // Chosen on this page it still holds for the visit.
    expect(() => flashChoice.choose(true)).not.toThrow();
    expect(play()).toEqual(CALM);
  });
});
