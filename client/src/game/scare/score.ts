/**
 * A scare's score: what the screen does, frame by frame, over a scene's last seconds, as plain records (a scene writes its own; the
 * player, `player.ts`, plays it; the layers, `layers.ts`, draw it). It knows nothing of any scene: anchors and sounds are names the scene
 * gives.
 *
 * - **Sections**, each with an **anchor** (an event of the scene, by name: the scene says when it comes) and its **cues**. Sections are
 *   listed in the order their anchors come: where two have a state on the same frame, the later one's is shown; when a later one's anchor
 *   comes, every earlier section is over.
 * - **A cue** starts `at` a frame (a thirtieth of a second, `SCARE_FPS`) from its anchor, negative where the scene knows the anchor ahead,
 *   and runs its **states**, one a frame. Cues are in order and never overlap. The last cue of a section may be `held`: its last state
 *   stays on screen from its frame on, and that frame is the section's end.
 * - **A state** is what the screen is for its frame: `{}` the game's picture as it is; `tint` (a colour, `#rrggbb`: the picture turned to
 *   it, keeping its light: the hue blend); `clip` (a position in the clip, 0 to 1) with its `opacity`, `bright` (its light times this),
 *   `scale`, `dx` and `dy` (shares of the picture's width and height) and `mirror`; `bright` with no clip raises the picture's own light;
 *   `tear` (a few bands of the picture shifted sideways: the game's, and the clip's where it shows); `black`; `solid` (the clip on black, the game not seen);
 *   `static` (0 to 1: a full-frame field of white television static at that brightness, a new pattern every frame, the game not seen),
 *   with the clip screened over it, or, with `dark`, drawn as darkness on it (the static times the clip's inverse: the lit figure a dark
 *   one in the bright field, the clip's black letting the static through); `pattern` (0 to 1: a position through the patterned
 *   static, `pattern.ts`: mirrored white static through two turning gratings, coarse to fine, flipped on some frames, shut like a picture
 *   tube at its end; drawn alone, over black, the game not seen, new every frame) with its `turn` (the pattern's own frame count, which
 *   turns its gratings and sets its flip); `sound` (a name and a level, 0 to 1, or a list of up to
 *   `SOUNDS_MOST` of them: the scene's table of sounds plays each, in order, as the frame comes); `duck` (0 to 1: the scene's own sound
 *   held at that share for the frame, whole again on the next frame without it); and `gain` (a name and a level, 0 to 1: a gain of the
 *   scene's own held at that level from the frame, set to nothing on the next frame without it: a cut that must hold, whatever frames
 *   the screen skips).
 * - **The picture distorted**, the game's picture still seen: `split` (a share of the width: the picture's red moved one way and its blue
 *   the other, the green where it was), `snow` (0 to 1: white static screened over the picture, a new pattern every frame), `edge` (0 to
 *   1: the picture's edges darkened); a `tear` tears the split picture as it tears the tint's.
 * - **A loop** (`loop` on a section): its frames from its anchor (its first cue at 0) to its end, over and over, until a later anchor
 *   comes; it holds nothing and never ends of itself. **A gate** (`gate`, a name): the section is shown only while the scene holds that
 *   gate open (`player.ts`), and nothing of it otherwise, its frames counted on all the same.
 * - **`calm`**: the score again for a player who prefers reduced motion, chosen by the player's caller. Every score has one: a scene that
 *   flickers must say what it does instead.
 *
 * It is validated once (`checkScore`, `makeScore`, which refuses the whole of it) and resolved then to a table: for each section, a look
 * (`ScareLook`) for each frame from its first to its end, so that playing it is reading a table.
 */

/** Frames a second: a cue's `at` and a state's run are counted in these. */
export const SCARE_FPS = 30;

export type ScareSound = { readonly name: string; readonly level: number };

