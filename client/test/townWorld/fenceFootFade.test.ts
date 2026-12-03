import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { knockGrid, knockableAt } from "../../src/sim/town/knockables.js";
import { knockMoves, newKnocked, stepKnocked, type DrawnKnockables, type KnockCar } from "../../src/game/town/knocked.js";
import { emptyTownReady, fenceFootFade, FOOT_FADE_ACROSS, FOOT_FADE_EASE, MAX_KNOCKED, townAlphaCode, townSurfacePlugin, writeKnocked, type KnockMove } from "../../src/game/town/townMaterial.js";

/** A panel of fence 2.4 m long along +x at (10, 20), leaning by `angle` toward +z. */
function panel(angle: number, fence = true): KnockMove {
  return { x: 10, z: 20, y: 3, dx: 0, dz: 1, angle, edge: 0.035, ux: 1, uz: 0, hu: 1.35, hv: 0.335, sx: 0, sz: 0, fence };
}

describe("the dark at the foot of a fence a car has felled", () => {
  it("is all there under a panel that stands, goes as the panel falls, and is gone under one that lies", () => {
    expect(fenceFootFade(panel(0), 10, 20)).toBe(0);
    expect(fenceFootFade(panel(Math.PI / 4), 10, 20)).toBeCloseTo(0.5, 9);
    expect(fenceFootFade(panel(Math.PI / 2), 10, 20)).toBe(1);
    // Fallen the other way is fallen as far.
    expect(fenceFootFade(panel(-Math.PI / 2), 10, 20)).toBe(1);
    // Past the angle it lies at it is no more than gone.
    expect(fenceFootFade(panel(2), 10, 20)).toBe(1);
  }, timeLimit(30_000));

  it("is taken from the whole of the panel's own length and its posts, and comes back by degrees into the next panel", () => {
    const lying = panel(Math.PI / 2);
    // Inside the box less half the ease: all gone, on either side of the middle and of the line.
    for (const x of [10, 10 + 1.19, 10 - 1.19]) for (const z of [20, 20 + 0.8, 20 - 0.8]) expect(fenceFootFade(lying, x, z), `${x}, ${z}`).toBe(1);
    // At the box's end, half; half the ease past it, none.
    expect(fenceFootFade(lying, 10 + lying.hu, 20)).toBeCloseTo(0.5, 9);
    expect(fenceFootFade(lying, 10 + lying.hu + FOOT_FADE_EASE / 2, 20)).toBeCloseTo(0, 9);
    expect(fenceFootFade(lying, 10 + lying.hu + 1, 20)).toBe(0);
    // Further from the line than any ribbon reaches: none.
    expect(fenceFootFade(lying, 10, 20 + FOOT_FADE_ACROSS + 0.01)).toBe(0);
  }, timeLimit(30_000));

  it("follows a panel that is not along an axis", () => {
    const turned: KnockMove = { ...panel(Math.PI / 2), ux: 0.6, uz: 0.8, dx: -0.8, dz: 0.6 };
    expect(fenceFootFade(turned, 10 + 0.6, 20 + 0.8)).toBe(1);
    // Two metres along its line is past its end; two metres across it is past its ribbon.
    expect(fenceFootFade(turned, 10 + 1.2, 20 + 1.6)).toBe(0);
    expect(fenceFootFade(turned, 10 - 1.6, 20 + 1.2)).toBe(0);
  }, timeLimit(30_000));

  it("is left alone by anything else a car has knocked down or shoved", () => {
    expect(fenceFootFade(panel(Math.PI / 2, false), 10, 20)).toBe(0);
    // A move that says nothing of it (a can, a sign, a thing that was shoved) is not one.
    const can: KnockMove = { x: 10, z: 20, y: 3, dx: 0, dz: 1, angle: Math.PI / 2, edge: 0.26, ux: 1, uz: 0, hu: 0.5, hv: 0.5, sx: 0, sz: 0 };
    expect(fenceFootFade(can, 10, 20)).toBe(0);
  }, timeLimit(30_000));

  it("is asked for a panel a car has felled, and not for a can or for a gate's leaf, which has none at its foot", () => {
    const hit: KnockCar = { x: 0, z: 2.5, hx: 0, hz: 1, speed: 12, slip: 0 };
    const flat = (): number => 0;
    const one = (grid: Parameters<typeof stepKnocked>[1]): KnockMove => {
      const set = newKnocked();
      expect(stepKnocked(set, grid, [hit], 1 / 60, flat)).toBe(1);
      return knockMoves(set, [])[0] as KnockMove;
    };
    const box = { ux: 1, uz: 0, hu: 1.2, hv: 0.07 };
    expect(one(knockGrid([knockableAt(0, "fence", 0, 5, box)])).fence).toBe(true);
    expect(one(knockGrid([knockableAt(0, "trash can", 0, 5)])).fence).toBe(false);
    // The same box as the screen's list has a gate's leaf: fitted exactly, and no panel.
    const leaf: DrawnKnockables = { ...knockGrid([knockableAt(0, "fence", 0, 5, box)]), fit: new Map([[0, { hu: 1.2, hv: 0.07, exact: true }]]) };
    expect(one(leaf).fence).toBe(false);
    // A panel the screen's list has fitted wider is still a panel.
    const fitted: DrawnKnockables = { ...knockGrid([knockableAt(0, "fence", 0, 5, box)]), fit: new Map([[0, { hu: 1.4, hv: 0.9, exact: false }]]) };
    expect(one(fitted).fence).toBe(true);
  }, timeLimit(30_000));

  it("is told which moves are panels of fence in the uniforms, and nothing else of them changes", () => {
    const ready = emptyTownReady();
    writeKnocked(ready, [panel(0.4), panel(0.4, false)]);
    expect(ready.knockD0).toEqual([0, 0, 1, 0]);
    expect(ready.knockD1).toEqual([0, 0, 0, 0]);
    expect(ready.knockC0).toEqual([1, 0, 1.35, 0.335]);
  }, timeLimit(30_000));

  it("is read by the fragment stage in the fence ribbon's own arm, only while something is moved", () => {
    for (const low of [false, true]) {
      const code = townAlphaCode(low);
      // One guarded block, after the ribbon's cover is made and before it becomes the alpha.
      expect(code.split("if(material.townKnocked>0.5){var tsFf=0.0;").length).toBe(2);
      const at = code.indexOf("if(material.townKnocked>0.5){var tsFf=0.0;");
      expect(code.lastIndexOf("tsCov=max(", at)).toBeGreaterThan(code.indexOf("}else{", code.indexOf("if(tsSeed<3.4){")));
      expect(code.indexOf("tsCov=tsCov*(1.0-tsFf);}", at)).toBeGreaterThan(at);
      // Every slot the vertex stage has, and no more; each read only if it is in use and is a fence's.
      for (let i = 0; i < MAX_KNOCKED; i++) expect(code).toContain(`if(material.townKnocked>${i}.5&&material.knockD${i}.z>0.5){`);
      expect(code).not.toContain(`knockD${MAX_KNOCKED}`);
      // A box's sheet, before the ribbon's arm, reads none of it.
      expect(code.slice(code.indexOf("if(tsSeed<3.4){"), code.indexOf("}else{", code.indexOf("if(tsSeed<3.4){")))).not.toContain("townKnocked");
    }
  }, timeLimit(30_000));

  it("has the moved things' fields in both stages, and the doors' in the vertex stage alone", () => {
    const plugin = townSurfacePlugin({ color: {} as never, data: {} as never }, emptyTownReady(), false);
    const fields = (plugin.getUniforms?.() as { ubo: { name: string; visibility?: string }[] }).ubo;
    for (const field of fields) {
      if (field.name.startsWith("knock") || field.name === "townKnocked") expect(field.visibility, field.name).toBe("vertex-fragment");
      if (field.name.startsWith("door") || field.name === "townDoors") expect(field.visibility, field.name).toBe("vertex");
    }
  }, timeLimit(30_000));
});
