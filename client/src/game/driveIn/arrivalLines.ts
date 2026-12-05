/**
 * The detective's two lines after the drive in's hand-over, in its voice: on reaching town, that he should check in (`ARRIVE`), and on
 * heading away from the lodging, that it can wait (`WAIT`). Each is said alone, from its file's start (`at` 0), and its caption stands
 * until its last word ends. The files and `arrival.lines.json` (written by `tools/audio/cutLines.py --prefix arrival`) are found by glob,
 * as the drive in's are: until they are committed the lines are captions alone, `CAPTION_ONLY_S` each, and nothing is fetched.
 */
import { ARRIVAL_SAID, WAIT_SAID } from "../words.js";
import { manifestProblem, type Line, type ManifestEntry } from "./lines.js";

/** The lines' places in the table. */
export const ARRIVE = 0, WAIT = 1;
/** How long a line with no file stands as a caption, seconds. */
export const CAPTION_ONLY_S = 3;
/** The words, in the table's order. */
export const SAID_WORDS: readonly string[] = [ARRIVAL_SAID, WAIT_SAID];

/**
 * From a whole manifest each line's file, length and quiet, `at` 0; else captions alone (file "", `CAPTION_ONLY_S`, no quiet). An empty
 * manifest is no mistake; a manifest with a bad count or a bad entry gives captions alone and one console warning, never a throw.
 */
export function saidLines(manifest: readonly ManifestEntry[], words: readonly string[]): readonly Line[] {
  const problem = manifest.length === 0 ? null : manifestProblem(manifest, words);
  if (problem !== null) console.warn(`${problem}; the detective's lines in town are captions alone.`);
  if (manifest.length === 0 || problem !== null) return words.map((w) => ({ file: "", words: w, at: 0, seconds: CAPTION_ONLY_S, lead: 0, tail: 0 }));
  return manifest.map((m, i) => ({ file: m.file, words: words[i]!, at: 0, seconds: m.seconds, lead: m.lead, tail: m.tail }));
}

const MANIFEST = import.meta.glob("../../../assets/audio/arrival.lines.json", { import: "default", eager: true }) as Record<string, ManifestEntry[]>;
const URLS = import.meta.glob("../../../assets/audio/arrival.*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The arrival and the wait: from their files once committed, captions alone until then. */
export const SAID_LINES: readonly Line[] = saidLines(Object.values(MANIFEST)[0] ?? [], SAID_WORDS);

/** The hashed address of a line's file, or null where it is not in the build (a caption alone has none). */
export function saidUrl(file: string): string | null {
  if (file === "") return null;
  for (const key of Object.keys(URLS)) if (key.endsWith(`/${file}`)) return URLS[key]!;
  return null;
}
