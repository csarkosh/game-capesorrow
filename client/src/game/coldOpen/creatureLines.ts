/**
 * The creature's seven spoken lines in the cold open, one a visit, played from the visit's beat (the view reaching its head): a laugh at
 * the first, third and fifth, a few words at the rest. Each is one recorded sound file in `assets/audio` (`coldvoice.NN.mp3`);
 * `coldvoice.lines.json` holds each file's length, the quiet inside it before its first sound and after its last, and where its spoken
 * words end (`voiced`, before the ring of its room). The words here are
 * the captions, a laugh's "(laughs)"; they and the manifest's ids (`monster.01` to `monster.07`, in this order) are what the game's
 * translations key on.
 */
import type { ManifestEntry } from "../driveIn/lines.js";

export type CreatureLine = { readonly file: string; readonly caption: string };

/** The caption of a line that is a laugh. */
export const LAUGH_CAPTION = "(laughs)";

export const CREATURE_LINES: readonly CreatureLine[] = [
  { file: "coldvoice.01.mp3", caption: LAUGH_CAPTION },
  { file: "coldvoice.02.mp3", caption: "Almost home now..." },
  { file: "coldvoice.03.mp3", caption: LAUGH_CAPTION },
  { file: "coldvoice.04.mp3", caption: "I see you." },
  { file: "coldvoice.05.mp3", caption: LAUGH_CAPTION },
  { file: "coldvoice.06.mp3", caption: "I always see you, little one." },
  { file: "coldvoice.07.mp3", caption: "Found you." },
];

/** A file of the creature's as its manifest has it: with where its spoken words end (`voiced`, seconds), before its room's ring. */
export type CreatureEntry = ManifestEntry & { readonly voiced?: number };

const MANIFEST = import.meta.glob("../../../assets/audio/coldvoice.lines.json", { import: "default", eager: true }) as Record<string, CreatureEntry[]>;

/** The manifest of its files, in the order of `CREATURE_LINES`: empty where it is not in the build. */
export const CREATURE_MANIFEST: readonly CreatureEntry[] = Object.values(MANIFEST)[0] ?? [];

const URLS = import.meta.glob("../../../assets/audio/coldvoice.*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The hashed address of one of its files, or null where it is not in the build. */
export function creatureLineUrl(file: string): string | null {
  for (const key of Object.keys(URLS)) if (key.endsWith(`/${file}`)) return URLS[key] ?? null;
  return null;
}
