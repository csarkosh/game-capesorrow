/**
 * A scare's player: given a score (`score.ts`), the clip's frames and a clock that stands still while the scene is paused, it tells the
 * layers each frame which look is on screen, and nothing when none is.
 *
 * - **A section starts** when its anchor's event comes (`anchor`), or ahead of it where the scene knows when it will come (`expect`:
 *   its negative frames are reachable then); the event itself sets it again, exactly. When a later section's event comes, every earlier
 *   section is over. On a frame where two sections both have a state, the later's is shown; where the later has none, the earlier's.
 * - **The variant** (`calm` or not) and the score are read once, as the first section starts, and kept: a score handed in later is for the
 *   next play.
 * - **A section's end** (its held state's frame, or the frame after its last) is said once (`ended`), for a section whose event has come
 *   and that is not over; a held state stays on screen after it.
 * - **A clip's frame** is the state's position times the clip's last frame, rounded; where it is not ready the look is shown without it.
 * - **A state's sounds** are looked up by name in the table the scene hands it (`sounds`) and played, in order, as its frame comes; a
 *   name the table lacks is nothing. **A state's duck** holds the scene's sound at its share (`duck`) from its frame, and the first frame
 *   without one (or `release`, as the scare is let go) gives it back whole. **A state's gain** holds a gain of the scene's (`gains`, by
 *   name) at its level from its frame, and the first frame without it (or `release`) sets it to nothing: both are told for the frame the
 *   clock is on, whatever the screen shows in its place, so a cut lands and holds at any frame rate; and both before the frame's sounds,
 *   so a sound on a ducked frame is under the duck from its start.
 * - **Below thirty frames a second** (or with a frame late), the score frames the clock passes between two screen frames are not lost:
 *   their sounds are played, in order, a name once a screen frame at the loudest of its levels (so copies of a sound never add; at
 *   most `MOST_SOUNDS` names), a passed frame's duck is carried to the screen frame that passed it (told for one score frame, a thirtieth of a
 *   second, from that screen frame: the scene holds it on its own clock, and on until the sounds started in it end), and a skipped black or red frame is shown in place of a plainer one it would have landed on, so a
 *   flicker stays a flicker and a single black frame is seen (`frame`).
 * - **A section only expected** shows only its frames before the expected time; its frame 0 comes with its event. An anchor first
 *   hears the frames passed since the last screen frame (under the old anchors), so none of their sounds is lost to the hand-off; as
 *   nothing is held there, each is heard at its frame's duck's level (under a hole of nothing, not at all).
 * - **A loop** (`loop`) plays its frames from its anchor over and over, and never says its end; a later anchor ends it as any other.
 *   **A section under a gate** (`gate`) is shown only while the scene holds its gate open (`gate`), its frames counted on whether or not:
 *   where it is shut, what is under it is shown, or nothing.
 * - **Per frame** it does a handful of arithmetic and allocates nothing: the looks are the score's table, and the layers are told only
 *   when the look or its image changes, the sound only as a frame with one comes.
 *
 * Pure but for the layers and the sound it is handed.
 */
import { SCARE_FPS, type ResolvedScore, type ScareLook, type ScarePart } from "./score.js";

/** The clip's frames as the player reads them: how many (0 until known), and each, or null until it is ready. */
export type ScareImages = { readonly count: number; image(i: number): CanvasImageSource | null };

/** What draws a look over the game (`layers.ts`). */
export type ScareLayers = {
  show(look: ScareLook, image: CanvasImageSource | null): void;
  clear(): void;
};

export type ScarePlayerDeps = {
  /** The score in use, read as the first section starts. */
  score(): ResolvedScore;
  /** Whether to play the calm variant, read as the first section starts. */
  calm(): boolean;
  /** Seconds, standing still while the scene is paused. */
  clock(): number;
  layers: ScareLayers;
  images?: ScareImages | null;
  /** The scene's sounds by name, each played at a state's level as its frame comes. */
  sounds?: Readonly<Record<string, (level: number) => void>>;
  /**
   * The scene's own sound held at a share (1: whole), for `holdFor` seconds of the scene's clock from now (the rest of its run of
   * frames; infinite for a held state), after which it is to be given back even where no screen frame comes to say so.
   */
  duck?(share: number, holdFor?: number): void;
  /** The scene's gains by name, each held at a state's level (0: nothing). */
  gains?: Readonly<Record<string, (level: number, cut?: boolean) => void>>;
  /**
   * The scene's gains' whole course through a section, told as its anchor comes, so the scene can schedule it on its own clock and no
   * missing screen frame holds or delays any of it: each step a time from the anchor (s) and the level from then (the last, the
   * section's end, its held state's level or nothing).
   */
  gainPlans?: Readonly<Record<string, (steps: readonly { readonly at: number; readonly level: number }[]) => void>>;
  /** A section's end, once. */
  ended?(section: string): void;
};

