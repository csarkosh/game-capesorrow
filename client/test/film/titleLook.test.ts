import { describe, expect, it } from "vitest";
import { sunPositionAt } from "@csarkosh/engine/game/sky";
import { PORTASHTON_LOOK, litGainAt } from "../../src/look.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/film/titleLook.js";

describe("the title look", () => {
  it("has a glow, one palette and no warm highlight", () => {
    expect(TITLE_LOOK.glow).toBeDefined();
    expect(TITLE_LOOK.grades.length).toBe(0);
    expect(TITLE_LOOK.palette.highlights.r).toBeLessThanOrEqual(TITLE_LOOK.palette.highlights.g);
  });
  it("wears its palette on the low tier too, where no post chain would lay it on", () => {
    expect(TITLE_LOOK.paletteOnLow).toBe(true);
  });
  it("leaves the game's look alone", () => {
    expect(PORTASHTON_LOOK.paletteOnLow).toBeUndefined();
    expect(PORTASHTON_LOOK.glow).toBeUndefined();
    expect(PORTASHTON_LOOK.grades!.length).toBeGreaterThan(0);
    expect(PORTASHTON_LOOK.palette?.keepWarm).toBeUndefined();
    expect(litGainAt(23)).toBeGreaterThan(2);
  });
  it("holds the sky at 18:00, the sun on the horizon, where the sky goes teal under its palette", () => {
    expect(TITLE_LOOK.hour).toBe(18);
    expect(Math.abs(sunPositionAt(TITLE_LOOK.hour).y)).toBeLessThan(0.01);
  });
  it("pins its weather: no mist of its own, and a steady rain", () => {
    expect(TITLE_LOOK.weather).toMatchObject({ cloudCover: 0.85, mist: 0, rain: 0.45, wetness: 0.8, dread: 0 });
    expect(TITLE_LOOK.exposure).toBe(1);
    expect(TITLE_LOOK.finish.line).toBe(0);
  });
  it("pins its rain: faint streaks, far rings and splashes of their own light, drops on the lens", () => {
    expect(TITLE_LOOK.rain).toEqual({ speed: 1, light: 0.25, near: 3, lens: 1.5, length: 3, width: 0.4, alpha: 0.42, ripples: 2, splashes: 150, lensFloor: 0.7, splashLight: 0.3, splashFar: 0.1 });
  });
  it("pulls the frame hard to teal and keeps a saturated red out of it, taken back to its hue", () => {
    const p = TITLE_LOOK.palette;
    expect(p.shadows).toMatchObject({ r: 0.01, g: 0.04, b: 0.05, density: 2.6 });
    expect(p.midtones).toMatchObject({ r: 0.12, g: 0.4, b: 0.42, density: 2.6 });
    expect(p.highlights.density).toBe(0.1);
    expect(p.contrast).toBe(1.6);
    expect([p.keepWarm, p.warmSaturation]).toEqual([1, 3]);
  });
  it("has no grade, so its glow gain is 1 at its hour (the film's own, not play's dusk grade)", () => {
    expect(litGainAt(TITLE_LOOK.hour, TITLE_LOOK)).toBe(1);
  });
  it("throws a halo round the red windows and dims the other night lights", () => {
    expect(TITLE_LOOK.glow).toEqual({ threshold: 0.5, strength: 3, radius: 3, mist: 1, warm: 1 });
    expect(TITLE_LOOK.water).toEqual({ bed: true, gloss: 0.6, ripple: 2, reflect: 3.5, chop: 1, skyline: 0.45, deep: 0.75, haze: 0.5 });
    expect(TITLE_WINDOWS.others).toBe(0.25);
  });
  it("lights the windows a pure red, as at 21:00, the rooms' and a scatter of a fifth of the never-lit ones too", () => {
    expect(TITLE_WINDOWS.colour[0]).toBeGreaterThan(TITLE_WINDOWS.colour[1] * 50);
    expect(TITLE_WINDOWS).toMatchObject({ gain: 5, lightsHour: 21, rooms: 1, darkWindows: 0.2 });
  });
});
