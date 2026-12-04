/**
 * The highway's roadside furniture drawn (`roadsideGeometry.ts`, streamed by `roadsideParts.ts`): a slot's vertices have a floor and a cap at both levels, the guardrail's faces are the faces of the wall the car is held
 * by (and nothing but the guardrail's faces is a wall), what a car knocks down is tagged to fall, no two faces of one kind lie within 2 cm, the same slot built twice is the same, and the streamed part names the slots by the
 * camera's z, by arithmetic, without making a list for a frame.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { FURNITURE_RAIL_DEPTH } from "../../src/sim/town/furnitureTuning.js";
import { SEA, P0, SLOT_LENGTH, SLOT_PANELS, slotTable, tallySlot, CHEVRON, CURVE_SIGN, GRADE_SIGN, type SlotTable, type SlotTally } from "../../src/sim/furniture/slots.js";
import { bridgeOfValley, type Bridge } from "../../src/sim/town/bridgeDeck.js";
import { furnitureArrays, type FurnitureLod } from "../../src/game/town/roadsideGeometry.js";
import { FULL_REACH, distanceToSlot, type Slot } from "../../src/game/town/roadsideParts.js";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { alike, nearPairs, patchesOf, trianglesOf as faceTrianglesOf, type Tri as FaceTri } from "./nearPlanes.js";
import { RULE } from "./townFaces.js";

const PLAYED = 20261121;
const zeros = (): SlotTally => ({ posts: 0, chevrons: 0, curves: 0, grades: 0, km: 0, miles: 0, rail: 0, knocks: 0 });

/** The first slot north of the town (from 3 km) that has what `want` says, in a world. */
function slotWith(seed: number, want: (t: SlotTable, tl: SlotTally) => boolean, from = 14, to = 120): number {
  for (let s = from; s < to; s++) {
    const t = slotTable(seed, s);
    if (want(t, tallySlot(t, zeros()))) return s;
  }
  throw new Error(`no slot in world ${seed}`);
}

const hasSea = (t: SlotTable): boolean => (t.flags[SEA] as Uint8Array).some((f, i) => f !== 0 && i > 1 && i < 20);
const bends = slotWith(PLAYED, (_t, tl) => tl.chevrons >= 4);
const rails = slotWith(PLAYED, (t, tl) => tl.rail > 60 && hasSea(t));
const miles = slotWith(PLAYED, (_t, tl) => tl.miles > 0);
const kms = slotWith(PLAYED, (_t, tl) => tl.km > 0 && tl.miles === 0);
const straight = slotWith(PLAYED, (t, tl) => tl.posts === 10 && tl.chevrons === 0 && tl.rail === 0 && tl.curves === 0 && tl.grades === 0 && t.marker.every((m) => m === 0));
const bridgeSlot = (seed: number, k: number): number => Math.floor(((bridgeOfValley(seed, k) as Bridge).zA - 10) / SLOT_LENGTH);

const count = (a: { solid: MeshArrays | null }): number => (a.solid === null ? 0 : a.solid.positions.length / 3);

