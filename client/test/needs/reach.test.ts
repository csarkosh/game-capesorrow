import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { groundAt } from "../../src/sim/inside/designWalk.js";
import { fitsInRoom, fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { spotAt, spotsOf, type Spot } from "../../src/sim/needs/spots.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

/** Whether a player standing free somewhere on the room's floor near `sp` gets `sp` from a press (a 5 cm grid out to 2.5 m). */
function reachable(room: InsideRoom, sp: Spot): boolean {
  const feet = sp.y - room.floorY;
  for (let i = -50; i <= 50; i++) {
    for (let j = -50; j <= 50; j++) {
      const s = sp.s + i * 0.05, d = sp.d + j * 0.05;
      const ground = groundAt(room.design, s, d, feet);
      if (ground === null || Math.abs(ground - feet) > 0.05) continue;
      const at = fromRoom(room, room.s0 + s, d);
      if (!fitsInRoom(room, at, feet)) continue;
      if (spotAt(room, at.x, at.z, room.floorY + ground)?.id === sp.id) return true;
    }
  }
  return false;
}

describe("every bed and shower can be pressed from somewhere a player can stand", () => {
  for (const seed of HEAVY_SEEDS) {
    it(`seed ${seed}`, () => {
      for (const room of insideRooms(seed)) {
        for (const sp of spotsOf(room).filter((x) => x.kind !== "seat")) {
          expect(reachable(room, sp), `${room.name} ${sp.kind} ${sp.id}`).toBe(true);
        }
      }
    });
  }
});
