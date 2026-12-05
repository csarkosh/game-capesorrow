import { describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { CAR_RETURNED, GET_IN, GET_OUT, HOST_RETURNS_CAR, NO_ROOM_TO_GET_OUT } from "../../src/game/words.js";
import { CAR_COMMANDS, NO_ROOM_AFTER, NO_ROOM_SHOWN, createCapeSide, knockLoudness, lineFor, litBy, newClickWatch, promptFor, promptShown, watchClick } from "../../src/game/car/side.js";
import { knockablesFor, type Knockable } from "../../src/sim/town/knockables.js";
import { showCaptions } from "../../src/game/town/speech.js";
import { WALK_SIDE } from "../../src/game.js";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { SPORT, toggleSport } from "../../src/game/car/sportMode.js";
import { HORN_HELD } from "../../src/game/car/hornKey.js";
import { earshot, HEARD_WITHIN } from "../../src/game/car/carSound.js";
import { CAR_HELD } from "../../src/game/car/carHeld.js";
import { VIEW_SCRIPT, VIEW_SEEN } from "../../src/game/car/viewKeys.js";
import { carVoice } from "../../src/game/car/carSound.js";
import { voiceShown } from "../../src/game/car/side.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { insideRooms, newInside, SITTING, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { doorPlace } from "../../src/sim/car/seats.js";
import { HORN_BIT, INTERACT_BIT, LEAVE_SPEED, ORDER_BIT } from "../../src/sim/car/tuning.js";
import { ORDER_PICK } from "../../src/game/needs/orderList.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { SERVICE } from "../../src/game/needs/service.js";
import { newCar } from "../../src/sim/car/start.js";
import { ENTERING, FOOT, LEAVING, SEATED, type Car, type Ride } from "../../src/sim/car/types.js";
import { SWAY_INPUT } from "../../src/game/hand/armSway.js";
import { WORLD_SEEDS, worldFor } from "../townWorld/world.js";

const seed = WORLD_SEEDS[0] as number;

const car = (over: Partial<Car> = {}): Car => ({
  id: 1, x: 10, y: 0, z: 20, hx: 0, hz: 1, speed: 0, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
  controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0], ...over,
});
const walker = (x: number, z: number, ride: Ride = newRide()): Walker => ({ id: 7, pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride, needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });
const seated = (seat = 0, car_ = 1): Ride => ({ car: car_, seat, phase: SEATED, ticks: 0 });
/** Where a walker stands at a car's door. */
const atDoor = (c: Car, seat: number): { x: number; z: number } => {
  const at = { x: 0, z: 0 };
  doorPlace(c, seat, at);
  return at;
};

describe("what the line at the door says", () => {
  it("offers to get in beside a door and not from 3 m away", () => {
    const c = car();
    const door = atDoor(c, 0);
    expect(promptFor(walker(door.x, door.z), [c], null, 0)).toBe(GET_IN);
    expect(promptFor(walker(door.x - 3, door.z), [c], null, 0)).toBeNull();
    expect(promptFor(undefined, [c], null, 0)).toBeNull();
  }, timeLimit(60_000));

  it("offers to get out only when seated and nearly stopped", () => {
    const stopped = car({ speed: LEAVE_SPEED - 0.1, seats: [7, 0, 0, 0] });
    const moving = car({ speed: LEAVE_SPEED + 0.1, seats: [7, 0, 0, 0] });
    const reversing = car({ speed: -(LEAVE_SPEED + 0.1), seats: [7, 0, 0, 0] });
    expect(promptFor(walker(10, 20, seated()), [stopped], null, 0)).toBe(GET_OUT);
    expect(promptFor(walker(10, 20, seated()), [moving], null, 0)).toBeNull();
    expect(promptFor(walker(10, 20, seated()), [reversing], null, 0)).toBeNull();
    // A passenger is offered the door as the driver is.
    expect(promptFor(walker(10, 20, seated(2)), [car({ seats: [3, 0, 7, 0] })], null, 0)).toBe(GET_OUT);
  }, timeLimit(60_000));

  it("offers nothing to a walker when every seat is taken, and nothing while getting in or out", () => {
    const full = car({ seats: [3, 4, 5, 6] });
    const door = atDoor(full, 1);
    expect(promptFor(walker(door.x, door.z), [full], null, 0)).toBeNull();
    const c = car();
    const at = atDoor(c, 0);
    expect(promptFor(walker(at.x, at.z, { car: 1, seat: 0, phase: ENTERING, ticks: 30 }), [c], null, 0)).toBeNull();
    expect(promptFor(walker(at.x, at.z, { car: 1, seat: 0, phase: LEAVING, ticks: 30 }), [c], null, 0)).toBeNull();
  }, timeLimit(60_000));
});

describe("the lamp the page's button shows", () => {
  it("is on only for a seated player whose car's lights are on", () => {
    const lit = car({ lights: true, seats: [7, 0, 0, 0] });
    const dark = car({ lights: false, seats: [7, 0, 0, 0] });
    expect(litBy(walker(0, 0, seated()), [lit])).toBe(true);
    expect(litBy(walker(0, 0, seated()), [dark])).toBe(false);
    expect(litBy(walker(0, 0), [lit])).toBe(false);
    expect(litBy(walker(0, 0, { car: 1, seat: 0, phase: LEAVING, ticks: 3 }), [lit])).toBe(false);
    expect(litBy(walker(0, 0, seated(0, 9)), [lit])).toBe(false);
    expect(litBy(undefined, [lit])).toBe(false);
  }, timeLimit(60_000));
});

