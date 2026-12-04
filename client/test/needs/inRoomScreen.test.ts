import { describe, expect, it } from "vitest";
import { hidesTown, wantedOf, whereOf } from "../../src/game/town/insideParts.js";
import { indoors } from "../../src/game/insideWeather.js";
import { ASLEEP, GOING_OUT, INSIDE, OUTSIDE, SITTING, WASHING, isInRoom, type Inside } from "../../src/sim/inside/rooms.js";

const at = (phase: Inside["phase"], spot = 0): Inside => ({ place: 1, phase, ticks: 0, spot });

describe("a player on a seat, in bed or in the shower is in the room, for the screen", () => {
  for (const phase of [SITTING, ASLEEP, WASHING] as const) {
    it(`phase ${phase}: the room is drawn, the town hidden, the room's weather`, () => {
      const p = at(phase, 3);
      expect(isInRoom(p)).toBe(true);
      expect(whereOf(p)).toBe(1);
      expect(wantedOf(p)).toBe(1);
      expect(hidesTown(p)).toBe(true);
      expect(indoors(p)).toBe(true);
    });
  }
  it("standing in the room and the street are as before", () => {
    expect(isInRoom(at(INSIDE))).toBe(true);
    expect(isInRoom(at(GOING_OUT))).toBe(false);
    expect(isInRoom({ place: 0, phase: OUTSIDE, ticks: 0, spot: 0 })).toBe(false);
  });
});
