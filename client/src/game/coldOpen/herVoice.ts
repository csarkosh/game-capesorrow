/**
 * Her voice in the cold open: her lines (`herLines.ts`) spoken when the scene asks, each by the drive in's cue player (`../driveIn/cues.ts`)
 * on a clock of its own, so its caption stands from its first word to its last, and a pause cuts it and play speaks it again from its
 * start, as the drive in's lines are.
 *
 * - **The opening** is one file cut at its marks into four parts (`herParts`), each a line of one cue player under the one caption: a
 *   pause speaks again only the part it cut (never more than a few seconds), and its clock (`current`) is what the opening's looks and its
 *   hand-over follow (`coldSide.ts`), so they keep to her words through any pause, and through a stall, since the clock is stepped by the
 *   frame's whole time as her voice plays on. A gap of over `VOICE_GAP` with no frame is a pause nobody saw: the part is spoken again.
 * - **`say`**: a line now, at the level it is given for its file's own peak and lead (`herLevel`, so that a line after a hit and the rest
 *   never sum over the scene's ceiling); a line still under way is cut first. A line whose file did not load is not spoken, and its
 *   caption still comes.
 * - **`hit`**: the hit takes the frame: the line under way is cut at once (`cutLine`), never spoken again, and its caption goes with it.
 * - **The files** are fetched and decoded as the side is made (`loadHerLines`, on an offline context: the session's own bus may still be
 *   locked), each a null where it did not arrive, and the opening's cut into its parts there.
 */
import { createCues, type Cues } from "../driveIn/cues.js";
import { loadLines, type Line, type ManifestEntry } from "../driveIn/lines.js";
import { HER_LINES, HER_MANIFEST, herLineUrl, type HerLineId } from "./herLines.js";

/** Where her voice goes: the engine's speech (`speak`, `cutSpeech`) and the HUD's caption. */
export type HerOut = { speak(buffer: AudioBuffer, level: number): void; cut(): void; caption(words: string | null): void };

/** Her files: one a line (a null for one that did not arrive), and the opening's cut into its parts (none where it did not). */
export type HerFiles = { readonly lines: readonly (AudioBuffer | null)[]; readonly parts: readonly AudioBuffer[] };

/** A gap between two frames longer than this is a pause nobody saw: the part under way is spoken again (s). */
export const VOICE_GAP = 1;

export type HerVoice = {
  /** Her line `id` now, at `levelFor` its file's peak and lead (none: full); the line under way cut first. */
  say(id: HerLineId, levelFor?: (peak: number, lead: number) => number): void;
  /** The hit takes the frame: the line under way cut, and its caption gone. */
  hit(): void;
  /** A frame: its whole seconds, and whether it is played (a frame not played pauses the line, and play speaks its part again). */
  step(dt: number, playing: boolean): void;
  /** The line under way and its clock (s from its start, stepped back where a part is spoken again), or null. */
  current(): { readonly id: HerLineId; readonly time: number } | null;
  /** Whether her line `id` is in the build (its manifest's entry). */
  has(id: HerLineId): boolean;
  /** Her voice stopped, and no caption: the scene's end. */
  end(): void;
};

/** Each of her lines as the cue player takes one: from 0 on its own clock, its words its caption. */
export function herTable(manifest: readonly ManifestEntry[] = HER_MANIFEST): readonly (Line | null)[] {
  return HER_LINES.map((l, i) => {
    const m = manifest[i];
    if (m === undefined || !(m.seconds > 0)) return null;
    return { file: l.file, words: l.caption, at: 0, seconds: m.seconds, lead: m.lead, tail: m.tail };
  });
}

/**
 * The opening's line as its parts: its file from its start and from each of its marks (where "What?", "And why" and "Something's"
 * begin), each to the next, all under the one caption; its lead the first's, its tail the last's. Null where it is not in the build.
 */
export function herParts(table: readonly (Line | null)[] = herTable(), marks: readonly number[] = HER_LINES[0]?.marks ?? []): Line[] | null {
  const whole = table[0];
  if (whole === null || whole === undefined) return null;
  const starts = [0, ...marks.filter((m) => m > 0 && m < whole.seconds)];
  return starts.map((at, k) => {
    const end = starts[k + 1] ?? whole.seconds;
    return { file: whole.file, words: whole.words, at, seconds: end - at, lead: k === 0 ? whole.lead : 0, tail: k === starts.length - 1 ? whole.tail : 0 };
  });
}

