import { describe, expect, it } from "vitest";
import { FILE_SECONDS, dealShards, weightOf } from "./setup/shards.js";

const listed = Object.keys(FILE_SECONDS);
const paths = [...listed, ...Array.from({ length: 230 }, (_, i) => `test/other/file${i}.test.ts`)];
const seconds = (shard: readonly string[]) => shard.reduce((sum, path) => sum + weightOf(path), 0);

describe("the cloud's shards", () => {
  it("runs every file in exactly one shard, listed or not", () => {
    for (const count of [1, 2, 3, 4, 7]) {
      const shards = dealShards(paths, count);
      expect(shards).toHaveLength(count);
      expect(shards.flat().sort()).toEqual([...paths].sort());
    }
  });

  it("deals the same shards whatever order the files are found in", () => {
    expect(dealShards([...paths].reverse(), 3)).toEqual(dealShards(paths, 3));
  });

  it("puts the three heaviest files in different shards and starts each shard on its heaviest", () => {
    const shards = dealShards(paths, 3);
    const heaviest = [...listed].sort((a, b) => weightOf(b) - weightOf(a)).slice(0, 3);
    expect(shards.map((shard) => shard[0]).sort()).toEqual(heaviest.sort());
  });

  it("leaves the shards within a twentieth of each other", () => {
    const totals = dealShards(paths, 3).map(seconds);
    expect(Math.max(...totals) / Math.min(...totals)).toBeLessThan(1.05);
  });
});
