import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NIGHT_BASE, OFF_STEPS, ON_STEPS, nightCode } from "../../src/game/town/hours.js";
import type { Lamp } from "../../src/game/town/lampLight.js";
import {
  DAY_GLOW_CODE, DARK_WINDOWS_CODE, FORCED_GLOW, FORCED_OUT, FORCED_RED_CODE, HOME_WASH_CODE, KEEP_TAPER, LIT_SPREAD, MAX_FORCED, inForced, keptSteps, SHUT_LIGHT, WASH_FADE, WASH_FLOOR, WASH_GROUND, WASH_TOP, WINDOW_LIGHT_CODE, emptyTownReady, hoursCodeFor, townAlphaCode, keepLightUniform, lampsLitBy, townSurfaceCode, writeSceneKeep, writeWash, type HomeWash,
} from "../../src/game/town/townMaterial.js";
import { NEVER_CODE, WINDOW_GLOW_MAX, litKept, onStepOf, redInScene } from "../../src/game/town/windowNight.js";
import { TITLE_WINDOWS } from "../../src/titleLook.js";

/**
 * What a scene may ask of the town's light beyond the film's red (the cold open asks all of it; play and the title film ask none): the
 * storefronts dark (their rooms, signs and the light their windows throw), one in so many of the windows lit in play kept lit, and one house
 * washed whole in a light of its own.
 */

