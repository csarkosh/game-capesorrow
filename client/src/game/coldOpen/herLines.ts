/**
 * Her eight spoken lines in the cold open: the opening, as she steps out, and one after each of the creature's seven lines (her reaction,
 * from the moment its line ends: `herVoice.ts`). Each is one recorded
 * sound file in `assets/audio` (the reaction before its words, inside the same file); `coldline.lines.json` holds each file's length
 * and the quiet inside it before its first sound and after its last. The words here are what is spoken, as captions, with no stage
 * direction; they and the manifest's ids (`her.01` to `her.08`, in this order) are what the game's translations key on.
 */
import type { ManifestEntry } from "../driveIn/lines.js";

export type HerLineId = "opening" | "v1" | "v2" | "v3" | "v4" | "v5" | "v6" | "v7";

export type HerLine = {
  readonly id: HerLineId;
  readonly file: string;
  readonly caption: string;
  /** The seconds within the file where "What?", "And why" and "Something's" begin (the opening only). */
  readonly marks?: readonly number[];
};

export const HER_LINES: readonly HerLine[] = [
  {
    id: "opening",
    file: "coldline.01.mp3",
    caption: "Wait. ...What? Why are the windows red? And why is it so blue and cold? Something's really really wrong, I just need to get home.",
    // Where the sound begins after each of the file's long quiet gaps (0.32 to 0.89 s, 3.58 to 4.74 s, 7.28 to 8.41 s): `cutLines.py --gaps`.
    marks: [0.9, 4.75, 8.59],
  },
  { id: "v1", file: "coldline.02.mp3", caption: "Oh my God. What is that?" },
  { id: "v2", file: "coldline.03.mp3", caption: "It's closer. No. No, it's following me." },
  { id: "v3", file: "coldline.04.mp3", caption: "Please. Please, leave me alone." },
  { id: "v4", file: "coldline.05.mp3", caption: "Home. Just get home. Just get home, just get home..." },
  { id: "v5", file: "coldline.06.mp3", caption: "Stay away from me!" },
  { id: "v6", file: "coldline.07.mp3", caption: "No, no, no, no..." },
  { id: "v7", file: "coldline.08.mp3", caption: "No!" },
];

const MANIFEST = import.meta.glob("../../../assets/audio/coldline.lines.json", { import: "default", eager: true }) as Record<string, ManifestEntry[]>;

/** The manifest of her files, in the order of `HER_LINES`: empty where it is not in the build. */
export const HER_MANIFEST: readonly ManifestEntry[] = Object.values(MANIFEST)[0] ?? [];

const URLS = import.meta.glob("../../../assets/audio/coldline.*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The hashed address of one of her files, or null where it is not in the build. */
export function herLineUrl(file: string): string | null {
  for (const key of Object.keys(URLS)) if (key.endsWith(`/${file}`)) return URLS[key] ?? null;
  return null;
}
