import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { agx, paintStep } from "@csarkosh/engine/game/gradeParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { coldStart } from "../../src/game/coldOpen/coldWorld.js";
import { blurKernel, blurTaps } from "@csarkosh/engine/game/lite/postWgsl";
import { HALATION_KERNEL, HALATION_RATIO } from "@csarkosh/engine/game/postFrame";
import { glowParams } from "@csarkosh/engine/game/postParams";
import { RENDER_SCALE_REDUCED } from "@csarkosh/engine/game/renderScale";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { HOME_HOT, HOME_LAMP, HOME_MIN_SPAN, homeFalloff, homeScale } from "../../src/game/coldOpen/glow.js";
import {
  FACE_ALONG, HALO, HOME_AIM, HOME_FALLBACKS, HOME_FAR, HOME_NEAR, HOME_RULES, PORCH_LIFT, PORCH_OUT, ROUTE_STRETCH, SIGHT_REACH, WINDOW_BELOW_EAVE, WINDOW_OUT, homeCandidates, homeFor, pickHome, pointAlong,
  type HomeCandidate,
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
    const clear = [s, mid].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, ground.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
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
    // reach or beyond it, has an honest way: it takes a hidden one. Seed 21's is 249 m off and 832 m along; a light 243 m off with a
    // way of 285 m is taken instead.
    const pinned: Record<number, { rule: string; straight: number; along: number }> = {
      16: { rule: "hidden", straight: 317, along: 487 },
      21: { rule: "within", straight: 243, along: 285 },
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
  /** The light reaching the eye through the air at 250 to 500 m: all of it, half and a quarter. */
  const THROUGH = [1, 0.5, 0.25];

  it("is a bright core about 5 m across and a soft halo three times its size, a lit window's worth of light at 250 m", () => {
    expect([HOME_LAMP.core, HOME_LAMP.halo]).toEqual([4.8, 14.4]);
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

  it("is as hot as that takes and no hotter: its gain the lowest, to a quarter, whose core holds warm yellow-white through the air", () => {
    // The core's test above, at a gain: through 1, 0.5 and 0.25, red at least green, green well over blue, green at least two thirds
    // of red, red at least 0.7.
    const holds = (gain: number): boolean =>
      THROUGH.every((through) => {
        const core = graded(HOME_LAMP.tint, gain * through);
        return core.r >= core.g && core.g - core.b >= 0.15 && core.g >= (2 / 3) * Math.min(1, core.r) && Math.min(1, core.r) >= 0.7;
      });
    expect(HOME_LAMP.gain).toBe(12);
    expect(holds(HOME_LAMP.gain)).toBe(true);
    expect(holds(HOME_LAMP.gain - 0.25)).toBe(false);
  });

  /**
   * The halation as the engine draws it in the title's look (its `glow`, the weather's mist): the step between the blur's taps, in pixels
   * of the frame it works at, the same on any frame height (a quarter-size target, its taps a texel pair apart, stepped by the glow's
   * radius); and that frame on 720 lines at the render scale's first step down, as the GPU's still was drawn (its copies 25 to 30 px apart).
   */
  const glow = glowParams(TITLE_LOOK.glow, TITLE_LOOK.weather.mist);
  const offsets = blurTaps(blurKernel(HALATION_KERNEL)).offsets.filter((o) => o > 0).sort((a, b) => a - b);
  const tapStep = ((offsets[offsets.length - 1]! - offsets[0]!) / (offsets.length - 1)) * glow.radius / HALATION_RATIO;
  const frameLines = 720 * RENDER_SCALE_REDUCED;
  /** Pixels per radian at the middle of a frame of `lines` under the game's lens. */
  const perRadian = (lines: number) => lines / 2 / Math.tan(GAME_FOV / 2);
  /** The share of the card's width over the glow's threshold through `through` of the air's light. */
  const hotShare = (through: number): number => {
    const t = HOME_LAMP.tint;
    const unit = Math.max(0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2], glow.warm * Math.max(t[0] - Math.max(t[1], t[2]), 0));
    const exposure = exposureUnder(TITLE_LOOK.weather, 0) * TITLE_LOOK.exposure;
    const least = glow.threshold / (unit * HOME_LAMP.gain * exposure * through);
    let q = 0;
    while (q < 1 && homeFalloff(q + 1e-4) > least) q += 1e-4;
    return q;
  };

  it("is held to a least span on the screen: 1.3 times the halation's step between taps, so its copies run together into one halo", () => {
    expect(tapStep).toBeCloseTo(23.8, 1);
    // Its part over the glow's threshold, through half the air's light (about 250 m), as a share of the card's width.
    expect(HOME_HOT).toBeCloseTo(hotShare(0.5), 3);
    // The least span: 1.3 times the step, as an angle under the game's lens on that frame.
    expect(HOME_MIN_SPAN).toBeCloseTo((1.3 * tapStep) / perRadian(frameLines), 3);
    // Its plain size near the house: the scale is 1 wherever the plain hot part subtends the span or more.
    const plainHot = HOME_HOT * HOME_LAMP.halo;
    for (const d of [10, 30, 50, plainHot / HOME_MIN_SPAN]) expect(homeScale(d), `${d} m`).toBe(1);
    // Further off, held to the span: the scale at 100, 250 and 400 m.
    for (const d of [100, 250, 400]) expect(homeScale(d) * plainHot, `${d} m`).toBeCloseTo(d * HOME_MIN_SPAN, 9);
    expect([homeScale(50), homeScale(100), homeScale(250), homeScale(400)].map((v) => Number(v.toFixed(2)))).toEqual([1, 1.39, 3.46, 5.54]);
    // At 250 m, on that frame: the hot part's pixels over the step, through half the air's light and through a quarter.
    for (const through of [0.5, 0.25]) {
      const px = ((hotShare(through) * HOME_LAMP.halo * homeScale(250)) / 250) * perRadian(frameLines);
      expect(px, `through ${through}`).toBeGreaterThan(tapStep);
    }
  });

  it("was the teal of the shops' lights before: the old amber card's light, a sodium lamp's, at its middle through the air", () => {
    // The card it replaces: amber (1, 0.6, 0.26) at a gain of 3. Tone-mapped it pales to a warm white the palette does not hold warm,
    // and its midtones are pulled to the sky's teal: green over red.
    const old = graded([1, 0.6, 0.26], 3 * 0.5);
    expect(old.g).toBeGreaterThan(old.r);
  });
});
