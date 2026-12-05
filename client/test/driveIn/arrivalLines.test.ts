/** The detective's two lines after the drive in's hand-over: their words, their table from a manifest, and captions alone without one. */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { ARRIVE, CAPTION_ONLY_S, SAID_LINES, SAID_WORDS, saidLines, saidUrl, WAIT } from "../../src/game/driveIn/arrivalLines.js";
import type { ManifestEntry } from "../../src/game/driveIn/lines.js";
import { ARRIVAL_SAID, WAIT_SAID } from "../../src/game/words.js";

const FIXTURE: readonly ManifestEntry[] = [
  { file: "arrival.01.mp3", id: "arrival.01", seconds: 3.41, lead: 0.12, tail: 0.31, sha256: "x", paragraphEnds: false },
  { file: "arrival.02.mp3", id: "arrival.02", seconds: 2.18, lead: 0.09, tail: 0.22, sha256: "y", paragraphEnds: false },
];

const captionsAlone = [
  { file: "", words: ARRIVAL_SAID, at: 0, seconds: CAPTION_ONLY_S, lead: 0, tail: 0 },
  { file: "", words: WAIT_SAID, at: 0, seconds: CAPTION_ONLY_S, lead: 0, tail: 0 },
];

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DIR = `${ROOT}client/assets/audio/`;
const MANIFEST_PATH = `${DIR}arrival.lines.json`;

describe("the detective's lines after the hand-over", () => {
  it("are the arrival and the wait, in order, with the words as written", () => {
    expect([ARRIVE, WAIT]).toEqual([0, 1]);
    expect(SAID_WORDS).toEqual([ARRIVAL_SAID, WAIT_SAID]);
    expect(ARRIVAL_SAID).toBe("Alright. First thing, get checked in and drop my bag.");
    expect(WAIT_SAID).toBe("Eh, the check-in can wait till later.");
    expect(SAID_LINES.map((l) => l.words)).toEqual([ARRIVAL_SAID, WAIT_SAID]);
  });

  it("are captions alone, three seconds each, while no file is committed", () => {
    expect(CAPTION_ONLY_S).toBe(3);
    expect(saidLines([], SAID_WORDS)).toEqual(captionsAlone);
    if (!existsSync(MANIFEST_PATH)) {
      expect(SAID_LINES).toEqual(captionsAlone);
      expect(saidUrl("arrival.01.mp3")).toBeNull();
    }
    expect(saidUrl("")).toBeNull();
  });

  it("come from a whole manifest with its files, lengths and quiet", () => {
    expect(saidLines(FIXTURE, SAID_WORDS)).toEqual([
      { file: "arrival.01.mp3", words: ARRIVAL_SAID, at: 0, seconds: 3.41, lead: 0.12, tail: 0.31 },
      { file: "arrival.02.mp3", words: WAIT_SAID, at: 0, seconds: 2.18, lead: 0.09, tail: 0.22 },
    ]);
  });

  it("are captions alone, with one warning, for a manifest of the wrong length", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      for (const bad of [FIXTURE.slice(0, 1), [...FIXTURE, FIXTURE[0]!], FIXTURE.map((m, i) => (i === 1 ? { ...m, seconds: 0 } : m))]) {
        warn.mockClear();
        expect(saidLines(bad, SAID_WORDS)).toEqual(captionsAlone);
        expect(warn).toHaveBeenCalledTimes(1);
      }
      warn.mockClear();
      saidLines([], SAID_WORDS);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

/** The sha256 of a file's contents: its own bytes', or, in a checkout without Git LFS, the one its pointer names. */
function sha256Of(bytes: Buffer): string {
  const pointer = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize \d+\n$/.exec(bytes.length < 1024 ? bytes.toString("utf8") : "");
  return pointer?.[1] ?? createHash("sha256").update(bytes).digest("hex");
}

describe("the files", () => {
  it("are the manifest's by their sha256, and carry no tag", () => {
    const there = readdirSync(DIR).filter((name) => name.startsWith("arrival.") && name.endsWith(".mp3")).sort();
    const entries = existsSync(MANIFEST_PATH) ? (JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as ManifestEntry[]) : [];
    expect([0, 2]).toContain(entries.length);
    expect(there.map((file) => [file, sha256Of(readFileSync(DIR + file))])).toEqual(entries.map((m) => [m.file, m.sha256]));
    if (entries.length === 2) {
      expect(entries.map((m) => m.file)).toEqual(["arrival.01.mp3", "arrival.02.mp3"]);
      expect(SAID_LINES.map((l) => l.file)).toEqual(["arrival.01.mp3", "arrival.02.mp3"]);
    }
    // The repository allows no audio metadata: no ID3 at the start, no TAG block at the end (a pointer is no audio).
    const tagged = there
      .map((name) => [name, readFileSync(DIR + name)] as const)
      .filter(([, bytes]) => bytes.length >= 1024)
      .filter(([, bytes]) => bytes.subarray(0, 3).toString("latin1") === "ID3" || bytes.subarray(bytes.length - 128, bytes.length - 125).toString("latin1") === "TAG")
      .map(([name]) => name);
    expect(tagged).toEqual([]);
  });
});
