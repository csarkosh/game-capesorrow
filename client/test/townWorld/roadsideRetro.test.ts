/**
 * The roadside's retroreflectors (`withRetro`, `RETRO_CODE`, `retroLamp.ts`): a slot's reflectors and sign faces carry the share the shader reads, at both levels
 * of detail, and nothing else does; the share survives the GPU's packing; and the lamp's uniforms are written when the lamp changes and not otherwise.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { slotTable, tallySlot, type SlotTally } from "../../src/sim/furniture/slots.js";
import { furnitureArrays } from "../../src/game/town/roadsideGeometry.js";
import { MeshBuilder, RETRO_BASE, RETRO_SPAN, SURFACE_FLOATS, withRetro } from "../../src/game/town/meshBuilder.js";
import { packSurface, unpackSurface } from "../../src/game/town/surfacePack.js";
import { RETRO_CODE, emptyTownReady } from "../../src/game/town/townMaterial.js";
import { RETRO_GAIN, RETRO_LEAST, RETRO_SPILL, retroStrength, writeRetro } from "../../src/game/town/retroLamp.js";
import { HEADLIGHT_STATE } from "../../src/game/car/headlights.js";

const PLAYED = 20261121;
const zeros = (): SlotTally => ({ posts: 0, chevrons: 0, curves: 0, grades: 0, km: 0, miles: 0, rail: 0, knocks: 0 });

/** The share each vertex carries (float 9 read back), 0 for a vertex that is not a retroreflector's. */
function shares(surface: Float32Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < surface.length; i += SURFACE_FLOATS) {
    const k = surface[i + 9] as number;
    out.push(k > RETRO_BASE - 0.1 ? (k - RETRO_BASE) / RETRO_SPAN : 0);
  }
  return out;
}

describe("the roadside's retroreflectors", () => {
  const slot = (() => {
    for (let s = 14; s < 120; s++) if (tallySlot(slotTable(PLAYED, s), zeros()).posts >= 8) return s;
    throw new Error("no slot with posts");
  })();

  it("tags the reflectors at both levels, at full share, and leaves most of the slot untagged", () => {
    for (const lod of [0, 1] as const) {
      const a = furnitureArrays(PLAYED, slot, lod, false).solid;
      expect(a).not.toBeNull();
      const s = shares(a!.surface);
      const tagged = s.filter((v) => v > 0);
      expect(tagged.length).toBeGreaterThan(0);
      expect(tagged.length).toBeLessThanOrEqual(s.length / 2);
      expect(Math.max(...tagged)).toBeCloseTo(1, 2);
    }
  });

  it("lays a tagged face with no wear, and the share survives the packing", () => {
    const m = new MeshBuilder();
    withRetro(0.3, () => m.poly([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 0, 1], [0.9, 0.8, 0.1]));
    m.poly([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [0, 0, 1], [0.9, 0.8, 0.1]);
    const a = m.take();
    const s = shares(a.surface);
    expect(s.slice(0, 4).every((v) => Math.abs(v - 0.3) < 1e-6)).toBe(true);
    expect(s.slice(4).every((v) => v === 0)).toBe(true);
    for (let v = 0; v < 4; v++) {
      expect(a.surface[v * SURFACE_FLOATS + 1]).toBe(0);
      expect(a.surface[v * SURFACE_FLOATS + 8]).toBe(0);
    }
    const back = new Float32Array(SURFACE_FLOATS);
    unpackSurface(packSurface(a.surface), 0, back);
    expect(((back[9] as number) - RETRO_BASE) / RETRO_SPAN).toBeCloseTo(0.3, 1);
  });

  it("splices the shader with every number filled in", () => {
    expect(RETRO_CODE).not.toMatch(/__\w+__/);
    expect(RETRO_CODE).not.toContain("/*");
    expect(RETRO_CODE).toContain("material.retroC.w>0.0");
  });

  it("gives the headlights the full gain, a dim lamp at least its floor, and nothing while off", () => {
    expect(retroStrength(true, HEADLIGHT_STATE.intensity)).toBe(RETRO_GAIN);
    expect(retroStrength(true, HEADLIGHT_STATE.intensity * 0.01)).toBeCloseTo(RETRO_GAIN * RETRO_LEAST);
    expect(retroStrength(false, HEADLIGHT_STATE.intensity)).toBe(0);
  });

  it("writes the uniforms when the lamp changes, and not again while it stands or stays off", () => {
    const ready = emptyTownReady();
    const lamp = { on: true, at: { x: 1, y: 2, z: 3, dx: 0, dy: 0, dz: 1, angle: 1.5 }, intensity: HEADLIGHT_STATE.intensity, r: 1, g: 0.95, b: 0.84 };
    expect(writeRetro(ready, lamp)).toBe(true);
    expect(ready.retroD?.[3]).toBeCloseTo(Math.cos(0.75 + RETRO_SPILL));
    expect(writeRetro(ready, lamp)).toBe(false);
    expect(writeRetro(ready, { ...lamp, on: false })).toBe(true);
    expect(ready.retroC?.[3]).toBe(0);
    expect(writeRetro(ready, { ...lamp, on: false })).toBe(false);
  });
});
