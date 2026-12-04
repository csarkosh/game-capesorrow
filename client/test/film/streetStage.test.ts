import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { filmGroundAt } from "@csarkosh/engine/game/film/filmMode";
import { TITLE_SEED } from "../../src/film/titlePath.js";
import { STREET_SHOTS, creatureAt, streetPath } from "../../src/film/streetPath.js";
import { creatureGeometry } from "../../src/game/coldOpen/creature.js";
import { CARD, DEFAULT_LIGHT, GRADE_KNEE, POOL, TINTS, cardFalloff, glowCard, lightOf, poolLamp, stagingOf, type StreetLight } from "../../src/film/streetStage.js";
import { FOV } from "../../src/film/streetPath.js";
import { buildingBetween } from "./buildings.js";

const at = (search: string): StreetLight => lightOf(new URLSearchParams(search));
const eyeOf = (id: string): readonly [number, number, number] => streetPath(id, TITLE_SEED).keys[0]!.at;
const HEIGHT = 9.9;
/** The light at its fullest, and the pool lit: what the shape's tests read. */
const LIT: StreetLight = { glow: 1, tint: "cold", pool: true };
/** Pixels a radian covers at the frame's centre, at the street film's lens and 640 px. */
const PX_PER_RAD = 320 / Math.tan(FOV / 2);

describe("the street film's light", () => {
  it("is read from the address: ?glow= from 0 to 2, ?tint=cold|amber, ?pool=0|1, each its default where absent or not one of those", () => {
    // The owner's picks from the rig's stills: a glow of 0.7, cold, and no pool (it made no difference that showed).
    expect(DEFAULT_LIGHT).toEqual({ glow: 0.7, tint: "cold", pool: false });
    expect(at("")).toEqual(DEFAULT_LIGHT);
    expect(at("?glow=0.5&tint=amber&pool=0")).toEqual({ glow: 0.5, tint: "amber", pool: false });
    expect(at("?glow=2").glow).toBe(2);
    expect(at("?glow=0").glow).toBe(0);
    for (const bad of ["3", "-1", "abc", "", "1e9"]) expect(at(`?glow=${bad}`).glow).toBe(0.7);
    expect(at("?tint=green").tint).toBe("cold");
    expect(at("?tint=cold").tint).toBe("cold");
    expect(at("?pool=1").pool).toBe(true);
    expect(at("?pool=0").pool).toBe(false);
    expect(at("?pool=yes").pool).toBe(false);
  });

  it("has two tints: a cold blue-white and a sodium amber, each at most 1 in its brightest channel", () => {
    expect(Object.keys(TINTS)).toEqual(["cold", "amber"]);
    const [cr, , cb] = TINTS.cold;
    const [ar, , ab] = TINTS.amber;
    expect(cb).toBeGreaterThan(cr);
    expect(ar).toBeGreaterThan(ab * 2);
    for (const t of [TINTS.cold, TINTS.amber]) expect(Math.max(...t)).toBe(1);
  });
});

