/** The lines' table: the sentences as written, the one timing arithmetic, the hand-over, and how the table behaves with and without files. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  buildLines,
  DRIVE_LINES,
  HANDOVER_AFTER_S,
  HANDOVER_S,
  handoverOf,
  LEAD_IN_S,
  loadLines,
  manifestProblem,
  PARAGRAPH_GAP_S,
  REPLAY_BUDGET_S,
  SENTENCE_GAP_S,
  type ManifestEntry,
} from "../../src/game/driveIn/lines.js";
import { DRIVE_IN_SENTENCES } from "../../src/game/words.js";

/** The owner's lines, copied character for character from the design: nine sentences, split after each full stop. */
const THE_TEXT = `Okay, Let's do the file one more time. Young woman, local, Has a drink at the bar, heads home around dusk. it's raining, as usual, Couple of people say a man walked out right after her. A tall guy, nobody knew him, Nobody saw him order anything, either. Another couple also saw her, a few blocks on, walking fast, but never saw that tall man.

And that's it, never made it to her front door, and disappeared. And it fits the pattern reported in the nearby towns too.

Almost at Port Ashford now. Let's go find out who this tall guy is.`;

const sentencesOf = (text: string): string[] => text.split(/\n\s*\n/).flatMap((p) => p.match(/[^.]+\./g)!.map((s) => s.trim()));

const FIXTURE: readonly ManifestEntry[] = DRIVE_IN_SENTENCES.map((_, i) => ({
  file: `drivein.${String(i + 1).padStart(2, "0")}.mp3`,
  seconds: 2.41 + i * 0.37,
  sha256: "x",
  paragraphEnds: i === 4 || i === 6,
  lead: 0.1 + i * 0.03,
  tail: 0.15 + i * 0.02,
}));

describe("the words", () => {
  it("are the owner's nine sentences, character for character", () => {
    const want = sentencesOf(THE_TEXT);
    expect(want).toHaveLength(9);
    expect(DRIVE_IN_SENTENCES).toEqual(want);
  });
});

