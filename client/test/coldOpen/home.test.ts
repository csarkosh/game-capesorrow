import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coldStart } from "../../src/game/coldOpen/coldWorld.js";
import { FACE_ALONG, HALO, HOME_FAR, HOME_NEAR, HOME_WIDE_FAR, HOME_WIDE_NEAR, PORCH_LIFT, PORCH_OUT, WINDOW_BELOW_EAVE, WINDOW_OUT, homeFor, pointAlong } from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { bearingU } from "../../src/sim/town/bearings.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";

/** Home: the house the walk heads to, its light, the way there, and the start that faces along it, on the game's seed and two others. */

const SEEDS = [20261121, 1, 6];

describe("home", () => {
  it("is an open house a few hundred metres from the bar's door along the streets, its light at its front door or an upper window", () => {
    for (const seed of SEEDS) {
      const ground = walkGround(seed);
      const home = homeFor(seed)!;
      expect(home, `seed ${seed}`).not.toBeNull();
      const b = planFor(seed).buildings[home.building]!;
      expect([b.kind, b.state]).toEqual(["house", "open"]);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      const [length] = routeLengths(graphFor(mapDataFor(seed)), "foot", door.x, door.z, [home.porch]);
      // In the span; in the wider span only for a light in sight, where the span had none in sight.
      const span = home.seen ? [HOME_WIDE_NEAR, HOME_WIDE_FAR] : [HOME_NEAR, HOME_FAR];
      expect(length, `seed ${seed}`).toBeGreaterThanOrEqual(span[0]!);
      expect(length, `seed ${seed}`).toBeLessThanOrEqual(span[1]!);
      expect(HOME_WIDE_NEAR).toBeLessThan(HOME_NEAR);
      expect(HOME_WIDE_FAR).toBeGreaterThan(HOME_FAR);
      // The light stands at the house's front, over the ground there: at the porch, or under the eave at an upper window.
      const out = home.light === "porch" ? PORCH_OUT : WINDOW_OUT;
      if (home.light === "porch") expect(home.porch.y).toBeCloseTo(ground.heightAt(home.porch.x, home.porch.z) + PORCH_LIFT, 6);
      else {
        expect(b.storeys, `seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(home.porch.y).toBeCloseTo(eaveOf(b, siteFor(seed).anchor, ground) - WINDOW_BELOW_EAVE, 6);
      }
      // Just behind the light is the house; the light itself is out in front of its wall.
      const inside = (x: number, z: number): boolean => {
        const { anchor } = siteFor(seed);
        const u = bearingU(b.bearing);
        const dx = x - (anchor.x + b.centre.x);
        const dz = z - (anchor.z + b.centre.z);
        return Math.abs(dx * u.x + dz * u.z) <= b.halfAlong && Math.abs(dx * u.z - dz * u.x) <= b.halfAcross;
      };
      expect(inside(home.porch.x, home.porch.z)).toBe(false);
      expect(inside(home.porch.x - home.front.x * (out + 0.5), home.porch.z - home.front.z * (out + 0.5))).toBe(true);
      // The route goes from the door to the light.
      expect(home.route.pts[0]).toBeCloseTo(door.x, 6);
      expect(home.route.pts[1]).toBeCloseTo(door.z, 6);
      expect(home.route.pts[home.route.pts.length - 2]).toBeCloseTo(home.porch.x, 6);
      expect(home.route.pts[home.route.pts.length - 1]).toBeCloseTo(home.porch.z, 6);
    }
  }, timeLimit(240_000));

  it("is in sight from the start on the game's seed: the light up the street the player faces", () => {
    const seed = SEEDS[0]!;
    const ground = walkGround(seed);
    const home = homeFor(seed)!;
    const sky = townSkyline(seed, ground);
    const s = home.start;
    expect(home.seen).toBe(true);
    // From the door or the middle of the street beside it, to the lamp or its glow over it.
    const mid = snapTo(graphFor(mapDataFor(seed)), "foot", s.x, s.z)!;
    const clear = [s, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, ground.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
    expect(clear).toBe(true);
    // Ahead of the player as they start, within the frame's half width.
    const bx = home.porch.x - s.x;
    const bz = home.porch.z - s.z;
    expect((bx * Math.sin(s.yaw) + bz * Math.cos(s.yaw)) / Math.hypot(bx, bz)).toBeGreaterThan(Math.cos((40 * Math.PI) / 180));
  }, timeLimit(120_000));
});

describe("the start", () => {
  it("is at the bar's door, facing along the route home: toward its point 25 m on", () => {
    for (const seed of SEEDS) {
      const home = homeFor(seed)!;
      const start = coldStart(seed);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      expect(Math.hypot(start.x - door.x, start.z - door.z)).toBeLessThan(0.01);
      const p = pointAlong(home.route.pts, FACE_ALONG);
      const fx = Math.sin(start.yaw);
      const fz = Math.cos(start.yaw);
      const l = Math.hypot(p.x - start.x, p.z - start.z);
      expect((fx * (p.x - start.x) + fz * (p.z - start.z)) / l, `seed ${seed}`).toBeCloseTo(1, 9);
    }
  }, timeLimit(240_000));

  it("finds the point a distance along a route, or its end", () => {
    const pts = [0, 0, 10, 0, 10, 20];
    expect(pointAlong(pts, 5)).toEqual({ x: 5, z: 0 });
    expect(pointAlong(pts, 15)).toEqual({ x: 10, z: 5 });
    expect(pointAlong(pts, 100)).toEqual({ x: 10, z: 20 });
  });
});