describe("the glow card", () => {
  const ground = filmGroundAt(TITLE_SEED);
  for (const id of Object.keys(STREET_SHOTS)) {
    it(`${id}: stands behind the creature down the street, a little over the street, where the eye sees it behind the creature, with nothing built between`, () => {
      const place = creatureAt(id, undefined, TITLE_SEED);
      const eye = eyeOf(id);
      const card = glowCard(eye, place, HEIGHT, LIT)!;
      expect(card).not.toBeNull();
      const [cx, cy, cz] = card.centre;
      // Behind the creature, along the street away from the camera.
      expect(Math.hypot(cx - place.x, cz - place.z)).toBeCloseTo(CARD.behind, 6);
      expect((cx - place.x) * -place.facing.x + (cz - place.z) * -place.facing.z).toBeCloseTo(CARD.behind, 6);
      // Over the street there, but not high: its brightest point is low over the street's far end.
      const over = cy - ground(cx, cz);
      expect(over).toBeGreaterThan(1);
      expect(over).toBeLessThan(12);
      // As the eye sees it: in line with the creature, and between its feet and its head.
      const toCard = Math.atan2(cy - eye[1], Math.hypot(cx - eye[0], cz - eye[2]));
      const toFeet = Math.atan2(place.y - eye[1], Math.hypot(place.x - eye[0], place.z - eye[2]));
      const toHead = Math.atan2(place.y + HEIGHT - eye[1], Math.hypot(place.x - eye[0], place.z - eye[2]));
      expect(toCard).toBeGreaterThan(toFeet);
      expect(toCard).toBeLessThan(toHead);
      const bearing = (x: number, z: number): number => Math.atan2(z - eye[2], x - eye[0]);
      expect(Math.abs(bearing(cx, cz) - bearing(place.x, place.z))).toBeLessThan(0.01);
      expect(buildingBetween(TITLE_SEED, [eye[0], eye[2]], [cx, cz])).toBe(-1);
    });
  }

  it("faces the camera, falls off softly from its middle to nothing at its rim, and is as wide and tall as it is set", () => {
    const place = creatureAt("twelfth", undefined, TITLE_SEED);
    const eye = eyeOf("twelfth");
    const card = glowCard(eye, place, HEIGHT, LIT)!;
    const [cx, cy, cz] = card.centre;
    const n = card.positions.length / 3;
    expect(card.colors.length).toBe(n * 4);
    expect(card.normals.length).toBe(n * 3);
    const toEye = [eye[0] - cx, 0, eye[2] - cz];
    const l = Math.hypot(toEye[0]!, toEye[2]!);
    // Where each corner is on the card, as a fraction of its half width and half height, and how much of the glow it carries.
    const rows: [number, number][] = [];
    let w = 0;
    let h = 0;
    for (let v = 0; v < n; v++) {
      expect((card.normals[v * 3]! * toEye[0]! + card.normals[v * 3 + 2]! * toEye[2]!) / l).toBeGreaterThan(0.999);
      const dx = card.positions[v * 3]! - cx;
      const dy = card.positions[v * 3 + 1]! - cy;
      const dz = card.positions[v * 3 + 2]! - cz;
      // In the card's plane.
      expect(Math.abs(dx * toEye[0]! + dz * toEye[2]!) / l).toBeLessThan(1e-6);
      const across = Math.hypot(dx, dz);
      w = Math.max(w, across);
      h = Math.max(h, Math.abs(dy));
      rows.push([Math.hypot(across / (CARD.width / 2), dy / (CARD.height / 2)), card.colors[v * 4 + 3]!]);
      expect([card.colors[v * 4], card.colors[v * 4 + 1], card.colors[v * 4 + 2]]).toEqual([...TINTS.cold].map((c) => expect.closeTo(c, 6)));
    }
    expect(w).toBeCloseTo(CARD.width / 2, 4);
    expect(h).toBeCloseTo(CARD.height / 2, 4);
    rows.sort((a, b) => a[0] - b[0]);
    expect(rows[0]![0]).toBeLessThan(1e-5);
    expect(rows[0]![1]).toBeCloseTo(1, 9);
    for (let i = 1; i < rows.length; i++) expect(rows[i]![1]).toBeLessThanOrEqual(rows[i - 1]![1] + 1e-9);
    // Nothing at the rim, all the way round: no edge to the card.
    const rim = rows.filter(([r]) => r > 0.999);
    expect(rim.length).toBeGreaterThanOrEqual(24);
    for (const [, a] of rim) expect(a).toBe(0);
    // Every corner carries what the falloff says at its place.
    for (const [r, a] of rows) expect(a).toBeCloseTo(cardFalloff(r), 5);
    for (const i of card.indices) expect(i).toBeLessThan(n);
    expect(card.indices.length % 3).toBe(0);
  });

  it("fades into the air at its top and sides: from where the grade flattens it to nothing over 60 px and more, its bright core small, no brighter than glow 0.7 was", () => {
    // The rig's stills (glow 1 and 0.5) showed the grade holding the card's light level once it passes about 0.25 (alpha times gain), so
    // that a card whose light stays over that across its middle reads as a flat patch with a short edge: 25 to 30 px from full to nothing.
    expect(GRADE_KNEE).toBe(0.25);
    const place = creatureAt("twelfth", undefined, TITLE_SEED);
    const eye = eyeOf("twelfth");
    const card = glowCard(eye, place, HEIGHT, DEFAULT_LIGHT)!;
    const [cx, cy, cz] = card.centre;
    const far = Math.hypot(cx - eye[0], cz - eye[2]);
    const peak = card.gain * Math.min(1, DEFAULT_LIGHT.glow);
    // No brighter at its peak than glow 0.7 was (alpha 0.7 at a gain of 0.45).
    expect(peak).toBeLessThanOrEqual(0.7 * 0.45 + 1e-9);
    /** The pixels from the middle, up or across, at which the card's light falls to `level`. */
    const reach = (half: number, level: number): number => {
      let r = 0;
      while (r < 1 && peak * cardFalloff(r) > level) r += 1e-4;
      return (r * half * PX_PER_RAD) / far;
    };
    for (const half of [CARD.height / 2, CARD.width / 2]) {
      // The core over the knee: a small one, not a plateau across the middle.
      expect(reach(half, GRADE_KNEE)).toBeLessThan(35);
      // From the knee to a twentieth of it: a long fall, the mist's, not the edge of a lit wall.
      expect(reach(half, GRADE_KNEE / 20) - reach(half, GRADE_KNEE)).toBeGreaterThanOrEqual(60);
    }
    // Its middle in line with the creature as before.
    expect(cy).toBeGreaterThan(place.y);
  });

  it("is brighter with ?glow: a fainter card under 1, a brighter one over it, and none at 0; its colour is the tint", () => {
    const place = creatureAt("twelfth", undefined, TITLE_SEED);
    const eye = eyeOf("twelfth");
    const card = (light: Partial<StreetLight>) => glowCard(eye, place, HEIGHT, { ...LIT, ...light });
    expect(card({ glow: 0 })).toBeNull();
    expect(card({ glow: 1 })!.gain).toBeCloseTo(CARD.brightness, 9);
    expect(card({ glow: 0.5 })!.gain).toBeCloseTo(CARD.brightness, 9);
    expect(Math.max(...card({ glow: 0.5 })!.colors.filter((_, i) => i % 4 === 3))).toBeCloseTo(0.5, 9);
    expect(card({ glow: 1.5 })!.gain).toBeCloseTo(CARD.brightness * 1.5, 9);
    expect(Math.max(...card({ glow: 1.5 })!.colors.filter((_, i) => i % 4 === 3))).toBeCloseTo(1, 9);
    const amber = card({ tint: "amber" })!;
    expect([amber.colors[0], amber.colors[1], amber.colors[2]]).toEqual([...TINTS.amber].map((c) => expect.closeTo(c, 6)));
    // A soft patch of lit fog, not a lamp: under the look's glow threshold (0.5) at the default.
    expect(CARD.brightness).toBeLessThanOrEqual(0.5);
  });
});

