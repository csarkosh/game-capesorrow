/** When the detective says he should check in, and when that it can wait: the watch over the player from the hand-over, frame by frame. */
import { describe, expect, it } from "vitest";
import { AWAY_M, newArrival, stepArrival, type Arrival, type ArrivalSeen } from "../../src/game/driveIn/arrival.js";

const TOWN_Z = 1000;
const BEFORE = TOWN_Z - 50;
const PAST = TOWN_Z + 5;

type Over = Partial<Omit<ArrivalSeen, "route">> & { metres?: number | null; profile?: "foot" | "drive" };
const seen = (o: Over = {}): ArrivalSeen => ({
  z: o.z ?? BEFORE,
  keyed: o.keyed ?? false,
  party: o.party ?? false,
  dest: o.dest === undefined ? "lodging" : o.dest,
  route: o.metres === null || o.metres === undefined ? null : { metres: o.metres, profile: o.profile ?? "drive" },
});
/** Each frame's word, in order. */
const steps = (a: Arrival, frames: readonly Over[]): ("arrive" | "wait" | null)[] => frames.map((f) => stepArrival(a, seen(f), TOWN_Z));

describe("the arrival", () => {
  it("says the arrival once as the town's edge is crossed, and nothing before", () => {
    const a = newArrival();
    expect(a).toEqual({ phase: "toTown", armed: false, least: Infinity, profile: null, last: null });
    expect(steps(a, [{ metres: 900 }, { z: TOWN_Z - 0.01, metres: 700 }])).toEqual([null, null]);
    expect(steps(a, [{ z: TOWN_Z, metres: 690 }, { z: PAST, metres: 680 }, { z: PAST + 20, metres: 660 }])).toEqual(["arrive", null, null]);
    expect(a.phase).toBe("watching");
  });

  it("says nothing in a party or once checked in", () => {
    for (const end of [{ party: true }, { keyed: true }]) {
      const before = newArrival();
      expect(steps(before, [{ metres: 900 }, { ...end, metres: 800 }, { z: PAST, metres: 700 }, { z: PAST, metres: 2000 }])).toEqual([null, null, null, null]);
      expect(before.phase).toBe("over");
      const after = newArrival();
      expect(steps(after, [{ z: PAST, metres: 600 }, { ...end, z: PAST, metres: 900 }, { z: PAST, dest: "other", metres: 900 }])).toEqual(["arrive", null, null]);
      expect(after.phase).toBe("over");
    }
  });

  it("is not ended by the frames before the lodging is the destination", () => {
    const a = newArrival();
    // The map turns the ask into a destination on its own next frame: until then there is no destination and no route.
    expect(steps(a, [{ dest: null }, { dest: null }, { metres: 900 }, { z: PAST, metres: 600 }])).toEqual([null, null, null, "arrive"]);
    expect(a.phase).toBe("watching");
  });

  it("ends silent when the destination is cleared or reached", () => {
    const a = newArrival();
    expect(steps(a, [{ metres: 900 }, { z: PAST, metres: 600 }, { z: PAST, dest: null }, { z: PAST, dest: "other", metres: 2000 }])).toEqual([null, "arrive", null, null]);
    expect(a.phase).toBe("over");
  });

  it("says the wait once when the route grows 200 m over its least since the hand-over", () => {
    expect(AWAY_M).toBe(200);
    const a = newArrival();
    expect(steps(a, [{ metres: 900 }, { metres: 600 }, { z: PAST, metres: 610 }, { z: PAST, metres: 799 }])).toEqual([null, null, "arrive", null]);
    expect(steps(a, [{ z: PAST, metres: 800 }])).toEqual(["wait"]);
    expect(steps(a, [{ z: PAST, metres: 1200 }, { z: PAST, dest: "other", metres: 50 }, { z: PAST, metres: 600 }, { z: PAST, metres: 900 }])).toEqual([null, null, null, null]);
  });

  it("measures afresh when the route's mode changes", () => {
    const a = newArrival();
    expect(steps(a, [{ metres: 600, profile: "drive" }, { z: PAST, metres: 640, profile: "drive" }])).toEqual([null, "arrive"]);
    expect(a.least).toBe(600);
    // Out of the car: the walk is measured from its own first length.
    expect(steps(a, [{ z: PAST, metres: 650, profile: "foot" }, { z: PAST, metres: 849, profile: "foot" }])).toEqual([null, null]);
    expect([a.least, a.profile]).toEqual([650, "foot"]);
    expect(steps(a, [{ z: PAST, metres: 850, profile: "foot" }])).toEqual(["wait"]);
  });

  it("says the wait when another place or a waypoint becomes the destination after the arrival", () => {
    const a = newArrival();
    expect(steps(a, [{ metres: 600 }, { z: PAST, metres: 590 }, { z: PAST, metres: 580 }, { z: PAST, dest: "other", metres: 300 }])).toEqual([null, "arrive", null, "wait"]);
    expect(steps(a, [{ z: PAST, metres: 1000 }, { z: PAST, dest: "other" }])).toEqual([null, null]);
  });

  it("says no wait where another place was chosen before the town", () => {
    const a = newArrival();
    expect(steps(a, [{ metres: 900 }, { dest: "other", metres: 400 }, { z: PAST, dest: "other", metres: 380 }])).toEqual([null, null, "arrive"]);
    expect(a.phase).toBe("over");
    expect(steps(a, [{ z: PAST, metres: 2000 }, { z: PAST, dest: "other", metres: 5000 }])).toEqual([null, null]);
  });
});
