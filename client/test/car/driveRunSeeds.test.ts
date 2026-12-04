/** The run up the highway over many more worlds than `driveRun.test.ts` looks at closely: each has a run or none, and nothing throws. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { DRIVE_LEAST_SPEED, DRIVE_SPEED, driveRun } from "../../src/sim/car/driveRun.js";
import { ALL_SEEDS } from "../inside/seeds.js";

const SECONDS = 37;

describe("the run up the highway, over many worlds", () => {
  for (const seed of ALL_SEEDS) {
    it(`seed ${seed}: never throws, and a run's speed is between the least and the drive's`, () => {
      expect(() => driveRun(seed, SECONDS)).not.toThrow();
      const run = driveRun(seed, SECONDS);
      if (run === null) return;
      expect(run.speed).toBeGreaterThanOrEqual(DRIVE_LEAST_SPEED);
      expect(run.speed).toBeLessThanOrEqual(DRIVE_SPEED);
    }, timeLimit(120_000));
  }

  it("has a run in every one of them", () => {
    expect(ALL_SEEDS.filter((seed) => driveRun(seed, SECONDS) === null)).toEqual([]);
  }, timeLimit(600_000));
});
