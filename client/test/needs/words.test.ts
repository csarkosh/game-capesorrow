import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import * as words from "../../src/game/words.js";
import { slur } from "../../src/game/needs/slur.js";
import { orderBits, orderItems, ORDER_KEYS } from "../../src/game/needs/orderList.js";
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
  id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside, order: { item: -1, ticks: 0 },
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
  });
});

describe("the prompts in a room", () => {
  it("offers to sit at a seat, to sleep at the bed and to shower at the shower", () => {
    expect(doorLine(onSpot(room("bar"), "seat"), SEED)).toBe(words.SIT);
    expect(doorLine(onSpot(room("lodging"), "bed"), SEED)).toBe(words.SLEEP);
    expect(doorLine(onSpot(room("lodging"), "shower"), SEED)).toBe(words.SHOWER);
    expect([words.SIT, words.SLEEP, words.SHOWER]).toEqual(["Click to sit", "Click to sleep", "Click to shower"]);
  });
  it("says nothing extra while sitting at a counter, and nothing while asleep", () => {
    expect(doorLine(onSpot(room("bar"), "seat", SITTING), SEED)).toBeNull();
    expect(doorLine(onSpot(room("lodging"), "bed", ASLEEP), SEED)).toBeNull();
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
    expect(slur("one two three four five six", "en")).not.toBe("one two three four five six");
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