describe("the click that changes nothing", () => {
  const FIRST = 100;
  it("says there is no room when a stopped, seated player clicked and 0.3 s later is still seated", () => {
    const w = newClickWatch();
    expect(watchClick(w, FIRST, true, seated(), true)).toBe(false);
    expect(watchClick(w, FIRST + NO_ROOM_AFTER - 0.05, false, seated(), true)).toBe(false);
    expect(watchClick(w, FIRST + NO_ROOM_AFTER, false, seated(), true)).toBe(true);
    // Said once.
    expect(watchClick(w, FIRST + NO_ROOM_AFTER + 0.1, false, seated(), true)).toBe(false);
  }, timeLimit(60_000));

  it("says nothing when the click began leaving, or on foot, or in a car going too fast", () => {
    const left = newClickWatch();
    watchClick(left, FIRST, true, seated(), true);
    expect(watchClick(left, FIRST + 0.1, false, { car: 1, seat: 0, phase: LEAVING, ticks: 30 }, true)).toBe(false);
    expect(watchClick(left, FIRST + 0.4, false, { car: 1, seat: 0, phase: FOOT, ticks: 0 }, true)).toBe(false);
    const fast = newClickWatch();
    watchClick(fast, FIRST, true, seated(), false);
    expect(watchClick(fast, FIRST + 0.4, false, seated(), false)).toBe(false);
    const walking = newClickWatch();
    watchClick(walking, FIRST, true, newRide(), false);
    expect(watchClick(walking, FIRST + 0.4, false, newRide(), false)).toBe(false);
  }, timeLimit(60_000));

  it("counts a held button as one click", () => {
    const w = newClickWatch();
    let said = 0;
    for (let i = 0; i <= 40; i++) if (watchClick(w, FIRST + i * 0.05, true, seated(), true)) said++;
    expect(said).toBe(1);
  }, timeLimit(60_000));

  it("puts the no-room line in the place of Get out for a moment, and only then", () => {
    const w = newClickWatch();
    watchClick(w, FIRST, true, seated(), true);
    watchClick(w, FIRST + NO_ROOM_AFTER, false, seated(), true);
    expect(lineFor(w, FIRST + NO_ROOM_AFTER + 0.1, GET_OUT)).toBe(NO_ROOM_TO_GET_OUT);
    expect(lineFor(w, FIRST + NO_ROOM_AFTER + 0.1, GET_IN)).toBe(GET_IN);
    expect(lineFor(w, FIRST + NO_ROOM_AFTER + 0.1, null)).toBeNull();
    expect(lineFor(w, FIRST + NO_ROOM_AFTER + NO_ROOM_SHOWN + 0.1, GET_OUT)).toBe(GET_OUT);
  }, timeLimit(60_000));
});

type Said = { sport: [boolean, boolean, boolean][]; speech: string[]; prompt: [string | null, unknown][]; flash: string[]; down: number; up: number; voice: ({ speed: number; throttle: number; surface: number; distance: number; driven: boolean } | null)[]; thuds: number[]; doors: number; kind: (string | null)[]; maps: unknown[]; indoor: [number, number]; drive: ({ rpm: number; gear: number; speed: number; boost: boolean } | null)[]; away: boolean[]; heard: string | null; horns: number[]; hornShown: [boolean, boolean, boolean][] };
/** A page's host with the parts the car's side reads, and a record of what it was told. */
const heard = { hz: 0, engine: 0, tyres: 0 };
function pageHost(touch: boolean): { host: never; said: Said; world: { current: unknown } } {
  const said: Said = { speech: [], prompt: [], flash: [], down: 0, up: 0, voice: [], thuds: [], doors: 0, kind: [], maps: [], indoor: [0, 0], drive: [], away: [], heard: null, horns: [], hornShown: [], sport: [] };
  const world = { current: null as unknown };
  const host = {
    base: { hour: 12 }, appliedHour: 12, appliedWeather: {}, renderer: { setView: () => undefined },
    touchStart: touch,
    touchModel: { interactDown: () => said.down++, interactUp: () => said.up++ },
    ambient: { voice: () => heard, car: (s: { speed: number; throttle: number; surface: number; distance: number; driven: boolean } | null) => { if (s !== null) carVoice(s.speed, s.throttle, s.surface as 0, s.distance, s.driven, heard); said.voice.push(s === null ? null : { ...s }); }, thud: (v: number) => said.thuds.push(v), door: () => said.doors++, horn: (v: number) => said.horns.push(v), indoor: (level: number, voices: number) => { said.indoor = [level, voices]; }, indoorHeard: () => ({ level: said.indoor[0], voices: said.indoor[1] }) },
    input: { engaged: true, setLook: () => undefined },
    hud: { setSport: (shown: boolean, touch: boolean, sport: boolean) => said.sport.push([shown, touch, sport]), setHorn: (shown: boolean, touch: boolean, sounding: boolean) => said.hornShown.push([shown, touch, sounding]), setDrive: (feed: { rpm: number; gear: number; speed: number; boost: boolean } | null, away: boolean) => { said.drive.push(feed === null ? null : { ...feed }); said.away.push(away); }, setMap: (f: unknown) => said.maps.push(f === null ? null : { ...(f as object) }), setLampKind: (k: string | null) => said.kind.push(k), setReveal: () => undefined, setDark: () => undefined, setSpeech: (lines: readonly { text: string }[]) => { said.speech = lines.map((l) => l.text); }, setMenu: () => undefined, setMenuRow: () => undefined, setHeard: (line: string | null) => { said.heard = line; }, setPrompt: (line: string | null, press?: unknown) => said.prompt.push([line, press]), flash: (line: string) => said.flash.push(line) },
    get activeWorld() { return world.current; },
  };
  return { host: host as never, said, world };
}

