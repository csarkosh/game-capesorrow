import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The client's root, which the load set's names are relative to (as Vite names a source file). */
const ROOT = new URL("../../", import.meta.url);
const SET = JSON.parse(readFileSync(fileURLToPath(new URL("src/load/loadSet.json", ROOT)), "utf8")) as Record<string, string[]>;

describe("the load set", () => {
  it("names each tier's models, textures and sounds, and nothing else", () => {
    expect(Object.keys(SET)).toEqual(["low", "medium", "high"]);
    for (const [tier, names] of Object.entries(SET)) {
      expect(names.length, tier).toBeGreaterThan(0);
      expect([...names].sort(), tier).toEqual(names);
      expect(new Set(names).size, tier).toBe(names.length);
      for (const name of names) expect(name, `${tier}: ${name}`).toMatch(/\.(glb|ktx2|webp|png|jpg|mp3|ogg)$/);
    }
  });

  it("names only files that exist, so the build finds each one", () => {
    for (const [tier, names] of Object.entries(SET)) {
      for (const name of names) expect(existsSync(fileURLToPath(new URL(name, ROOT))), `${tier}: ${name}`).toBe(true);
    }
  });

  it("loads the larger textures only at the high tier", () => {
    expect(SET.low?.some((n) => /\.2k[.]/.test(n))).toBe(false);
    expect(SET.medium?.some((n) => /\.2k[.]/.test(n))).toBe(false);
    expect(SET.high?.some((n) => /\.2k[.]/.test(n))).toBe(true);
  });
});
