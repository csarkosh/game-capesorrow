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

/**
 * One line of the table. `at` is when its file starts (when the voice is started); `lead` and `tail` are the quiet before its first
 * word and after its last, inside the file. Its first word is heard at `at + lead`, its last ends at `at + seconds - tail`.
 */
export type Line = { readonly file: string; readonly words: string; readonly at: number; readonly seconds: number; readonly lead: number; readonly tail: number };

/** One entry of a lines manifest (`drivein.lines.json`: ids `detective.NN`; `coldline.lines.json`: `her.NN`), written by `tools/audio/cutLines.py`. */
export type ManifestEntry = { readonly file: string; readonly id: string; readonly seconds: number; readonly lead: number; readonly tail: number; readonly sha256: string; readonly paragraphEnds: boolean };

/** What is wrong with a manifest for these sentences, or null: the count, and every entry's `seconds` (above 0) and `lead` and `tail` (not below 0), all finite. */
export function manifestProblem(manifest: readonly ManifestEntry[], words: readonly string[]): string | null {
  if (!Array.isArray(manifest)) return "the lines' manifest is not a list";
  if (manifest.length !== words.length) return `the lines' manifest has ${manifest.length} entries for ${words.length} sentences`;
  for (let i = 0; i < manifest.length; i++) {
    const m = manifest[i] as Partial<ManifestEntry> | null;
    const ok = (v: unknown, min: number, strict: boolean): boolean => typeof v === "number" && Number.isFinite(v) && (strict ? v > min : v >= min);
    if (!m || typeof m.file !== "string" || !ok(m.seconds, 0, true) || !ok(m.lead, 0, false) || !ok(m.tail, 0, false)) {
      return `the lines' manifest entry ${i + 1} has a bad file, seconds, lead or tail`;
    }
  }
  return null;
}

/**
 * The table from a manifest and the sentences' words. The first word is heard `LEAD_IN_S` after the cut. The break heard between one
 * sentence's last word and the next one's first is exactly the gap (`SENTENCE_GAP_S` after a full stop, `PARAGRAPH_GAP_S` at a blank
 * line), the files' own quiet counting toward it; where that quiet already exceeds the gap the next file starts as the last ends:
 * files never overlap and no word is cut. An empty manifest is an empty table; a manifest with a bad count or a bad entry is a
 * mistake that gives an empty table and one console warning, never a throw (a bad file may not take down the page).
 */
export function buildLines(manifest: readonly ManifestEntry[], words: readonly string[]): readonly Line[] {
  if (manifest.length === 0) return [];
  const problem = manifestProblem(manifest, words);
  if (problem !== null) {
    console.warn(`${problem}; the drive in has no voice.`);
    return [];
  }
  const lines: Line[] = [];
  let at = LEAD_IN_S - manifest[0]!.lead;
  for (let i = 0; i < manifest.length; i++) {
    const m = manifest[i]!;
    lines.push({ file: m.file, words: words[i]!, at, seconds: m.seconds, lead: m.lead, tail: m.tail });
    const next = manifest[i + 1];
    if (next) {
      const gap = m.paragraphEnds ? PARAGRAPH_GAP_S : SENTENCE_GAP_S;
      at = at + m.seconds + Math.max(0, gap - m.tail - next.lead);
    }
  }
  return lines;
}

/** The hand-over's time: `HANDOVER_AFTER_S` after the last line's last word ends (with no lines, the lead-in plus it). */
export function handoverOf(lines: readonly Line[]): number {
  const last = lines[lines.length - 1];
  return last ? last.at + last.seconds - last.tail + HANDOVER_AFTER_S : LEAD_IN_S + HANDOVER_AFTER_S;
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