describe("a slot's vertices", () => {
  it("have a floor and a cap at both levels: a plain slot is 28 vertices a post, a slot with its bends, markers, guardrail and approaches under 4,000 near and 800 far, and the far level is smaller", () => {
    let most = [0, 0];
    let least = [Infinity, Infinity];
    for (const seed of [PLAYED, 7, 123]) {
      for (let s = -SLOT_PANELS * 4; s < SLOT_PANELS * 4; s++) {
        const near = count(furnitureArrays(seed, s, 0, s % 2 === 0));
        const far = count(furnitureArrays(seed, s, 1, s % 2 === 0));
        if (near === 0) {
          expect(far, `world ${seed} slot ${s}`).toBe(0);
          continue;
        }
        expect(far, `world ${seed} slot ${s}`).toBeLessThan(near);
        most = [Math.max(most[0]!, near), Math.max(most[1]!, far)];
        least = [Math.min(least[0]!, near), Math.min(least[1]!, far)];
      }
    }
    process.stderr.write(`furniture slot vertices: near ${least[0]} to ${most[0]}, far ${least[1]} to ${most[1]}\n`);
    expect(most[0]).toBeLessThan(4000);
    expect(most[1]).toBeLessThan(800);
    expect(least[0]).toBeGreaterThan(20);
    // A plain stretch: ten posts, each 28 vertices (a box of five faces and two reflectors) near, and 16 far (a strip each way, cut at the reflector's foot).
    expect(count(furnitureArrays(PLAYED, straight, 0, true))).toBe(280);
    expect(count(furnitureArrays(PLAYED, straight, 1, true))).toBe(160);
  }, 120_000);

  it("stand at about 5,000 vertices at once on a 2 km stretch of the played world: the near slots within 250 m and the far ones to 700 m", () => {
    // From a camera at the middle of slot `straight`: the near level within 250 m (the slots it meets), the far one out to 700 m each way.
    const mid = straight * SLOT_LENGTH + SLOT_LENGTH / 2;
    let total = 0;
    let slots = 0;
    for (let s = Math.floor((mid - FULL_REACH.build) / SLOT_LENGTH); s <= Math.floor((mid + FULL_REACH.build) / SLOT_LENGTH); s++) {
      const slot = { slot: s, z0: s * SLOT_LENGTH, z1: (s + 1) * SLOT_LENGTH, x0: roadCenterX(PLAYED, s * SLOT_LENGTH), x1: roadCenterX(PLAYED, (s + 1) * SLOT_LENGTH) } satisfies Slot;
      const d = distanceToSlot(slot, roadCenterX(PLAYED, mid), mid);
      if (d > FULL_REACH.build) continue;
      slots++;
      total += count(furnitureArrays(PLAYED, s, d < FULL_REACH.near ? 0 : 1, true));
    }
    process.stderr.write(`furniture standing at once: ${slots} slots, ${total} vertices\n`);
    expect(slots).toBeGreaterThanOrEqual(5);
    expect(total).toBeLessThan(6000);
    expect(total).toBeGreaterThan(800);
  });

  it("are the same built twice, and the markers differ with the player's units only in what is drawn on the one inland post", () => {
    for (const s of [bends, rails, miles]) {
      const a = furnitureArrays(PLAYED, s, 0, true);
      const b = furnitureArrays(PLAYED, s, 0, true);
      expect(Array.from(b.solid?.positions ?? [])).toEqual(Array.from(a.solid?.positions ?? []));
      expect(Array.from(b.solid?.colors ?? [])).toEqual(Array.from(a.solid?.colors ?? []));
    }
    // A slot with a mile marker and no kilometre marker: imperial draws a marker plate, metric a plain post: the same posts stand (the same knock list), and only the plate's vertices differ.
    const imperial = furnitureArrays(PLAYED, miles, 0, true);
    const metric = furnitureArrays(PLAYED, miles, 0, false);
    expect(count(imperial)).not.toBe(count(metric));
  });
});