export type ScareState = {
  readonly tint?: string;
  readonly clip?: number;
  readonly opacity?: number;
  readonly bright?: number;
  readonly scale?: number;
  readonly dx?: number;
  readonly dy?: number;
  readonly mirror?: boolean;
  readonly tear?: boolean;
  readonly black?: boolean;
  readonly solid?: boolean;
  readonly static?: number;
  readonly dark?: boolean;
  readonly pattern?: number;
  readonly turn?: number;
  readonly sound?: ScareSound | readonly ScareSound[];
  readonly duck?: number;
  readonly gain?: ScareSound;
  readonly split?: number;
  readonly snow?: number;
  readonly edge?: number;
};

export type ScareCue = { readonly at: number; readonly states: readonly ScareState[]; readonly held?: boolean };
export type ScareSection = { readonly name: string; readonly anchor: string; readonly cues: readonly ScareCue[]; readonly loop?: boolean; readonly gate?: string };
export type ScareScore = { readonly sections: readonly ScareSection[]; readonly calm: readonly ScareSection[] };

/** A state as it is drawn: every field filled. */
export type ScareLook = {
  readonly tint: string | null;
  /** The clip's position, 0 to 1; -1 for none. */
  readonly clip: number;
  readonly opacity: number;
  readonly bright: number;
  readonly scale: number;
  readonly dx: number;
  readonly dy: number;
  readonly mirror: boolean;
  /** The tear: per band its top, bottom (shares of the height) and shift (a share of the width); null where not torn. */
  readonly bands: Float64Array | null;
  /** The tint's `clip-path` where torn and the game's picture cannot be read: its edge shifted in the bands; null where not torn. */
  readonly tintPath: string | null;
  /** The grey that raises the picture's own light where a state with no clip is brighter (`bright` over 1); null otherwise. */
  readonly light: string | null;
  readonly black: boolean;
  readonly solid: boolean;
  /** The static's brightness, 0 for none; and whether the clip is drawn dark on it. */
  readonly static: number;
  readonly dark: boolean;
  /** The patterned static's position through it, 0 to 1 (-1 for none), and its turn. */
  readonly pattern: number;
  readonly turn: number;
  /** Which of the static's patterns, and where: the frame's own, so the static is new every frame (the patterned static's too). */
  readonly grain: number;
  /** The first of the frame's sounds and its level (null and 0 for none), and all of them, in order (frozen). */
  readonly sound: string | null;
  readonly level: number;
  readonly sounds: readonly ScareSound[];
  /** The share the scene's sound is held at for the frame; -1 for none. */
  readonly duck: number;
  /** The scene's gain held for the frame and its level; null and 0 for none. */
  readonly gain: string | null;
  readonly gainLevel: number;
  /** The game's picture split red from blue: how far each is moved from the green, a share of the width (0 for none). */
  readonly split: number;
  /** White static screened over the game's picture, which is still seen: its strength, 0 for none. */
  readonly snow: number;
  /** How dark the picture's edges are drawn, 0 for none. */
  readonly edge: number;
};

/** A section resolved: its looks from frame `from` (`looks[f - from]`, null for a frame with none) to `end`, and the look held from `end` on. */
export type ScarePart = {
  readonly name: string;
  readonly anchor: string;
  readonly from: number;
  readonly end: number;
  readonly looks: readonly (ScareLook | null)[];
  readonly held: ScareLook | null;
  /** Whether any of its looks tears or splits the game's picture (so the picture is read for it). */
  readonly torn: boolean;
  /** Whether it plays over and over from its first frame to its end until a later anchor comes (it never ends of itself). */
  readonly loop: boolean;
  /** The scene's gate it is shown under: only while the scene holds it open (null: always). */
  readonly gate: string | null;
};

export type ResolvedScore = {
  /** The score as given, copied and frozen. */
  readonly score: ScareScore;
  readonly full: readonly ScarePart[];
  readonly calm: readonly ScarePart[];
};

/** What a scene has: the anchors it says, the sounds it plays and the gains it holds (absent: any name is taken). */
export type ScareKnown = { readonly anchors?: readonly string[]; readonly sounds?: readonly string[]; readonly gains?: readonly string[]; readonly gates?: readonly string[] };

