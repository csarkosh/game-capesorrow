import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isRainCover } from "../../src/game/town/townParts.js";

describe("the town's cover for the rain", () => {
  it("is what stands and the ground the town lays, so the rain lands and splashes on the streets, not under them", () => {
    expect(isRainCover("solid")).toBe(true);
    expect(isRainCover("flat")).toBe(true);
    for (const layer of ["glass", "sign", "haze", "through", "shade"]) expect(isRainCover(layer)).toBe(false);
  });
});

describe("the parked vehicles' models as cover for the rain", () => {
  const read = (path: string): string => readFileSync(new URL(`../../src/game/town/${path}`, import.meta.url), "utf8");

  it("stand in the cover map, so the rain lands on a car and not on the street under it", () => {
    const parts = read("props/vehicleParts.ts");
    expect(parts).toContain("host.cover?.add(mesh);");
    expect(parts).toContain("host.cover?.remove(mesh);");
    expect(read("townParts.ts")).toContain("...(hardCover === undefined ? {} : { cover: hardCover, redrawCover: () => host.redrawCover() }),");
  });

  it("have the map drawn again when the vehicles shown change, as the map draws the instances shown", () => {
    const parts = read("props/vehicleParts.ts");
    const seen = parts.slice(parts.indexOf("function seen("), parts.indexOf("return {", parts.indexOf("function seen(")));
    expect(seen).toContain("if (gained) host.redrawCover?.();");
    expect(seen.indexOf("if (same) continue;")).toBeLessThan(seen.indexOf("if (gained) host.redrawCover?.();"));
  });
});
