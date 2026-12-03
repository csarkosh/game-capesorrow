/** The cue player over a recording stand-in: the clock, the one-shot cues, the captions and the replay of a sentence a pause cut. */
import { describe, expect, it } from "vitest";
import { createCues, type Cues } from "../../src/game/driveIn/cues.js";
import { buildLines, REPLAY_BUDGET_S, type Line } from "../../src/game/driveIn/lines.js";

const WORDS = ["One.", "Two.", "Three.", "Four.", "Five."];
const LINES: readonly Line[] = buildLines(
  WORDS.map((_, i) => ({ file: `drivein.0${i + 1}.mp3`, seconds: 3 + i * 0.25, sha256: "", paragraphEnds: i === 2 })),
  WORDS,
);

type Log = { spoken: { i: number; t: number }[]; cuts: number; captions: (string | null)[] };
function make(lines: readonly Line[] = LINES): { cues: Cues; log: Log } {
  const log: Log = { spoken: [], cuts: 0, captions: [] };
  const cues: Cues = createCues(lines, {
    speak: (i) => log.spoken.push({ i, t: cues.time() }),
    cut: () => void log.cuts++,
    caption: (w) => void log.captions.push(w),
  });
  return { cues, log };
}
const lastCaption = (log: Log): string | null => (log.captions.length ? log.captions[log.captions.length - 1]! : null);
const advance = (cues: Cues, to: number, dt = 1 / 60): void => {
  while (cues.time() < to - 1e-9) cues.step(Math.min(dt, to - cues.time()));
};

