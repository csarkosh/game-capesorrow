import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { agx, paintStep } from "@csarkosh/engine/game/gradeParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import {
  COLD_WINDOWS, HOME_WASH, ZOOM_WALLS, ZOOM_WALLS_LENS, WASH_FRONT, WASH_SIDE, WASH_UNDER, WASH_OVER, coldTown, homeBox, homeLight, homeLightKnob, homeWashOf, washGainsAt,
} from "../../src/game/coldOpen/coldLight.js";
import { COLD_TOWN } from "../../src/game/coldOpen/coldGame.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { coldOpening, redWindows, sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import { ZOOM, barExitStop } from "../../src/game/coldOpen/barExit.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { walkGround } from "../../src/sim/car/start.js";
import { groundOpen, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { stepGround } from "../../src/sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../src/sim/town/steps/levels.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/titleLook.js";

/** The cold open's light: the town dark but for the sky, a third of the red windows and home, washed whole in a soft white light. */

const SEEDS = [20261121, 1, 6];

/** What reaches the screen of a light of `rgb` times `k` (linear, before the fog) in the title's look: the exposure, the tone map, the palette. */
const exposure = exposureUnder(TITLE_LOOK.weather, 0) * TITLE_LOOK.exposure;
const graded = (rgb: readonly [number, number, number], k: number) => paintStep(agx({ r: rgb[0] * k * exposure, g: rgb[1] * k * exposure, b: rgb[2] * k * exposure }), TITLE_LOOK.palette);
/** The halation's measure of a light (its luminance, or its red over the rest), exposed: over the look's threshold (0.5) it haloes. */
const measure = (rgb: readonly [number, number, number], k: number) => Math.max(0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2], rgb[0] - Math.max(rgb[1], rgb[2])) * k * exposure;
const WASH: readonly [number, number, number] = [HOME_WASH.r, HOME_WASH.g, HOME_WASH.b];

describe("the cold open's town light", () => {
  it("is the title's red with the storefronts dark, a third of the red windows, and no other night light", () => {
    expect(COLD_WINDOWS).toEqual({ ...TITLE_WINDOWS, others: 0, shops: 0, litSteps: 10, darkWindows: TITLE_WINDOWS.darkWindows! / 3 });
    // The title film's own is as it was.
    expect(TITLE_WINDOWS).toEqual({ colour: [1, 0.015, 0.01], gain: 5, others: 0.25, lightsHour: 21, rooms: 1, darkWindows: 0.2 });
    expect(COLD_TOWN).toEqual({ windowLight: COLD_WINDOWS, look: TITLE_LOOK, people: false, armsAhead: false });
    // Home's wash is the scene's game's own (its knob is one a game), laid over the same town.
    const knob = homeLightKnob(TITLE_LOOK);
    const town = coldTown(knob);
    expect({ ...town, wash: undefined, sceneKeep: undefined }).toEqual({ ...COLD_TOWN, wash: undefined, sceneKeep: undefined });
    expect(typeof town.wash).toBe("function");
    // What the town keeps where the opening is seen from: each seed's own (`sceneRedFor`).
    expect(typeof town.sceneKeep).toBe("function");
  });

  it("looks only at windows still red: never a shop's glass but one the town lights red for the scene", () => {
    for (const seed of SEEDS) {
      const town = directorTown(seed, walkGround(seed));
      const { door, aim } = coldOpening(seed)!;
      const stop = barExitStop(door, aim).pos;
      const from = { x: stop.x, y: door.y + 1.6, z: stop.z };
      const reds = redWindows(seed, from, town);
      const plan = planFor(seed);
      const { anchor } = siteFor(seed);
      // No shop's front glass but one lit red for the scene: the storefronts are dark.
      for (const b of plan.buildings) {
        const f = plan.uses[b.id]?.frame;
        if (f === undefined || f === null) continue;
        for (const u of plan.uses[b.id]!.units) {
          for (const w of u.openings) {
            // The middle of the shop's glass, between its sill and its head, 0.4 m out of the wall, where her looks find a window.
            const x = anchor.x + f.origin.x + f.t.x * ((w.s0 + w.s1) / 2) + f.n.x * 0.4;
            const z = anchor.z + f.origin.z + f.t.z * ((w.s0 + w.s1) / 2) + f.n.z * 0.4;
            const y = town.groundAt(x, z) + (w.sill + w.head) / 2;
            const lit = sceneRedFor(seed)!.forcedAt.some((p) => Math.hypot(p.x - x, p.y - y, p.z - z) <= 0.05);
            if (!lit) for (const r of reds) expect(Math.hypot(r.x - x, r.y - y, r.z - z), `seed ${seed}`).toBeGreaterThan(0.05);
          }
        }
      }
    }
  }, timeLimit(240_000));
});

