import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WHOLE_CLIPS, bakedRows, clipBake } from "../../src/game/town/peopleClips.js";
import manifest from "../../assets/models/people.json" with { type: "json" };

describe("how the people's clips are baked", () => {
  it("bakes what people do standing and sitting, and the arms put up over it, at half the rate and mixes their rows", () => {
    for (const name of ["idle", "sit_table", "wait", "shield", "cover", "cover_left", "nose"]) expect(clipBake(name), name).toEqual({ fps: 30, mixed: true });
    expect(manifest.clips.filter((name) => clipBake(name)?.mixed === true).length).toBe(25);
  }, timeLimit(30_000));

  it("bakes the dive at the rate of its own keys and never mixes it, and leaves the walk, the run, the falls and the shove as they were", () => {
    expect(clipBake("dive")).toEqual({ fps: 30, mixed: false });
    for (const name of WHOLE_CLIPS) {
      expect(manifest.clips, name).toContain(name);
      expect(clipBake(name), name).toBeUndefined();
    }
  }, timeLimit(30_000));

  it("counts a clip's rows as the bake makes them", () => {
    expect(bakedRows("idle", 3.2)).toBe(97);
    expect(bakedRows("walk", 1)).toBe(61);
    expect(bakedRows("dive", 2)).toBe(61);
  }, timeLimit(30_000));
});
