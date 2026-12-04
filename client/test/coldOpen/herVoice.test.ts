/**
 * Each visit's voices: the creature's line (`creatureLines.ts`, its recorded sound files), then her reaction from the moment its line ends,
 * one after the other on the one voice, each captioned; a visit after it cuts whatever still sounds.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { CREATURE_LINES, CREATURE_MANIFEST } from "../../src/game/coldOpen/creatureLines.js";
import { OVER_AT, OVER_FROM, VOICE_RING, WORDS_FROM, createHerVoice, creatureTable, creatureVoiced, fadeTail, herTable, loadHerLines, visitLines, visitSeconds, type HerFiles } from "../../src/game/coldOpen/herVoice.js";
import { HER_LINES, HER_MANIFEST } from "../../src/game/coldOpen/herLines.js";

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
      // The last's to its spoken words' end and its room's ring over her scream's lead (below).
      const end = i === 6 ? (m as { voiced: number }).voiced : m.seconds - m.tail;
      expect(line.seconds, m.file).toBeCloseTo(Math.min(m.seconds, end + (i === 6 ? HER_MANIFEST[7]!.lead : VOICE_RING)), 9);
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
      {
        speak: (b, level) => void log.push(`speak ${(b as unknown as { name: string }).name} ${level}`),
        cut: () => void log.push("cut"),
        caption: (w) => void log.push(`caption ${w ?? "none"}`),
        captionThey: (w) => void log.push(`theirs ${w ?? "none"}`),
      },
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
    r.voice.visit(n, { creature: () => 0.4, her: () => ({ level: 0.7 }) });
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${CREATURE_LINES[n - 1]!.file} 0.4`]);
    let t = 0;
    for (; t < seq[1]!.at - DT; t += DT) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toHaveLength(1);
    expect(r.log).toContain(`theirs ${CREATURE_LINES[n - 1]!.caption}`);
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
    expect(r.log.filter((l) => l !== "cut")).toEqual(["theirs none"]);
    expect(r.log[0]).toBe("cut");
    expect(r.voice.current()).toBeNull();
    for (let i = 0; i < 600; i++) r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([]);
  });

  it("a pause in the creature's line cuts it, and play speaks it again from its start; hers still follows its end", () => {
    const r = setUp();
    r.voice.visit(4, {});
    for (let i = 0; i < 60; i++) r.voice.step(DT, true);
    r.voice.step(DT, false);
    expect(r.log.at(-1)).toBe("cut");
    r.log.length = 0;
    r.voice.step(DT, true);
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${CREATURE_LINES[3]!.file} 1`]);
    let t = 0;
    while (!r.log.some((l) => l.startsWith(`speak ${HER_LINES[4]!.file}`)) && t < 20) {
      r.voice.step(DT, true);
      t += DT;
    }
    expect(Math.abs(t - creatureTable()[3]!.seconds)).toBeLessThan(3 * DT);
  });

  it("with no creature's file in the build, speaks hers at once, as before", () => {
    const r = setUp({ creature: false });
    r.voice.visit(3, {});
    expect(r.log.filter((l) => l.startsWith("speak"))).toEqual([`speak ${HER_LINES[3]!.file} 1`]);
  });
});

describe("her reaction over the creature's line, at the end of the walk", () => {
  /** A decoded line of `seconds` at 100 a second: loud (`peak`) to its middle, half as loud after. */
  const line = (seconds: number, name: string, peak = 0.8) => {
    const data = new Float32Array(Math.round(seconds * 100)).map((_, i, a) => (i < a.length / 2 ? peak : peak / 2));
    return { duration: seconds, name, numberOfChannels: 1, length: data.length, sampleRate: 100, getChannelData: () => data } as unknown as AudioBuffer;
  };
  function setUp() {
    const log: string[] = [];
    const files: HerFiles = { lines: HER_LINES.map((l) => line(2, l.file)), parts: [], creature: CREATURE_LINES.map((l) => line(4, l.file)) };
    const voice = createHerVoice(
      {
        speak: (b, level) => void log.push(`speak ${(b as unknown as { name: string }).name} ${level}`),
        cut: () => void log.push("cut"),
        caption: () => undefined,
        creature: {
          play: (b, level) => void log.push(`play ${(b as unknown as { name: string }).name} ${level}`),
          to: (level) => void log.push(`to ${level}`),
          cut: () => void log.push("cut theirs"),
        },
      },
      () => files,
    );
    return { voice, log };
  }

  it("starts her reaction `OVER_AT` (1.0 s) after the beat at visits 5 and 6, over the creature's line; at the last as its words end; as its line ends at visits 1 to 4", () => {
    expect(OVER_AT).toBe(1);
    expect(OVER_FROM).toBe(5);
    for (let n = 1; n <= 7; n++) {
      const seq = visitLines(n);
      const want = n >= WORDS_FROM ? creatureVoiced()[n - 1]! : n >= 5 ? Math.min(OVER_AT, creatureTable()[n - 1]!.seconds) : creatureTable()[n - 1]!.seconds;
      expect(seq[1]!.at, `visit ${n}`).toBeCloseTo(want, 9);
      // Its voices last to the later of the two ends.
      expect(visitSeconds(n), `visit ${n}`).toBeCloseTo(Math.max(seq[0]!.seconds, seq[1]!.at + seq[1]!.seconds), 9);
    }
  });

  it("plays the creature's line on its own voice, and as hers comes in over it, levels hers with what is left of its line and brings it down as asked", () => {
    const r = setUp();
    const asked: unknown[] = [];
    r.voice.visit(6, {
      creature: () => 0.5,
      her: (peak, lead, over) => {
        asked.push(over);
        return { level: 0.4, creature: 0.2 };
      },
    });
    expect(r.log).toEqual([`play ${CREATURE_LINES[5]!.file} 0.5`]);
    for (let t = 0; t < 1.05; t += 1 / 60) r.voice.step(1 / 60, true);
    // Her line at 1.0 s, levelled with the creature's line from then: its loudest still ahead, its peak, its level.
    expect(asked).toEqual([{ theirPeak: Math.fround(0.8), theirLevel: 0.5, after: 1 }]);
    expect(r.log.slice(1)).toEqual(["to 0.2", `speak ${HER_LINES[6]!.file} 0.4`]);
    // A pause cuts both voices.
    r.log.length = 0;
    r.voice.step(1 / 60, false);
    expect(r.log).toContain("cut");
    expect(r.log).toContain("cut theirs");
  });

  it("a next visit cuts both voices", () => {
    const r = setUp();
    r.voice.visit(7, {});
    for (let t = 0; t < 1.5; t += 1 / 60) r.voice.step(1 / 60, true);
    r.log.length = 0;
    r.voice.cut();
    expect(r.log).toContain("cut");
    expect(r.log).toContain("cut theirs");
  });
});

