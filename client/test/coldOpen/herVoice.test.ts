/**
 * Each visit's voices: the creature's line (`creatureLines.ts`, its recorded sound files), then her reaction from the moment its line ends,
 * one after the other on the one voice, each captioned; a visit after it cuts whatever still sounds.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CREATURE_LINES, CREATURE_MANIFEST } from "../../src/game/coldOpen/creatureLines.js";
import { VOICE_RING, createHerVoice, creatureTable, fadeTail, herTable, visitLines, type HerFiles } from "../../src/game/coldOpen/herVoice.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";

const AUDIO = `${fileURLToPath(new URL("../../", import.meta.url))}assets/audio/`;
const DT = 1 / 60;

describe("the creature's lines", () => {
  it("are seven, one a visit: laughs at the first, third and fifth, words at the rest, each its recorded sound file", () => {
    expect(CREATURE_LINES.map((l) => l.caption)).toEqual(["(laughs)", "Almost home now...", "(laughs)", "I see you.", "(laughs)", "I always see you, little one.", "Found you."]);
    expect(CREATURE_LINES.map((l) => l.file)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `coldvoice.0${n}.mp3`));
  });

  it("have a manifest with monster.01 to monster.07, in order, the files' own by sha256, a length, a lead and a tail that fit", () => {
    expect(CREATURE_MANIFEST.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `monster.0${n}`));
    expect(CREATURE_MANIFEST.map((m) => m.file)).toEqual(CREATURE_LINES.map((l) => l.file));
    for (const m of CREATURE_MANIFEST) {
      expect(m.seconds).toBeGreaterThan(0);
      expect(m.lead + m.tail).toBeLessThan(m.seconds);
    }
    const sha = (bytes: Buffer): string => {
      const pointer = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize \d+\n$/.exec(bytes.length < 1024 ? bytes.toString("utf8") : "");
      return pointer?.[1] ?? createHash("sha256").update(bytes).digest("hex");
    };
    const there = readdirSync(AUDIO).filter((n) => n.startsWith("coldvoice.") && n.endsWith(".mp3")).sort();
    expect(there.map((f) => [f, sha(readFileSync(AUDIO + f))])).toEqual(CREATURE_MANIFEST.map((m) => [m.file, m.sha256]));
  });

  it("are each played to their last sound and a short ring after it (`VOICE_RING`), faded to nothing", () => {
    const table = creatureTable();
    CREATURE_MANIFEST.forEach((m, i) => {
      const line = table[i]!;
      expect(line.seconds, m.file).toBeCloseTo(Math.min(m.seconds, m.seconds - m.tail + VOICE_RING), 9);
      expect([line.at, line.lead, line.tail, line.words], m.file).toEqual([0, m.lead, 0, CREATURE_LINES[i]!.caption]);
    });
    // The samples kept, the last `ring` of them faded to nothing.
    const data = new Float32Array(100).fill(1);
    fadeTail(data, 60, 10);
    expect(data[49]).toBe(1);
    expect(data[50]).toBeLessThan(1);
    expect(data[59]).toBeLessThan(0.11);
    for (let i = 60; i < 100; i++) expect(data[i]).toBe(0);
  });
});

describe("a visit's voices", () => {
  /** A buffer standing in for a decoded file: its length. */
  const buf = (seconds: number, name: string) => ({ duration: seconds, name, numberOfChannels: 1, length: Math.round(seconds * 100), sampleRate: 100, getChannelData: () => new Float32Array([0.5]) }) as unknown as AudioBuffer;
  function setUp(o: { creature?: boolean } = {}) {
    const log: string[] = [];
    const files: HerFiles = {
      lines: HER_LINES.map((l) => buf(2, l.file)),
      parts: [],
      ...(o.creature === false ? {} : { creature: CREATURE_LINES.map((l) => buf(3, l.file)) }),
    };
    const voice = createHerVoice(
      { speak: (b, level) => void log.push(`speak ${(b as unknown as { name: string }).name} ${level}`), cut: () => void log.push("cut"), caption: (w) => void log.push(`caption ${w ?? "none"}`) },
      () => files,
      herTable(),
      null,
      o.creature === false ? CREATURE_LINES.map(() => null) : creatureTable(),
    );
    return { voice, log };
  }

  it("speaks the creature's line at once, then hers as its line ends, each at its own level and under its own caption", () => {
    const r = setUp();
    const n = 4;
    const seq = visitLines(n);
    expect(seq.map((l) => l.words)).toEqual([CREATURE_LINES[n - 1]!.caption, HER_LINES[n]!.caption]);
    expect(seq[1]!.at).toBeCloseTo(creatureTable()[n - 1]!.seconds, 9);
    r.voice.visit(n, { creature: () => 0.4, her: () => 0.7 });
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${CREATURE_LINES[n - 1]!.file} 0.4`]);
    let t = 0;
    for (; t < seq[1]!.at - DT; t += DT) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toHaveLength(1);
    expect(r.log).toContain(`caption ${CREATURE_LINES[n - 1]!.caption}`);
    for (let i = 0; i < 3; i++) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak")).at(-1)).toBe(`speak ${HER_LINES[n]!.file} 0.7`);
    // Her caption from her first word.
    for (let i = 0; i < Math.ceil(seq[1]!.lead / DT) + 1; i++) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("caption ")).at(-1)).toBe(`caption ${HER_LINES[n]!.caption}`);
    expect(r.voice.current()?.id).toBe(`v${n}`);
  });

  it("is cut whole by the next visit: whatever still sounds, and its caption", () => {
    const r = setUp();
    r.voice.visit(2, {});
    for (let i = 0; i < 30; i++) r.voice.step(DT, true);
    r.log.length = 0;
    r.voice.cut();
    expect(r.log.filter((l) => l !== "cut")).toEqual(["caption none"]);
    expect(r.log[0]).toBe("cut");
    expect(r.voice.current()).toBeNull();
    for (let i = 0; i < 600; i++) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([]);
  });

  it("a pause in the creature's line cuts it, and play speaks it again from its start; hers still follows its end", () => {
    const r = setUp();
    r.voice.visit(6, {});
    for (let i = 0; i < 60; i++) r.voice.step(DT, true);
    r.voice.step(DT, false);
    expect(r.log.at(-1)).toBe("cut");
    r.log.length = 0;
    r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${CREATURE_LINES[5]!.file} 1`]);
    let t = 0;
    while (!r.log.some((l) => l.startsWith(`speak ${HER_LINES[6]!.file}`)) && t < 20) {
      r.voice.step(DT, true);
      t += DT;
    }
    expect(Math.abs(t - creatureTable()[5]!.seconds)).toBeLessThan(3 * DT);
  });

  it("with no creature's file in the build, speaks hers at once, as before", () => {
    const r = setUp({ creature: false });
    r.voice.visit(3, {});
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${HER_LINES[3]!.file} 1`]);
  });
});
