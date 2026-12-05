import "../../src/terrain.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import * as words from "../../src/game/words.js";
import { displayLanguage, slur } from "../../src/game/needs/slur.js";
import { listenOrderKeys, orderBits, orderItems, ORDER_KEYS, ORDER_PICK, refusedPick, takeOrderBits, type OrderKeyTarget } from "../../src/game/needs/orderList.js";
import { promptFor } from "../../src/game/car/side.js";
import { doorLine } from "../../src/game/doors.js";
import { newRide } from "../../src/sim/car/rules.js";
import { doorPlace } from "../../src/sim/car/seats.js";
import { newCar } from "../../src/sim/car/start.js";
import { ASLEEP, fromRoom, INSIDE, insideRooms, newInside, SITTING, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds, type ItemId } from "../../src/sim/needs/needs.js";
import { menuOf, servesOf, spotsOf } from "../../src/sim/needs/spots.js";
import type { Walker } from "../../src/sim.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = HEAVY_SEEDS[0] as number;
const rooms = insideRooms(SEED);
const room = (name: string): InsideRoom => rooms.find((r) => r.name === name) as InsideRoom;
const walker = (pos: { x: number; y: number; z: number }, inside: Inside = newInside()): Walker => ({
  id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside, order: { item: -1, ticks: 0 }, key: false,
});
/** A walker on a room's first spot of a kind. */
const onSpot = (r: InsideRoom, kind: "seat" | "bed" | "shower", phase: Inside["phase"] = INSIDE): Walker => {
  const sp = spotsOf(r).find((s) => s.kind === kind)!;
  const p = fromRoom(r, r.s0 + sp.s, sp.d);
  return walker({ x: p.x, y: sp.y + PLAYER_HALF.y, z: p.z }, { place: r.id, phase, ticks: 0, spot: 0 });
};

describe("the car's refusal line", () => {
  it("says not to drink and drive to a player with a drink in them, and get in to one without", () => {
    const car = newCar(SEED, 1);
    car.speed = 0;
    const door = { x: 0, z: 0 };
    doorPlace(car, 0, door);
    const p = walker({ x: door.x, y: car.y + PLAYER_HALF.y, z: door.z });
    expect(promptFor(p, [car], SEED, 0)).toBe(words.GET_IN);
    p.needs.drinks = 1;
    p.needs.drinksAt = 0;
    expect(promptFor(p, [car], SEED, 0)).toBe("Please don't drink and drive");
    expect(words.DONT_DRINK_AND_DRIVE).toBe("Please don't drink and drive");
    // At a passenger's door a drinker is asked in (a designated driver takes the wheel); full, nothing is offered.
    const pass = { x: 0, z: 0 };
    doorPlace(car, 1, pass);
    const q = walker({ x: pass.x, y: car.y + PLAYER_HALF.y, z: pass.z });
    q.needs.drinks = 1;
    q.needs.drinksAt = 0;
    expect(promptFor(q, [car], SEED, 0)).toBe(words.GET_IN);
    car.seats[1] = 9;
    expect(promptFor(q, [car], SEED, 0)).toBe("Please don't drink and drive");
  });
});

describe("the prompts in a room", () => {
  it("offers to sit at a seat, to sleep at the bed and to shower at the shower", () => {
    expect(doorLine(onSpot(room("bar"), "seat"), SEED)).toBe(words.SIT);
    expect(doorLine(onSpot(room("lodging"), "bed"), SEED)).toBe(words.SLEEP);
    expect(doorLine(onSpot(room("lodging"), "shower"), SEED)).toBe(words.SHOWER);
    expect([words.SIT, words.SLEEP, words.SHOWER]).toEqual(["Click to sit", "Click to sleep", "Click to shower"]);
  });
  it("offers to get up while sitting, in a serving room and in one without a list, and says nothing while asleep", () => {
    expect(doorLine(onSpot(room("bar"), "seat", SITTING), SEED)).toBe(words.GET_UP);
    expect(doorLine(onSpot(room("lodging"), "seat", SITTING), SEED)).toBe(words.GET_UP);
    expect(doorLine(onSpot(room("lodging"), "bed", ASLEEP), SEED)).toBeNull();
  });
  it("does not offer a seat another player holds", () => {
    const bar = room("bar");
    const me = onSpot(bar, "seat");
    const sp = spotsOf(bar).find((s) => s.kind === "seat")!;
    const other = { ...walker({ x: 0, y: 0, z: 0 }, { place: bar.id, phase: SITTING, ticks: 0, spot: sp.id }), id: 2 };
    expect(doorLine(me, SEED, [other])).not.toBe(words.SIT);
    expect(doorLine(me, SEED, [{ ...other, inside: { ...other.inside, place: bar.id + 1 } }])).toBe(words.SIT);
    expect(doorLine(me, SEED, [{ ...other, inside: { ...other.inside, phase: INSIDE, spot: 0 } }])).toBe(words.SIT);
  });
  it("has the lines the brief names", () => {
    expect(words.WAITING_FOR).toBe("Waiting for players: {n}");
    expect(words.CUT_OFF_LINE).toBe("I think you've had enough.");
  });
});