const src = (path: string): string => readFileSync(new URL(`../../src/game/town/${path}`, import.meta.url), "utf8");
const stripped = (path: string): string => src(path).replace(/\/\*[\s\S]*?\*\//g, "");

describe("the scene's keep of the town's light", () => {
  it("is everything kept by default, and carries the scene's shops and its on-steps kept to the uniform", () => {
    expect(ON_STEPS).toBe(50);
    expect(keepLightUniform(undefined)).toEqual([1, 50, 0, 0]);
    expect(keepLightUniform(TITLE_WINDOWS)).toEqual([1, 50, 0, 0]);
    expect(keepLightUniform({ colour: [1, 0, 0], gain: 3, shops: 0, litSteps: 10 })).toEqual([0, 10, 0, 0]);
    expect(emptyTownReady().townKeep).toEqual([1, 50, 0, 0]);
    expect(emptyTownReady().townKeepAt).toEqual([0, 0, 0, 0]);
    for (let i = 0; i < MAX_FORCED; i++) for (const k of "ABC") expect(emptyTownReady()[`townForce${k}${i}`]).toEqual([0, 0, 0, 0]);
    expect(MAX_FORCED).toBe(4);
    // The title film asks none of it.
    expect("shops" in TITLE_WINDOWS || "litSteps" in TITLE_WINDOWS).toBe(false);
    expect(src("townParts.ts")).toContain("ready.townKeep = keepLightUniform(opts.windowLight);");
  });

  it("writes a scene's own keep in place: the circle kept whole, the on-steps kept past it, the dark windows' shares, the windows lit red", () => {
    const ready = emptyTownReady();
    const arrays = [ready.townKeep, ready.townKeepAt, ready.townOtherLight, ready.townForceA0, ready.townForceC3];
    const box = (k: number, room: boolean) => ({ ox: k, oz: -k, tx: 0.6, tz: 0.8, nx: 0.8, nz: -0.6, s0: 1, s1: 2.2, y0: 3, y1: 4.4, depth: room ? 6 : 0.5, room });
    writeSceneKeep(ready, { x: 5, z: -7, radius: 60, litSteps: 8, darkInside: 0.2, darkOutside: 0.05, forced: [box(1, false), box(2, true)] });
    expect(ready.townKeep[1]).toBe(8);
    expect(ready.townKeepAt).toEqual([5, -7, 60, 0.2]);
    expect(ready.townOtherLight[3]).toBe(0.05);
    // Each place a box in its front's own frame: its origin and along axis, its stations and heights, its way out, its depth and kind.
    expect([ready.townForceA0, ready.townForceB0, ready.townForceC0]).toEqual([[1, -1, 0.6, 0.8], [1, 2.2, 3, 4.4], [0.8, -0.6, 0.5, 1]]);
    expect([ready.townForceA1, ready.townForceB1, ready.townForceC1]).toEqual([[2, -2, 0.6, 0.8], [1, 2.2, 3, 4.4], [0.8, -0.6, 6, 2]]);
    expect(ready.townForceC2).toEqual([0, 0, 0, 0]);
    for (const [i, a] of [ready.townKeep, ready.townKeepAt, ready.townOtherLight, ready.townForceA0, ready.townForceC3].entries()) expect(a).toBe(arrays[i]);
    // More than it holds: the first `MAX_FORCED`.
    writeSceneKeep(ready, { x: 0, z: 0, radius: 0, litSteps: 50, darkInside: 0, darkOutside: 0, forced: [0, 1, 2, 3, 4, 5].map((k) => box(k, false)) });
    expect(ready.townForceA3).toEqual([3, -3, 0.6, 0.8]);
    const parts = src("townParts.ts");
    expect(parts).toContain("sceneKeep?: (seed: number) => SceneKeep | null");
    expect(parts).toContain("const keep = opts.sceneKeep?.(forest.seed) ?? null;");
    expect(parts).toContain("if (keep !== null) writeSceneKeep(ready, keep);");
  });

  it("darkens every glow with a unit's hours by the shops' share: its room and its lit sign, as a shut unit is, by day as by night", () => {
    for (const sign of [false, true]) {
      const code = hoursCodeFor(sign);
      // After the hours' own share, before the glow is kept by it: a dark storefront is lit by the scene as a shut one is.
      const at = code.indexOf("hsh=hsh*material.townKeep.x;");
      expect(at, `sign ${sign}`).toBeGreaterThan(code.indexOf("hsh=clamp("));
      expect(at, `sign ${sign}`).toBeLessThan(code.indexOf("let hown=townGlowC;"));
    }
    // A lit sign with no unit's hours (glowing at every hour) is darkened by the same share, its face then lit by the scene.
    const sign = hoursCodeFor(true);
    const shut = SHUT_LIGHT.map((v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))).join(",");
    expect(sign).toContain(`else{let kown=townGlowC;townGlowC=kown*material.townKeep.x;baseColor=baseColor+kown*vec3<f32>(${shut})*(1.0-material.townKeep.x);}`);
    // A room's or a layered surface's glow with no hours is the day's (`DAY_GLOW_CODE`), darkened below.
    expect(hoursCodeFor(false)).not.toContain("kown");
  });

  it("darkens a storefront's pool of light on the sidewalk and its wash on the wall by the shops' share, and puts the bulbs out with the other night lights", () => {
    for (const low of [false, true]) {
      const alpha = townAlphaCode(low);
      // The pool's and the wash's strength is their unit's hours times the scene's share of the storefronts' light (1 in play and the title film).
      expect(alpha).toContain("*hsh*material.townKeep.x*(1.0-material.townDay)*(0.93");
      expect(alpha).toContain("smoothstep(0.0,0.12,wq.y)*hsh*material.townKeep.x*(1.0-material.townDay);");
      // A festoon's or a wall lamp's bulb goes out only where a film puts the other night lights out altogether (the cold open), never in play or at the title's share.
      expect(alpha).toContain("let bk=nsh*(1.0-material.townDay)*select(1.0,0.0,material.townWindowLight.w>0.0&&material.townOtherLight.x<=0.0);");
    }
  });

  it("darkens the day's glows by the same share (a vacant shop's paper, an office's blinds, a motel's windows, a pump), the surface lit by the scene", () => {
    expect(DAY_GLOW_CODE).toBe(
      "if(tsSurf.w>0.001&&tsLayer>=0&&tsWearV.z<=0.5){baseColor=baseColor+tsBase0*clamp(tsSurf.w,0.0,1.0)*(1.0-material.townDay*material.townKeep.x);townGlowC=townGlowC*material.townDay*material.townKeep.x;}",
    );
    expect(townSurfaceCode(false)).toContain(DAY_GLOW_CODE);
  });

  it("shows a night light the scene puts out (a lens, a porch light's globe, a cabin) as unlit glass, not black; the title's dimmed ones as they were", () => {
    const file = stripped("shaders/townWindowLight.wgsl");
    expect(WINDOW_LIGHT_CODE).toContain("else{let ko=material.townOtherLight.x;townGlowC=townGlowC*ko;nlit=select(nsh,0.0,ko<=0.0);}");
    expect(file.match(/material\.townOtherLight/g)).toHaveLength(1);
  });

  it("keeps a window lit in play where its on-step is under the scene's or it stands in the circle kept whole, in the same branch as the film's red", () => {
    const file = stripped("shaders/townWindowLight.wgsl");
    expect(WINDOW_LIGHT_CODE).toContain("if(non<kt){");
    // Only on the branch gated on the film's gain: play's windows are never cut.
    expect(file.indexOf("material.townKeep.y")).toBeGreaterThan(file.indexOf("material.townWindowLight.w>0.0"));
    // The glass of a window cut shows its dull unlit pane, as a window off at the hour does.
    const night = hoursCodeFor(false);
    expect(night).toContain("baseColor=baseColor+ndull*(1.0-nlit);");
    expect(night.indexOf("var nlit=nsh;")).toBeLessThan(night.indexOf(WINDOW_LIGHT_CODE));
    // The never-lit windows the film lights: the full share in the circle, the scene's own past it.
    expect(DARK_WINDOWS_CODE).toContain("let dsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,");
    expect(DARK_WINDOWS_CODE).toContain("if(dwh<dsh){");
  });

  it("chooses the windows kept by their on-step, the same as the shader's, from the windows lit in play", () => {
    expect(onStepOf(nightCode(7, 12))).toBe(7);
    expect(onStepOf(NIGHT_BASE + 29 * OFF_STEPS + 27)).toBe(29);
    expect(litKept(nightCode(9, 12), 10)).toBe(true);
    expect(litKept(nightCode(10, 12), 10)).toBe(false);
    for (let on = 0; on < 30; on++) expect(litKept(nightCode(on, 12), ON_STEPS)).toBe(true);
    // A third of the on-steps a home's window is lit at (0 to 29) at 10.
    expect(Array.from({ length: 30 }, (_, on) => litKept(nightCode(on, 12), 10)).filter(Boolean)).toHaveLength(10);
    // Red in the scene: lit at the hour the film lights by, and kept; a never-lit window never is.
    const w = { colour: [1, 0, 0] as const, gain: 5, lightsHour: 21, litSteps: 10 };
    expect(redInScene(nightCode(3, 12), w)).toBe(true);
    expect(redInScene(nightCode(14, 12), w)).toBe(false);
    expect(redInScene(NEVER_CODE, w)).toBe(false);
    // Off before the hour (an off-step at 20:00): dark.
    expect(redInScene(nightCode(3, 0), w)).toBe(false);
    expect(redInScene(nightCode(14, 12), { ...w, litSteps: undefined })).toBe(true);
  });

  it("lights red the windows and the shop rooms a scene names, each a box in its front's frame, in their own .wgsl file", () => {
    const file = stripped("shaders/townForcedRed.wgsl");
    expect(file.trim().startsWith("if(material.townWindowLight.w>0.0&&tsLayer>=0){")).toBe(true);
    expect(FORCED_RED_CODE).not.toContain("__");
    for (let i = 0; i < MAX_FORCED; i++) {
      expect(FORCED_RED_CODE).toContain(`let fd${i}=input.worldPos.xz-material.townForceA${i}.xy;let fs${i}=dot(fd${i},material.townForceA${i}.zw);let fi${i}=-dot(fd${i},material.townForceC${i}.xy);`);
      expect(FORCED_RED_CODE).toContain(`fs${i}>=material.townForceB${i}.x&&fs${i}<=material.townForceB${i}.y&&input.worldPos.y>=material.townForceB${i}.z&&input.worldPos.y<=material.townForceB${i}.w&&fi${i}>=${(-FORCED_OUT).toFixed(1)}&&fi${i}<=material.townForceC${i}.z`);
    }
    // A window's surfaces (never lit, or lit with a window's glow) in a window's box; a room's (with a unit's hours) in a room's.
    expect(FORCED_RED_CODE).toContain(`abs(tsWearV.z-${NEVER_CODE.toFixed(1)})<0.5`);
    expect(FORCED_RED_CODE).toContain(`let frRoom=tsWearV.z>0.5&&tsWearV.z<${(NIGHT_BASE - 0.5).toFixed(1)};`);
    // A window at a lit window's middling glow; a room by its own light, as the film's rooms are (`ROOM_LIGHT_CODE`).
    expect(FORCED_RED_CODE).toContain(`if(frOn==1){townGlowC=material.townWindowLight.xyz*${FORCED_GLOW}*material.townWindowLight.w;}`);
    expect(FORCED_RED_CODE).toContain("if(frOn==2){let frl=dot(tsBase0*tsSurf.w,vec3<f32>(0.2126,0.7152,0.0722));townGlowC=material.townWindowLight.xyz*frl*material.townWindowLight.w;}");
    const surface = townSurfaceCode(false);
    expect(surface.indexOf(FORCED_RED_CODE)).toBeGreaterThan(surface.indexOf(DARK_WINDOWS_CODE));
    expect(townSurfaceCode(false, true)).not.toContain(FORCED_RED_CODE);
  });

  it("tells a place's box on the CPU as the shader does", () => {
    // A front facing +x (out), running along +z.
    const box = { ox: 10, oz: 0, tx: 0, tz: 1, nx: 1, nz: 0, s0: 2, s1: 3, y0: 4, y1: 5.5, depth: 0.5, room: false };
    expect(inForced(box, 10, 4.5, 2.5)).toBe(true);
    // Its backing a little inside the wall, and its glass a little out: within `FORCED_OUT` out, its depth in.
    expect(inForced(box, 9.6, 4.5, 2.5)).toBe(true);
    expect(inForced(box, 10 + FORCED_OUT - 0.01, 4.5, 2.5)).toBe(true);
    expect(inForced(box, 10 + FORCED_OUT + 0.01, 4.5, 2.5)).toBe(false);
    expect(inForced(box, 9.4, 4.5, 2.5)).toBe(false);
    // Past its stations or its heights.
    expect(inForced(box, 10, 4.5, 3.1)).toBe(false);
    expect(inForced(box, 10, 5.6, 2.5)).toBe(false);
    expect(inForced(box, 10, 3.9, 2.5)).toBe(false);
  });

  it("thins past the circle softly: over its last 10 m the on-steps kept fall from all a home's to the scene's", () => {
    expect(KEEP_TAPER).toBe(10);
    expect(WINDOW_LIGHT_CODE).toContain(
      `let kd=length(input.worldPos.xz-material.townKeepAt.xy);let kt=select(material.townKeep.y,mix(${LIT_SPREAD.toFixed(1)},material.townKeep.y,smoothstep(material.townKeepAt.z-${KEEP_TAPER.toFixed(1)},material.townKeepAt.z,kd)),material.townKeepAt.z>0.0);`,
    );
    expect(WINDOW_LIGHT_CODE).toContain("if(non<kt){");
    expect(DARK_WINDOWS_CODE).toContain(
      `let dsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,material.townOtherLight.w,smoothstep(material.townKeepAt.z-${KEEP_TAPER.toFixed(1)},material.townKeepAt.z,length(input.worldPos.xz-material.townKeepAt.xy))),material.townKeepAt.z>0.0);`,
    );
    // The same on the CPU, by a window's point.
    expect(keptSteps(0, 60, 9)).toBe(LIT_SPREAD);
    expect(keptSteps(49.9, 60, 9)).toBe(LIT_SPREAD);
    expect(keptSteps(55, 60, 9)).toBeCloseTo(30 + (9 - 30) * 0.5, 12);
    expect(keptSteps(60, 60, 9)).toBe(9);
    expect(keptSteps(80, 60, 9)).toBe(9);
    // No circle: the scene's.
    expect(keptSteps(0, 0, 12)).toBe(12);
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
    const arrays = [ready.townWashA, ready.townWashB, ready.townWashC, ready.townWashD];
    expect(writeWash(ready, wash)).toBe(true);
    // Written in place: the material's own arrays, never new ones.
    for (const [i, a] of [ready.townWashA, ready.townWashB, ready.townWashC, ready.townWashD].entries()) expect(a).toBe(arrays[i]);
    expect(ready.townWashA).toEqual([10, -4, 0.6, 0.8]);
    expect(ready.townWashB).toEqual([6, 5, 1, 12]);
    expect(ready.townWashC).toEqual([0.9, 0.95, 1, 3]);
    expect(ready.townWashD).toEqual([2, 0, 0, 0]);
    // The same again: nothing to write. A gain that moves by under a five-hundredth: nothing.
    expect(writeWash(ready, { ...wash })).toBe(false);
    expect(writeWash(ready, { ...wash, walls: 3.001 })).toBe(false);
    expect(writeWash(ready, { ...wash, walls: 3.1 })).toBe(true);
    expect(ready.townWashC[3]).toBe(3.1);
    expect(ready.townWashC).toBe(arrays[2]);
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
    expect(HOME_WASH_CODE).toContain("townGlowC=material.townWashC.xyz*material.townWashD.x;");
    // A window glows only inside the box; past it, only the ground before the house catches the spill (facing up, low), never a
    // neighbour's wall, window or roof.
    expect(HOME_WASH_CODE).toContain("let hwIn=hwo<=0.0;");
    expect(HOME_WASH_CODE).toContain("if(hwIn&&(abs(tsWearV.z-");
    expect(HOME_WASH_CODE).toContain(`else if(hwIn||(N.y>0.9&&input.worldPos.y<material.townWashB.z+${WASH_GROUND.toFixed(1)})){`);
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
    // With the lens the frame is drawn through, so the wash can follow the house's size on the screen.
    expect(parts).toContain("wash?: (seed: number, x: number, y: number, z: number, fov: number) => HomeWash | null");
    expect(parts).toContain("if (ready !== null && opts.wash !== undefined && host.forest !== null && writeWash(ready, opts.wash(host.forest.seed, x, y, z, fov))) for (const m of textured) markMaterialUboDirty(m);");
  });
});