describe("the car's half of a session", () => {
  const state = (cars: Car[], players: Walker[]): WalkState => ({ tick: 1, players: new Map(players.map((p) => [p.id, p])), nextEntityId: 9, clockShift: 0, rngSeed: 1, cars });

  it("hands the page's prompt only when the line changes, and the touch interact as what a press of it does", () => {
    const { host, said } = pageHost(true);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car();
    const door = atDoor(c, 0);
    const me = walker(door.x, door.z);
    const s = state([c], [me]);
    side.afterSync(undefined as never, s, 7, me, null);
    side.afterSync(undefined as never, s, 7, me, null);
    expect(said.prompt).toHaveLength(1);
    expect(said.prompt[0]?.[0]).toBe(GET_IN);
    const press = said.prompt[0]?.[1] as { down(): void; up(): void };
    press.down();
    press.up();
    expect([said.down, said.up]).toEqual([1, 1]);
    expect(promptShown()).toBe(GET_IN);
    side.afterSync(undefined as never, s, 7, walker(door.x - 5, door.z), null);
    expect(said.prompt.at(-1)).toEqual([null, undefined]);
    expect(promptShown()).toBeNull();
  }, timeLimit(60_000));

  it("hands the HUD the hand torch as the lamp's hint on foot, the car's headlights to a seated driver, and none to a passenger or while getting out", () => {
    const { host, said } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car({ seats: [7, 0, 0, 0] });
    const frame = (me: Walker): void => side.afterSync(undefined as never, state([c], [me]), 7, me, null);
    frame(walker(50, 50));
    expect(said.kind.at(-1)).toBe("lamp");
    frame(walker(10, 20, seated(0)));
    expect(said.kind.at(-1)).toBe("headlights");
    // Back to the torch on getting out.
    frame(walker(50, 50));
    expect(said.kind.at(-1)).toBe("lamp");
    frame(walker(10, 20, seated(0)));
    frame(walker(10, 20, seated(2)));
    expect(said.kind.at(-1)).toBeNull();
    frame(walker(10, 20, { car: 1, seat: 0, phase: LEAVING, ticks: 10 }));
    expect(said.kind.at(-1)).toBeNull();
    side.afterSync(undefined as never, state([c], []), 7, undefined, null);
    expect(said.kind.at(-1)).toBeNull();
  }, timeLimit(60_000));

  it("hands the arms' sway the bob's scale as the engine sets it on the renderer, and whether the game is paused", () => {
    const { host } = pageHost(false);
    const h = host as unknown as { renderer: { setBobScale?: (s: number) => void }; input: { engaged: boolean } };
    const set: number[] = [];
    h.renderer.setBobScale = (v) => set.push(v);
    const side = createCapeSide(host, WALK_SIDE);
    const me = walker(50, 50);
    const frame = (): void => side.afterSync(undefined as never, state([], [me]), 7, me, null);
    frame();
    expect(SWAY_INPUT.paused).toBe(false);
    // The engine sets the scale (a `/bob 1.5` or `/bob off`); the sway sees it and the engine still gets it.
    h.renderer.setBobScale(1.5);
    expect(SWAY_INPUT.scale).toBe(1.5);
    h.renderer.setBobScale(0);
    expect(SWAY_INPUT.scale).toBe(0);
    expect(set).toEqual([1.5, 0]);
    h.input.engaged = false;
    frame();
    expect(SWAY_INPUT.paused).toBe(true);
    h.input.engaged = true;
    frame();
    expect(SWAY_INPUT.paused).toBe(false);
    // Wrapped once: a second frame does not wrap it again.
    frame();
    h.renderer.setBobScale(0.5);
    expect(set).toEqual([1.5, 0, 0.5]);
    SWAY_INPUT.scale = 0.5;
  }, timeLimit(60_000));

  it("gives no press to a screen with a keyboard", () => {
    const { host, said } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car();
    const door = atDoor(c, 0);
    const me = walker(door.x, door.z);
    side.afterSync(undefined as never, state([c], [me]), 7, me, null);
    expect(said.prompt[0]).toEqual([GET_IN, undefined]);
  }, timeLimit(60_000));

  it("shows no room in Get out's place when a stopped, seated player's click leaves them seated 0.3 s on, for a moment", () => {
    const { host, said } = pageHost(false);
    let now = 50;
    const side = createCapeSide(host, WALK_SIDE, () => now);
    const c = car({ seats: [7, 0, 0, 0] });
    const me = walker(10, 20, seated());
    const s = state([c], [me]);
    const click = { seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: INTERACT_BIT };
    side.afterSync(undefined as never, s, 7, me, click);
    expect(said.prompt.at(-1)?.[0]).toBe(GET_OUT);
    now += NO_ROOM_AFTER - 0.1;
    side.afterSync(undefined as never, s, 7, me, null);
    expect(said.prompt.at(-1)?.[0]).toBe(GET_OUT);
    now += 0.1;
    side.afterSync(undefined as never, s, 7, me, null);
    expect(said.prompt.at(-1)?.[0]).toBe(NO_ROOM_TO_GET_OUT);
    now += NO_ROOM_SHOWN + 0.1;
    side.afterSync(undefined as never, s, 7, me, null);
    expect(said.prompt.at(-1)?.[0]).toBe(GET_OUT);
    // A click that did start leaving shows nothing of the kind.
    const leaving = walker(10, 20, { car: 1, seat: 0, phase: LEAVING, ticks: 30 });
    now += 5;
    side.afterSync(undefined as never, s, 7, me, click);
    now += 0.1;
    side.afterSync(undefined as never, s, 7, leaving, null);
    now += 0.3;
    side.afterSync(undefined as never, s, 7, leaving, null);
    expect(said.prompt.at(-1)?.[0]).toBeNull();
  }, timeLimit(60_000));

  it("hands the HUD the driven car's revs, gear and speed for its gauges, and none to a passenger, a walker or a driver getting out", () => {
    const { host, said } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car({ seats: [7, 0, 0, 0], speed: 21, gear: 2, rpm: 2300 });
    const other = car({ id: 2, seats: [0, 0, 0, 0], speed: 3, gear: 1, rpm: 900 });
    const frame = (me: Walker): void => side.afterSync(undefined as never, state([other, c], [me]), 7, me, null);
    frame(walker(50, 50));
    expect(said.drive.at(-1)).toBeNull();
    frame(walker(10, 20, seated(0)));
    expect(said.drive.at(-1)).toEqual({ rpm: 2300, gear: 2, speed: 21, boost: false });
    // Sport shows on the selector and on the switch at once, on the throttle or off it, and goes with another press.
    expect(said.sport.at(-1)).toEqual([true, false, false]);
    toggleSport();
    frame(walker(10, 20, seated(0)));
    expect(said.drive.at(-1)?.boost).toBe(true);
    expect(said.sport.at(-1)).toEqual([true, false, true]);
    toggleSport();
    frame(walker(10, 20, seated(0)));
    expect(said.drive.at(-1)?.boost).toBe(false);
    expect(said.away.at(-1)).toBe(false);
    // The cinematic view puts them away, and its going brings them back.
    VIEW_SEEN.cine = true;
    frame(walker(10, 20, seated(0)));
    expect(said.away.at(-1)).toBe(true);
    VIEW_SEEN.cine = false;
    frame(walker(10, 20, seated(0)));
    expect(said.away.at(-1)).toBe(false);
    // A scene's script keeps them away whatever shot it shows, the ordinary view behind the car included, until it is cleared.
    VIEW_SCRIPT.set([{ at: 0, shot: 4 }, { at: 5, shot: "chase" }], 22);
    frame(walker(10, 20, seated(0)));
    expect(said.away.at(-1)).toBe(true);
    VIEW_SCRIPT.step(30);
    expect(VIEW_SCRIPT.read()?.shot).toBe("chase");
    frame(walker(10, 20, seated(0)));
    expect(said.away.at(-1)).toBe(true);
    VIEW_SCRIPT.set(null);
    frame(walker(10, 20, seated(0)));
    expect(said.away.at(-1)).toBe(false);
    frame(walker(10, 20, seated(2)));
    expect(said.drive.at(-1)).toBeNull();
    frame(walker(10, 20, { car: 1, seat: 0, phase: LEAVING, ticks: 10 }));
    expect(said.drive.at(-1)).toBeNull();
    side.afterSync(undefined as never, state([c], []), 7, undefined, null);
    expect(said.drive.at(-1)).toBeNull();
  }, timeLimit(60_000));

  it("sends the sprint button for a driver in Sport and never in Drive, whatever Shift does, leaves a walker's and a passenger's alone, and begins each drive in Drive", () => {
    const { host, said } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car({ seats: [7, 0, 0, 0] });
    const sent = (me: Walker, buttons: number): boolean =>
      (side.command({ seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons } as never, me, undefined as never).buttons & MoveButton.Sprint) !== 0;
    const at = (me: Walker): void => side.afterSync(undefined as never, state([c], [me]), 7, me, null);
    const driver = walker(10, 20, seated(0));
    const foot = walker(50, 50);
    // On foot the sprint is the sprint, and there is no mode to change.
    at(foot);
    toggleSport();
    expect(SPORT.on).toBe(false);
    expect(sent(foot, MoveButton.Sprint)).toBe(true);
    expect(sent(foot, 0)).toBe(false);
    expect(said.sport.at(-1)).toEqual([false, false, false]);
    // Driving, Shift held is nothing to the command; the mode is all of it.
    at(driver);
    expect(sent(driver, MoveButton.Sprint)).toBe(false);
    toggleSport();
    expect(sent(driver, 0)).toBe(true);
    expect(sent(driver, MoveButton.Sprint)).toBe(true);
    // It is kept from frame to frame, and goes when the driver gets out.
    at(driver);
    at(driver);
    expect(sent(driver, 0)).toBe(true);
    at(walker(10, 20, { car: 1, seat: 0, phase: LEAVING, ticks: 10 }));
    expect(SPORT.on).toBe(false);
    at(driver);
    expect(sent(driver, 0)).toBe(false);
    // A passenger has no mode.
    at(walker(10, 20, seated(2)));
    toggleSport();
    expect(SPORT.on).toBe(false);
    at(driver);
    toggleSport();
    side.dispose();
    expect(SPORT).toEqual({ on: false, driving: false });
  }, timeLimit(60_000));

  it("sends the horn bit for a seated driver holding the button or the key, and for nobody else", () => {
    const { host } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const sample = (): { seq: number; moveX: number; moveZ: number; yaw: number; pitch: number; buttons: number } => ({ seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 });
    const bit = (me: Walker | undefined): number => side.command(sample() as never, me as never, undefined as never).buttons & HORN_BIT;
    const driver = walker(10, 20, seated(0));
    expect(bit(driver)).toBe(0);
    HORN_HELD.button = true;
    expect(bit(driver)).toBe(HORN_BIT);
    expect(bit(walker(10, 20, seated(2)))).toBe(0);
    expect(bit(walker(10, 20))).toBe(0);
    expect(bit(walker(10, 20, { car: 1, seat: 0, phase: LEAVING, ticks: 3 }))).toBe(0);
    expect(bit(undefined)).toBe(0);
    HORN_HELD.button = false;
    expect(bit(driver)).toBe(0);
  }, timeLimit(60_000));

  it("sends the horn bit for H while play has the controls, from the keyboard the side listens to", () => {
    type Key = { code?: string; key?: string };
    const listeners = new Map<string, ((e: Key) => void)[]>();
    const win = {
      addEventListener: (t: string, l: (e: Key) => void) => listeners.set(t, [...(listeners.get(t) ?? []), l]),
      removeEventListener: (t: string, l: (e: Key) => void) => listeners.set(t, (listeners.get(t) ?? []).filter((x) => x !== l)),
    };
    const fire = (t: string, code: string): void => listeners.get(t)?.forEach((l) => l({ code, key: "h", ctrlKey: false, altKey: false, metaKey: false, repeat: false, target: null } as Key));
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", { pointerLockElement: {} });
    try {
      const { host } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const sample = { seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 };
      const bit = (me: Walker): number => side.command({ ...sample } as never, me, undefined as never).buttons & HORN_BIT;
      fire("keydown", "KeyH");
      expect(bit(walker(10, 20, seated(0)))).toBe(HORN_BIT);
      expect(bit(walker(10, 20, seated(1)))).toBe(0);
      fire("keyup", "KeyH");
      expect(bit(walker(10, 20, seated(0)))).toBe(0);
      side.dispose();
      expect([...listeners.values()].flat()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
      HORN_HELD.key = false;
    }
  }, timeLimit(60_000));

  it("tells the HUD to show the horn only while the local player drives, with the touch flag and whether their car's horn sounds", () => {
    const { host, said } = pageHost(true);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car({ seats: [7, 0, 0, 0] });
    const frame = (me: Walker, cars: Car[] = [c]): void => side.afterSync(undefined as never, state(cars, [me]), 7, me, null);
    frame(walker(50, 50));
    expect(said.hornShown.at(-1)).toEqual([false, true, false]);
    frame(walker(10, 20, seated(0)));
    expect(said.hornShown.at(-1)).toEqual([true, true, false]);
    frame(walker(10, 20, seated(0)), [car({ seats: [7, 0, 0, 0], controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: true } })]);
    expect(said.hornShown.at(-1)).toEqual([true, true, true]);
    frame(walker(10, 20, seated(2)));
    expect(said.hornShown.at(-1)).toEqual([false, true, false]);
  }, timeLimit(60_000));

  it("feeds the sound the nearest honking car's level, the local driver's own at full, and silence when none honks or none is near", () => {
    const { host, said } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const honk = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: true };
    const me = walker(0, 0);
    const frame = (cars: Car[], who: Walker = me): void => side.afterSync(undefined as never, state(cars, [who]), 7, who, null);
    frame([car({ id: 1, x: 100, z: 0 })]);
    expect(said.horns.at(-1)).toBe(0);
    frame([car({ id: 1, x: 10, z: 0, controls: { ...honk, horn: false } })]);
    expect(said.horns.at(-1)).toBe(0);
    frame([car({ id: 1, x: 40, z: 0, controls: honk }), car({ id: 2, x: 0, z: 20, controls: honk })]);
    expect(said.horns.at(-1)).toBeCloseTo(earshot(20), 9);
    frame([car({ id: 1, x: HEARD_WITHIN + 5, z: 0, controls: honk })]);
    expect(said.horns.at(-1)).toBe(0);
    // The driver's own horn is beside them, whatever the car's place.
    const driver = walker(300, 300, seated(0, 1));
    frame([car({ id: 1, x: 303, z: 300, seats: [7, 0, 0, 0], controls: honk })], driver);
    expect(said.horns.at(-1)).toBe(1);
    side.afterSync(undefined as never, state([], []), 7, undefined, null);
    expect(said.horns.at(-1)).toBe(0);
  }, timeLimit(60_000));

  it("answers the page's lamp button from the car", () => {
    const { host } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const c = car({ lights: true, seats: [7, 0, 0, 0] });
    const me = walker(10, 20, seated());
    side.afterSync(undefined as never, state([c], [me]), 7, me, null);
    expect(side.lampOn(me)).toBe(true);
    expect(side.lampOn(walker(0, 0))).toBe(false);
  }, timeLimit(60_000));

  it("brings the car back on the host between ticks, and tells a follower only the host can", () => {
    const { host, said, world } = pageHost(false);
    const side = createCapeSide(host, WALK_SIDE);
    const mine = worldFor(seed);
    mine.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
    side.hostStarted({ world: mine } as never);
    world.current = mine;
    const start = { x: mine.state.cars[0]?.x, z: mine.state.cars[0]?.z };
    const away = mine.state.cars[0] as Car;
    away.x += 50;
    away.z -= 30;
    away.lights = true;
    expect(side.applyOwnView("carhome", [])).toBe(true);
    expect({ x: away.x, z: away.z, lights: away.lights }).toEqual({ ...start, lights: false });
    expect(said.flash).toEqual([CAR_RETURNED]);
    // A world that is not the host's: a follower's.
    world.current = { ...mine };
    away.x += 50;
    expect(side.applyOwnView("carhome", [])).toBe(true);
    expect(away.x).not.toBe(start.x);
    expect(said.flash).toEqual([CAR_RETURNED, HOST_RETURNS_CAR]);
    // Before any world, as a link's address is read: nothing to bring back, and nothing said.
    world.current = null;
    expect(side.applyOwnView("carhome", [])).toBe(true);
    expect(said.flash).toHaveLength(2);
    expect(side.applyOwnView("something else", [])).toBe(false);
  }, timeLimit(60_000));

  it("names the console command with no argument, and keeps it out of the address", () => {
    const [spec] = CAR_COMMANDS;
    expect(CAR_COMMANDS).toHaveLength(1);
    expect(spec?.name).toBe("carhome");
    expect(spec?.kind).toBe("view");
    expect(spec?.validate([])).toBeNull();
    expect(spec?.validate(["now"])).toMatch(/no argument/);
    expect(spec?.scriptValue?.([])).toBe(spec?.defaultValue);
  }, timeLimit(60_000));

  describe("the car's sound", () => {
    const at = (tick: number, cars: Car[], players: Walker[]): WalkState => ({ ...state(cars, players), tick });

    it("feeds the nearest car, whoever drives it, and none when no car is within 80 m", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(0, 0);
      const near = car({ id: 1, x: 12, z: 5, speed: 7, seats: [9, 0, 0, 0], controls: { throttle: 1, turn: 0, handbrake: false, boost: false, horn: false } });
      const far = car({ id: 2, x: 60, z: 0, speed: 20, seats: [8, 0, 0, 0] });
      side.afterSync(undefined as never, at(1, [far, near], [me]), 7, me, null);
      const fed = said.voice.at(-1);
      expect(fed?.speed).toBe(7);
      expect(fed?.throttle).toBe(1);
      expect(fed?.distance).toBeCloseTo(13, 6);
      expect(voiceShown()).toMatchObject({ distance: fed?.distance, surface: fed?.surface });
      expect(voiceShown()?.engine).toBeGreaterThan(0);
      side.afterSync(undefined as never, at(2, [car({ id: 2, x: 90, z: 0, seats: [8, 0, 0, 0] })], [me]), 7, me, null);
      expect(said.voice.at(-1)).toBeNull();
      expect(voiceShown()).toBeNull();
    }, timeLimit(60_000));

    it("hears a car with a driver at rest idle, and an empty one silent or only rolling", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(0, 0);
      const feed = (tick: number, c: Car[]): void => side.afterSync(undefined as never, at(tick, c, [me]), 7, me, null);
      feed(1, [car({ x: 5, z: 0, speed: 0, seats: [9, 0, 0, 0] })]);
      expect(said.voice.at(-1)?.driven).toBe(true);
      expect(voiceShown()?.engine).toBeGreaterThan(0);
      feed(2, [car({ x: 5, z: 0, speed: 0 })]);
      expect(said.voice.at(-1)).toBeNull();
      expect(voiceShown()).toBeNull();
      feed(3, [car({ x: 5, z: 0, speed: 5 })]);
      expect(said.voice.at(-1)?.driven).toBe(false);
      expect(voiceShown()?.engine).toBe(0);
      expect(voiceShown()?.tyres).toBeGreaterThan(0);
    }, timeLimit(60_000));

    it("chooses a far car with a driver over a near empty one at rest", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(0, 0);
      const empty = car({ id: 1, x: 5, z: 0 });
      const driven = car({ id: 2, x: 50, z: 0, seats: [9, 0, 0, 0] });
      side.afterSync(undefined as never, at(1, [empty, driven], [me]), 7, me, null);
      expect(said.voice.at(-1)?.distance).toBe(50);
    }, timeLimit(60_000));

    it("hears the local player's own place, so a seated driver's car is beside them", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const c = car({ x: 30, z: 40, seats: [7, 0, 0, 0] });
      side.afterSync(undefined as never, at(1, [c], [walker(30, 40, seated())]), 7, walker(30, 40, seated()), null);
      expect(said.voice.at(-1)?.distance).toBe(0);
    }, timeLimit(60_000));

    it("thuds on a hard stop, scaled by the ticks between frames, and not for brisk braking", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20);
      side.afterSync(undefined as never, at(10, [car({ speed: 15 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
      side.afterSync(undefined as never, at(11, [car({ speed: 14 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
      side.afterSync(undefined as never, at(12, [car({ speed: 6 })], [me]), 7, me, null);
      expect(said.thuds).toHaveLength(1);
      expect(said.thuds[0]).toBeGreaterThan(0);
      // Four ticks between frames allow 12 m/s of braking before it is a hit.
      side.afterSync(undefined as never, at(16, [car({ speed: 6 })], [me]), 7, me, null);
      side.afterSync(undefined as never, at(20, [car({ speed: 0 })], [me]), 7, me, null);
      expect(said.thuds).toHaveLength(1);
    }, timeLimit(60_000));

    it("is silent of a car a scene holds, though its record keeps its speed, and hears no hit in the stop of one brought to rest meanwhile", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20, seated());
      const c = car({ speed: 22, seats: [7, 0, 0, 0] });
      const frame = (tick: number, over: Partial<Car> = {}): void => side.afterSync(undefined as never, at(tick, [{ ...c, ...over }], [me]), 7, me, null);
      frame(10);
      expect(said.voice.at(-1)?.speed).toBe(22);
      CAR_HELD.on = true;
      try {
        frame(11);
        expect(said.voice.at(-1)).toBeNull();
        expect(said.horns.at(-1)).toBe(0);
        frame(12, { speed: 0 });
      } finally {
        CAR_HELD.on = false;
      }
      frame(13, { speed: 0 });
      expect(said.thuds).toEqual([]);
      expect(said.voice.at(-1)?.speed).toBe(0);
    }, timeLimit(60_000));

    it("does not thud on the first frame a car is seen, on one put back at the office, or on a new world's first frame", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20);
      side.afterSync(undefined as never, at(10, [car({ speed: 0 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
      side.afterSync(undefined as never, at(11, [car({ speed: 20 })], [me]), 7, me, null);
      side.afterSync(undefined as never, at(12, [car({ speed: 0, x: 400, z: 400 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
      side.afterSync(undefined as never, at(13, [car({ speed: 25, x: 400, z: 400 })], [me]), 7, me, null);
      side.worldIn(undefined as never);
      side.afterSync(undefined as never, at(14, [car({ speed: 0, x: 400, z: 400 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
    }, timeLimit(60_000));

    it("thuds when a moving car comes to touch a thing that gives way, once, louder the faster it goes, and not for a car that stands on it", () => {
      // With no world handed in, the town is the state's own seed's (1, in these states).
      // (A stop sign that stands alone: nothing else that gives way within 12 m of it, so that the car's path to it, over it and on past it touches it and nothing else. Where a street's corner has a trash can, a newspaper box or a second sign by it, a car that comes to the sign touches that as well and two thuds are right.)
      const all = knockablesFor(1).list;
      const sign = all.find((k) => k.kind === "stop" && all.every((o) => o === k || Math.hypot(o.x - k.x, o.z - k.z) > 12)) as Knockable;
      expect(sign, "a stop sign that stands alone in the town of seed 1").toBeDefined();
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(sign.x, sign.z);
      // Coming at the post along +z, 4 m short of it: nothing yet.
      side.afterSync(undefined as never, at(10, [car({ x: sign.x, z: sign.z - 4, speed: 8 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
      // On it: heard, as loud as its speed makes it, at no distance.
      side.afterSync(undefined as never, at(11, [car({ x: sign.x, z: sign.z - 2, speed: 8 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([knockLoudness(8)]);
      // Still on it, and going on: nothing more.
      side.afterSync(undefined as never, at(12, [car({ x: sign.x, z: sign.z - 1, speed: 8 })], [me]), 7, me, null);
      side.afterSync(undefined as never, at(13, [car({ x: sign.x, z: sign.z + 6, speed: 8 })], [me]), 7, me, null);
      expect(said.thuds).toHaveLength(1);
      // Rolled on to it at a crawl: no hit.
      side.afterSync(undefined as never, at(14, [car({ x: sign.x, z: sign.z + 2, speed: -0.3 })], [me]), 7, me, null);
      expect(said.thuds).toHaveLength(1);
      expect(knockLoudness(20)).toBeGreaterThan(knockLoudness(2));
      expect(knockLoudness(200)).toBe(1);
    }, timeLimit(120_000));

    it("hands the hud what the town's people are saying this frame, and nothing when they are quiet", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20);
      showCaptions([{ x: 0.5, y: 0.4, text: "Morning, detective.", alpha: 1, depth: 3, mean: false }]);
      side.afterSync(undefined as never, at(10, [], [me]), 7, me, null);
      expect(said.speech).toEqual(["Morning, detective."]);
      showCaptions([]);
      side.afterSync(undefined as never, at(11, [], [me]), 7, me, null);
      expect(said.speech).toEqual([]);
    }, timeLimit(60_000));

    it("does not thud on a car out of earshot, and softens one far off", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(0, 0);
      const run = (x: number, tick: number, speed: number): void => side.afterSync(undefined as never, at(tick, [car({ x, z: 0, speed })], [me]), 7, me, null);
      run(100, 1, 20);
      run(100, 2, 0);
      expect(said.thuds).toEqual([]);
      run(3, 3, 20);
      run(3, 4, 0);
      run(60, 5, 20);
      run(60, 6, 0);
      expect(said.thuds).toHaveLength(2);
      expect(said.thuds[0]).toBeGreaterThan(said.thuds[1] as number);
    }, timeLimit(60_000));

    it("keeps a record only for the cars there are", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20);
      side.afterSync(undefined as never, at(1, [car({ id: 5, speed: 20 })], [me]), 7, me, null);
      side.afterSync(undefined as never, at(2, [], [me]), 7, me, null);
      // Car 5 comes back with no record kept: it is seen afresh, not compared with the car it was.
      side.afterSync(undefined as never, at(3, [car({ id: 5, speed: 0 })], [me]), 7, me, null);
      expect(said.thuds).toEqual([]);
    }, timeLimit(60_000));

    it("sounds the door when the local player's ride starts and when it ends, and not while it goes on", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const c = car({ seats: [7, 0, 0, 0] });
      const frame = (tick: number, ride: Ride): void => {
        const me = walker(10, 20, ride);
        side.afterSync(undefined as never, at(tick, [c], [me]), 7, me, null);
      };
      frame(1, newRide());
      expect(said.doors).toBe(0);
      frame(2, { car: 1, seat: 0, phase: ENTERING, ticks: 0 });
      expect(said.doors).toBe(1);
      frame(3, { car: 1, seat: 0, phase: ENTERING, ticks: 20 });
      frame(4, seated());
      frame(5, seated());
      expect(said.doors).toBe(1);
      frame(6, { car: 1, seat: 0, phase: LEAVING, ticks: 0 });
      expect(said.doors).toBe(1);
      frame(7, newRide());
      expect(said.doors).toBe(2);
    }, timeLimit(60_000));

    it("lets the car go silent when the session ends", () => {
      const { host, said } = pageHost(false);
      const side = createCapeSide(host, WALK_SIDE);
      const me = walker(10, 20);
      side.afterSync(undefined as never, at(1, [car()], [me]), 7, me, null);
      side.dispose();
      expect(said.voice.at(-1)).toBeNull();
      expect(voiceShown()).toBeNull();
    }, timeLimit(60_000));
  });
});

describe("the order list's pick in the command", () => {
  it("adds no order bits with no list shown, and exactly the order bit with the index for one command after a pick", () => {
    const { host } = pageHost(false);
    const now = { t: 10 };
    const side = createCapeSide(host, WALK_SIDE, () => now.t);
    const room = insideRooms(seed).find((r) => r.name === "bar") as InsideRoom;
    const sitting = walker(0, 0);
    sitting.inside = { place: room.id, phase: SITTING, ticks: 0, spot: spotsOf(room).find((sp) => sp.kind === "seat")!.id };
    SERVICE.staff = false;
    const s: WalkState = { tick: 1, players: new Map([[7, sitting]]), nextEntityId: 9, clockShift: 0, rngSeed: 1, cars: [] };
    const cmd = (me: Walker): number => side.command({ seq: 1, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 } as never, me, undefined as never).buttons;
    // No list yet (the frame has not shown it): a pick sent by nothing adds nothing.
    expect(cmd(sitting)).toBe(0);
    // The menu is handed over after the server's walk (here none is drawn: about two seconds), and not before.
    side.afterSync({ forest: { seed } } as never, s, 7, sitting, null);
    ORDER_PICK.index = 2;
    expect(cmd(sitting)).toBe(0);
    ORDER_PICK.index = -1;
    for (let i = 0; i < 30; i++) {
      now.t += 0.1;
      side.afterSync({ forest: { seed } } as never, s, 7, sitting, null);
    }
    ORDER_PICK.index = 2;
    expect(cmd(sitting)).toBe(ORDER_BIT | (2 << 5));
    expect(cmd(sitting)).toBe(0);
    // A walker on the street gets no list: the pick is not sent.
    const on = walker(0, 0);
    side.afterSync({ forest: { seed } } as never, { ...s, players: new Map([[7, on]]) }, 7, on, null);
    ORDER_PICK.index = 1;
    expect(cmd(on)).toBe(0);
    side.dispose();
  }, timeLimit(60_000));
});