describe("slur", () => {
  it("turns s to sh outside short words, keeps the word count, and only acts in English", () => {
    expect(slur("This is a test", "en")).toContain("Thish");
    expect(slur("This is a test", "en")).toContain(" is ");
    for (const t of ["This is a test", "Another round, please, for the whole house", "x"]) expect(slur(t, "en").split(" ").length).toBe(t.split(" ").length);
    expect(slur("This is a test", "fr")).toBe("This is a test");
    expect(slur("This is a test", "en-US")).toContain("Thish");
  });
  it("doubles a vowel in every third word", () => {
    expect(slur("one two three four five six", "de")).toBe("one two three four five six");
    expect(slur("one two three four five six", "en")).toBe("one two threee four five shiix");
  });
});

describe("the order list", () => {
  it("has the bar's four items, the first labelled as the beer, and none in the lodging", () => {
    const items = orderItems(room("bar"));
    expect(items.length).toBe(4);
    expect(items[0]).toEqual({ item: "beer", label: words.MENU_WORDS.beer });
    expect(items.map((i) => i.item)).toEqual(menuOf(servesOf(room("bar"))));
    expect(orderItems(room("lodging"))).toEqual([]);
    expect(ORDER_KEYS).toEqual(["Digit1", "Digit2", "Digit3", "Digit4"]);
  });
  it("makes a pick the order bit with its index in bits 5 and 6", () => {
    expect(orderBits(2)).toBe(128 | (2 << 5));
    expect(orderBits(0)).toBe(128);
  });
  it("names every item", () => {
    const all: ItemId[] = ["beer", "whiskey", "wine", "water", "coffee", "pretzels", "pastry", "sandwich", "meal"];
    for (const id of all) expect(words.MENU_WORDS[id].length).toBeGreaterThan(0);
  });
});

describe("the language the words are shown in", () => {
  it("is English whatever the browser says, so a drunk line slurs", () => {
    vi.stubGlobal("navigator", { language: "fr-FR" });
    expect(displayLanguage()).toBe("en");
    expect(slur("This is a test", displayLanguage())).toContain("Thish");
    vi.unstubAllGlobals();
  });
});

describe("the pick of an entry", () => {
  type Ev = Parameters<Parameters<OrderKeyTarget["addEventListener"]>[1]>[0];
  const fake = (): { target: OrderKeyTarget; fire(e: Ev): void; count(): number } => {
    const ls: ((e: Ev) => void)[] = [];
    return {
      target: { addEventListener: (_t, l) => ls.push(l), removeEventListener: (_t, l) => { const i = ls.indexOf(l as never); if (i >= 0) ls.splice(i, 1); } },
      fire: (e) => ls.slice().forEach((l) => l(e)),
      count: () => ls.length,
    };
  };
  beforeEach(() => { ORDER_PICK.index = -1; });

  it("is taken once as the order bits, then nothing", () => {
    expect(takeOrderBits()).toBe(0);
    ORDER_PICK.index = 2;
    expect(takeOrderBits()).toBe(128 | (2 << 5));
    expect(takeOrderBits()).toBe(0);
  });

  it("is made by keys 1 to 4 only while the list is shown, play has the controls, and focus is not in a field", () => {
    const k = fake();
    let playing = true;
    let shown = 3;
    const undo = listenOrderKeys(k.target, () => playing, () => shown);
    k.fire({ code: "Digit2" });
    expect(ORDER_PICK.index).toBe(1);
    ORDER_PICK.index = -1;
    k.fire({ code: "Digit4" });
    expect(ORDER_PICK.index).toBe(-1);
    shown = 0;
    k.fire({ code: "Digit1" });
    expect(ORDER_PICK.index).toBe(-1);
    shown = 4;
    playing = false;
    k.fire({ code: "Digit1" });
    expect(ORDER_PICK.index).toBe(-1);
    playing = true;
    k.fire({ code: "Digit1", target: { tagName: "INPUT" } });
    k.fire({ code: "Digit1", repeat: true });
    k.fire({ code: "Digit1", metaKey: true });
    k.fire({ code: "KeyA" });
    expect(ORDER_PICK.index).toBe(-1);
    k.fire({ code: "Digit4" });
    expect(ORDER_PICK.index).toBe(3);
    undo();
    expect(k.count()).toBe(0);
  });
});

describe("the cut-off", () => {
  it("refuses alcohol at 6 drinks and over on the screen, and nothing else", () => {
    const entries = [{ item: "beer" as ItemId, label: "Beer" }, { item: "water" as ItemId, label: "Water" }];
    expect(refusedPick(entries, 0, 6)).toBe(true);
    expect(refusedPick(entries, 0, 5)).toBe(false);
    expect(refusedPick(entries, 1, 9)).toBe(false);
    expect(refusedPick(entries, 3, 9)).toBe(false);
    expect(refusedPick(entries, -1, 9)).toBe(false);
  });
});