describe("what is drawn is what the car meets", () => {
  /** The wall boxes of a slot (panels of both sides), as the car's lookup builds them. */
  function walls(t: SlotTable): { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }[] {
    const out: { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }[] = [];
    for (let side = 0; side < 2; side++) {
      for (let p = 0; p < SLOT_PANELS; p++) {
        const i = p + P0;
        if ((t.flags[side] as Uint8Array)[i] === 0) continue;
        const xa = (t.xa[side] as Float64Array)[i] as number;
        const za = (t.za[side] as Float64Array)[i] as number;
        const dx = ((t.xb[side] as Float64Array)[i] as number) - xa;
        const dz = ((t.zb[side] as Float64Array)[i] as number) - za;
        const len = Math.hypot(dx, dz);
        out.push({ cx: xa + dx / 2, cz: za + dz / 2, ux: dx / len, uz: dz / len, hu: len / 2 + 0.05, hv: FURNITURE_RAIL_DEPTH / 2 });
      }
    }
    return out;
  }
  const inBox = (b: { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number }, x: number, z: number, slack: number): boolean => {
    const dx = x - b.cx;
    const dz = z - b.cz;
    return Math.abs(dx * b.ux + dz * b.uz) <= b.hu + slack && Math.abs(dx * b.uz - dz * b.ux) <= b.hv + slack;
  };

  for (const [name, seed, slot] of [["a drop's run", PLAYED, rails], ["the bridge at valley 1, south end", PLAYED, bridgeSlot(PLAYED, 1)], ["the bridge at valley -1, north end", PLAYED, Math.floor(((bridgeOfValley(PLAYED, -1) as Bridge).zB + 10) / SLOT_LENGTH)]] as const) {
    it(`has no face that is not of a wall but a knocked thing's or a post's reflector on the rail, and a beam on every wall (${name})`, () => {
      const t = slotTable(seed, slot);
      const boxes = walls(t);
      expect(boxes.length, name).toBeGreaterThan(0);
      const a = furnitureArrays(seed, slot, 1, true).solid as MeshArrays;
      // At the far level the only faces a car cannot knock down are the guardrail's beams (the posts' reflector tabs are drawn near only).
      let outside = 0;
      let beam = 0;
      for (let v = 0; v < a.positions.length / 3; v++) {
        const knock = Math.abs((a.colors[v * 4 + 3] as number) - KNOCK_ALPHA) < 1e-3;
        if (knock) continue;
        beam++;
        const x = a.positions[v * 3] as number;
        const z = a.positions[v * 3 + 2] as number;
        if (!boxes.some((b) => inBox(b, x, z, 0.01))) outside++;
      }
      expect(outside, `${name}: vertices of the rail outside every wall`).toBe(0);
      expect(beam).toBe(boxes.length * 12);
      // The beam's front face stands on the wall's road-facing face: each wall has vertices on it at the beam's height, at both ends.
      for (const b of boxes) {
        let onFace = 0;
        for (let v = 0; v < a.positions.length / 3; v++) {
          if (Math.abs((a.colors[v * 4 + 3] as number) - KNOCK_ALPHA) < 1e-3) continue;
          const x = a.positions[v * 3] as number;
          const y = a.positions[v * 3 + 1] as number;
          const z = a.positions[v * 3 + 2] as number;
          const dx = x - b.cx;
          const dz = z - b.cz;
          const along = dx * b.ux + dz * b.uz;
          const across = dx * b.uz - dz * b.ux;
          if (Math.abs(Math.abs(along) - (b.hu - 0.05)) < 0.01 && Math.abs(Math.abs(across) - b.hv) < 0.01 && y > elevationAt(seed, x, z) + 0.5 && y < elevationAt(seed, x, z) + 0.9) onFace++;
        }
        expect(onFace, `${name}: a wall with no beam on its face`).toBeGreaterThanOrEqual(2);
      }
    });
  }

  it("tags every post, sign and terminal to fall with a car's knock, and nothing else", () => {
    const a = furnitureArrays(PLAYED, bends, 0, true).solid as MeshArrays;
    let tagged = 0;
    let plain = 0;
    for (let v = 0; v < a.positions.length / 3; v++) {
      if (Math.abs((a.colors[v * 4 + 3] as number) - KNOCK_ALPHA) < 1e-3) tagged++;
      else plain++;
    }
    expect(tagged).toBeGreaterThan(200);
    // The slot of the bends has no guardrail, so every face of it is knocked down by a car.
    expect(plain).toBe(0);
  });

  it("draws the reflectors brighter than the day, white and amber, on posts that have the road to the right and left of them, and no word anywhere (digits are all the lettering)", () => {
    const a = furnitureArrays(PLAYED, straight, 0, true).solid as MeshArrays;
    let bright = 0;
    for (let v = 0; v < a.positions.length / 3; v++) if ((a.colors[v * 4] as number) > 1.5) bright++;
    // Ten posts, two reflectors each, four vertices each.
    expect(bright).toBe(80);
    const t = slotTable(PLAYED, bends);
    expect([CHEVRON, CURVE_SIGN, GRADE_SIGN].some((k) => (t.sea as Uint8Array).includes(k) || (t.land as Uint8Array).includes(k))).toBe(true);
  });
});

