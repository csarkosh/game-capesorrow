import { describe, expect, it } from "vitest";
import { MeshBuilder, type Vec3 } from "../../src/game/town/meshBuilder.js";
import { NOOK_CODE, flatNook, nookAt, nookCode, nookShade, wallShade, type GroundLine } from "../../src/game/town/skyShade.js";
import { reveal, type WallRef } from "../../src/game/town/buildingKit.js";
import { CONTACT_SEED, contactRing, contactStrip, withContact } from "../../src/game/town/contactShade.js";
import { wallFrame } from "../../src/game/town/townSurface.js";

/** A wall 10 m long along +x at z = 0, its outside toward -z. */
const W: WallRef = { ax: 0, az: 0, tx: 1, tz: 0, nx: 0, nz: -1, length: 10 } as WallRef;
const GROUND: GroundLine = { ax: 0, az: 0, tx: 1, tz: 0, y: 0, rise: 0 };
/** The share of the light a corner's second code says, as the material reads it. */
const kOf = (code: number): number => Math.min(1, Math.max(0, -code - NOOK_CODE));

describe("a nook (skyShade.ts)", () => {
  it("codes a share of the light as a negative number no other code is", () => {
    for (const k of [0, 0.3, 0.75, 1]) {
      expect(nookCode(k)).toBeLessThan(-(NOOK_CODE - 0.5));
      expect(kOf(nookCode(k))).toBeCloseTo(k, 9);
    }
    expect(kOf(nookCode(2))).toBe(1);
    expect(flatNook(0.4).at([1, 2, 3])).toEqual([0, nookCode(0.4)]);
  });

  it("is light at an opening's mouth and darker the deeper in, more so for a narrow opening", () => {
    expect(nookAt(0, 1, 0.75)).toBe(1);
    let last = 1;
    for (const d of [0.1, 0.3, 0.6, 1.2]) {
      const k = nookAt(d, 1, 0.75);
      expect(k).toBeLessThan(last);
      expect(k).toBeGreaterThan(0.25);
      last = k;
    }
    expect(nookAt(0.5, 0.8, 0.75)).toBeLessThan(nookAt(0.5, 2, 0.75));
  });

  it("keeps a wall's foot and takes its eave into the nook's share", () => {
    const base = wallShade(GROUND, [{ x: 0, z: 0, y: 3, gx: 0, gz: 0.5 }]);
    const shade = nookShade(() => 0.8, base);
    const p: Vec3 = [2, 2.95, 0.2];
    const [foot, second] = shade.at(p);
    expect(foot).toBe((base.at(p) as readonly [number, number])[0]);
    // Just under the eave: the nook's share is less than its own 0.8.
    expect(kOf(second)).toBeLessThan(0.8);
    // A floor: a corner on it is as dark at the foot as the ground's own code says.
    const floored = nookShade(() => 1, undefined, 1.2);
    expect(floored.at([0, 1.2, 0])[0]).toBeGreaterThan(0);
  });
});

describe("an opening's reveal (buildingKit.ts)", () => {
  const corners = (deep: number, floor: boolean): { ks: number[]; ins: number[]; strips: number } => {
    const out = new MeshBuilder();
    const sheet = new MeshBuilder();
    withContact(sheet, () => reveal(out, W, 2, 3, 0, 2.2, deep, [0.5, 0.5, 0.5], [0.4, 0.4, 0.4], { layer: "brick", frame: wallFrame(0, 0, 1, 0, 0), shade: wallShade(GROUND, []) }, "concrete", floor));
    const a = out.finish();
    const ks: number[] = [];
    const ins: number[] = [];
    for (let i = 0; i < a.positions.length / 3; i++) {
      ks.push(kOf(a.surface[i * 12 + 11] as number));
      ins.push(a.positions[i * 3 + 2] as number);
    }
    return { ks, ins, strips: sheet.finish().positions.length / 3 };
  };

  it("is as light as the wall at its mouth and darker at its back", () => {
    const { ks, ins } = corners(1, true);
    for (let i = 0; i < ks.length; i++) {
      if ((ins[i] as number) < 1e-6) expect(ks[i]).toBeCloseTo(1, 6);
      else expect(ks[i]).toBeLessThan(0.75);
    }
  });

  it("darkens a recessed entry's floor along its edges, and a window's sill not at all", () => {
    expect(corners(1, true).strips).toBeGreaterThan(0);
    expect(corners(0.2, false).strips).toBe(0);
  });
});

describe("the dark where things meet (contactShade.ts)", () => {
  it("lays nothing without a sheet, and a strip dark at its crease where there is one", () => {
    contactStrip([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], 0.3, 0.8);
    const sheet = new MeshBuilder();
    withContact(sheet, () => contactStrip([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], 0.3, 0.8, 0.2));
    const a = sheet.finish();
    expect(a.positions.length / 3).toBe(4);
    for (let i = 0; i < 4; i++) {
      expect(a.surface[i * 12 + 2]).toBe(CONTACT_SEED);
      expect(a.surface[i * 12 + 11]).toBeCloseTo(0.8, 6);
      // At the crease (z = 0) the sheet's v is 1, at its reach 0.
      const z = a.positions[i * 3 + 2] as number;
      expect(a.uvs[i * 2 + 1]).toBe(z < 0.01 ? 1 : 0);
    }
    // The ends fade over 0.2 m of its 1 m.
    expect(a.surface[1]).toBeCloseTo(0.2, 2);
  });

  it("rings a pole's foot on the ground", () => {
    const sheet = new MeshBuilder();
    withContact(sheet, () => contactRing([5, 1, 5], 0.15, 0.6, 0.7, () => 1));
    const a = sheet.finish();
    expect(a.positions.length).toBeGreaterThan(0);
    for (let i = 0; i < a.positions.length / 3; i++) {
      const r = Math.hypot((a.positions[i * 3] as number) - 5, (a.positions[i * 3 + 2] as number) - 5);
      expect(r).toBeGreaterThan(0.14);
      expect(r).toBeLessThan(0.76);
      expect(a.positions[i * 3 + 1]).toBeGreaterThan(1);
    }
  });
});
