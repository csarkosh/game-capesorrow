import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NIGHT_BASE, OFF_STEPS, nightCode } from "../../src/game/town/hours.js";
import type { Lamp } from "../../src/game/town/lampLight.js";
import {
  DARK_WINDOWS_CODE, HOME_WASH_CODE, SHUT_LIGHT, WASH_FADE, WASH_FLOOR, WASH_TOP, WINDOW_LIGHT_CODE, emptyTownReady, hoursCodeFor, keepLightUniform, lampsLitBy, townSurfaceCode, writeWash, type HomeWash,
} from "../../src/game/town/townMaterial.js";
import { NEVER_CODE, WINDOW_GLOW_MAX, litEveryKeeps, onStepOf, redInScene } from "../../src/game/town/windowNight.js";
import { TITLE_WINDOWS } from "../../src/titleLook.js";

/**
 * What a scene may ask of the town's light beyond the film's red (the cold open asks all of it; play and the title film ask none): the
 * storefronts dark (their rooms, signs and the light their windows throw), one in so many of the windows lit in play kept lit, and one house
 * washed whole in a light of its own.
 */

const src = (path: string): string => readFileSync(new URL(`../../src/game/town/${path}`, import.meta.url), "utf8");
const stripped = (path: string): string => src(path).replace(/\/\*[\s\S]*?\*\//g, "");

describe("the scene's keep of the town's light", () => {
  it("is everything kept by default, and carries the scene's shops and its one-in-so-many to the uniform", () => {
    expect(keepLightUniform(undefined)).toEqual([1, 1, 0, 0]);
    expect(keepLightUniform(TITLE_WINDOWS)).toEqual([1, 1, 0, 0]);
    expect(keepLightUniform({ colour: [1, 0, 0], gain: 3, shops: 0, litEvery: 3 })).toEqual([0, 3, 0, 0]);
    expect(emptyTownReady().townKeep).toEqual([1, 1, 0, 0]);
    // The title film asks none of it.
    expect("shops" in TITLE_WINDOWS || "litEvery" in TITLE_WINDOWS).toBe(false);
    expect(src("townParts.ts")).toContain("ready.townKeep = keepLightUniform(opts.windowLight);");
  });

  it("darkens every glow with a unit's hours by the shops' share: its room and its lit sign, as a shut unit is, by day as by night", () => {
    for (const sign of [false, true]) {
      const code = hoursCodeFor(sign);
      // After the hours' own share, before the glow is kept by it: a dark storefront is lit by the scene as a shut one is.
      const at = code.indexOf("hsh=hsh*material.townKeep.x;");
      expect(at, `sign ${sign}`).toBeGreaterThan(code.indexOf("hsh=clamp("));
      expect(at, `sign ${sign}`).toBeLessThan(code.indexOf("let hown=townGlowC;townGlowC=hown*hsh;"));
    }
    // A lit sign with no unit's hours (glowing at every hour) is darkened by the same share, its face then lit by the scene.
    const sign = hoursCodeFor(true);
    const shut = SHUT_LIGHT.map((v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))).join(",");
    expect(sign).toContain(`else{let kown=townGlowC;townGlowC=kown*material.townKeep.x;baseColor=baseColor+kown*vec3<f32>(${shut})*(1.0-material.townKeep.x);}`);
    // A room's or a layered surface's glow with no hours is the day's (`DAY_GLOW_CODE`) and is not a storefront's light.
    expect(hoursCodeFor(false)).not.toContain("kown");
  });

  it("keeps one in `litEvery` of the windows lit in play, by its own on-step, in the same branch as the film's red", () => {
    const file = stripped("shaders/townWindowLight.wgsl");
    expect(file).toContain("material.townKeep.y");
    expect(WINDOW_LIGHT_CODE).toContain("non-material.townKeep.y*floor(non/material.townKeep.y)<0.5");
    // Only on the branch gated on the film's gain: play's windows are never cut.
    expect(file.indexOf("material.townKeep.y")).toBeGreaterThan(file.indexOf("material.townWindowLight.w>0.0"));
    // The glass of a window cut shows its dull unlit pane, as a window off at the hour does.
    const night = hoursCodeFor(false);
    expect(night).toContain("baseColor=baseColor+ndull*(1.0-nlit);");
    expect(night.indexOf("var nlit=nsh;")).toBeLessThan(night.indexOf(WINDOW_LIGHT_CODE));
  });

  it("chooses the windows kept by their on-step, the same as the shader's, from the windows lit in play", () => {
    expect(onStepOf(nightCode(7, 12))).toBe(7);
    expect(onStepOf(NIGHT_BASE + 29 * OFF_STEPS + 27)).toBe(29);
    expect(litEveryKeeps(nightCode(0, 12), 3)).toBe(true);
    expect(litEveryKeeps(nightCode(1, 12), 3)).toBe(false);
    expect(litEveryKeeps(nightCode(2, 12), 3)).toBe(false);
    expect(litEveryKeeps(nightCode(3, 12), 3)).toBe(true);
    for (let on = 0; on < 30; on++) expect(litEveryKeeps(nightCode(on, 12), 1)).toBe(true);
    // A third of the on-steps a home's window is lit at (0 to 29).
    expect(Array.from({ length: 30 }, (_, on) => litEveryKeeps(nightCode(on, 12), 3)).filter(Boolean)).toHaveLength(10);
    // Red in the scene: lit at the hour the film lights by, and kept; a never-lit window never is.
    const w = { colour: [1, 0, 0] as const, gain: 5, lightsHour: 21, litEvery: 3 };
    expect(redInScene(nightCode(3, 12), w)).toBe(true);
    expect(redInScene(nightCode(4, 12), w)).toBe(false);
    expect(redInScene(NEVER_CODE, w)).toBe(false);
    // Off before the hour (an off-step at 20:00): dark.
    expect(redInScene(nightCode(3, 0), w)).toBe(false);
    expect(redInScene(nightCode(4, 12), { ...w, litEvery: 1 })).toBe(true);
  });

  it("drops the lamps' thrown light when the scene's other lights are out, and a shop's window light with the shops", () => {
    const lamp = (hours?: { open: number; close: number }): Lamp => ({ x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, range: 8, strength: 1, code: nightCode(6, 27), ...(hours === undefined ? {} : { hours }) });
    const street = lamp();
    const shop = lamp({ open: 9, close: 22 });
    const all = [street, shop];
    expect(lampsLitBy(all, undefined)).toBe(all);
    expect(lampsLitBy(all, TITLE_WINDOWS)).toBe(all);
    expect(lampsLitBy(all, { colour: [1, 0, 0], gain: 5, shops: 0 })).toEqual([street]);
    expect(lampsLitBy(all, { colour: [1, 0, 0], gain: 5, others: 0 })).toEqual([]);
    expect(src("townParts.ts")).toContain("lamps = lampsLitBy(lampSites(ground), opts.windowLight);");
  });
});