/** When her opening line's last word ends, seconds from its start (null where its file is not in the build). */
export function openingEnds(manifest: readonly ManifestEntry[] = HER_MANIFEST): number | null {
  const m = manifest[0];
  return m === undefined ? null : m.seconds - m.tail;
}

/** The largest magnitude of a buffer's samples. */
export function peakOf(buffer: Pick<AudioBuffer, "numberOfChannels" | "getChannelData">): number {
  let top = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i] as number));
  }
  return top;
}

export function createHerVoice(out: HerOut, files: () => HerFiles, table: readonly (Line | null)[] = herTable(), parts: readonly Line[] | null = herParts(table)): HerVoice {
  let cues: Cues | null = null;
  let under: HerLineId | null = null;
  let paused = false;
  const peaks = new WeakMap<AudioBuffer, number>();
  /** The line under way's player let go: its voice cut and its caption down. */
  const end = (): void => {
    const c = cues;
    cues = null;
    under = null;
    c?.end();
  };
  return {
    say(id, levelFor) {
      const i = HER_LINES.findIndex((l) => l.id === id);
      const line = table[i];
      if (line === undefined || line === null) return;
      end();
      const opening = i === 0 && parts !== null;
      const made = createCues(opening ? parts : [line], {
        speak(k) {
          const f = files();
          // The opening's part, or its whole file where it was not cut (its first part only); a line's own file.
          const buffer = opening ? (f.parts[k] ?? (k === 0 && f.parts.length === 0 ? f.lines[0] : null) ?? null) : (f.lines[i] ?? null);
          if (buffer === null) return;
          let level = 1;
          if (levelFor !== undefined) {
            let peak = peaks.get(buffer);
            if (peak === undefined) {
              peak = peakOf(buffer);
              peaks.set(buffer, peak);
            }
            level = levelFor(peak, line.lead);
          }
          out.speak(buffer, level);
        },
        cut: () => out.cut(),
        // A player let go says nothing more after its own end, which takes its caption down.
        caption: (words) => out.caption(words),
      });
      cues = made;
      under = id;
      paused = false;
      made.step(0);
    },
    hit() {
      const c = cues;
      if (c === null) return;
      c.cutLine();
      // Its caption goes with it: the words she never finished are not left over the hit.
      end();
    },
    step(dt, playing) {
      const c = cues;
      if (c === null) return;
      if (!playing) {
        if (!paused) c.pause();
        paused = true;
        return;
      }
      if (paused || dt > VOICE_GAP) {
        // Back from a pause, or from a gap nobody saw: the part it cut is spoken again from its start.
        if (!paused) c.pause();
        paused = false;
        c.resume();
        return;
      }
      c.step(dt);
      if (c.done()) end();
    },
    current: () => (cues === null || under === null ? null : { id: under, time: cues.time() }),
    has: (id) => (table[HER_LINES.findIndex((l) => l.id === id)] ?? null) !== null,
    end,
  };
}

/**
 * Her lines' files fetched and decoded on a context that needs no person's action, a null for one that did not arrive, never a throw;
 * and the opening's cut at its parts (`herParts`) on that context.
 */
export function loadHerLines(signal: AbortSignal, table: readonly (Line | null)[] = herTable()): Promise<HerFiles> {
  const lines = table.filter((l): l is Line => l !== null);
  let ctx: OfflineAudioContext | null = null;
  const context = (): OfflineAudioContext => (ctx ??= new OfflineAudioContext(1, 1, 48_000));
  return loadLines(
    lines,
    async (file) => {
      const url = herLineUrl(file);
      if (url === null) throw new Error(`${file} is not in the build`);
      const got = await fetch(url, { signal });
      if (!got.ok) throw new Error(`${file}: ${got.status}`);
      return got.arrayBuffer();
    },
    (bytes) => context().decodeAudioData(bytes),
  ).then((got) => {
    // Back in the order of her lines, a null where a line has no file.
    let k = 0;
    const all = table.map((l) => (l === null ? null : (got[k++] ?? null)));
    const whole = all[0] ?? null;
    const cut = herParts(table);
    const out: AudioBuffer[] = [];
    if (whole !== null && cut !== null) {
      for (const p of cut) {
        const from = Math.round(p.at * whole.sampleRate);
        const to = Math.min(whole.length, Math.round((p.at + p.seconds) * whole.sampleRate));
        const part = context().createBuffer(whole.numberOfChannels, Math.max(1, to - from), whole.sampleRate);
        for (let c = 0; c < whole.numberOfChannels; c++) part.copyToChannel(whole.getChannelData(c).subarray(from, to), c);
        out.push(part);
      }
    }
    return { lines: all, parts: out };
  });
}
