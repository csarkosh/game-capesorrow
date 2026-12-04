/** Her eight spoken lines: the words captioned, the manifest's ids, and the opening's three marks. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HER_LINES, HER_MANIFEST } from "../../src/game/coldOpen/herLines.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const AUDIO = `${ROOT}assets/audio/`;

describe("her lines", () => {
  it("are eight, in order, with these ids", () => {
    expect(HER_LINES.map((l) => l.id)).toEqual(["opening", "v1", "v2", "v3", "v4", "v5", "v6", "v7"]);
  });

  it("caption the words spoken, with no direction in brackets", () => {
    expect(HER_LINES.map((l) => l.caption)).toEqual([
      "Wait. ...What? Why are the windows red? And why is it so blue and cold? Something's really really wrong, I just need to get home.",
      "Oh my God. What is that?",
      "It's closer. No. No, it's following me.",
      "Please. Please, leave me alone.",
      "Home. Just get home. Just get home, just get home...",
      "Stay away from me!",
      "No, no, no, no...",
      "No!",
    ]);
    for (const l of HER_LINES) expect(l.caption).not.toMatch(/[[\]]/);
  });

  it("name one file each, coldline.NN.mp3 in order", () => {
    expect(HER_LINES.map((l) => l.file)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `coldline.0${n}.mp3`));
  });

  it("have marks only on the opening: three rising times inside its file, after its first sound", () => {
    expect(HER_LINES.filter((l) => l.marks !== undefined).map((l) => l.id)).toEqual(["opening"]);
    const marks = HER_LINES[0]!.marks!;
    const first = HER_MANIFEST[0]!;
    expect(marks).toHaveLength(3);
    expect(marks[0]!).toBeGreaterThan(first.lead);
    expect(marks[1]!).toBeGreaterThan(marks[0]!);
    expect(marks[2]!).toBeGreaterThan(marks[1]!);
    expect(marks[2]!).toBeLessThan(first.seconds - first.tail);
  });
});

describe("her manifest", () => {
  it("has her.01 to her.08 in the order of the lines, each unique, with the lines' files", () => {
    expect(HER_MANIFEST.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `her.0${n}`));
    expect(HER_MANIFEST.map((m) => m.file)).toEqual(HER_LINES.map((l) => l.file));
    expect(new Set(HER_MANIFEST.map((m) => m.id)).size).toBe(8);
  });

  it("has her reactions begin within a quarter of a second of their file's start, so each follows the creature's line at once", () => {
    for (const m of HER_MANIFEST.slice(1)) expect(m.lead, m.file).toBeLessThanOrEqual(0.25);
  });

  it("states a length, a lead and a tail that fit inside each file", () => {
    for (const m of HER_MANIFEST) {
      expect(m.seconds).toBeGreaterThan(0);
      expect(m.lead).toBeGreaterThanOrEqual(0);
      expect(m.tail).toBeGreaterThanOrEqual(0);
      expect(m.lead + m.tail).toBeLessThan(m.seconds);
    }
  });

  it("is the files' own, by sha256, and the drive in's files are not touched", () => {
    const sha = (bytes: Buffer): string => {
      const pointer = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize \d+\n$/.exec(bytes.length < 1024 ? bytes.toString("utf8") : "");
      return pointer?.[1] ?? createHash("sha256").update(bytes).digest("hex");
    };
    const there = readdirSync(AUDIO).filter((n) => n.startsWith("coldline.") && n.endsWith(".mp3")).sort();
    expect(there.map((f) => [f, sha(readFileSync(AUDIO + f))])).toEqual(HER_MANIFEST.map((m) => [m.file, m.sha256]));
  });
});

describe("the drive in's manifest", () => {
  it("gains detective.01 to detective.09 as ids and no other change to its entries' keys", () => {
    const entries = JSON.parse(readFileSync(`${AUDIO}drivein.lines.json`, "utf8")) as Record<string, unknown>[];
    expect(entries.map((e) => e.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `detective.0${n}`));
    for (const e of entries) expect(Object.keys(e).sort()).toEqual(["file", "id", "lead", "paragraphEnds", "seconds", "sha256", "tail"]);
  });
});