describe("home's wash", () => {
  it("covers the building whole: its walls, its roof and its door or porch, inside a box on the plan's own axes", () => {
    for (const seed of SEEDS) {
      const home = homeFor(seed)!;
      const box = homeBox(seed)!;
      const b = planFor(seed).buildings[home.building]!;
      const lv = buildingLevels(stepGround(seed), b);
      const inBox = (x: number, z: number, slack = 0): boolean => {
        const dx = x - box.cx;
        const dz = z - box.cz;
        return Math.abs(dx * box.tx + dz * box.tz) <= box.halfT + slack && Math.abs(-dx * box.tz + dz * box.tx) <= box.halfN + slack;
      };
      for (const su of [-1, 1]) for (const sv of [-1, 1]) {
        const [x, z] = lv.corner(su, sv);
        expect(inBox(x, z), `seed ${seed}`).toBe(true);
      }
      // At least `WASH_SIDE` clear of each wall, for the eaves; or, where another building stands within twice that of it (a flat in a row),
      // half the gap and no more.
      const sky = townSkyline(seed, walkGround(seed));
      for (const [i, side] of lv.sides.entries()) {
        if (i === lv.frontAt) continue;
        const [ax, az] = lv.corner(side[0], side[1]);
        const [cx, cz] = lv.corner(side[2], side[3]);
        const along = (d: number, k: number): [number, number] => [ax + (cx - ax) * (0.02 + 0.96 * k) + side[4] * d, az + (cz - az) * (0.02 + 0.96 * k) + side[5] * d];
        const reach = (d: number): boolean => [0, 0.5, 1].every((k) => inBox(...along(d, k), 1e-6));
        let gap = Infinity;
        for (let d = 0.05; d <= 2 * WASH_SIDE + 1e-9 && gap === Infinity; d += 0.05) for (let k = 0; k <= 10; k++) if (!groundOpen(sky, ...along(d, k / 10), 0.01)) gap = d;
        if (gap === Infinity) expect(reach(WASH_SIDE), `seed ${seed}, side ${i}`).toBe(true);
        else {
          expect(reach(Math.max(0, (gap - 0.05) / 2 - 1e-6)), `seed ${seed}, side ${i}`).toBe(true);
          expect(reach(gap), `seed ${seed}, side ${i}`).toBe(false);
        }
      }
      // Where she walks to (a flat's street door, a house's porch or an upper window), inside it.
      expect(inBox(home.porch.x, home.porch.z), `seed ${seed}`).toBe(true);
      // From under its walls' base to over its roof.
      expect(box.y0).toBeCloseTo(lv.baseY - WASH_UNDER, 9);
      expect(box.y1).toBeCloseTo(roofHeights(b, lv).H + WASH_OVER, 9);
      // The front reaches out over its porch and its steps.
      const front = lv.sides[lv.frontAt]!;
      const [fx, fz] = [lv.f.cx + front[4] * ((Math.abs(front[4] * lv.f.ux + front[5] * lv.f.uz) > 0.5 ? lv.f.hu : lv.f.hv) + WASH_FRONT), lv.f.cz + front[5] * ((Math.abs(front[4] * lv.f.ux + front[5] * lv.f.uz) > 0.5 ? lv.f.hu : lv.f.hv) + WASH_FRONT)];
      expect(inBox(fx, fz, 1e-6), `seed ${seed}`).toBe(true);
      // The axes are a unit vector, the plan's own.
      expect(Math.hypot(box.tx, box.tz)).toBeCloseTo(1, 12);
      expect(Math.abs(box.tx * lv.f.ux + box.tz * lv.f.uz)).toBeCloseTo(1, 12);
    }
  }, timeLimit(240_000));

  it("keeps its numbers: a source the grade leaves white, bright from 200 m out and eased down from there to 40 m", () => {
    expect(HOME_WASH).toEqual({ r: 1, g: 0.395, b: 0.39, gain: 5.3, nearGain: 1, windows: 3.95, nearWindows: 1.45, from: 200, near: 40 });
    for (const d of [200, 300, 450, 700]) expect(washGainsAt(d, HOME_WASH), `${d} m`).toEqual({ walls: 5.3, windows: 3.95 });
    for (const d of [40, 19, 5, 0]) expect(washGainsAt(d, HOME_WASH), `${d} m`).toEqual({ walls: 1, windows: 1.45 });
    // Eased: a smooth step of the distance between, never brighter nearer.
    const mid = washGainsAt(120, HOME_WASH);
    expect(mid.walls).toBeCloseTo(1 + (5.3 - 1) * 0.5, 12);
    expect(mid.windows).toBeCloseTo(1.45 + (3.95 - 1.45) * 0.5, 12);
    for (let d = 0; d < 300; d += 0.5) {
      expect(washGainsAt(d + 0.5, HOME_WASH).walls).toBeGreaterThanOrEqual(washGainsAt(d, HOME_WASH).walls - 1e-12);
      expect(washGainsAt(d + 0.5, HOME_WASH).windows).toBeGreaterThanOrEqual(washGainsAt(d, HOME_WASH).windows - 1e-12);
    }
  });

  it("reaches the screen white at every distance, the porch's included, and near does not bloom", () => {
    /** The share of the gain a wall of albedo `a` gives back (`WASH_FLOOR` 0.35 plus the rest of its own colour). */
    const share = (a: number): number => 0.35 + 0.65 * a;
    // White: the grade's teal pull and the source's warmth cancel, at every brightness it is lit at from the porch out to 450 m. A wall
    // of middling paint and the windows: red, green and blue within 0.03 of one another at the porch (40 m and in), within 0.055 on the way
    // there. A dark roof and the palest paint, lit fainter and brighter at the same distance, which no one colour holds alike: within 0.06.
    for (let d = 0; d <= 450; d += 5) {
      const gains = washGainsAt(d, HOME_WASH);
      const mid = d <= HOME_WASH.near ? 0.03 : 0.055;
      for (const [k, within] of [[gains.walls * share(0.5), mid], [gains.windows, mid], [gains.walls * share(0.1), 0.06], [gains.walls * share(0.8), 0.06]] as const) {
        const c = graded(WASH, k);
        expect(Math.abs(c.r - c.g), `${d} m, ${k.toFixed(2)}`).toBeLessThanOrEqual(within);
        expect(Math.abs(c.g - c.b), `${d} m, ${k.toFixed(2)}`).toBeLessThanOrEqual(within);
      }
    }
    // Far: bright, the town's one white thing.
    expect(graded(WASH, HOME_WASH.gain * share(0.5)).g).toBeGreaterThan(0.65);
    expect(graded(WASH, HOME_WASH.windows).g).toBeGreaterThan(0.7);
    // The windows far no brighter to the halation than 2.62 (a red over the rest of 0.6 times 4, exposed): over it the blur's taps
    // throw copies of a source this small.
    expect(measure(WASH, HOME_WASH.windows)).toBeLessThanOrEqual(4 * 0.6 * exposure + 1e-9);
    // Near: a middling wall under the threshold (0.5), so the house does not swell into a ball of light at the porch; the palest paint
    // barely over it; the windows a soft halo each (under 1).
    expect(measure(WASH, HOME_WASH.nearGain * share(0.5))).toBeLessThan(0.5);
    expect(measure(WASH, HOME_WASH.nearGain * share(0.8))).toBeLessThan(0.65);
    expect(measure(WASH, HOME_WASH.nearWindows)).toBeLessThan(1);
    // Near, a soft white: the walls a light grey, the windows brighter.
    const near = graded(WASH, HOME_WASH.nearGain * share(0.5));
    expect(near.g).toBeGreaterThan(0.2);
    expect(graded(WASH, HOME_WASH.nearWindows).g).toBeGreaterThan(0.35);
  });

  it("through the zoom keeps its windows at their gains and eases its walls toward 1.75 with the lens: the windows brightest, no copies", () => {
    expect(ZOOM_WALLS).toBe(1.75);
    const seed = SEEDS[0]!;
    const home = homeFor(seed)!;
    const box = homeBox(seed)!;
    const mid = (box.y0 + box.y1) / 2;
    const at = homeWashOf(null);
    const share = 0.35 + 0.65 * 0.5;
    for (const d of [100, 200, 260]) {
      const x = box.cx + home.front.x * d;
      const z = box.cz + home.front.z * d;
      // Outside the zoom, nothing changes: the gains at the eye's distance.
      const own = { ...at(seed, x, mid, z, GAME_FOV)! };
      expect(own.walls, `${d} m`).toBeCloseTo(washGainsAt(d, HOME_WASH).walls, 9);
      expect(own.windows, `${d} m`).toBeCloseTo(washGainsAt(d, HOME_WASH).windows, 9);
      const far = { walls: own.walls, windows: own.windows };
      let last = own.walls;
      // Down to the zoom's narrowest: a flat 150 to 260 m off is pushed in on to 0.27 to 0.15 rad.
      for (let fov = GAME_FOV; fov >= ZOOM.lens - 1e-9; fov -= 0.05) {
        const w = at(seed, x, mid, z, fov)!;
        // The windows at their gains through the whole push: home's light never dims.
        expect(w.windows, `${d} m, ${fov.toFixed(2)} rad`).toBe(far.windows);
        // The walls eased toward 1.75 as the lens narrows, its share of the way the lens's from the game's to `ZOOM_WALLS_LENS` (all of it
        // there and past it): never raised, never under 1.75, never brighter as it narrows.
        const s = Math.min(1, Math.max(0, (GAME_FOV - fov) / (GAME_FOV - ZOOM_WALLS_LENS)));
        const want = far.walls > ZOOM_WALLS ? far.walls + (ZOOM_WALLS - far.walls) * s : far.walls;
        expect(w.walls, `${d} m, ${fov.toFixed(2)} rad`).toBeCloseTo(want, 12);
        expect(w.walls, `${d} m, ${fov.toFixed(2)} rad`).toBeLessThanOrEqual(last + 1e-12);
        expect(w.walls, `${d} m, ${fov.toFixed(2)} rad`).toBeGreaterThanOrEqual(Math.min(ZOOM_WALLS, far.walls) - 1e-12);
        last = w.walls;
        // No copies: the windows and a middling wall within 2.62 of the halation's measure.
        expect(measure(WASH, w.windows), `${d} m`).toBeLessThanOrEqual(4 * 0.6 * exposure + 1e-9);
        expect(measure(WASH, w.walls * share), `${d} m`).toBeLessThanOrEqual(4 * 0.6 * exposure + 1e-9);
      }
      // At `ZOOM_WALLS_LENS` and at the zoom's narrowest: the walls at 1.75 (or their own gain, under it), the windows brighter than the palest wall.
      for (const lens of [ZOOM_WALLS_LENS, ZOOM.lens]) {
        const full = at(seed, x, mid, z, lens)!;
        expect(full.walls, `${d} m, ${lens} rad`).toBeCloseTo(Math.min(ZOOM_WALLS, far.walls), 12);
        expect(full.windows, `${d} m, ${lens} rad`).toBeGreaterThan(full.walls);
      }
    }
  }, timeLimit(120_000));

  it("washes no neighbour: no other building's walls stand inside the box", () => {
    for (const seed of SEEDS) {
      const home = homeFor(seed)!;
      const box = homeBox(seed)!;
      const g = stepGround(seed);
      for (const b of g.plan.buildings) {
        if (b.id === home.building || b.kind === "pier") continue;
        const lv = buildingLevels(g, b);
        for (const su of [-1, -0.5, 0, 0.5, 1]) for (const sv of [-1, -0.5, 0, 0.5, 1]) {
          if (Math.abs(su) < 1 && Math.abs(sv) < 1) continue;
          const [x, z] = lv.corner(su, sv);
          const dx = x - box.cx;
          const dz = z - box.cz;
          const inside = Math.abs(dx * box.tx + dz * box.tz) < box.halfT && Math.abs(-dx * box.tz + dz * box.tx) < box.halfN;
          expect(inside, `seed ${seed}, building ${b.id}`).toBe(false);
        }
      }
    }
  }, timeLimit(240_000));

  it("is handed to the town's part each frame at the eye's distance, with its box and its colour, and read back by the measuring call", () => {
    const seed = SEEDS[0]!;
    const home = homeFor(seed)!;
    const box = homeBox(seed)!;
    const knob = homeLightKnob(TITLE_LOOK);
    const at = homeWashOf(knob);
    for (const d of [400, 200, 120, 40, 5]) {
      const eye = { x: box.cx + home.front.x * d, y: box.y0 + 2, z: box.cz + home.front.z * d };
      const w = at(seed, eye.x, eye.y, eye.z, GAME_FOV)!;
      const dist = Math.hypot(eye.x - box.cx, eye.y - (box.y0 + box.y1) / 2, eye.z - box.cz);
      const gains = washGainsAt(dist, HOME_WASH);
      expect(w).toEqual({ ...box, r: 1, g: 0.395, b: 0.39, walls: gains.walls, windows: gains.windows });
      const read = homeLight(knob);
      expect([read.drawnGain, read.drawnWindows], `${d} m`).toEqual([gains.walls, gains.windows]);
    }
    // With no knob, the scene's own numbers.
    expect(homeWashOf(null)(seed, box.cx + 500, 0, box.cz, GAME_FOV)).toMatchObject({ walls: 5.3, windows: 3.95, r: 1 });
  }, timeLimit(120_000));

  it("accepts the measuring call's numbers, bounded, and answers the halation's threshold as a gain of its colour", () => {
    const knob = homeLightKnob(TITLE_LOOK);
    const read = homeLight(knob);
    expect(read).toMatchObject(HOME_WASH);
    expect(Object.keys(read).sort()).toEqual(["b", "drawnGain", "drawnWindows", "from", "g", "gain", "near", "nearGain", "nearWindows", "r", "tapStep", "thresholdGain", "windows"]);
    // This colour's glow measure is its red over the rest (0.605), not its luminance (0.52).
    expect(read.thresholdGain).toBeCloseTo(0.5 / (0.605 * exposure), 6);
    expect(read.tapStep).toBeCloseTo(23.8, 1);
    // Out of bounds: none accepted; `near` no further than `from`.
    expect(homeLight(knob, { gain: -1, windows: Number.NaN, from: 0, near: -2, r: -0.1 })).toMatchObject(HOME_WASH);
    expect(homeLight(knob, { near: 300 })).toMatchObject({ near: 40 });
    // In bounds: accepted, and the wash drawn with them from the next call.
    expect(homeLight(knob, { gain: 5, nearWindows: 0.5, from: 150, near: 30, r: 1, g: 1, b: 1 })).toMatchObject({ gain: 5, nearWindows: 0.5, from: 150, near: 30, r: 1, g: 1, b: 1 });
    const seed = SEEDS[0]!;
    const box = homeBox(seed)!;
    expect(homeWashOf(knob)(seed, box.cx + 400, (box.y0 + box.y1) / 2, box.cz, GAME_FOV)).toMatchObject({ walls: 5, r: 1, g: 1, b: 1 });
    // A copy each time.
    const copy = homeLight(knob);
    copy.gain = 99;
    expect(homeLight(knob).gain).toBe(5);
  }, timeLimit(120_000));
});