describe("the voices' files", () => {
  it("hands her lines over as soon as they are in, without waiting on the creature's, which come in after", async () => {
    let release: (() => void) | null = null;
    const theirs = new Promise<void>((r) => void (release = r));
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).includes("coldvoice")) await theirs;
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
    });
    const made = (seconds: number) => ({ numberOfChannels: 1, length: seconds * 48_000, sampleRate: 48_000, getChannelData: () => new Float32Array(seconds * 48_000), copyToChannel: () => undefined });
    vi.stubGlobal("OfflineAudioContext", class {
      decodeAudioData = async () => made(4);
      createBuffer = (_c: number, length: number) => made(length / 48_000);
    });
    try {
      const got = await loadHerLines(new AbortController().signal);
      // Hers are in (wherever the build has them); the creature's not yet.
      expect(got.creature?.every((b) => b === null)).toBe(true);
      release!();
      await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
      expect(got.creature?.some((b) => b !== null)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the creature's files as loaded", () => {
  it("fades the last's line over her scream's lead from its words' end, and the rest over `VOICE_RING` from their last sound", async () => {
    const RATE = 1000;
    vi.stubGlobal("fetch", async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    /** Each made buffer's channel as handed over (`copyToChannel`). */
    const made = (length: number) => {
      const b = { numberOfChannels: 1, length, sampleRate: RATE, kept: null as Float32Array | null, getChannelData: () => new Float32Array(length).fill(1), copyToChannel: (d: Float32Array) => void (b.kept = new Float32Array(d)) };
      return b;
    };
    vi.stubGlobal("OfflineAudioContext", class {
      decodeAudioData = async () => made(6 * RATE);
      createBuffer = (_c: number, length: number) => made(length);
    });
    try {
      const got = await loadHerLines(new AbortController().signal);
      for (let k = 0; k < 4 && got.creature?.some((b) => b === null); k++) await new Promise((r) => setTimeout(r, 0));
      const last = (got.creature?.[6] as unknown as { kept: Float32Array } | null)?.kept;
      expect(last).toBeTruthy();
      const words = creatureVoiced()[6]!;
      const lead = HER_MANIFEST[7]!.lead;
      // Kept to its words' end and her lead; whole at its words' end, half way down half way through her lead, nothing at its end.
      expect(last!.length).toBe(Math.round((words + lead) * RATE));
      expect(last![Math.round(words * RATE) - 2]).toBe(1);
      expect(last![Math.round((words + lead / 2) * RATE)]).toBeCloseTo(0.5, 1);
      expect(last![last!.length - 1]).toBeLessThan(0.01);
      // Line 6: from its last sound, `VOICE_RING` of fade.
      const six = (got.creature?.[5] as unknown as { kept: Float32Array }).kept;
      const sixEnd = CREATURE_MANIFEST[5]!.seconds - CREATURE_MANIFEST[5]!.tail;
      expect(six.length).toBe(Math.round((sixEnd + VOICE_RING) * RATE));
      expect(six[Math.round(sixEnd * RATE) - 2]).toBe(1);
      expect(six[Math.round((sixEnd + VOICE_RING / 2) * RATE)]).toBeCloseTo(0.5, 1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a visit's two captions, and the last's words", () => {
  const line = (seconds: number, name: string) => {
    const data = new Float32Array(Math.round(seconds * 100)).fill(0.6);
    return { duration: seconds, name, numberOfChannels: 1, length: data.length, sampleRate: 100, getChannelData: () => data } as unknown as AudioBuffer;
  };
  /** Visit `n` played frame by frame: when each caption was up, by the visit's clock. */
  function played(n: number) {
    const shown: { theirs: [number, number] | null; hers: [number, number] | null } = { theirs: null, hers: null };
    let t = 0;
    const files: HerFiles = { lines: HER_LINES.map((l) => line(2, l.file)), parts: [], creature: CREATURE_LINES.map((l) => line(4, l.file)) };
    const voice = createHerVoice(
      {
        speak: () => undefined,
        cut: () => undefined,
        caption: (w) => void (w === null ? shown.hers && (shown.hers[1] = t) : (shown.hers = [t, Infinity])),
        captionThey: (w) => void (w === null ? shown.theirs && (shown.theirs[1] = t) : (shown.theirs = [t, Infinity])),
        creature: { play: () => undefined, to: () => undefined, cut: () => undefined },
      },
      () => files,
    );
    voice.visit(n, {});
    for (; t < 12; t += 1 / 60) voice.step(1 / 60, true);
    return shown;
  }

  it("keeps the creature's caption up on its own line for its own line's length at visits 5 to 7, hers on hers for hers, both at once", () => {
    for (let n = 5; n <= 7; n++) {
      const [theirs, hers] = visitLines(n);
      const s = played(n);
      expect(s.theirs, `visit ${n}`).not.toBeNull();
      expect(s.hers, `visit ${n}`).not.toBeNull();
      // Each up from its first word for its own line's length (a frame either way).
      expect(Math.abs(s.theirs![0] - (theirs!.at + theirs!.lead)), `visit ${n}`).toBeLessThan(0.04);
      expect(Math.abs(s.theirs![1] - (theirs!.at + theirs!.seconds)), `visit ${n}`).toBeLessThan(0.04);
      expect(Math.abs(s.hers![0] - (hers!.at + hers!.lead)), `visit ${n}`).toBeLessThan(0.04);
      expect(Math.abs(s.hers![1] - (hers!.at + hers!.seconds - hers!.tail)), `visit ${n}`).toBeLessThan(0.04);
      // Both up together where hers comes in over its line.
      if (n < 7) expect(s.hers![0], `visit ${n}`).toBeLessThan(s.theirs![1]);
    }
  });

  it("starts her scream at the last as the creature's spoken words end (its file's `voiced`), not after its room's ring", () => {
    const voiced = creatureVoiced();
    expect(CREATURE_MANIFEST[6]!.voiced).toBeGreaterThan(CREATURE_MANIFEST[6]!.lead);
    expect(voiced[6]).toBeCloseTo(CREATURE_MANIFEST[6]!.voiced as number, 9);
    expect(voiced[6]!).toBeLessThan(CREATURE_MANIFEST[6]!.seconds - CREATURE_MANIFEST[6]!.tail);
    expect(WORDS_FROM).toBe(7);
    expect(visitLines(7)[1]!.at).toBeCloseTo(voiced[6]!, 9);
    for (const n of [5, 6]) expect(visitLines(n)[1]!.at).toBe(OVER_AT);
  });

  it("gives the creature's line its own level back once her reaction over it has ended", () => {
    const log: string[] = [];
    const files: HerFiles = { lines: HER_LINES.map((l) => line(2, l.file)), parts: [], creature: CREATURE_LINES.map((l) => line(6, l.file)) };
    const voice = createHerVoice(
      { speak: () => undefined, cut: () => undefined, caption: () => undefined, creature: { play: (_b, l) => void log.push(`play ${l}`), to: (l) => void log.push(`to ${l}`), cut: () => undefined } },
      () => files,
    );
    voice.visit(6, { creature: () => 0.5, her: () => ({ level: 0.4, creature: 0.2 }) });
    for (let t = 0; t < 6; t += 1 / 60) voice.step(1 / 60, true);
    expect(log).toEqual(["play 0.5", "to 0.2", "to 0.5"]);
  });
});

describe("the last's line and her scream", () => {
  it("plays the last's line to its spoken words' end and its room's ring on over her scream's lead, nothing of it left at her first sound", () => {
    const t = creatureTable();
    const words = creatureVoiced()[6]!;
    const lead = HER_MANIFEST[7]!.lead;
    expect(lead).toBeCloseTo(0.13, 9);
    expect(t[6]!.seconds).toBeCloseTo(words + lead, 9);
    // Her scream comes at its words' end: its first sound where the ring has faded to nothing.
    const [theirs, hers] = visitLines(7);
    expect(hers!.at + hers!.lead).toBeCloseTo(theirs!.seconds, 9);
    // The rest as before: to their last sound and the ring.
    for (let i = 0; i < 6; i++) expect(t[i]!.seconds, `line ${i + 1}`).toBeCloseTo(Math.min(CREATURE_MANIFEST[i]!.seconds, CREATURE_MANIFEST[i]!.seconds - CREATURE_MANIFEST[i]!.tail + VOICE_RING), 9);
  });

  it("levels her reaction with what of the creature's line still sounds from her first sound on, to its played end", () => {
    const asked: number[] = [];
    // The creature's files: loud to 0.5 s, then a ring at 0.3 of it to their end.
    const theirs = (seconds: number) => {
      const data = new Float32Array(Math.round(seconds * 100)).map((_, i) => (i < 50 ? 0.8 : 0.24));
      return { duration: seconds, numberOfChannels: 1, length: data.length, sampleRate: 100, getChannelData: () => data } as unknown as AudioBuffer;
    };
    const flat = { duration: 2, numberOfChannels: 1, length: 200, sampleRate: 100, getChannelData: () => new Float32Array(200).fill(0.5) } as unknown as AudioBuffer;
    const files: HerFiles = { lines: HER_LINES.map(() => flat), parts: [], creature: CREATURE_LINES.map(() => theirs(6)) };
    const voice = createHerVoice(
      { speak: () => undefined, cut: () => undefined, caption: () => undefined, creature: { play: () => undefined, to: () => undefined, cut: () => undefined } },
      () => files,
    );
    for (const n of [6, 7]) {
      voice.visit(n, { her: (_p, _l, over) => (asked.push(over === null ? -1 : over.after), { level: 1 }) });
      for (let t = 0; t < 5; t++) voice.step(1, true);
    }
    // At 6 her sound comes while its ring still sounds; at 7 its line has ended (its words and the ring) before her first sound.
    expect(asked[0]).toBeCloseTo(0.3, 6);
    expect(asked[1] === -1 || asked[1] === 0).toBe(true);
  });
});
