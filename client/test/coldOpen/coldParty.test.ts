import { afterEach, describe, expect, it, vi } from "vitest";
import { installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { createPortAshtonPage, PORTASHTON_PAGE } from "../../src/page.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import { newRide } from "../../src/sim/car/rules.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK } from "../../src/titleLook.js";

/**
 * A party that forms during the opening, as the page sees it: the scene ends on the host's next played frame with no catch, the card is
 * handed to the detective's session, and the page's street opening, which was made at Play, is ended with it.
 */

const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), inside: newInside() });
const state = (tick: number): WalkState => ({ tick, players: new Map([[1, walker()]]), nextEntityId: 1, rngSeed: 1, cars: [] });

function fakeHost() {
  const rec = () => () => undefined;
  return {
    base: { hour: 18, weather: TITLE_LOOK.weather },
    appliedHour: 18,
    appliedWeather: TITLE_LOOK.weather,
    debugOn: false,
    seed: 20261121,
    canvas: { clientWidth: 1280, clientHeight: 720 },
    renderer: { setView: rec(), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
    hud: { setPrompt: rec(), setMap: rec(), setLampKind: rec(), setSpeech: rec(), setHeard: rec(), setDark: rec(), flash: rec() },
    input: { engaged: true, setSuppressed: rec() },
    ambient: { thud: rec(), car: rec(), indoor: rec(), setHush: rec(), prepareMotif: rec(), motif: rec(), cutMotif: rec() },
  };
}

describe("a party that forms during the opening, on the page", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ends the page's street opening as it hands the card to the detective's session, with no flag written", () => {
    const doc = installStandInDom();
    vi.stubGlobal("location", { href: "http://localhost:5174/", search: "" });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const map = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) });
    const page = { telemetry: { event: () => undefined }, lobby: null as unknown };
    const side = createPortAshtonPage(page as never);
    side.played();
    // The street opening Play made is on the page, and the game is the cold open's.
    expect(doc.body.querySelector("div.opening")).not.toBeNull();
    const game = PORTASHTON_PAGE.game;
    expect(game.look).toBe(TITLE_LOOK);
    const session = game.side(fakeHost() as never);
    // The scene is bare: the engine's corner buttons are hidden for its session and its card.
    expect(doc.body.classList.contains("cold-open-bare")).toBe(true);
    session.atRest();
    session.beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(doc.body.querySelector("div.cold-card")).toBeNull();
    // An Invite from the pause screen: a lobby is there on the next played frame.
    page.lobby = { state: { role: "host", members: [1] } };
    session.beforeSync(undefined as never, state(2), 1, 1 / 60);
    expect(doc.body.querySelector("div.cold-card")).not.toBeNull();
    expect(map.has("capesorrow.coldOpen.seen")).toBe(false);
    // The shell launches the detective's session and asks the page for its opening: the card, and no street opening left behind it.
    const handed = side.openingFor(undefined as never, false) as unknown as { live(): boolean; end(): void };
    expect(handed.live()).toBe(true);
    expect(doc.body.querySelector("div.cold-card")).not.toBeNull();
    expect(doc.body.querySelector("div.opening")).toBeNull();
    // The cold session goes as the shell launches the detective's: the card keeps the screen bare until it lets go.
    session.dispose();
    expect(doc.body.classList.contains("cold-open-bare")).toBe(true);
    handed.end();
    expect(doc.body.classList.contains("cold-open-bare")).toBe(false);
  });
});