describe("the table", () => {
  const lines = buildLines(FIXTURE, DRIVE_IN_SENTENCES);

  it("has one line per sentence, in order, with the words as written", () => {
    expect(lines.map((l) => l.file)).toEqual(FIXTURE.map((m) => m.file));
    expect(lines.map((l) => l.words)).toEqual([...DRIVE_IN_SENTENCES]);
  });

  it("puts the first word at the lead-in, and the break heard between one sentence's last word and the next's first at the gap", () => {
    expect(LEAD_IN_S).toBe(2);
    expect(lines[0]!.at + lines[0]!.lead).toBeCloseTo(LEAD_IN_S, 9);
    for (let i = 1; i < lines.length; i++) {
      const prev = lines[i - 1]!;
      const gap = FIXTURE[i - 1]!.paragraphEnds ? PARAGRAPH_GAP_S : SENTENCE_GAP_S;
      const heard = lines[i]!.at + lines[i]!.lead - (prev.at + prev.seconds - prev.tail);
      expect(heard).toBeGreaterThanOrEqual(gap - 1e-9);
      expect(lines[i]!.seconds).toBe(FIXTURE[i]!.seconds);
    }
    expect([SENTENCE_GAP_S, PARAGRAPH_GAP_S, HANDOVER_AFTER_S, REPLAY_BUDGET_S]).toEqual([0.5, 1.3, 0.5, 8]);
  });

  it("is exact for known quiet, and never overlaps files where their own quiet exceeds the gap", () => {
    const m = (seconds: number, lead: number, tail: number, paragraphEnds: boolean): ManifestEntry => ({ file: "f", seconds, sha256: "", lead, tail, paragraphEnds });
    const t = buildLines([m(3, 0.3, 0.4, false), m(2, 0.2, 0.1, true), m(2.5, 0.9, 0.2, false), m(2, 0.1, 0.1, false)], ["a", "b", "c", "d"]);
    expect(t[0]!.at).toBeCloseTo(1.7, 9); // the first word at 2.0
    expect(t[1]!.at).toBeCloseTo(4.7, 9); // 0.4 + 0.2 is already over 0.5: the file starts as the last ends, the break heard is 0.6
    expect(t[2]!.at).toBeCloseTo(7.0, 9); // 0.1 + 0.3 + 0.9 = 1.3 exactly
    expect(t[3]!.at).toBeCloseTo(9.7, 9); // 0.2 + 0.2 + 0.1 = 0.5 exactly
    expect(handoverOf(t)).toBeCloseTo(9.7 + 2 - 0.1 + 0.5, 9); // from the last word's end
    expect(t[1]!.lead).toBe(0.2);
    expect(t[1]!.tail).toBe(0.1);
  });

  it("puts the hand-over half a second after the last word ends", () => {
    const last = lines[lines.length - 1]!;
    expect(handoverOf(lines)).toBeCloseTo(last.at + last.seconds - last.tail + 0.5, 9);
  });

  it("is empty for an empty manifest, and refuses a manifest of the wrong length", () => {
    expect(buildLines([], DRIVE_IN_SENTENCES)).toEqual([]);
    expect(handoverOf([])).toBe(LEAD_IN_S + HANDOVER_AFTER_S);
  });

  it("gives an empty table and one warning, never a throw, for a manifest that is the wrong length or has a bad entry", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const bad: readonly (readonly ManifestEntry[])[] = [
        FIXTURE.slice(0, 3),
        FIXTURE.map((m, i) => (i === 4 ? { ...m, seconds: 0 } : m)),
        FIXTURE.map((m, i) => (i === 4 ? { ...m, seconds: Number.NaN } : m)),
        FIXTURE.map((m, i) => (i === 4 ? { ...m, seconds: -1 } : m)),
        FIXTURE.map((m, i) => (i === 4 ? ({ ...m, seconds: undefined } as unknown as ManifestEntry) : m)),
        FIXTURE.map((m, i) => (i === 4 ? { ...m, lead: Number.POSITIVE_INFINITY } : m)),
        FIXTURE.map((m, i) => (i === 4 ? { ...m, tail: -0.1 } : m)),
      ];
      for (const entries of bad) {
        warn.mockClear();
        expect(buildLines(entries, DRIVE_IN_SENTENCES)).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(1);
      }
      expect(manifestProblem(FIXTURE.slice(0, 3), DRIVE_IN_SENTENCES)).toMatch(/3 entries for 9 sentences/);
      expect(manifestProblem(FIXTURE, DRIVE_IN_SENTENCES)).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("the committed table", () => {
  it("is empty until the files exist, and then holds the nine sentences", () => {
    expect([0, 9]).toContain(DRIVE_LINES.length);
    expect(HANDOVER_S).toBeCloseTo(handoverOf(DRIVE_LINES), 9);
    if (DRIVE_LINES.length === 9) {
      expect(DRIVE_LINES.map((l) => l.words)).toEqual([...DRIVE_IN_SENTENCES]);
      expect(DRIVE_LINES[0]!.at).toBe(LEAD_IN_S);
    }
  });
});

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const MANIFEST_PATH = `${ROOT}client/assets/audio/drivein.lines.json`;
const havePython = spawnSync("python3", ["--version"]).status === 0;
const ready = havePython && existsSync(MANIFEST_PATH);

describe("the committed manifest", () => {
  // Skipped, by name, until the lines are cut and committed: the strict check of the file the scene ships.
  it.skipIf(!existsSync(MANIFEST_PATH))("has one good entry per sentence (skipped: no committed manifest yet)", () => {
    const entries = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as ManifestEntry[];
    expect(manifestProblem(entries, DRIVE_IN_SENTENCES)).toBeNull();
    expect(entries).toHaveLength(9);
  });
});

describe("the files", () => {
  // Skipped, by name, where python3 or the files are missing: the files come with the recording's cut, after this is written.
  it.skipIf(!ready)("match the manifest (cutLines.py --check; needs python3 and the committed files)", () => {
    const r = spawnSync("python3", ["-I", `${ROOT}tools/audio/cutLines.py`, "--check", "--out", `${ROOT}client/assets/audio`], { encoding: "utf8" });
    expect(r.stdout + r.stderr).toMatch(/^ok/);
    expect(r.status).toBe(0);
  });
});

describe("loadLines", () => {
  const lines = buildLines(FIXTURE.slice(0, 3).concat(), DRIVE_IN_SENTENCES.slice(0, 3));

  it("decodes every file, and gives null for a failed fetch or a failed decode, never a throw", async () => {
    const fetchBytes = async (file: string): Promise<ArrayBuffer> => {
      if (file === lines[1]!.file) throw new Error("404");
      return new TextEncoder().encode(file).buffer as ArrayBuffer;
    };
    const decode = async (bytes: ArrayBuffer): Promise<string> => {
      const name = new TextDecoder().decode(bytes);
      if (name === lines[2]!.file) throw new Error("bad data");
      return `buffer of ${name}`;
    };
    const got = await loadLines(lines, fetchBytes, decode);
    expect(got).toEqual([`buffer of ${lines[0]!.file}`, null, null]);
  });
});
