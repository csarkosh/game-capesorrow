import { describe, expect, it } from "vitest";
import { APPEARANCE_CUT, LULL_FADE, MOTIF_PLAYED, motifCues, type ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { MOTIF_CUT } from "../../src/game/coldOpen/motifSound.js";

/** Where the motif plays in the scene: the omen softly, each appearance its own phrase, silent in the lull, the top chord cut by the sting. */

function bus() {
  const calls: string[] = [];
  return {
    calls,
    sound: {
      motif: (v: string, level?: number) => void calls.push(level === undefined ? `play ${v}` : `play ${v} ${level}`),
      cutMotif: (s?: number) => void calls.push(`cut ${s ?? MOTIF_CUT}`),
    },
  };
}

const appearance = (n: number): ColdBeat => ({ kind: "appearance", n, x: 0, y: 0, z: 0, distance: 100 });

describe("the motif's cues", () => {
  it("plays the omen at its own soft level, and each appearance's phrase in turn, the last one's taken away under it", () => {
    const { calls, sound } = bus();
    const cue = motifCues(sound);
    cue({ kind: "omen", x: 0, z: 0 });
    for (let n = 1; n <= 5; n++) cue(appearance(n));
    expect(calls).toEqual([
      "play omen",
      "play a0",
      `cut ${APPEARANCE_CUT}`, "play a1",
      `cut ${APPEARANCE_CUT}`, "play a2",
      `cut ${APPEARANCE_CUT}`, "play a3",
      `cut ${APPEARANCE_CUT}`, "play a4",
    ]);
  });

  it("is silent in the lull, strikes the top chord at the catch, and the sting cuts it at once", () => {
    const { calls, sound } = bus();
    const cue = motifCues(sound);
    cue({ kind: "lull" });
    expect(calls).toEqual([`cut ${LULL_FADE}`]);
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    cue({ kind: "sting" });
    expect(calls).toEqual([`cut ${LULL_FADE}`, `cut ${LULL_FADE}`, "play catch", `cut ${MOTIF_CUT}`]);
  });

  it("prepares every variant it plays, and no other", () => {
    expect([...MOTIF_PLAYED].sort()).toEqual(["a0", "a1", "a2", "a3", "a4", "catch", "omen"]);
  });
});