/** The most sounds one frame plays together. */
export const SOUNDS_MOST = 4;

/** The bounds a cue's frame and a run are held to: about ten seconds before an anchor to about two minutes after, and a minute a cue. */
const AT_LEAST = -300, AT_MOST = 3600, RUN_MOST = 1800;

type Bound = readonly [number, number];
const NUMBERS: Readonly<Record<string, Bound>> = {
  clip: [0, 1],
  opacity: [0, 1],
  bright: [0, 4],
  scale: [0.25, 4],
  dx: [-0.5, 0.5],
  dy: [-0.5, 0.5],
  static: [0, 1],
  pattern: [0, 1],
  turn: [0, 3600],
  duck: [0, 1],
  split: [0, 0.05],
  snow: [0, 1],
  edge: [0, 1],
};
const FLAGS = ["mirror", "tear", "black", "solid", "dark"] as const;
const KEYS = new Set<string>(["tint", "sound", "gain", ...Object.keys(NUMBERS), ...FLAGS]);
/** What a section may say. */
const SECTION_KEYS: readonly string[] = ["name", "anchor", "cues", "loop", "gate"];
/** What only a clip has. */
const OF_CLIP = ["opacity", "scale", "dx", "dy", "mirror", "dark"] as const;
const COLOUR = /^#[0-9a-fA-F]{6}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function checkState(s: unknown, where: string, known: ScareKnown, out: string[]): void {
  if (!isRecord(s)) {
    out.push(`${where}: a state is a record`);
    return;
  }
  for (const k of Object.keys(s)) if (!KEYS.has(k)) out.push(`${where}: no such field "${k}"`);
  if (s.tint !== undefined && !(typeof s.tint === "string" && COLOUR.test(s.tint))) out.push(`${where}: tint is a colour "#rrggbb"`);
  for (const k of Object.keys(NUMBERS)) {
    const v = s[k];
    if (v === undefined) continue;
    const [lo, hi] = NUMBERS[k] as Bound;
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) out.push(`${where}: ${k} is a number from ${lo} to ${hi}`);
  }
  for (const k of FLAGS) if (s[k] !== undefined && typeof s[k] !== "boolean") out.push(`${where}: ${k} is true or false`);
  const hasClip = s.clip !== undefined;
  for (const k of OF_CLIP) if (s[k] !== undefined && !hasClip) out.push(`${where}: ${k} is the clip's, and there is no clip`);
  const noise = typeof s.static === "number" && s.static > 0;
  if (s.dark === true && !noise) out.push(`${where}: dark draws the clip as darkness on the static, and there is no static`);
  if (s.static !== undefined && s.tint !== undefined) out.push(`${where}: static hides the picture, so it has no tint`);
  // The split and the static over the picture are the game's picture's: not where it is not seen.
  const hidden = s.black === true || s.solid === true || noise || s.pattern !== undefined;
  for (const k of ["split", "snow"] as const) if (typeof s[k] === "number" && (s[k] as number) > 0 && hidden) out.push(`${where}: ${k} is the game's picture's, and it is not seen`);
  if (typeof s.turn === "number" && !Number.isInteger(s.turn)) out.push(`${where}: turn is a whole number`);
  if (s.turn !== undefined && s.pattern === undefined) out.push(`${where}: turn is the pattern's, and there is no pattern`);
  if (s.pattern !== undefined) {
    for (const k of ["clip", "static", "tint", "black", "solid", "tear", "bright", "split", "snow", "edge"] as const) {
      if (s[k] !== undefined) out.push(`${where}: the pattern is a picture of its own, drawn alone over black: no ${k} with it`);
    }
  }
  if (s.bright !== undefined && !hasClip) {
    if (s.black === true || s.solid === true || noise) out.push(`${where}: bright with no clip is the picture's, and there is no picture`);
    else if (typeof s.bright === "number" && s.bright < 1) out.push(`${where}: bright with no clip raises the picture's light: 1 or more`);
  }
  if (s.black === true && (hasClip || s.tint !== undefined || s.solid === true || s.tear === true || s.static !== undefined || s.split !== undefined || s.snow !== undefined || s.edge !== undefined)) out.push(`${where}: black is black alone`);
  if (s.solid === true && s.tint !== undefined) out.push(`${where}: solid hides the picture, so it has no tint`);
  if (s.tear === true && !hasClip && s.tint === undefined && !(typeof s.split === "number" && s.split > 0)) out.push(`${where}: a tear tears the clip, the tint or the split picture, and there is none`);
  if (s.sound !== undefined) {
    const list: unknown[] = Array.isArray(s.sound) ? s.sound : [s.sound];
    if (list.length === 0 || list.length > SOUNDS_MOST) out.push(`${where}: a sound, or a list of 1 to ${SOUNDS_MOST} sounds`);
    for (const snd of list) {
      if (!isNamedLevel(snd)) out.push(`${where}: a sound is a name and a level from 0 to 1`);
      else if (known.sounds !== undefined && !known.sounds.includes(snd.name)) out.push(`${where}: no sound named "${snd.name}"`);
    }
  }
  if (s.gain !== undefined) {
    if (!isNamedLevel(s.gain)) out.push(`${where}: a gain is a name and a level from 0 to 1`);
    else if (known.gains !== undefined && !known.gains.includes(s.gain.name)) out.push(`${where}: no gain named "${s.gain.name}"`);
  }
}

