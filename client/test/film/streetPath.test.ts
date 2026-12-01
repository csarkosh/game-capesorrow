import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COMFORT, checkPath, samplePath } from "@csarkosh/engine/game/film/cameraPath";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { TITLE_SEED } from "../../src/film/titlePath.js";
import { DEFAULT_SHOT, EYE_HEIGHT, STREET_SECONDS, STREET_SHOTS, atOf, creatureAt, shotOf, streetPath } from "../../src/film/streetPath.js";
import { buildingAt, buildingBetween } from "./buildings.js";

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
  for (const id of IDS) {
    it(`${id}: the creature stands on the street, 85 to 150 m down it, facing the camera, in clear view`, () => {
      const shot = STREET_SHOTS[id]!;
      const place = creatureAt(id, undefined, TITLE_SEED);
      expect(place.x).toBe(shot.creature);
      // On the line from the camera's start to the point it looks at.
      const lx = shot.look[0] - shot.start[0];
      const lz = shot.look[2] - shot.start[1];
      expect(Math.abs((place.x - shot.start[0]) * lz - (place.z - shot.start[1]) * lx) / Math.hypot(lx, lz)).toBeLessThan(1e-6);
      const path = streetPath(id, TITLE_SEED);
      const first = path.keys[0]!.at;
      const last = path.keys[path.keys.length - 1]!.at;
      const off = Math.hypot(place.x - last[0], place.z - last[2]);
      expect(off).toBeGreaterThan(85);
      expect(off).toBeLessThan(150);
      // Its soles at the ground, a little into it where the ground under its feet is uneven, never over it.
      const ground = filmGroundAt(TITLE_SEED);
      for (const [dx, dz] of [[0, 0], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]] as const) expect(place.y).toBeLessThanOrEqual(ground(place.x + dx, place.z + dz));
      expect(place.y).toBeGreaterThan(ground(place.x, place.z) - 0.3);
      // Facing the camera's start.
      const tx = first[0] - place.x;
      const tz = first[2] - place.z;
      expect((place.facing.x * tx + place.facing.z * tz) / Math.hypot(tx, tz)).toBeGreaterThan(0.999);
      expect(Math.hypot(place.facing.x, place.facing.z)).toBeCloseTo(1, 9);
      // No building stands on its feet or between it and the camera, anywhere along the push.
      for (const [dx, dz] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) expect(buildingAt(TITLE_SEED, place.x + dx, place.z + dz)).toBe(-1);
      for (const eye of [first, last]) {
        for (const side of [-1.3, 0, 1.3]) {
          const sx = place.x + side * place.facing.z;
          const sz = place.z - side * place.facing.x;
          expect(buildingBetween(TITLE_SEED, [eye[0], eye[2]], [sx, sz])).toBe(-1);
        }
      }
    });
  }
  it("takes the creature's place along the street from ?at=, the default where it is no number or not between the camera and the point it looks at", () => {
    expect(atOf("twelfth", "-100")).toBe(-100);
    expect(atOf("twelfth", "-112.5")).toBe(-112.5);
    expect(atOf("twelfth", null)).toBe(STREET_SHOTS.twelfth!.creature);
    expect(atOf("twelfth", "")).toBe(STREET_SHOTS.twelfth!.creature);
    expect(atOf("twelfth", "abc")).toBe(STREET_SHOTS.twelfth!.creature);
    // Behind the camera, too near it, or past the point it looks at.
    expect(atOf("twelfth", "-240")).toBe(STREET_SHOTS.twelfth!.creature);
    expect(atOf("twelfth", "-210")).toBe(STREET_SHOTS.twelfth!.creature);
    expect(atOf("twelfth", "0")).toBe(STREET_SHOTS.twelfth!.creature);
    expect(atOf("frances", "-280")).toBe(-280);
    expect(creatureAt("twelfth", -100, TITLE_SEED).x).toBe(-100);
    expect(creatureAt("twelfth", -100, TITLE_SEED).z).toBeCloseTo(-105.7, 9);
  });
  it("throws on an unknown id", () => {
    expect(() => streetPath("nowhere", TITLE_SEED)).toThrow();
  });
});
