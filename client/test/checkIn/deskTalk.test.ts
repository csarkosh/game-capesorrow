import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { againTalk, checkInTalk, clerkPoint, linesAt } from "../../src/game/checkIn/deskTalk.js";
import { CLERK_ENJOY, CLERK_HELLO, DETECTIVE_RESERVATION } from "../../src/game/words.js";
import { fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { GAME_SEEDS } from "../inside/seeds.js";

describe("the talk at the front desk", () => {
  it("checks in in about five seconds: hello, the reservation, the room by number up the stairs, and the keys before the end", () => {
    const talk = checkInTalk(214, true);
    expect(talk.lines).toEqual([
      { who: "clerk", text: CLERK_HELLO, from: 0, to: 1.6 },
      { who: "detective", text: DETECTIVE_RESERVATION, from: 1.6, to: 3.2 },
      { who: "clerk", text: "Got it. Room 214, up the stairs. Here's your key.", from: 3.2, to: 5.4 },
    ]);
    expect(talk.keysAt).toBe(4.6);
    expect(talk.seconds).toBe(5.4);
    expect(talk.seconds).toBeGreaterThanOrEqual(4.5);
    expect(talk.seconds).toBeLessThanOrEqual(6);
    expect(talk.keysAt!).toBeLessThan(talk.seconds);
  });

  it("sends a motel's guest down the corridor", () => {
    const talk = checkInTalk(7, false);
    expect(talk.lines[2]?.text).toBe("Got it. Room 7, down the corridor. Here's your key.");
    expect(talk.keysAt).toBe(4.6);
  });

  it("is the short line alone the second time, with no keys", () => {
    const talk = againTalk();
    expect(talk.lines).toEqual([{ who: "clerk", text: CLERK_ENJOY, from: 0, to: 1.8 }]);
    expect(talk.keysAt).toBeNull();
    expect(talk.seconds).toBe(1.8);
  });

  it("says the line whose time it is, and nothing between or after", () => {
    const talk = checkInTalk(214, true);
    expect(linesAt(talk, 0)).toEqual({ clerk: CLERK_HELLO, detective: null });
    expect(linesAt(talk, 1.59)).toEqual({ clerk: CLERK_HELLO, detective: null });
    expect(linesAt(talk, 1.6)).toEqual({ clerk: null, detective: DETECTIVE_RESERVATION });
    expect(linesAt(talk, 5.4)).toEqual({ clerk: null, detective: null });
    expect(linesAt(talk, -0.1)).toEqual({ clerk: null, detective: null });
    expect(linesAt(againTalk(), 1.8)).toEqual({ clerk: null, detective: null });
  });

  it("stands the clerk's captions over the clerk at the desk on the game's seeds", () => {
    for (const seed of GAME_SEEDS) {
      const room = insideRooms(seed)[2] as InsideRoom;
      const z = room.design.desk!;
      const mid = fromRoom(room, room.s0 + (z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2);
      const at = clerkPoint(room);
      expect(Math.hypot(at.x - mid.x, at.z - mid.z), `seed ${seed}: near the desk`).toBeLessThan(2.5);
      expect(Math.abs(at.y - (room.floorY + 1.95)), `seed ${seed}: at the clerk's head`).toBeLessThan(0.1);
    }
    // With nobody at the till, over the reception desk's middle; with no desk drawn either (a motel whose street door is where it would stand), over the zone's.
    const room = insideRooms(GAME_SEEDS[0] as number)[2] as InsideRoom;
    const item = room.design.items.find((i) => i.kind === "reception_desk")!;
    const noClerk = { ...room, design: { ...room.design, people: room.design.people.filter((p) => p.activity !== "till") } };
    const overDesk = fromRoom(room, room.s0 + item.s, item.d);
    expect(clerkPoint(noClerk)).toEqual({ x: overDesk.x, y: room.floorY + (item.y ?? 0) + 1.6, z: overDesk.z });
    const noDesk = { ...noClerk, design: { ...noClerk.design, items: room.design.items.filter((i) => i.kind !== "reception_desk") } };
    const z = room.design.desk!;
    const overZone = fromRoom(room, room.s0 + (z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2);
    expect(clerkPoint(noDesk)).toEqual({ x: overZone.x, y: room.floorY + z.y + 1.6, z: overZone.z });
  }, timeLimit(120_000));
});