/** What one screen frame did, for a measuring tool: the clock, the frame landed on, how many frames it passed, what it played, the duck. */
export type ScareTrace = {
  readonly t: number;
  readonly section: string | null;
  readonly frame: number | null;
  readonly passed: number;
  readonly sounds: readonly { readonly name: string; readonly level: number }[];
  readonly duck: number;
};

export type ScarePlayer = {
  /** The anchor's event will come in `seconds`: its sections start now, ahead of it. */
  expect(anchor: string, seconds: number): void;
  /** The anchor's event comes now: its sections start (again, exactly), every earlier section is over, and the frame is drawn at once. */
  anchor(anchor: string): void;
  /** Each frame of the screen. */
  frame(): void;
  /** Whether a section has started. */
  readonly begun: boolean;
  /** Whether a section that ends (not a loop) has started: what a page hidden lets the scare go for. */
  readonly ending: boolean;
  /** The scene's gate `name` held open or shut: a section under it is shown only while it is open (all are shut at first). */
  gate(name: string, open: boolean): void;
  /** The section and frame on screen; null when nothing is. */
  readonly section: string | null;
  readonly at: number | null;
  /** Whether the section on screen is under a gate (set before the layers are told to draw it); false when nothing is. */
  readonly gated: boolean;
  /** When a section ends on the clock (s), once its event has come; null before, or for no such section. */
  endOf(section: string): number | null;
  /** The scene's sound given back whole, where a duck holds it, and a held gain set to nothing. */
  release(): void;
  /** Whether it plays the calm variant: read as its first section starts; null before. */
  readonly calm: boolean | null;
  /**
   * Whether a torn or split frame may still come: a section with one whose anchor has come or is told ahead, not over and not past its
   * end, and under a gate only while it is open and `GATE_GRACE` after it shuts. False before the first section.
   */
  readonly tornAhead: boolean;
  /** Each screen frame told to `fn` (a record made only while one is set); null stops it. */
  trace(fn: ((frame: ScareTrace) => void) | null): void;
};

/** How long after a gate shuts the game's picture is still read for the sections under it (s of the clock): no feed made again at once as the figure comes back into the frame. */
export const GATE_GRACE = 0.5;

/** A thousandth of a frame, so a time on a frame's edge counts as that frame. */
const EDGE = 1e-6;
/** The clock is read between screen frames this often (a second's parts): twice a score frame, so no frame falls between two reads. */
const SAMPLES = 2 * SCARE_FPS;
/** The most of the past one screen frame looks back over (reads), and the most sounds it plays: a stall's resume is not a burst. */
const MOST_READS = 32;
export const MOST_SOUNDS = 8;

/**
 * How much a look matters if it is skipped: black (or the game not seen: the patterned static too, so a frame of it passed over is never
 * shown late, nor one shown late in its place) over a tint, over the clip's glimpse, over nothing.
 */
function weight(look: ScareLook | null): number {
  if (look === null) return 0;
  if (look.black || look.solid || look.static > 0 || look.pattern >= 0) return 3;
  if (look.tint !== null) return 2;
  return look.clip >= 0 ? 1 : 0;
}

