import { describe, expect, it } from "vitest";
import { APPEARANCE_CUT, LULL_FADE, MOTIF_PLAYED, motifCues, type ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { MOTIF_CUT } from "../../src/game/coldOpen/motifSound.js";
import { COLD_MIX, dbGain, motifLevel } from "../../src/game/coldOpen/coldMix.js";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";

/** Where the motif plays in the scene: the omen softly, each appearance its own phrase, silent in the lull, the top chord cut by the sting. */

function bus() {
  const calls: string[] = [];
  return {
    calls,
    sound: {
      motif: (v: string, level?: number) => void calls.push(level === undefined ? `play ${v}` : `play ${v} ${level}`),
      cutMotif: (s?: number, after?: number) => void calls.push(after === undefined ? `cut ${s ?? MOTIF_CUT}` : `cut ${s} in ${after}`),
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

  it("is silent in the lull, strikes the top chord at the catch and cuts it at the swell's end, where the silence begins; the sting cuts what is left", () => {
    const { calls, sound } = bus();
    const cue = motifCues(sound);
    cue({ kind: "lull" });
    expect(calls).toEqual([`cut ${LULL_FADE}`]);
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    cue({ kind: "sting" });
    expect(calls).toEqual([`cut ${LULL_FADE}`, `cut ${LULL_FADE}`, "play catch", `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`, `cut ${MOTIF_CUT}`]);
  });

  it("cuts the chord at the silence over the silence's edge as the scene's mix has it now", () => {
    const { calls, sound } = bus();
    let edge = 0.03;
    const cue = motifCues(sound, undefined, () => edge);
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    edge = 0.02;
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    expect(calls.filter((c) => c.includes(" in "))).toEqual([`cut 0.03 in ${CATCH_SWELL_MS / 1000}`, `cut 0.02 in ${CATCH_SWELL_MS / 1000}`]);
  });

  it("plays each variant at the scene's mix's level for it, where the scene gives one", () => {
    const { calls, sound } = bus();
    const levels: Record<string, number> = { omen: 0.5, a0: 0.25, catch: 1 };
    const cue = motifCues(sound, (v) => levels[v] ?? 1);
    cue({ kind: "omen", x: 0, z: 0 });
    cue(appearance(1));
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    expect(calls).toEqual(["play omen 0.5", "play a0 0.25", `cut ${LULL_FADE}`, "play catch 1", `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`]);
    expect(motifLevel(COLD_MIX, "omen")).toBe(dbGain(COLD_MIX.motifOmen));
    expect(motifLevel({ ...COLD_MIX, motifA2: -6 }, "a2")).toBeCloseTo(0.501, 3);
    expect(motifLevel(COLD_MIX, "fall")).toBe(dbGain(COLD_MIX.motifFall));
    // The catch's chord at its own level in the swell, under the motif's.
    expect(motifLevel(COLD_MIX, "catch")).toBeCloseTo(dbGain(COLD_MIX.motifCatch + COLD_MIX.chord), 12);
  });

  it("skips a phrase not yet rendered when its beat comes: it is never rendered on the beat", () => {
    const { calls, sound } = bus();
    const ready = new Set(["omen"]);
    const cue = motifCues({ ...sound, motifReady: (v: string) => ready.has(v) });
    cue({ kind: "omen", x: 0, z: 0 });
    cue(appearance(1));
    cue({ kind: "catch", why: "turned", x: 0, z: 0 });
    expect(calls).toEqual(["play omen", `cut ${LULL_FADE}`, `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`]);
  });

  it("prepares every variant it plays, and no other", () => {
    expect([...MOTIF_PLAYED].sort()).toEqual(["a0", "a1", "a2", "a3", "a4", "catch", "omen"]);
  });
});
