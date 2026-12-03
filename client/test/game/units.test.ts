import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { KMH, MILE_REGIONS, MPH, regionOf, speedUnit } from "../../src/game/units.js";

describe("the units a player reads", () => {
  it("reads miles where the roads are posted in miles", () => {
    for (const language of ["en-US", "en-GB", "es-US", "es-PR", "en-LR", "my-MM", "cy-GB"]) expect(speedUnit([language])).toBe("mph");
  }, timeLimit(30_000));

  it("reads kilometres everywhere else", () => {
    for (const language of ["en-CA", "en-AU", "en-IE", "fr-FR", "fr-CA", "es-MX", "de-DE", "ja-JP", "pt-BR", "en-IN"]) expect(speedUnit([language])).toBe("kmh");
  }, timeLimit(30_000));

  it("takes a language with no region as its likeliest one", () => {
    expect(regionOf("en")).toBe("US");
    expect(speedUnit(["en"])).toBe("mph");
    for (const language of ["es", "de", "fr", "ja", "pt"]) expect(speedUnit([language])).toBe("kmh");
  }, timeLimit(30_000));

  it("lets the first language that names a region decide", () => {
    expect(speedUnit(["fr-CA", "en-US"])).toBe("kmh");
    expect(speedUnit(["en-GB", "fr-FR"])).toBe("mph");
    expect(speedUnit(["not a language", "en-US"])).toBe("mph");
  }, timeLimit(30_000));

  it("reads kilometres for a browser that names no language, and does not throw at a malformed one", () => {
    expect(speedUnit([])).toBe("kmh");
    expect(regionOf("")).toBeNull();
    expect(regionOf("x")).toBeNull();
    expect(speedUnit(["", "!!"])).toBe("kmh");
  }, timeLimit(30_000));

  it("lists each region once, and converts 30 m/s to 67 mph and 108 km/h", () => {
    expect(new Set(MILE_REGIONS).size).toBe(MILE_REGIONS.length);
    expect(Math.round(30 * MPH)).toBe(67);
    expect(30 * KMH).toBe(108);
  }, timeLimit(30_000));
});