/** A sound or a gain: a name and a level from 0 to 1. */
function isNamedLevel(v: unknown): v is ScareSound {
  return isRecord(v) && typeof v.name === "string" && v.name !== "" && typeof v.level === "number" && Number.isFinite(v.level) && v.level >= 0 && v.level <= 1;
}

function checkSections(list: unknown, variant: string, known: ScareKnown, out: string[]): void {
  if (!Array.isArray(list)) {
    out.push(`${variant}: a list of sections`);
    return;
  }
  const names: string[] = [];
  list.forEach((sec: unknown, i) => {
    const here = `${variant} section ${i}`;
    if (!isRecord(sec)) return void out.push(`${here}: a section is a record`);
    if (typeof sec.name !== "string" || sec.name === "") out.push(`${here}: a name`);
    else if (names.includes(sec.name)) out.push(`${here}: the name "${sec.name}" twice`);
    else names.push(sec.name);
    if (typeof sec.anchor !== "string" || sec.anchor === "") out.push(`${here}: an anchor`);
    else if (known.anchors !== undefined && !known.anchors.includes(sec.anchor)) out.push(`${here}: no anchor named "${sec.anchor}"`);
    for (const k of Object.keys(sec)) if (!SECTION_KEYS.includes(k)) out.push(`${here}: no such field "${k}"`);
    if (sec.loop !== undefined && typeof sec.loop !== "boolean") out.push(`${here}: loop is true or false`);
    if (sec.gate !== undefined) {
      if (typeof sec.gate !== "string" || sec.gate === "") out.push(`${here}: a gate is a name`);
      else if (known.gates !== undefined && !known.gates.includes(sec.gate)) out.push(`${here}: no gate named "${sec.gate}"`);
    }
    if (!Array.isArray(sec.cues) || sec.cues.length === 0) return void out.push(`${here}: no cues`);
    if (sec.loop === true) {
      // A loop plays from its anchor over and over: its first frame is the anchor's, and it holds nothing.
      const cues = sec.cues as unknown[];
      const first = cues[0];
      if (!isRecord(first) || first.at !== 0) out.push(`${here}: a loop starts on its anchor's frame (its first cue at 0)`);
      if (cues.some((c) => isRecord(c) && c.held === true)) out.push(`${here}: a loop holds nothing (it plays over until a later anchor)`);
    }
    let next = Number.NEGATIVE_INFINITY;
    sec.cues.forEach((cue: unknown, j) => {
      const at = `${here} cue ${j}`;
      if (!isRecord(cue)) return void out.push(`${at}: a cue is a record`);
      for (const k of Object.keys(cue)) if (k !== "at" && k !== "states" && k !== "held") out.push(`${at}: no such field "${k}"`);
      if (typeof cue.at !== "number" || !Number.isInteger(cue.at) || cue.at < AT_LEAST || cue.at > AT_MOST) out.push(`${at}: at is a whole frame from ${AT_LEAST} to ${AT_MOST}`);
      if (cue.held !== undefined && typeof cue.held !== "boolean") out.push(`${at}: held is true or false`);
      if (cue.held === true && j !== (sec.cues as unknown[]).length - 1) out.push(`${at}: only the last cue is held`);
      if (!Array.isArray(cue.states) || cue.states.length === 0) return void out.push(`${at}: no states`);
      if (cue.states.length > RUN_MOST) out.push(`${at}: more than ${RUN_MOST} states`);
      if (typeof cue.at === "number") {
        if (cue.at < next) out.push(`${at}: out of order, or it overlaps the cue before`);
        next = cue.at + cue.states.length;
      }
      cue.states.forEach((s: unknown, k) => checkState(s, `${at} state ${k}`, known, out));
    });
  });
}

