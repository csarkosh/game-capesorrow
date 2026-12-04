/**
 * The stops' strip sheet (`townMap/stopsSvg.ts`): well formed, with a rectangle for every stop, and the cut and the sides that were asked for. With `ROADSIDE_SHEET_DIR=<dir>` it also writes
 * `<dir>/paced3-stops-<cut>.svg` for the 41 worlds at each cut limit (land side) and `<dir>/paced3-stops-<cut>-both.svg` (both sides), to be looked at beside the survey's.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stripInput } from "../../src/townMap/stopsMake.js";
import { stopsSheetSvg } from "../../src/townMap/stopsSvg.js";
import { WORLDS } from "./worlds.js";

describe("the strip sheet", () => {
  it("draws the worlds it is given, with one rectangle with a title for each candidate and each stop", () => {
    const inputs = [stripInput(20261121, 10, 1), stripInput(1, 10, 1)];
    const svg = stopsSheetSvg(inputs, 10, 1);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect((svg.match(/<title>stop /g) ?? []).length).toBe(inputs[0]!.table.n + inputs[1]!.table.n);
    expect((svg.match(/<title>candidate: /g) ?? []).length).toBe(inputs[0]!.candidates.n + inputs[1]!.candidates.n);
    expect(svg).toContain("20261121");
    expect(svg).toContain("Cut allowed: 10 m, land side.");
    // Another cut is a filter of the same walk: more candidates for a deeper cut.
    expect(stripInput(20261121, 20, 1).candidates.n).toBeGreaterThan(inputs[0]!.candidates.n);
    expect(stopsSheetSvg(inputs, 20, 2)).toContain("both sides");
  });

  it("writes the sheet of the 41 worlds at each cut when asked", () => {
    const dir = process.env.ROADSIDE_SHEET_DIR;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    for (const cut of [6, 10, 20]) {
      for (const [name, sides] of [["", 1], ["-both", 2]] as const) writeFileSync(`${dir}/paced3-stops-${cut}${name}.svg`, stopsSheetSvg(WORLDS.map((s) => stripInput(s, cut, sides)), cut, sides));
    }
  }, 300_000);
});
