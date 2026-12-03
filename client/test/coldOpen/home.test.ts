import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { agx, paintStep } from "@csarkosh/engine/game/gradeParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coldStart } from "../../src/game/coldOpen/coldWorld.js";
import { homeLight, homeLightKnob } from "../../src/game/coldOpen/creatureParts.js";
import { HOME_GAIN_LEAST, HOME_GAIN_MOST, HOME_LAMP, homeFalloff } from "../../src/game/coldOpen/glow.js";
import {
  FACE_ALONG, HALO, HOME_AIM, HOME_FALLBACKS, HOME_FAR, HOME_NEAR, HOME_RULES, PORCH_LIFT, PORCH_OUT, ROUTE_STRETCH, SIGHT_REACH, WINDOW_BELOW_EAVE, WINDOW_OUT, homeCandidates, homeFor, pickHome, pointAlong,
  type HomeCandidate,
} from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { buildingSteps, stepGround } from "../../src/sim/town/steps/field.js";
import { houseEntry } from "../../src/sim/town/steps/entries.js";
import { buildingLevels, roofHeights, wallsOf } from "../../src/sim/town/steps/levels.js";
import type { Building } from "../../src/sim/town/types.js";
import { porchRoof, underPorchRoof } from "../../src/game/town/porchRoof.js";
import { arriveOut, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { bearingU } from "../../src/sim/town/bearings.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/titleLook.js";

/** Home: the house the walk heads to, its light, the way there, and the start that faces along it, on the game's seed and two others. */

const SEEDS = [20261121, 1, 6];

/** Whether (x, z) is under a house's porch roof as it is drawn (`porchRoof.ts`). */
function underAPorch(seed: number, b: Building, x: number, z: number): boolean {
  const g = stepGround(seed);
  const lv = buildingLevels(g, b);
  const use = g.plan.uses[b.id];
  if (lv.onPiles || lv.xf === null || use === undefined || use.door === null) return false;
  const w = wallsOf(lv)[lv.frontAt]!;
  const p = houseEntry(g, b, w, lv.xf, use.door.s, lv.frontFloorY).porch;
  if (p === null) return false;
  const roof = porchRoof(b, p, roofHeights(b, lv).wallTop, lv.frontFloorY);
  return underPorchRoof(roof, (x - w.ax) * w.tx + (z - w.az) * w.tz, (x - w.ax) * w.nx + (z - w.az) * w.nz);
}

describe("home", () => {
  it("is an open house whose light is in sight within the reach, else in sight beyond it, else hidden in the old span; its light at its front door or an upper window", () => {
    for (const seed of SEEDS) {
      const ground = walkGround(seed);
      const home = homeFor(seed)!;
      expect(home, `seed ${seed}`).not.toBeNull();
      const b = planFor(seed).buildings[home.building]!;
      expect([b.kind, b.state]).toEqual(["house", "open"]);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      const [length] = routeLengths(graphFor(mapDataFor(seed)), "foot", door.x, door.z, [home.porch]);
      const straight = Math.hypot(home.porch.x - door.x, home.porch.z - door.z);
      // The rule that chose it holds of it: in sight and within the reach in a straight line; in sight and beyond it; or hidden, in the
      // old span along the streets or one of the nearer spans.
      expect(HOME_RULES, `seed ${seed}`).toContain(home.rule);
      expect(home.seen, `seed ${seed}`).toBe(home.rule !== "hidden");
      if (home.rule === "within") expect(straight, `seed ${seed}`).toBeLessThanOrEqual(SIGHT_REACH);
      else if (home.rule === "beyond") expect(straight, `seed ${seed}`).toBeGreaterThan(SIGHT_REACH);
      // A light in sight has an honest way to it: no longer along the streets than `ROUTE_STRETCH` times its straight distance.
      if (home.rule !== "hidden") expect(length!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      else {
        const spans = [[HOME_NEAR, HOME_FAR] as const, ...HOME_FALLBACKS];
        expect(spans.some(([near, far]) => length! >= near && length! <= far), `seed ${seed}: ${length} m`).toBe(true);
      }
      // The light stands at the house's front, over the floor there: at the porch, or under the eave at an upper window. These homes'
      // porch lights stand in the open, under no porch's roof (the rule under a roof is held on every porch light of 25 seeds in
      // `steppedGround.test.ts`).
      const out = home.light === "porch" ? PORCH_OUT : WINDOW_OUT;
      if (home.light === "porch") {
        expect(underAPorch(seed, b, home.porch.x, home.porch.z), `seed ${seed}`).toBe(false);
        expect(home.porch.y).toBeCloseTo(footGround(seed).heightAt(home.porch.x, home.porch.z) + PORCH_LIFT, 6);
      } else {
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
      // (Or the porch it was closed in to: then the light stands out in front of that.)
      const closed = buildingSteps(stepGround(seed), b).bars.filter((q) => q.radius === HULL_RADIUS);
      const inPorch = (x: number, z: number): boolean => closed.some((q) => Math.abs((x - q.cx) * q.ux + (z - q.cz) * q.uz) <= q.hu && Math.abs((x - q.cx) * q.uz - (z - q.cz) * q.ux) <= q.hv);
      expect(inside(home.porch.x, home.porch.z) || inPorch(home.porch.x, home.porch.z)).toBe(false);
      const bx = home.porch.x - home.front.x * (out + 0.5);
      const bz = home.porch.z - home.front.z * (out + 0.5);
      expect(inside(bx, bz) || inPorch(bx, bz)).toBe(true);
      // The route goes from the door to the light.
      expect(home.route.pts[0]).toBeCloseTo(door.x, 6);
      expect(home.route.pts[1]).toBeCloseTo(door.z, 6);
      expect(home.route.pts[home.route.pts.length - 2]).toBeCloseTo(home.porch.x, 6);
      expect(home.route.pts[home.route.pts.length - 1]).toBeCloseTo(home.porch.z, 6);
    }
  }, timeLimit(240_000));

  it("is the furthest in a straight line whose light is in sight within the reach; else the nearest in sight beyond it; else a hidden one in the old span; else none", () => {
    expect(SIGHT_REACH).toBe(260);
    expect(ROUTE_STRETCH).toBe(1.6);
    // The fallbacks, in their order.
    expect(HOME_RULES).toEqual(["within", "beyond", "hidden"]);
    // The old span and its aim, read now only by the hidden fallback.
    expect([HOME_NEAR, HOME_FAR, HOME_AIM]).toEqual([300, 700, 500]);
    expect(HOME_FALLBACKS).toEqual([[180, 420], [120, 600]]);
    const c = (straight: number, seen: boolean, length = straight): HomeCandidate => ({ length, straight, seen });
    // In sight within the reach: the furthest in a straight line, the reach itself included.
    expect(pickHome([c(120, true), c(241, true), c(200, true)])).toEqual({ index: 1, rule: "within" });
    expect(pickHome([c(200, true), c(260, true)])).toEqual({ index: 1, rule: "within" });
    // Before any in sight beyond the reach and any hidden one, however near.
    expect(pickHome([c(360, true), c(500, false), c(150, true)])).toEqual({ index: 2, rule: "within" });
    expect(pickHome([c(500, false), c(90, true)])).toEqual({ index: 1, rule: "within" });
    // The way's length does not steer it, within its bound: a longer way to the furthest still wins.
    expect(pickHome([c(230, true, 240), c(240, true, 380)])).toEqual({ index: 1, rule: "within" });
    // A light across a long way round does not qualify: a slightly nearer one with a straight way is taken; the bound itself qualifies.
    expect(pickHome([c(250, true, 1300), c(240, true, 250)])).toEqual({ index: 1, rule: "within" });
    expect(pickHome([c(250, true, 400), c(240, true, 250)])).toEqual({ index: 0, rule: "within" });
    expect(pickHome([c(250, true, 400.1), c(240, true, 250)])).toEqual({ index: 1, rule: "within" });
    // Ties in a straight line go to the shorter way, then to the first house.
    expect(pickHome([c(200, true, 320), c(200, true, 250), c(200, true, 250)])).toEqual({ index: 1, rule: "within" });
    // None in sight within the reach: the nearest in sight beyond it, however far, before any hidden one.
    expect(pickHome([c(500, false), c(900, true), c(380, true)])).toEqual({ index: 2, rule: "beyond" });
    expect(pickHome([c(500, false), c(1200, true)])).toEqual({ index: 1, rule: "beyond" });
    expect(pickHome([c(261, true, 410), c(261, true, 400)])).toEqual({ index: 1, rule: "beyond" });
    // The same bound beyond the reach: the nearest with an honest way.
    expect(pickHome([c(300, true, 900), c(400, true, 420)])).toEqual({ index: 1, rule: "beyond" });
    // In sight within the reach only by a long way round: the fallback beyond the reach.
    expect(pickHome([c(250, true, 1300), c(400, true, 420)])).toEqual({ index: 1, rule: "beyond" });
    // No light in sight with an honest way: a hidden one.
    expect(pickHome([c(250, true, 1300), c(300, true, 900), c(500, false)])).toEqual({ index: 2, rule: "hidden" });
    // None in sight: a hidden one in the old span, nearest 500 m along the streets and most nearly straight; then the nearer spans.
    expect(pickHome([c(500, false), c(250, false)])).toEqual({ index: 0, rule: "hidden" });
    expect(pickHome([c(320, false), c(480, false), c(690, false)])).toEqual({ index: 1, rule: "hidden" });
    expect(pickHome([c(300, false, 520), c(560, false)])).toEqual({ index: 1, rule: "hidden" });
    expect(pickHome([c(150, false, 250)])).toEqual({ index: 0, rule: "hidden" });
    // Nothing in sight, and nothing hidden in any span: no home.
    expect(pickHome([c(90, false), c(900, false)])).toBeNull();
    // Lights in sight only the long way about, and no hidden house: no home (a seen house is never the hidden fallback's).
    expect(pickHome([c(250, true, 1300), c(300, true, 900)])).toBeNull();
    expect(pickHome([])).toBeNull();
  });

  it("is in sight from the start on the game's seed, within the reach: the light up the street the player faces", () => {
    const seed = SEEDS[0]!;
    const ground = walkGround(seed);
    const home = homeFor(seed)!;
    const sky = townSkyline(seed, ground);
    const s = home.start;
    expect(home.seen).toBe(true);
    expect(home.rule).toBe("within");
    expect(Math.hypot(home.porch.x - s.x, home.porch.z - s.z)).toBeLessThanOrEqual(SIGHT_REACH);
    // From the door or the middle of the street beside it, to the lamp or its glow over it.
    const mid = snapTo(graphFor(mapDataFor(seed)), "foot", s.x, s.z)!;
    const foot = footGround(seed);
    const clear = [s, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, foot.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
    expect(clear).toBe(true);
    // Ahead of the player as they start, within the frame's half width.
    const bx = home.porch.x - s.x;
    const bz = home.porch.z - s.z;
    expect((bx * Math.sin(s.yaw) + bz * Math.cos(s.yaw)) / Math.hypot(bx, bz)).toBeGreaterThan(Math.cos((40 * Math.PI) / 180));
  }, timeLimit(120_000));
});

describe("the houses weighed", () => {
  it("are measured to the light as it would stand, its way along the streets and its straight line both: the porch, or an upper window", () => {
    // Seeds 7 and 13 have homes lit at an upper window, so some of their houses' lights stand at a window.
    for (const seed of [7, 13]) {
      const all = homeCandidates(seed)!;
      expect(all.some((h) => h.at === "window"), `seed ${seed}`).toBe(true);
      const door = arriveOut(roomOf(seed, 1) as InsideRoom);
      const lengths = routeLengths(graphFor(mapDataFor(seed)), "foot", door.x, door.z, all.map((h) => h.light));
      all.forEach((h, k) => {
        expect(h.length, `seed ${seed}, house #${h.building}`).toBeCloseTo(lengths[k] as number, 6);
        expect(h.straight, `seed ${seed}, house #${h.building}`).toBeCloseTo(Math.hypot(h.light.x - door.x, h.light.z - door.z), 6);
      });
    }
  }, timeLimit(240_000));
});

describe("home on seeds 16 and 21", () => {
  it("is not a light in sight across a long way round: seed 16 falls back to a hidden one, seed 21 takes a nearer light with an honest way", () => {
    // Seed 16's furthest light in sight within the reach is 253 m off and 1316 m along the streets, and no light in sight, within the
    // reach or beyond it, has an honest way: it takes a hidden one. Seed 21's is 249 m off and 832 m along; a light 242 m off with a
    // way of 285 m is taken instead (house #278's, along its wall clear of its porch roof's end).
    const pinned: Record<number, { rule: string; straight: number; along: number }> = {
      16: { rule: "hidden", straight: 317, along: 487 },
      21: { rule: "within", straight: 242, along: 285 },
    };
    for (const seed of [16, 21]) {
      const home = homeFor(seed)!;
      const s = home.start;
      const [length] = routeLengths(graphFor(mapDataFor(seed)), "foot", s.x, s.z, [home.porch]);
      const straight = Math.hypot(home.porch.x - s.x, home.porch.z - s.z);
      expect({ rule: home.rule, straight: Math.round(straight), along: Math.round(length!) }, `seed ${seed}`).toEqual(pinned[seed]);
      if (home.seen) expect(length!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
    }
  }, timeLimit(240_000));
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

  it("is a bright core about 10 m across and a soft halo three times its size, twice a lit window's worth of light at 250 m", () => {
    expect([HOME_LAMP.core, HOME_LAMP.halo]).toEqual([9.6, 28.8]);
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
    // At 250 m, a dozen pixels of core and a halo of three dozen: a light seen, not a point found.
    expect((HOME_LAMP.core / 250) * (540 / Math.tan(1.4 / 2))).toBeGreaterThanOrEqual(12);
    expect((HOME_LAMP.halo / 250) * (540 / Math.tan(1.4 / 2))).toBeGreaterThanOrEqual(36);
  });

  it("reaches the screen as the one warm light: its own colour warm (red at least green, green well over blue), neither the windows' red nor a teal", () => {
    const window = graded(TITLE_WINDOWS.colour, TITLE_WINDOWS.gain);
    // The windows: red, with next to no green.
    expect(window.g).toBeLessThan(0.1 * window.r);
    // At the scene's gain, the light's own colour as the grade leaves it: a pale warm yellow.
    const core = graded(HOME_LAMP.tint, HOME_LAMP.gain);
    expect(core.r).toBeGreaterThanOrEqual(core.g);
    expect(core.g - core.b).toBeGreaterThanOrEqual(0.15);
    // Not the windows' red: green at least two thirds of red. Not a teal: red at least green, green at least blue.
    expect(core.g).toBeGreaterThanOrEqual((2 / 3) * Math.min(1, core.r));
    expect(core.g).toBeGreaterThanOrEqual(core.b);
    // Across the card, out to where it is too faint to tell: warm all the way (red over green over blue), never pulled to teal.
    for (let q = 0; q <= 1; q += 0.02) {
      const c = graded(HOME_LAMP.tint, HOME_LAMP.gain * homeFalloff(q));
      if (Math.max(c.r, c.g, c.b) < 0.03) continue;
      expect(c.r, `${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(c.g);
      expect(c.g, `${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(c.b);
      expect(c.g, `${q.toFixed(2)} of the way out`).toBeGreaterThanOrEqual(0.3 * Math.min(1, c.r));
    }
  });

  it("is lit at a gain of 3.6, between its least and its most: under 2 it greens and cools, over 4 the halation throws copies of it", () => {
    expect(HOME_LAMP.gain).toBe(3.6);
    expect([HOME_GAIN_LEAST, HOME_GAIN_MOST]).toEqual([2, 4]);
    expect(HOME_LAMP.gain).toBeGreaterThanOrEqual(HOME_GAIN_LEAST);
    expect(HOME_LAMP.gain).toBeLessThanOrEqual(HOME_GAIN_MOST);
    // The halation's threshold for this colour, as a gain: everything the most allows is over it, and only a source this small keeps
    // its copies from standing apart.
    const thresholdGain = homeLight(homeLightKnob(TITLE_LOOK)).thresholdGain;
    expect(thresholdGain).toBeCloseTo(0.76, 2);
    expect(HOME_GAIN_LEAST).toBeGreaterThan(thresholdGain);
  });

  it("near, eased to its near gain, stays warm and still haloes: an amber, neither the windows' red nor a teal, over the halation's threshold", () => {
    expect(HOME_LAMP.nearGain).toBe(1.5);
    const thresholdGain = homeLight(homeLightKnob(TITLE_LOOK)).thresholdGain;
    expect(HOME_LAMP.nearGain).toBeGreaterThan(thresholdGain);
    expect(HOME_LAMP.nearGain).toBeLessThan(HOME_LAMP.gain);
    for (const k of [HOME_LAMP.nearGain, (HOME_LAMP.nearGain + HOME_LAMP.gain) / 2]) {
      const core = graded(HOME_LAMP.tint, k);
      // Warm: red over green over blue, green well over blue.
      expect(core.r, `gain ${k}`).toBeGreaterThanOrEqual(core.g);
      expect(core.g, `gain ${k}`).toBeGreaterThanOrEqual(core.b);
      expect(core.g - core.b, `gain ${k}`).toBeGreaterThanOrEqual(0.15);
      // Not the windows' red (green under a tenth of red): green at least three fifths of red. At the near gain it is a deeper amber
      // than the far light's pale yellow, under that light's two thirds (from a gain of about 1.6 down).
      expect(core.g, `gain ${k}`).toBeGreaterThanOrEqual(0.6 * Math.min(1, core.r));
    }
    const near = graded(HOME_LAMP.tint, HOME_LAMP.nearGain);
    expect(near.g / near.r).toBeCloseTo(0.644, 2);
  });

  it("was the teal of the shops' lights before: the old amber card's light, a sodium lamp's, at its middle through the air", () => {
    // The card it replaces: amber (1, 0.6, 0.26) at a gain of 3. Tone-mapped it pales to a warm white the palette does not hold warm,
    // and its midtones are pulled to the sky's teal: green over red.
    const old = graded([1, 0.6, 0.26], 3 * 0.5);
    expect(old.g).toBeGreaterThan(old.r);
  });
});