export function createScarePlayer(deps: ScarePlayerDeps): ScarePlayer {
  let parts: readonly ScarePart[] | null = null;
  let anchorAt = new Float64Array(0);
  let came = new Uint8Array(0);
  let over = new Uint8Array(0);
  let said = new Uint8Array(0);
  // What is on screen: the section, its frame, the look and its image (as drawn), and its weight.
  let shownSec = -1;
  let shownAt = 0;
  let shownLook: ScareLook | null = null;
  let shownImage: CanvasImageSource | null = null;
  let shownWeight = 0;
  /** The clock as the last screen frame read it, and the score frame (section, frame) last passed over. */
  let readT = 0;
  let passedSec = -2;
  let passedAt = 0;
  /** A frame put off by a skipped one: shown on the next screen frame where it matters more than what lands there. */
  let owedLook: ScareLook | null = null;
  let owedSec = -1;
  let owedAt = 0;
  /** The sounds of the frames one screen frame passes, the last `MOST_SOUNDS`, in order (a ring, made once). */
  const ringName: (string | null)[] = new Array<string | null>(MOST_SOUNDS).fill(null);
  const ringLevel = new Float64Array(MOST_SOUNDS);
  let ringCount = 0;
  /** The share the scene's sound is held at, and until when on the clock (a hole is never held past its frames). */
  let ducked = 1;
  let duckUntil = 0;
  const duckTo = (share: number, until = 0, t = 0): void => {
    if (share === ducked && (share === 1 || !(until > duckUntil + EDGE / SCARE_FPS))) return;
    ducked = share;
    duckUntil = until;
    if (share === 1) deps.duck?.(1);
    else {
      everDucked = true;
      deps.duck?.(share, until - t);
    }
  };
  /** Whether a duck has been told since the scene's sound was last given back by `release`. */
  let everDucked = false;
  let traceFn: ((frame: ScareTrace) => void) | null = null;
  /** The gain held and its level (none: null). */
  let heldGain: string | null = null;
  let heldLevel = 0;
  const gainOf = (name: string): ((level: number, cut?: boolean) => void) | undefined => {
    const gains = deps.gains;
    return gains !== undefined && Object.prototype.hasOwnProperty.call(gains, name) ? gains[name] : undefined;
  };
  const gainTo = (name: string | null, level: number): void => {
    if (name === heldGain && (name === null || level === heldLevel)) return;
    if (heldGain !== null && heldGain !== name) gainOf(heldGain)?.(0);
    heldGain = name;
    heldLevel = level;
    if (name !== null) gainOf(name)?.(level);
  };
  let calm: boolean | null = null;
  /** The gates the scene holds open, by name, and when on the clock each was last shut. */
  const gates: Record<string, boolean> = {};
  const shutAt: Record<string, number> = {};
  /** The part's frame `f` frames from its anchor, wrapped within its loop where it is one. */
  const inLoop = (p: ScarePart, f: number): number => (p.loop && f >= p.end && p.end > p.from ? p.from + ((f - p.from) % (p.end - p.from)) : f);
  const shut = (p: ScarePart): boolean => p.gate !== null && gates[p.gate] !== true;

  const begin = (): readonly ScarePart[] => {
    if (parts !== null) return parts;
    const score = deps.score();
    calm = deps.calm();
    parts = calm ? score.calm : score.full;
    const n = parts.length;
    anchorAt = new Float64Array(n).fill(Number.NaN);
    came = new Uint8Array(n);
    over = new Uint8Array(n);
    said = new Uint8Array(n);
    readT = deps.clock();
    return parts;
  };

  const imageOf = (look: ScareLook): CanvasImageSource | null => {
    const images = deps.images;
    if (look.clip < 0 || images === null || images === undefined || images.count <= 0) return null;
    return images.image(Math.round(look.clip * (images.count - 1)));
  };

  // The look at a moment, written here (no record made): the latest section with a state then. A section only expected shows only its
  // frames before the expected time.
  // Which score frame it is (`idSec`, `idAt`): the look's section and frame, or, for nothing, the latest started section's frame (so
  // each frame of nothing is a frame of its own).
  let wSec = -1;
  let wAt = 0;
  let wLook: ScareLook | null = null;
  let idSec = -1;
  let idAt = 0;
  const lookAt = (t: number): void => {
    wSec = -1;
    wAt = 0;
    wLook = null;
    idSec = -1;
    idAt = 0;
    const ps = parts as readonly ScarePart[];
    for (let i = ps.length - 1; i >= 0; i--) {
      if (over[i] === 1) continue;
      const a = anchorAt[i] as number;
      if (Number.isNaN(a)) continue;
      const p = ps[i] as ScarePart;
      const raw = Math.floor((t - a) * SCARE_FPS + EDGE);
      if (idSec === -1) {
        idSec = -2 - i;
        idAt = raw;
      }
      if (came[i] === 0 && raw >= 0) continue;
      if (shut(p)) continue;
      const f = inLoop(p, raw);
      if (f >= p.end) {
        if (p.held !== null) {
          wLook = p.held;
          wSec = idSec = i;
          wAt = idAt = p.end;
          return;
        }
      } else if (f >= p.from) {
        const l = p.looks[f - p.from] ?? null;
        if (l !== null) {
          wLook = l;
          wSec = idSec = i;
          wAt = idAt = raw;
          return;
        }
      }
    }
  };

  /**
   * A frame's sounds into this screen frame's batch, each at its level times `scale`: a sound whose name the batch already holds is not
   * added again, its level raised to the louder (copies of one sound started together would add, so a batch plays a name once).
   */
  const hear = (look: ScareLook | null, scale = 1): void => {
    if (look === null) return;
    const list = look.sounds;
    for (let k = 0; k < list.length; k++) {
      const snd = list[k] as { name: string; level: number };
      const level = snd.level * scale;
      if (!(level > 0) && snd.level > 0) continue;
      let at = -1;
      for (let j = ringCount > MOST_SOUNDS ? ringCount - MOST_SOUNDS : 0; j < ringCount; j++) if (ringName[j % MOST_SOUNDS] === snd.name) at = j;
      if (at >= 0) {
        if (level > (ringLevel[at % MOST_SOUNDS] as number)) ringLevel[at % MOST_SOUNDS] = level;
        continue;
      }
      ringName[ringCount % MOST_SOUNDS] = snd.name;
      ringLevel[ringCount % MOST_SOUNDS] = level;
      ringCount++;
    }
  };
  /** When, on the clock, the run of frames from (`sec`, `f`) whose duck is `share` ends: infinite where the section's held state carries it. */
  const runEnd = (sec: number, f: number, share: number): number => {
    const p = (parts as readonly ScarePart[])[sec] as ScarePart;
    if (f >= p.end) return Number.POSITIVE_INFINITY;
    let k = f;
    while (k < p.end && (p.looks[k - p.from]?.duck ?? -1) === share) k++;
    if (k >= p.end && p.held !== null && p.held.duck === share) return Number.POSITIVE_INFINITY;
    return (anchorAt[sec] as number) + Math.max(k, f + 1) / SCARE_FPS;
  };
  /** The trace of this screen frame (the frame the clock is on): made only while a trace is asked for. */
  const traced = (t: number, sec: number, at: number, passed: number): ScareTrace => {
    const from = ringCount > MOST_SOUNDS ? ringCount - MOST_SOUNDS : 0;
    const sounds: { name: string; level: number }[] = [];
    for (let k = from; k < ringCount; k++) sounds.push({ name: ringName[k % MOST_SOUNDS] as string, level: ringLevel[k % MOST_SOUNDS] as number });
    const named = sec >= 0 && parts !== null;
    return { t, section: named ? (parts![sec] as ScarePart).name : null, frame: named ? at : null, passed, sounds, duck: ducked };
  };
  const playHeard = (): void => {
    const sounds = deps.sounds;
    const from = ringCount > MOST_SOUNDS ? ringCount - MOST_SOUNDS : 0;
    for (let k = from; k < ringCount; k++) {
      const name = ringName[k % MOST_SOUNDS] as string;
      const play = sounds !== undefined && Object.prototype.hasOwnProperty.call(sounds, name) ? sounds[name] : undefined;
      play?.(ringLevel[k % MOST_SOUNDS] as number);
    }
    ringCount = 0;
  };

  /**
   * One screen frame. Every score frame the clock has passed since the last is read (twice a frame, `SAMPLES`): each one's sound is
   * played, in order; and where one was skipped (never on screen), the screen frame may show it instead of the one it lands on: a
   * skipped frame that matters more (`weight`), or, where what lands looks as what is shown, a skipped one that looks otherwise (so a
   * red, nothing, red stays a flicker). What it puts off is owed to the next screen frame. `exact`: the anchor's own frame, as it lands.
   */
  const frame = (exact = false): void => {
    const ps = parts;
    if (ps === null) return;
    const t = deps.clock();
    let ends = -1;
    for (let i = ps.length - 1; i >= 0; i--) {
      if (over[i] === 1 || came[i] === 0) continue;
      const p = ps[i] as ScarePart;
      if (said[i] === 0 && !p.loop && Math.floor((t - (anchorAt[i] as number)) * SCARE_FPS + EDGE) >= p.end) {
        said[i] = 1;
        ends = i;
      }
    }
    // The skipped frames that matter most, and that differ most from what is shown: the owed one first, as the earliest.
    if (owedSec >= 0 && over[owedSec] === 1) owedLook = null;
    let best: ScareLook | null = exact ? null : owedLook;
    let bestSec = owedSec, bestAt = owedAt, bestW = exact || owedLook === null ? -1 : weight(owedLook);
    let other: ScareLook | null = null;
    let otherSec = -1, otherAt = 0, otherW = -1;
    if (!exact && owedLook !== null && weight(owedLook) !== shownWeight) {
      other = owedLook;
      otherSec = owedSec;
      otherAt = owedAt;
      otherW = weight(owedLook);
    }
    owedLook = null;
    const from = Math.max(readT, t - MOST_READS / SAMPLES);
    const reads = exact || !(t > from) ? 0 : Math.ceil((t - from) * SAMPLES - EDGE);
    /** The deepest duck of a frame passed and not landed on: carried to this screen frame, so its hole is heard. */
    let carried = -1;
    let passedNow = 0;
    for (let k = 1; k <= reads; k++) {
      lookAt(k === reads ? t : from + k / SAMPLES);
      if (idSec === passedSec && idAt === passedAt) continue;
      passedSec = idSec;
      passedAt = idAt;
      passedNow++;
      hear(wLook);
      if (k === reads) break;
      if (wLook !== null && wLook.duck >= 0 && (carried < 0 || wLook.duck < carried)) carried = wLook.duck;
      const w = weight(wLook);
      if (w >= bestW) {
        best = wLook;
        bestSec = wSec;
        bestAt = wAt;
        bestW = w;
      }
      if (w !== shownWeight && w >= otherW) {
        other = wLook;
        otherSec = wSec;
        otherAt = wAt;
        otherW = w;
      }
    }
    if (reads === 0) {
      lookAt(t);
      if (idSec !== passedSec || idAt !== passedAt) {
        passedSec = idSec;
        passedAt = idAt;
        passedNow++;
        hear(wLook);
      }
    }
    readT = t;
    // What lands, or what is shown in its place.
    let look = wLook, sec = wSec, at = wAt;
    const landed = weight(wLook);
    if (bestW > landed) {
      look = best;
      sec = bestSec;
      at = bestAt;
    } else if (otherW >= 0 && landed === shownWeight) {
      look = other;
      sec = otherSec;
      at = otherAt;
    }
    if (look !== wLook && landed > 0) {
      owedLook = wLook;
      owedSec = wSec;
      owedAt = wAt;
    }
    const image = look === null ? null : imageOf(look);
    // The section shown said before the layers draw it, so what they read can ask whether it is under a gate (`gated`).
    shownSec = look === null ? -1 : sec;
    shownAt = at;
    if (look !== shownLook || image !== shownImage) {
      shownLook = look;
      shownImage = image;
      if (look === null) deps.layers.clear();
      else deps.layers.show(look, image);
    }
    shownWeight = weight(look);
    // The landed frame's duck, held to the end of its run of frames; or a passed frame's, carried here for one frame: the deeper.
    const own = wLook === null ? -1 : wLook.duck;
    if (own >= 0 && (carried < 0 || own <= carried)) duckTo(own, runEnd(wSec, wAt, own), t);
    else if (carried >= 0) duckTo(carried, t + 1 / SCARE_FPS, t);
    else duckTo(1);
    gainTo(wLook === null ? null : wLook.gain, wLook === null ? 0 : wLook.gainLevel);
    if (traceFn !== null) traceFn(traced(t, wSec, wAt, passedNow));
    playHeard();
    if (ends >= 0) deps.ended?.((ps[ends] as ScarePart).name);
  };

  /**
   * The score frames the clock has passed since the last screen frame, heard (their sounds played, in order, at most `MOST_SOUNDS`) and
   * drawn nowhere: what an anchor reads before it moves its sections, so a frame passed under the old anchor (a warning before an
   * expected sting, in a stall or under ten frames a second) is still heard. A duck or a gain it passed over is not held (the anchor's
   * own frame sets them), so a frame's sounds are heard at its duck's level: a sound in a hole of nothing is not played.
   */
  const hearPassed = (): void => {
    const t = deps.clock();
    const from = Math.max(readT, t - MOST_READS / SAMPLES);
    const reads = !(t > from) ? 0 : Math.ceil((t - from) * SAMPLES - EDGE);
    for (let k = 1; k <= reads; k++) {
      lookAt(k === reads ? t : from + k / SAMPLES);
      if (idSec === passedSec && idAt === passedAt) continue;
      passedSec = idSec;
      passedAt = idAt;
      // Nothing is held here, so a frame's sounds are heard at its duck's level: under a hole of nothing, not at all.
      hear(wLook, wLook !== null && wLook.duck >= 0 ? wLook.duck : 1);
    }
    readT = t;
    playHeard();
  };

  return {
    expect(anchor, seconds) {
      const ps = begin();
      const at = deps.clock() + seconds;
      for (let i = 0; i < ps.length; i++) if ((ps[i] as ScarePart).anchor === anchor && came[i] === 0 && over[i] === 0) anchorAt[i] = at;
    },
    anchor(anchor) {
      const ps = begin();
      hearPassed();
      const now = deps.clock();
      let first = -1;
      for (let i = 0; i < ps.length; i++) {
        if ((ps[i] as ScarePart).anchor !== anchor || came[i] === 1 || over[i] === 1) continue;
        if (first < 0) first = i;
        anchorAt[i] = now;
        came[i] = 1;
      }
      for (let j = 0; j < first; j++) over[j] = 1;
      owedLook = null;
      frame(true);
      // Each gain's course through the sections this anchor starts, for the scene to schedule (made once, as the anchor comes).
      const plans = deps.gainPlans;
      if (plans !== undefined) {
        for (let i = 0; i < ps.length; i++) {
          const p = ps[i] as ScarePart;
          if (p.anchor !== anchor || anchorAt[i] !== now) continue;
          for (const name of Object.keys(plans)) {
            const of = (l: ScareLook | null): number => (l !== null && l.gain === name ? l.gainLevel : 0);
            const steps: { at: number; level: number }[] = [];
            let was = Number.NaN;
            for (let f = Math.max(0, p.from); f < p.end; f++) {
              const level = of(p.looks[f - p.from] ?? null);
              if (level !== was) steps.push({ at: f / SCARE_FPS, level });
              was = level;
            }
            const last = of(p.held);
            if (last !== was) steps.push({ at: Math.max(0, p.end) / SCARE_FPS, level: last });
            if (steps.some((x) => x.level > 0)) plans[name]?.(steps);
          }
        }
      }
    },
    frame: () => frame(),
    get begun() {
      return parts !== null;
    },
    get ending() {
      if (parts === null) return false;
      for (let i = 0; i < parts.length; i++) if (came[i] === 1 && !(parts[i] as ScarePart).loop) return true;
      return false;
    },
    gate(name, open) {
      if (!open && gates[name] === true) shutAt[name] = deps.clock();
      gates[name] = open;
    },
    get section() {
      return shownSec < 0 || parts === null ? null : (parts[shownSec] as ScarePart).name;
    },
    get at() {
      return shownSec < 0 ? null : shownAt;
    },
    get gated() {
      return shownSec >= 0 && parts !== null && (parts[shownSec] as ScarePart).gate !== null;
    },
    endOf(section) {
      if (parts === null) return null;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i] as ScarePart;
        if (p.name === section) return came[i] === 1 && !p.loop ? (anchorAt[i] as number) + p.end / SCARE_FPS : null;
      }
      return null;
    },
    release() {
      // Whole at once (`holdFor` 0): a way out gives the bus back, whatever a hole still holds for its sounds.
      if (everDucked) deps.duck?.(1, 0);
      everDucked = false;
      ducked = 1;
      duckUntil = 0;
      // Cut at once (`cut`): whatever the scene has scheduled of it.
      if (heldGain !== null) gainOf(heldGain)?.(0, true);
      heldGain = null;
      heldLevel = 0;
    },
    get calm() {
      return calm;
    },
    trace(fn) {
      traceFn = fn;
    },
    get tornAhead() {
      if (parts === null) return false;
      const t = deps.clock();
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i] as ScarePart;
        if (!p.torn || over[i] === 1) continue;
        // Nothing for a section whose anchor has neither come nor been told ahead.
        if (Number.isNaN(anchorAt[i] as number)) continue;
        // A section under a gate: only while it is open, and `GATE_GRACE` after it shuts.
        if (p.gate !== null && gates[p.gate] !== true && !(t - (shutAt[p.gate] ?? Number.NEGATIVE_INFINITY) < GATE_GRACE)) continue;
        if (p.loop || came[i] === 0 || Math.floor((t - (anchorAt[i] as number)) * SCARE_FPS + EDGE) < p.end) return true;
      }
      return false;
    },
  };
}
