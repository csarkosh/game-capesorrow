/**
 * Her voice in the cold open: her lines (`herLines.ts`) spoken when the scene asks, each by the drive in's cue player (`../driveIn/cues.ts`)
 * on a clock of its own, so its caption stands from its first word to its last, a pause cuts it and play speaks it again from its start,
 * as the drive in's lines are.
 *
 * - **`say`**: a line now, at the level it is given for its file's own peak (`herLevel`, so that a line after a hit and the hit never sum
 *   over the scene's ceiling); a line still under way is cut first. A line whose file did not load is not spoken, and its caption still
 *   comes.
 * - **`hit`**: the hit takes the frame: the line under way is cut at once (`cutLine`), never spoken again, and its caption goes with it.
 *   The side calls it, and then the hit, in the same frame.
 * - **The files** are fetched and decoded as the side is made (`loadHerLines`, on an offline context: the session's own bus may still be
 *   locked), each a null where it did not arrive; each file's peak is read once, as it is first spoken.
 */
import { createCues, type Cues } from "../driveIn/cues.js";
import { loadLines, type Line, type ManifestEntry } from "../driveIn/lines.js";
import { HER_LINES, HER_MANIFEST, herLineUrl, type HerLineId } from "./herLines.js";

/** Where her voice goes: the engine's speech (`speak`, `cutSpeech`) and the HUD's caption. */
export type HerOut = { speak(buffer: AudioBuffer, level: number): void; cut(): void; caption(words: string | null): void };

export type HerVoice = {
  /** Her line `id` now, at `levelFor` its file's peak (none: full); the line under way cut first. */
  say(id: HerLineId, levelFor?: (peak: number) => number): void;
  /** The hit takes the frame: the line under way cut, and its caption gone. */
  hit(): void;
  /** A frame: its seconds, and whether it is played (a frame not played pauses the line, and play speaks it again). */
  step(dt: number, playing: boolean): void;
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

export function createHerVoice(out: HerOut, buffers: () => readonly (AudioBuffer | null)[], table: readonly (Line | null)[] = herTable()): HerVoice {
  let cues: Cues | null = null;
  let paused = false;
  const peaks = new Map<number, number>();
  /** The line under way's player let go: its voice cut and its caption down. */
  const end = (): void => {
    const c = cues;
    cues = null;
    c?.end();
  };
  return {
    say(id, levelFor) {
      const i = HER_LINES.findIndex((l) => l.id === id);
      const line = table[i];
      if (line === undefined || line === null) return;
      end();
      const made = createCues([line], {
        speak() {
          const buffer = buffers()[i] ?? null;
          if (buffer === null) return;
          let peak = peaks.get(i);
          if (peak === undefined) {
            peak = peakOf(buffer);
            peaks.set(i, peak);
          }
          out.speak(buffer, levelFor === undefined ? 1 : levelFor(peak));
        },
        cut: () => out.cut(),
        // A player let go says nothing more after its own end, which takes its caption down.
        caption: (words) => out.caption(words),
      });
      cues = made;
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
      if (paused) {
        paused = false;
        c.resume();
      }
      c.step(dt);
      if (c.done()) {
        cues = null;
        c.end();
      }
    },
    end,
  };
}

/** Her lines' files fetched and decoded on a context that needs no person's action; a null for one that did not arrive, never a throw. */
export function loadHerLines(signal: AbortSignal, table: readonly (Line | null)[] = herTable()): Promise<readonly (AudioBuffer | null)[]> {
  const lines = table.filter((l): l is Line => l !== null);
  let ctx: OfflineAudioContext | null = null;
  return loadLines(
    lines,
    async (file) => {
      const url = herLineUrl(file);
      if (url === null) throw new Error(`${file} is not in the build`);
      const got = await fetch(url, { signal });
      if (!got.ok) throw new Error(`${file}: ${got.status}`);
      return got.arrayBuffer();
    },
    (bytes) => (ctx ??= new OfflineAudioContext(1, 1, 48_000)).decodeAudioData(bytes),
  ).then((got) => {
    // Back in the order of her lines, a null where a line has no file.
    let k = 0;
    return table.map((l) => (l === null ? null : (got[k++] ?? null)));
  });
}