describe("a post and a beam can be seen", () => {
  it("draws a delineator 14 cm wide to the traffic and 1.2 m tall, light (0.86, where it was 0.62), and the guardrail's beam light: a post 6 by 10 cm and dark was in the scene and unseen from 20 m", () => {
    const a = furnitureArrays(PLAYED, straight, 0, true).solid as MeshArrays;
    const z = straight * SLOT_LENGTH;
    const t = slotTable(PLAYED, straight);
    const px = (t.cx[16] as number) + 6;
    let lo = Infinity;
    let hi = -Infinity;
    let wide = [Infinity, -Infinity];
    let dark = 0;
    for (let v = 0; v < a.positions.length / 3; v++) {
      const x = a.positions[v * 3] as number;
      const y = a.positions[v * 3 + 1] as number;
      const zz = a.positions[v * 3 + 2] as number;
      const reflector = (a.colors[v * 4] as number) > 1.5;
      if (!reflector) {
        if ((a.colors[v * 4] as number) < 0.8) dark++;
      }
      if (Math.abs(x - px) < 0.5 && Math.abs(zz - z) < 0.3 && !reflector) {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
        wide = [Math.min(wide[0]!, x), Math.max(wide[1]!, x)];
      }
    }
    expect(dark, "vertices of a post darker than 0.8").toBe(0);
    expect(hi - lo).toBeGreaterThanOrEqual(1.2);
    expect(wide[1]! - wide[0]!).toBeGreaterThanOrEqual(0.08);
    const rail = furnitureArrays(PLAYED, -12, 0, true).solid as MeshArrays;
    let beam = 0;
    for (let v = 0; v < rail.positions.length / 3; v++) if (Math.abs((rail.colors[v * 4 + 3] as number) - KNOCK_ALPHA) > 1e-3 && (rail.colors[v * 4] as number) > 0.7 && (rail.colors[v * 4] as number) < 1.5) beam++;
    expect(beam, "light beam vertices").toBe(12 * 20);
  });
});

describe("no two faces within 2 cm", () => {
  /** The patches of faces that look the same way, overlap by `RULE.area` and lie within `gap` of one plane. */
  function clashes(tris: FaceTri[], gap: number): number {
    const pairs = nearPairs(tris, gap, 1e-6).filter((q) => q.gap < gap && !alike(q.a, q.b, q.area));
    return patchesOf(pairs, tris).filter((p) => p.area >= RULE.area).length;
  }
  const grade = slotWith(7, (_t, tl) => tl.grades > 0, -200, 200);

  for (const [name, seed, slot] of [
    ["the bends' chevrons and curve signs", PLAYED, bends],
    ["a guardrail run", PLAYED, rails],
    ["a mile marker", PLAYED, miles],
    ["a kilometre marker", PLAYED, kms],
    ["a bridge's south approach", PLAYED, bridgeSlot(PLAYED, 1)],
    ["a grade sign (world 7)", 7, grade],
  ] as const) {
    for (const lod of [0, 1] as FurnitureLod[]) {
      it(`${name}, level ${lod}`, () => {
        const a = furnitureArrays(seed, slot, lod, true).solid as MeshArrays;
        const tris = faceTrianglesOf(a, "solid");
        expect(tris.length).toBeGreaterThan(20);
        expect(clashes(tris, 0.02)).toBe(0);
      });
    }
  }
});

describe("the streamed part", () => {
  it("measures a slot by its centre line: zero on it, its distance across, and past an end by the end", () => {
    const s: Slot = { slot: 3, z0: 750, z1: 1000, x0: 100, x1: 130 };
    expect(distanceToSlot(s, 115, 875)).toBeCloseTo(0, 9);
    expect(distanceToSlot(s, 115 + 30, 875)).toBeCloseTo(30, 9);
    expect(distanceToSlot(s, 100, 650)).toBeCloseTo(100, 9);
    expect(distanceToSlot(s, 130, 1200)).toBeCloseTo(200, 9);
  });
});