/** What is wrong with a score, as lines; none where it is sound. */
export function checkScore(score: unknown, known: ScareKnown = {}): string[] {
  const out: string[] = [];
  if (!isRecord(score)) return ["a score is a record with sections and calm"];
  for (const k of Object.keys(score)) if (k !== "sections" && k !== "calm") out.push(`no such field "${k}"`);
  checkSections(score.sections, "sections", known, out);
  if (score.calm === undefined) out.push("calm: every score says what it does for reduced motion");
  else checkSections(score.calm, "calm", known, out);
  return out;
}

/** A small hash of a number, for the tear's bands. */
function hash(n: number): () => number {
  let a = (n * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The tear's bands for a seed: three or four, each a few hundredths of the height, shifted two to eight hundredths of the width either way. */
export function tearBands(seed: number): Float64Array {
  const r = hash(seed);
  const n = 3 + Math.floor(r() * 2);
  const out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    // Each in its own share of the height, so they never overlap.
    const top = (i + 0.1 + r() * 0.5) / n;
    const height = (0.15 + r() * 0.3) / n;
    const shift = (0.02 + r() * 0.06) * (r() < 0.5 ? -1 : 1);
    out[3 * i] = top;
    out[3 * i + 1] = Math.min(1, top + height);
    out[3 * i + 2] = shift;
  }
  return out;
}

const pct = (v: number): string => `${Math.round(v * 10000) / 100}%`;

/** The tint's edge torn in the bands: down its left side and up its right, each band's edges shifted by its shift. */
function tintPathOf(bands: Float64Array): string {
  const left: string[] = ["0% 0%"];
  const right: string[] = ["100% 0%"];
  for (let i = 0; i < bands.length; i += 3) {
    const y0 = bands[i] as number, y1 = bands[i + 1] as number, s = bands[i + 2] as number;
    const l = Math.max(0, s), r = Math.min(1, 1 + s);
    left.push(`0% ${pct(y0)}`, `${pct(l)} ${pct(y0)}`, `${pct(l)} ${pct(y1)}`, `0% ${pct(y1)}`);
    right.push(`100% ${pct(y0)}`, `${pct(r)} ${pct(y0)}`, `${pct(r)} ${pct(y1)}`, `100% ${pct(y1)}`);
  }
  left.push("0% 100%");
  right.push("100% 100%");
  return `polygon(${[...left, ...right.reverse()].join(", ")})`;
}

/** The grey that raises the picture's own light by `bright` under a dodge (the picture over one less the grey). */
function lightOf(bright: number): string {
  const g = Math.round(255 * (1 - 1 / bright));
  return `rgb(${g}, ${g}, ${g})`;
}

function lookOf(s: ScareState, seed: number): ScareLook {
  const bands = s.tear === true ? tearBands(seed) : null;
  const sounds: readonly ScareSound[] = s.sound === undefined ? [] : Array.isArray(s.sound) ? (s.sound as readonly ScareSound[]) : [s.sound as ScareSound];
  return Object.freeze({
    tint: s.tint ?? null,
    clip: s.clip ?? -1,
    opacity: s.opacity ?? 1,
    bright: s.bright ?? 1,
    scale: s.scale ?? 1,
    dx: s.dx ?? 0,
    dy: s.dy ?? 0,
    mirror: s.mirror === true,
    bands,
    tintPath: bands !== null && s.tint !== undefined ? tintPathOf(bands) : null,
    light: s.clip === undefined && (s.bright ?? 1) > 1 && s.black !== true && s.solid !== true && !((s.static ?? 0) > 0) ? lightOf(s.bright as number) : null,
    black: s.black === true,
    solid: s.solid === true,
    static: s.static ?? 0,
    dark: s.dark === true,
    pattern: s.pattern ?? -1,
    turn: s.pattern === undefined ? 0 : (s.turn ?? 0),
    grain: seed >>> 0,
    sound: sounds[0]?.name ?? null,
    level: sounds[0]?.level ?? 0,
    sounds: Object.freeze(sounds.map((x) => Object.freeze({ name: x.name, level: x.level }))),
    duck: s.duck ?? -1,
    gain: s.gain?.name ?? null,
    gainLevel: s.gain?.level ?? 0,
    split: s.split ?? 0,
    snow: s.snow ?? 0,
    edge: s.edge ?? 0,
  });
}

function deepFreeze<T>(v: T): T {
  if (typeof v === "object" && v !== null) {
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

function resolve(sections: readonly ScareSection[], variant: number): ScarePart[] {
  // One look for each distinct state of a section, so a run of the same state is the same look (drawn once).
  return sections.map((sec, si) => {
    const first = sec.cues[0] as ScareCue;
    const last = sec.cues[sec.cues.length - 1] as ScareCue;
    const from = first.at;
    const end = last.held === true ? last.at + last.states.length - 1 : last.at + last.states.length;
    const looks: (ScareLook | null)[] = new Array<ScareLook | null>(end - from).fill(null);
    const same = new Map<string, ScareLook>();
    let held: ScareLook | null = null;
    for (const cue of sec.cues) {
      cue.states.forEach((s, k) => {
        const f = cue.at + k;
        // A torn state's bands, and the static's pattern (the patterned static's, and the static over the picture), are their own frame's.
        const key = s.tear === true || (s.static ?? 0) > 0 || (s.snow ?? 0) > 0 || s.pattern !== undefined ? `${f}:${JSON.stringify(s)}` : JSON.stringify(s);
        let l = same.get(key);
        if (l === undefined) {
          l = lookOf(s, variant * 1_000_003 + si * 10_007 + f);
          same.set(key, l);
        }
        if (f < end) looks[f - from] = l;
        else held = l;
      });
    }
    const reads = (l: ScareLook | null): boolean => l !== null && (l.bands !== null || l.split > 0);
    const torn = looks.some(reads) || reads(held);
    return Object.freeze({ name: sec.name, anchor: sec.anchor, from, end, looks: Object.freeze(looks), held, torn, loop: sec.loop === true, gate: sec.gate ?? null });
  });
}

/** The score checked and resolved; it throws, saying what is wrong, where it is not sound (nothing of it is taken). */
export function makeScore(score: unknown, known: ScareKnown = {}): ResolvedScore {
  const problems = checkScore(score, known);
  if (problems.length > 0) throw new Error(`the score is refused: ${problems.join("; ")}`);
  const copy = deepFreeze(JSON.parse(JSON.stringify(score)) as ScareScore);
  return Object.freeze({ score: copy, full: Object.freeze(resolve(copy.sections, 0)), calm: Object.freeze(resolve(copy.calm, 1)) });
}
