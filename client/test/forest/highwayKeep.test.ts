/** The forest's least x is 250 m or more inland of the coast highway's centre in every world: `roadCenterX` is at most -21 for z from -60,000 to 60,000 (every 50 m), and the forest starts at x = 229. */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { describe, expect, it } from "vitest";
import { WORLDS } from "../roadside/worlds.js";

const LIMIT = -21;

describe("the highway's centre against the forest's least x", () => {
  it("is at most -21 in all 41 worlds over z -60,000 to 60,000", () => {
    expect(WORLDS.length).toBe(41);
    let overall = -Infinity;
    const over: string[] = [];
    for (const seed of WORLDS) {
      let worst = -Infinity;
      let at = 0;
      for (let z = -60000; z <= 60000; z += 50) {
        const x = roadCenterX(seed, z);
        if (x > worst) {
          worst = x;
          at = z;
        }
      }
      if (worst > overall) overall = worst;
      if (worst > LIMIT) over.push(`seed ${seed}: ${worst} at z ${at}`);
    }
    process.stderr.write(`highway centre: the largest x over 41 worlds is ${overall}\n`);
    expect(over, over.join("; ")).toEqual([]);
    expect(229 - overall).toBeGreaterThanOrEqual(250);
  });
});
