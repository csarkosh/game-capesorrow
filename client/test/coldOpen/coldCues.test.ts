import { describe, expect, it } from "vitest";
import { APPEARANCE_CUT, LULL_FADE, MOTIF_PLAYED, motifCues, type ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { MOTIF_CUT } from "../../src/game/coldOpen/motifSound.js";
import { readFileSync } from "node:fs";
import { COLD_MIX, MOTIF_UNDER_VOICE, VISIT_MOTIF, dbGain, motifLevel, visitMotifLevel, visitVoiceDb } from "../../src/game/coldOpen/coldMix.js";
import { CATCH_SWELL_MS } from "../../src/game/coldOpen/coldCatch.js";

/** Where the motif plays in the scene: at the creature's voice of visits 1 to 4 their phrases, 12 dB under the voice; silent in the lull; the top chord cut by the sting. */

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

const voice = (n: number): ColdBeat => ({ kind: "voice", n });
const visit = (n: number): ColdBeat => ({ kind: "visit", n, x: 0, y: 0, z: 0, head: { x: 0, y: 9.6, z: 0 }, distance: 100, turn: 1 });
const MOTIF_PINS = JSON.parse(readFileSync(new URL("./pins/motif.json", import.meta.url), "utf8")) as Record<string, { left: { peak: number }; right: { peak: number } }>;

describe("the motif's cues", () => {
  it("plays each of visits 1 to 4 its phrase at its voice, 12 dB under the voice, the last one's taken away under it; nothing at a visit's coming, nor at visits 5 to 7", () => {
    const { calls, sound } = bus();
    const cue = motifCues(sound);
    for (let n = 1; n <= 7; n++) {
      cue(visit(n));
      cue(voice(n));
      cue({ kind: "leave", n, how: "cut" });
    }
    const at = (n: number): string => `play a${n - 1} ${visitMotifLevel(n, COLD_MIX)}`;
    expect(calls).toEqual([at(1), `cut ${APPEARANCE_CUT}`, at(2), `cut ${APPEARANCE_CUT}`, at(3), `cut ${APPEARANCE_CUT}`, at(4)]);
    expect(MOTIF_UNDER_VOICE).toBe(12);
    // Its peak, as played, 12 dB under the voice's.
    for (let n = 1; n <= 4; n++) {
      const m = VISIT_MOTIF[n - 1]!;
      const pin = MOTIF_PINS[`${m.variant} 48000`]!;
      const peak = Math.max(pin.left.peak, pin.right.peak);
      expect(20 * Math.log10(peak), m.variant).toBeCloseTo(m.peakDb, 1);
      expect(20 * Math.log10(visitMotifLevel(n, COLD_MIX) * peak), m.variant).toBeCloseTo(visitVoiceDb(n, COLD_MIX) - 12, 1);
    }
    expect(visitMotifLevel(5, COLD_MIX)).toBe(0);
  });

  it("is silent in the lull, strikes the top chord at the catch and cuts it at the swell's end, where the silence begins; the sting cuts what is left", () => {
    const { calls, sound } = bus();
    const cue = motifCues(sound);
    cue({ kind: "lull" });
    expect(calls).toEqual([`cut ${LULL_FADE}`]);
    cue({ kind: "catch", x: 0, z: 0 });
    cue({ kind: "sting" });
    expect(calls).toEqual([`cut ${LULL_FADE}`, `cut ${LULL_FADE}`, "play catch", `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`, `cut ${MOTIF_CUT}`]);
  });

  it("cuts the chord at the silence over the silence's edge as the scene's mix has it now", () => {
    const { calls, sound } = bus();
    let edge = 0.03;
    const cue = motifCues(sound, undefined, () => edge);
    cue({ kind: "catch", x: 0, z: 0 });
    edge = 0.02;
    cue({ kind: "catch", x: 0, z: 0 });
    expect(calls.filter((c) => c.includes(" in "))).toEqual([`cut 0.03 in ${CATCH_SWELL_MS / 1000}`, `cut 0.02 in ${CATCH_SWELL_MS / 1000}`]);
  });

  it("plays each variant at the scene's mix's level for it, where the scene gives one", () => {
    const { calls, sound } = bus();
    const levels: Record<string, number> = { a0: 0.25, catch: 1 };
    const cue = motifCues(sound, (v) => levels[v] ?? 1, undefined, () => ({ ...COLD_MIX, motifA0: -6 }));
    cue(voice(1));
    cue({ kind: "catch", x: 0, z: 0 });
    // A visit's phrase at its place under the voice, under the mix's own cut for it.
    expect(calls).toEqual([`play a0 ${visitMotifLevel(1, { ...COLD_MIX, motifA0: -6 })}`, `cut ${LULL_FADE}`, "play catch 1", `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`]);
    expect(visitMotifLevel(1, { ...COLD_MIX, motifA0: -6 })).toBeCloseTo(visitMotifLevel(1, COLD_MIX) * dbGain(-6), 12);
    expect(motifLevel(COLD_MIX, "omen")).toBe(dbGain(COLD_MIX.motifOmen));
    expect(motifLevel({ ...COLD_MIX, motifA2: -6 }, "a2")).toBeCloseTo(0.501, 3);
    // The catch's chord at its own level in the swell, under the motif's.
    expect(motifLevel(COLD_MIX, "catch")).toBeCloseTo(dbGain(COLD_MIX.motifCatch + COLD_MIX.chord), 12);
  });

  it("skips a phrase not yet rendered when its beat comes: it is never rendered on the beat", () => {
    const { calls, sound } = bus();
    const ready = new Set(["a1"]);
    const cue = motifCues({ ...sound, motifReady: (v: string) => ready.has(v) });
    cue(voice(1));
    cue(voice(2));
    cue({ kind: "catch", x: 0, z: 0 });
    expect(calls).toEqual([`cut ${APPEARANCE_CUT}`, `play a1 ${visitMotifLevel(2, COLD_MIX)}`, `cut ${LULL_FADE}`, `cut ${COLD_MIX.silenceEdge} in ${CATCH_SWELL_MS / 1000}`]);
  });

  it("prepares every variant it plays, and no other", () => {
    expect([...MOTIF_PLAYED].sort()).toEqual(["a0", "a1", "a2", "a3", "a4", "catch", "omen"]);
  });
});