describe("the cue player", () => {
  it("is silent until the first line's time, then speaks it once with its caption", () => {
    const { cues, log } = make();
    advance(cues, LINES[0]!.at - 0.01);
    expect(log.spoken).toEqual([]);
    expect(lastCaption(log)).toBeNull();
    advance(cues, LINES[0]!.at);
    expect(log.spoken.map((s) => s.i)).toEqual([0]);
    expect(lastCaption(log)).toBe(LINES[0]!.words);
    advance(cues, LINES[0]!.at + 1);
    expect(log.spoken).toHaveLength(1);
  });

  it.each([60, 30, 20, 15])("speaks every line exactly once, in order, within one step of its time, at %i steps a second", (rate) => {
    const { cues, log } = make();
    const dt = 1 / rate;
    for (let k = 0; k < 60 * rate; k++) cues.step(dt);
    expect(log.spoken.map((s) => s.i)).toEqual([0, 1, 2, 3, 4]);
    for (const s of log.spoken) {
      expect(s.t).toBeGreaterThanOrEqual(LINES[s.i]!.at - 1e-9);
      expect(s.t).toBeLessThan(LINES[s.i]!.at + dt + 1e-9);
    }
    expect(cues.done()).toBe(true);
  });

  it("shows each caption from its line until the next line's time, and clears the last at its end", () => {
    const { cues, log } = make();
    advance(cues, LINES[1]!.at - 0.001);
    expect(lastCaption(log)).toBe(LINES[0]!.words);
    advance(cues, LINES[1]!.at + 0.02);
    expect(lastCaption(log)).toBe(LINES[1]!.words);
    const last = LINES[4]!;
    advance(cues, last.at + last.seconds - 0.05);
    expect(lastCaption(log)).toBe(last.words);
    advance(cues, last.at + last.seconds + 0.05);
    expect(lastCaption(log)).toBeNull();
    expect(cues.done()).toBe(true);
  });

  it("cuts a sentence a pause interrupts and speaks it again from its start on resume, spending the seconds stepped back", () => {
    const { cues, log } = make();
    advance(cues, LINES[2]!.at + 1.0);
    cues.pause();
    expect(log.cuts).toBe(1);
    cues.step(5); // a paused clock does not move
    expect(cues.time()).toBeCloseTo(LINES[2]!.at + 1.0, 6);
    cues.resume();
    expect(cues.time()).toBe(LINES[2]!.at);
    expect(log.spoken.map((s) => s.i)).toEqual([0, 1, 2, 2]);
    expect(lastCaption(log)).toBe(LINES[2]!.words);
    // 1.0 s was spent: a pause 7.0 s of replay later would still fit, 7.01 would not
    const again = make();
    advance(again.cues, LINES[2]!.at + 1.0);
    again.cues.pause();
    again.cues.resume();
    advance(again.cues, LINES[2]!.at + 2.0);
    again.cues.pause();
    again.cues.resume();
    expect(again.log.spoken.filter((s) => s.i === 2)).toHaveLength(3);
  });

  it("replays within the budget and, past it, neither steps back nor speaks, keeping the caption to the sentence's own end", () => {
    const { cues, log } = make();
    for (const i of [0, 1]) {
      advance(cues, LINES[i]!.at + 3);
      cues.pause();
      cues.resume();
      expect(cues.time()).toBe(LINES[i]!.at);
    }
    expect(log.spoken.map((s) => s.i)).toEqual([0, 0, 1, 1]);
    // 6 s spent of REPLAY_BUDGET_S; a third 3 s would make 9
    expect(REPLAY_BUDGET_S).toBe(8);
    advance(cues, LINES[2]!.at + 3);
    const spokenBefore = log.spoken.length;
    cues.pause();
    expect(log.cuts).toBe(3);
    cues.resume();
    expect(cues.time()).toBeCloseTo(LINES[2]!.at + 3, 6);
    expect(log.spoken).toHaveLength(spokenBefore);
    expect(lastCaption(log)).toBe(LINES[2]!.words);
    advance(cues, LINES[3]!.at + 0.02);
    expect(lastCaption(log)).toBe(LINES[3]!.words);
  });

  it("cuts and replays nothing for a pause between sentences, and loses nothing", () => {
    const { cues, log } = make();
    advance(cues, LINES[1]!.at + LINES[1]!.seconds + 0.1); // in the gap after sentence 1
    cues.pause();
    expect(log.cuts).toBe(0);
    const t = cues.time();
    cues.resume();
    expect(cues.time()).toBe(t);
    advance(cues, 60);
    expect(log.spoken.map((s) => s.i)).toEqual([0, 1, 2, 3, 4]);
  });

  it("calls speak(i) for a line whose buffer is null, as for any other, and leaves the captions as they are", () => {
    // The player holds no buffers: the caller plays nothing for a null one. Here the stand-in plays from a table with a hole.
    const buffers: (object | null)[] = [{}, null, {}, {}, {}];
    const played: number[] = [];
    const log: Log = { spoken: [], cuts: 0, captions: [] };
    const cues = createCues(LINES, {
      speak: (i) => {
        log.spoken.push({ i, t: 0 });
        if (buffers[i]) played.push(i);
      },
      cut: () => void log.cuts++,
      caption: (w) => void log.captions.push(w),
    });
    advance(cues, 60);
    expect(log.spoken.map((s) => s.i)).toEqual([0, 1, 2, 3, 4]);
    expect(played).toEqual([0, 2, 3, 4]);
    expect(log.captions).toEqual([...WORDS, null]);
  });

  it("ends: cuts, clears the caption, is done, and steps no more", () => {
    const { cues, log } = make();
    advance(cues, LINES[1]!.at + 0.5);
    const spoken = log.spoken.length;
    const cuts = log.cuts;
    cues.end();
    expect(log.cuts).toBe(cuts + 1);
    expect(lastCaption(log)).toBeNull();
    expect(cues.done()).toBe(true);
    const t = cues.time();
    cues.step(100);
    expect(cues.time()).toBe(t);
    expect(log.spoken).toHaveLength(spoken);
    cues.resume();
    expect(log.spoken).toHaveLength(spoken);
  });

  it("with no lines has nothing to say and is done", () => {
    const { cues, log } = make([]);
    cues.step(5);
    expect(log.spoken).toEqual([]);
    expect(log.captions).toEqual([]);
    expect(cues.done()).toBe(true);
  });
});
