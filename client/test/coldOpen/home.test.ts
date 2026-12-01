import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { agx, paintStep } from "@csarkosh/engine/game/gradeParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coldStart } from "../../src/game/coldOpen/coldWorld.js";
import { HOME_LAMP, homeFalloff } from "../../src/game/coldOpen/glow.js";
import {
  FACE_ALONG, HALO, HOME_AIM, HOME_FALLBACKS, HOME_FAR, HOME_NEAR, PORCH_LIFT, PORCH_OUT, WINDOW_BELOW_EAVE, WINDOW_OUT, homeFor, pickHome, pointAlong, type HomeCandidate,
} from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { bearingU } from "../../src/sim/town/bearings.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/titleLook.js";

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
      // In the span, or in one of the nearer spans it falls back to.
      const spans = [[HOME_NEAR, HOME_FAR] as const, ...HOME_FALLBACKS];
      expect(spans.some(([near, far]) => length! >= near && length! <= far), `seed ${seed}: ${length} m`).toBe(true);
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

  it("is 300 to 700 m off along the streets, nearest 500 m, with its light in sight first; nearer spans only where that span has none in sight", () => {
    expect([HOME_NEAR, HOME_FAR, HOME_AIM]).toEqual([300, 700, 500]);
    expect(HOME_FALLBACKS).toEqual([[180, 420], [120, 600]]);
    const c = (length: number, seen: boolean, straight = length, window = false): HomeCandidate => ({ length, straight, seen, window });
    // In sight first, whatever the length; among those in the span, the one nearest 500 m.
    expect(pickHome([c(500, false), c(560, true), c(380, true)])).toBe(1);
    expect(pickHome([c(320, true), c(480, true), c(690, true)])).toBe(1);
    // Nearest 500 m along the streets, and most nearly straight: a 520 m way round a block loses to a straight 560 m one.
    expect(pickHome([c(520, true, 300), c(560, true)])).toBe(1);
    // A light at a window costs a little against one at the porch.
    expect(pickHome([c(500, true, 500, true), c(540, true)])).toBe(1);
    // None in sight in the span: the nearer spans, in sight, before any hidden one in the span.
    expect(pickHome([c(500, false), c(250, true)])).toBe(1);
    expect(pickHome([c(500, false), c(150, true)])).toBe(1);
    expect(pickHome([c(500, false), c(250, false)])).toBe(0);
    // Nothing in any span: no home.
    expect(pickHome([c(90, true), c(900, true)])).toBe(-1);
    expect(pickHome([])).toBe(-1);
  });

  it("is in sight from the start on the game's seed, 300 to 700 m off: the light up the street the player faces", () => {
    const seed = SEEDS[0]!;
    const ground = walkGround(seed);
    const home = homeFor(seed)!;
    const sky = townSkyline(seed, ground);
    const s = home.start;
    expect(home.seen).toBe(true);
    const [length] = routeLengths(graphFor(mapDataFor(seed)), "foot", s.x, s.z, [home.porch]);
    expect(length).toBeGreaterThanOrEqual(HOME_NEAR);
    expect(length).toBeLessThanOrEqual(HOME_FAR);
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

describe("home's light", () => {
  /**
   * What reaches the screen of a light of `rgb` (linear, before the fog) in the title's look, by the chain's reference: the weather's
   * exposure at the held hour (the sun on the horizon), the tone map, then the title's palette. The fog's own colour is not added: it is
   * the air's teal, so this is the light's own colour at its most exposed to the palette's pull.
   */
  const graded = (rgb: readonly [number, number, number], k: number) => {
    const exposure = exposureUnder(TITLE_LOOK.weather, 0) * TITLE_LOOK.exposure;
    return paintStep(agx({ r: rgb[0] * k * exposure, g: rgb[1] * k * exposure, b: rgb[2] * k * exposure }), TITLE_LOOK.palette);
  };
  /** The light reaching the eye through the air at 250 to 500 m: all of it, half and a quarter. */
  const THROUGH = [1, 0.5, 0.25];

  it("is a small bright core and a soft halo three times its size, its core a few pixels wide at 500 m", () => {
    expect(HOME_LAMP.halo).toBeCloseTo(3 * HOME_LAMP.core, 9);
    // The core holds level to about its edge and the halo falls to nothing at the card's rim.
    const coreEdge = HOME_LAMP.core / HOME_LAMP.halo;
    expect(homeFalloff(0)).toBe(1);
    expect(homeFalloff(coreEdge * 0.6)).toBeGreaterThan(0.9);
    expect(homeFalloff(coreEdge * 1.5)).toBeLessThan(0.2);
    expect(homeFalloff(1)).toBe(0);
    for (let q = 0; q < 1; q += 0.01) expect(homeFalloff(q + 0.01)).toBeLessThanOrEqual(homeFalloff(q) + 1e-12);
    // At 500 m, 1080 lines under the game's lens: at least two and a half pixels of core.
    const pixels = (HOME_LAMP.core / 500) * (540 / Math.tan(1.4 / 2));
    expect(pixels).toBeGreaterThanOrEqual(2.5);
  });

  it("reaches the screen as the one warm light: a warm yellow-white core (red at least green, green well over blue), never teal, never the windows' red", () => {
    const window = graded(TITLE_WINDOWS.colour, TITLE_WINDOWS.gain);
    // The windows: red, with next to no green.
    expect(window.g).toBeLessThan(0.1 * window.r);
    for (const through of THROUGH) {
      const core = graded(HOME_LAMP.tint, HOME_LAMP.gain * through);
      const at = `through ${through}`;
      expect(core.r, at).toBeGreaterThanOrEqual(core.g);
      expect(core.g - core.b, at).toBeGreaterThanOrEqual(0.15);
      // Not the windows' red: green at least two thirds of red.
      expect(core.g, at).toBeGreaterThanOrEqual((2 / 3) * Math.min(1, core.r));
      expect(Math.min(1, core.r), at).toBeGreaterThanOrEqual(0.7);
      // Across the card, out to where it is too faint to tell: warm all the way (red over green over blue), never pulled to teal.
      for (let q = 0; q <= 1; q += 0.02) {
        const c = graded(HOME_LAMP.tint, HOME_LAMP.gain * through * homeFalloff(q));
        if (Math.max(c.r, c.g, c.b) < 0.03) continue;
        expect(c.r, `${at}, ${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(c.g);
        expect(c.g, `${at}, ${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(c.b);
        expect(c.g, `${at}, ${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(0.3 * Math.min(1, c.r));
      }
    }
  });

  it("was the teal of the shops' lights before: the old amber card's light, a sodium lamp's, at its middle through the air", () => {
    // The card it replaces: amber (1, 0.6, 0.26) at a gain of 3. Tone-mapped it pales to a warm white the palette does not hold warm,
    // and its midtones are pulled to the sky's teal: green over red.
    const old = graded([1, 0.6, 0.26], 3 * 0.5);
    expect(old.g).toBeGreaterThan(old.r);
  });
});
