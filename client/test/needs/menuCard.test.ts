import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { itemName, menuModel, placeName } from "../../src/game/needs/menuCard.js";
import * as words from "../../src/game/words.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { menuOf, servesOf } from "../../src/sim/needs/spots.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const SEED = HEAVY_SEEDS[0] as number;
const rooms = insideRooms(SEED);
const room = (name: string) => rooms.find((r) => r.name === name)!;

describe("the menu card of each place", () => {
  it("is the bar's taproom board, the cafe's chalkboard and the restaurant's printed card, each with the order list's items in order", () => {
    for (const name of ["bar", "cafe", "restaurant"] as const) {
      const card = menuModel(SEED, room(name))!;
      expect(card.look).toBe(name);
      expect(card.lines.map((l) => l.item)).toEqual(menuOf(servesOf(room(name))));
      expect(card.lines.map((l) => l.key)).toEqual(card.lines.map((_, i) => String(i + 1)));
    }
  });
  it("has none for a room that serves nothing", () => {
    expect(menuModel(SEED, room("lodging"))).toBeNull();
    expect(menuModel(SEED, room("office"))).toBeNull();
  });
  it("is titled with the place's own name from the plan, or a plain one where the unit has none", () => {
    for (const name of ["bar", "cafe", "restaurant"] as const) {
      const card = menuModel(SEED, room(name))!;
      expect(card.title).toBe(placeName(SEED, room(name), name));
      expect(card.title.length).toBeGreaterThan(0);
    }
  });
  it("gives every line a description of its own and a name, with no price", () => {
    for (const name of ["bar", "cafe", "restaurant"] as const) {
      for (const l of menuModel(SEED, room(name))!.lines) {
        expect(l.blurb.length, `${name} ${l.item}`).toBeGreaterThan(0);
        expect(l.name.length).toBeGreaterThan(0);
        expect(`${l.name} ${l.blurb}`).not.toMatch(/[$€£]|\d/);
      }
    }
    expect(menuModel(SEED, room("bar"))!.lines[0]!.blurb).toBe("Local amber, on tap.");
  });
  it("calls the restaurant's meal the salmon, and leaves every other item's name as the order list has it", () => {
    expect(itemName("restaurant", "meal")).toBe(words.ITEM_SALMON);
    expect(words.ITEM_SALMON).toBe("Cedar-plank salmon");
    expect(itemName("restaurant", "wine")).toBe(words.MENU_WORDS.wine);
    expect(itemName("bar", "beer")).toBe(words.MENU_WORDS.beer);
    expect(menuModel(SEED, room("restaurant"))!.lines[0]!.name).toBe("Cedar-plank salmon");
  });
  it("is built once for a room", () => {
    expect(menuModel(SEED, room("bar"))).toBe(menuModel(SEED, room("bar")));
  });
});