describe("a house washed in light", () => {
  const wash: HomeWash = { cx: 10, cz: -4, tx: 0.6, tz: 0.8, halfT: 6, halfN: 5, y0: 1, y1: 12, r: 0.9, g: 0.95, b: 1, walls: 3, windows: 2 };

  it("is off by default and written whole when asked; off again with none", () => {
    const ready = emptyTownReady();
    for (const k of ["townWashA", "townWashB", "townWashC", "townWashD"]) expect(ready[k], k).toEqual([0, 0, 0, 0]);
    expect(writeWash(ready, wash)).toBe(true);
    expect(ready.townWashA).toEqual([10, -4, 0.6, 0.8]);
    expect(ready.townWashB).toEqual([6, 5, 1, 12]);
    expect(ready.townWashC).toEqual([0.9, 0.95, 1, 3]);
    expect(ready.townWashD).toEqual([2, 0, 0, 0]);
    // The same again: nothing to write. A gain that moves by under a five-hundredth: nothing.
    expect(writeWash(ready, { ...wash })).toBe(false);
    expect(writeWash(ready, { ...wash, walls: 3.001 })).toBe(false);
    expect(writeWash(ready, { ...wash, walls: 3.1 })).toBe(true);
    expect(ready.townWashC[3]).toBe(3.1);
    expect(writeWash(ready, null)).toBe(true);
    expect(ready.townWashC[3]).toBe(0);
    expect(ready.townWashD[0]).toBe(0);
    expect(writeWash(ready, null)).toBe(false);
  });

  it("is its own .wgsl file, gated on its gain, spliced after the window decodes into every surface but a sign's", () => {
    const file = stripped("shaders/townHomeWash.wgsl");
    expect(file.trim().startsWith("if(material.townWashC.w>0.0&&tsLayer>=0){")).toBe(true);
    expect(HOME_WASH_CODE).not.toContain("__");
    // Inside the box (its axes along the plan's), and softly out to `WASH_FADE` past it.
    expect(HOME_WASH_CODE).toContain(`smoothstep(0.0,${WASH_FADE.toFixed(1)},hwo)`);
    // A window (never lit, or lit at night under a lamp's glow) glows the wash's colour whole; anything else is lit by it, its own colour
    // raised to a floor, less toward the top.
    expect(HOME_WASH_CODE).toContain(`abs(tsWearV.z-${NEVER_CODE.toFixed(1)})<0.5`);
    expect(HOME_WASH_CODE).toContain(`tsSurf.w<=${WINDOW_GLOW_MAX}`);
    expect(HOME_WASH_CODE).toContain("townGlowC=material.townWashC.xyz*material.townWashD.x*hww;");
    expect(HOME_WASH_CODE).toContain(`(${WASH_FLOOR}+${1 - WASH_FLOOR}*tsBase0)*material.townWashC.xyz*material.townWashC.w*hww*mix(1.0,${WASH_TOP},hwy)`);
    const surface = townSurfaceCode(false);
    expect(surface).toContain(HOME_WASH_CODE);
    expect(townSurfaceCode(false, true)).not.toContain(HOME_WASH_CODE);
    // After the film's red and the dark windows (a window of the house is the wash's, not the film's), before the lamps.
    expect(surface.indexOf(HOME_WASH_CODE)).toBeGreaterThan(surface.indexOf(DARK_WINDOWS_CODE));
    expect(surface.indexOf(HOME_WASH_CODE)).toBeLessThan(surface.indexOf("if(material.townLamps>0.5"));
  });

  it("is written by the town's part each frame from the scene's own wash, read at the eye, and the materials told only when it moves", () => {
    const parts = src("townParts.ts");
    expect(parts).toContain("wash?: (seed: number, x: number, y: number, z: number) => HomeWash | null");
    expect(parts).toContain("if (ready !== null && opts.wash !== undefined && host.forest !== null && writeWash(ready, opts.wash(host.forest.seed, x, y, z))) for (const m of textured) markMaterialUboDirty(m);");
  });
});
