/** The lines' table: the sentences as written, the one timing arithmetic, the hand-over, and how the table behaves with and without files. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildLines,
  DRIVE_LINES,
  HANDOVER_AFTER_S,
  HANDOVER_S,
  handoverOf,
  LEAD_IN_S,
  loadLines,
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

  it("starts the first line after the lead-in, and each next one after the last's length and its break", () => {
    expect(lines[0]!.at).toBe(LEAD_IN_S);
    expect(LEAD_IN_S).toBe(2);
    for (let i = 1; i < lines.length; i++) {
      const gap = FIXTURE[i - 1]!.paragraphEnds ? PARAGRAPH_GAP_S : SENTENCE_GAP_S;
      expect(lines[i]!.at).toBeCloseTo(lines[i - 1]!.at + lines[i - 1]!.seconds + gap, 9);
      expect(lines[i]!.seconds).toBe(FIXTURE[i]!.seconds);
    }
    expect([SENTENCE_GAP_S, PARAGRAPH_GAP_S, HANDOVER_AFTER_S, REPLAY_BUDGET_S]).toEqual([0.5, 1.3, 0.5, 8]);
  });

  it("puts the hand-over half a second after the last line ends", () => {
    const last = lines[lines.length - 1]!;
    expect(handoverOf(lines)).toBeCloseTo(last.at + last.seconds + 0.5, 9);
  });

  it("is empty for an empty manifest, and refuses a manifest of the wrong length", () => {
    expect(buildLines([], DRIVE_IN_SENTENCES)).toEqual([]);
    expect(handoverOf([])).toBe(LEAD_IN_S + HANDOVER_AFTER_S);
    expect(() => buildLines(FIXTURE.slice(0, 3), DRIVE_IN_SENTENCES)).toThrow(/3 entries for 9 sentences/);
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