describe("the pool of light", () => {
  it("is the engine's one lamp, high over the street just behind the creature and aimed down onto the road behind its feet, in the tint, or none", () => {
    const place = creatureAt("twelfth", undefined, TITLE_SEED);
    const pool = poolLamp(place, LIT)!;
    expect(pool).not.toBeNull();
    const back = { x: -place.facing.x, z: -place.facing.z };
    const behind = (pool.at.x - place.x) * back.x + (pool.at.z - place.z) * back.z;
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(12);
    expect(pool.at.y - place.y).toBeGreaterThan(8);
    expect(Math.hypot(pool.at.dx, pool.at.dy, pool.at.dz)).toBeCloseTo(1, 9);
    expect(pool.at.dy).toBeLessThan(-0.9);
    // Where its beam's middle meets the ground: behind the feet, by a little.
    const t = (pool.at.y - place.y) / -pool.at.dy;
    const hit = (pool.at.x + pool.at.dx * t - place.x) * back.x + (pool.at.z + pool.at.dz * t - place.z) * back.z;
    expect(hit).toBeGreaterThan(1);
    expect(hit).toBeLessThan(5);
    expect(pool.at.range).toBe(POOL.range);
    expect(pool.at.angle).toBe(POOL.angle);
    expect(pool.state.intensity).toBe(POOL.intensity);
    expect([pool.state.colour.r, pool.state.colour.g, pool.state.colour.b]).toEqual([...TINTS.cold]);
    expect(poolLamp(place, { ...LIT, tint: "amber" })!.state.colour.r).toBe(TINTS.amber[0]);
    expect(poolLamp(place, { ...LIT, pool: false })).toBeNull();
    expect(poolLamp(place, DEFAULT_LIGHT)).toBeNull();
    // The card's strength is the card's alone.
    expect(poolLamp(place, { ...LIT, glow: 2 })!.state.intensity).toBe(POOL.intensity);
  });
});

describe("the staging", () => {
  it("is the creature stood at its place, the card and the pool, as the light asks", () => {
    const place = creatureAt("twelfth", -100, TITLE_SEED);
    const s = stagingOf("twelfth", -100, LIT, TITLE_SEED);
    let low = Infinity;
    let sumX = 0;
    for (let i = 0; i < s.creature.positions.length; i += 3) {
      low = Math.min(low, s.creature.positions[i + 1]!);
      sumX += s.creature.positions[i]!;
    }
    expect(low).toBeCloseTo(place.y, 5);
    expect(sumX / (s.creature.positions.length / 3)).toBeCloseTo(-100, 0);
    expect(s.creature.indices).toEqual(creatureGeometry().indices);
    expect(s.card).not.toBeNull();
    expect(s.pool).not.toBeNull();
    const dark = stagingOf("twelfth", -100, { glow: 0, tint: "cold", pool: false }, TITLE_SEED);
    expect(dark.card).toBeNull();
    expect(dark.pool).toBeNull();
  });
});
