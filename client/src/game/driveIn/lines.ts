/**
 * The drive in's spoken lines and their one timing table: each sentence's file, its words, when it starts and how long it runs.
 * The captions, the cue player and the self-drive's hand-over all read this table, never the audio, so a missing file changes nothing
 * else. The files and `drivein.lines.json` are found by glob (as the title film's are): until they are committed the list is empty,
 * the scene has no voice, and nothing fetches or fails.
 */
import { DRIVE_IN_SENTENCES } from "../words.js";

/** The seconds from the cut to the first sentence. */
export const LEAD_IN_S = 2;
/** The quiet after a full stop. */
export const SENTENCE_GAP_S = 0.5;
/** The quiet at a blank line. */
export const PARAGRAPH_GAP_S = 1.3;
/** From the last sentence's end to the hand-over. */
export const HANDOVER_AFTER_S = 0.5;
/** The most seconds of replay a pause may spend in all (a sentence cut by a pause is spoken again from its start). */
export const REPLAY_BUDGET_S = 8;

export type Line = { readonly file: string; readonly words: string; readonly at: number; readonly seconds: number };

/** One entry of `drivein.lines.json`, written by `tools/audio/cutLines.py`. */
export type ManifestEntry = { readonly file: string; readonly seconds: number; readonly sha256: string; readonly paragraphEnds: boolean };

/**
 * The table from a manifest and the sentences' words: `at` is the lead-in plus the lengths and breaks before it. An empty manifest is
 * an empty table. A manifest that does not have one entry per sentence is a mistake and throws.
 */
export function buildLines(manifest: readonly ManifestEntry[], words: readonly string[]): readonly Line[] {
  if (manifest.length === 0) return [];
  if (manifest.length !== words.length) throw new Error(`the lines' manifest has ${manifest.length} entries for ${words.length} sentences`);
  const lines: Line[] = [];
  let at = LEAD_IN_S;
  for (let i = 0; i < manifest.length; i++) {
    const m = manifest[i]!;
    lines.push({ file: m.file, words: words[i]!, at, seconds: m.seconds });
    at = at + m.seconds + (m.paragraphEnds ? PARAGRAPH_GAP_S : SENTENCE_GAP_S);
  }
  return lines;
}

/** The hand-over's time: the last line's end plus `HANDOVER_AFTER_S` (with no lines, the lead-in plus it). */
export function handoverOf(lines: readonly Line[]): number {
  const last = lines[lines.length - 1];
  return last ? last.at + last.seconds + HANDOVER_AFTER_S : LEAD_IN_S + HANDOVER_AFTER_S;
}

const MANIFEST = import.meta.glob("../../../assets/audio/drivein.lines.json", { import: "default", eager: true }) as Record<string, ManifestEntry[]>;
const URLS = import.meta.glob("../../../assets/audio/drivein.*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>;

const manifest: readonly ManifestEntry[] = Object.values(MANIFEST)[0] ?? [];

/** The lines, in order: empty until the files and their manifest are committed. */
export const DRIVE_LINES: readonly Line[] = buildLines(manifest, DRIVE_IN_SENTENCES);

/** The time of the hand-over, from the table. */
export const HANDOVER_S: number = handoverOf(DRIVE_LINES);

/** The hashed address of a line's file, or null where it is not in the build. */
export function lineUrl(file: string): string | null {
  for (const key of Object.keys(URLS)) if (key.endsWith(`/${file}`)) return URLS[key]!;
  return null;
}

/**
 * Fetches and decodes every line's file at once. A failed fetch or decode is `null` for that line, never a throw, so a line that did
 * not arrive is a silent one whose caption still comes on time.
 */
export async function loadLines<B>(
  lines: readonly Line[],
  fetchBytes: (file: string) => Promise<ArrayBuffer>,
  decode: (bytes: ArrayBuffer) => Promise<B>,
): Promise<readonly (B | null)[]> {
  return Promise.all(
    lines.map(async (line) => {
      try {
        return await decode(await fetchBytes(line.file));
      } catch {
        return null;
      }
    }),
  );
}
