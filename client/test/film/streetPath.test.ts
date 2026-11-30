import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COMFORT, checkPath, samplePath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { TITLE_SEED } from "../../src/film/titlePath.js";
import { DEFAULT_SHOT, EYE_HEIGHT, STREET_SECONDS, STREET_SHOTS, shotOf, streetPath } from "../../src/film/streetPath.js";

const IDS = ["twelfth", "frances", "thirteenth", "underhill"];

describe("the street shots", () => {
  it("are the four candidates, with twelfth as the default", () => {
    expect(Object.keys(STREET_SHOTS)).toEqual(IDS);
    expect(DEFAULT_SHOT).toBe("twelfth");
  });
  it("hold the eye over the engine's comfort clearance, and a shot is found by id", () => {
    expect(EYE_HEIGHT).toBeGreaterThanOrEqual(COMFORT.clearance + 0.3);
    expect(shotOf("frances")).toBe("frances");
    expect(shotOf("nowhere")).toBe(DEFAULT_SHOT);
    expect(shotOf(null)).toBe(DEFAULT_SHOT);
  });
  for (const id of IDS) {
    it(`${id}: pushes about 8 m over the film's length, comfortably, and keeps the clearance along its whole length`, () => {
      const path = streetPath(id, TITLE_SEED);
      const ground = filmGroundAt(TITLE_SEED);
      expect(checkPath(path, 24, COMFORT, ground)).toEqual([]);
      const first = path.keys[0]!;
      const last = path.keys[path.keys.length - 1]!;
      expect(first.t).toBe(0);
      expect(last.t).toBe(STREET_SECONDS);
      const run = Math.hypot(last.at[0] - first.at[0], last.at[2] - first.at[2]);
      expect(run).toBeGreaterThan(7);
      expect(run).toBeLessThan(9);
      for (let i = 0; i <= 200; i++) {
        const v = samplePath(path, (STREET_SECONDS * i) / 200);
        expect(v.y - ground(v.x, v.z)).toBeGreaterThanOrEqual(2.3);
      }
    });
    it(`${id}: looks at one point, further down the street than it goes`, () => {
      const path = streetPath(id, TITLE_SEED);
      const look = path.keys[0]!.look;
      for (const k of path.keys) expect(k.look).toEqual(look);
      const last = path.keys[path.keys.length - 1]!;
      expect(Math.hypot(look[0] - last.at[0], look[2] - last.at[2])).toBeGreaterThan(100);
    });
  }
  it("throws on an unknown id", () => {
    expect(() => streetPath("nowhere", TITLE_SEED)).toThrow();
  });
});
