/**
 * The patterned static: a look of the scare's layers (`layers.ts`) where a state has a `pattern` (`score.ts`), as plain arithmetic into a
 * picture's pixels. Its numbers are in px of a `FRAME_W` by `FRAME_H` frame, the picture it is drawn on being `PATTERN_W` by `PATTERN_H`
 * (half that, each pixel two of the frame's: the grain is coarse, and the picture is scaled up without smoothing).
 *
 * - **The static**: white television static, mirrored four ways about the frame's middle (the top-left quarter's blocks, from its
 *   corner, turned over into the other three), its blocks `BLOCKS` px of the frame, coarse at the pattern's start and finer as its
 *   position `t` grows (one of six by sixths of it), new every frame (`grain`).
 * - **The gratings**: two line gratings, at angles `ANGLE_1 + TURN_1 * turn` and `ANGLE_2 + TURN_2 * turn` (radians) and pitches (px)
 *   `PITCH_1 - SHRINK_1 * t + SWAY_1 * sin(SWAY_RATE * turn)` and `PITCH_2 - SHRINK_2 * t`, each measured from the frame's middle by the
 *   distance from it in x and in y (so they are mirrored too). The static shows only where their product is positive (`LIT`, from
 *   `LIT_FLOOR` to white); elsewhere it is dark (`DARK`). `turn` is the pattern's own frame count: it turns the gratings and sways the
 *   first's pitch, and sets the flip.
 * - **The flip**: on every third pair of `turn`s (`flipped`), static where it was dark and dark where it was lit.
 * - **The shut**: over the pattern's last `SHUT_FRAMES` frames' worth of `t` (`SHUT_SPAN`), as a picture tube shuts: the middle `keep`
 *   rows of the frame (fewer as it ends, along a power of `SHUT_POWER`) averaged down each column, brightened by `SHUT_GAIN`, and drawn
 *   as one band a sixth as tall (at least `SHUT_LEAST` px) across the middle, black above and below: a bright line, then nothing.
 *
 * A painter is made once (`createPatternPainter`) with what it works in; painting a frame allocates nothing.
 */

/** The frame the pattern's numbers are in (px), and the picture it is drawn on (px): half the frame, two of its px a pixel. */
export const FRAME_W = 1280, FRAME_H = 720;
export const PATTERN_W = 640, PATTERN_H = 360;
const SCALE = FRAME_W / PATTERN_W;

/** The static's blocks (px of the frame), coarse to fine, one for each sixth of the pattern. */
export const BLOCKS: readonly number[] = [10, 8, 6, 5, 4, 3];
/** The gratings' angles (radians) at turn 0 and their turn a frame; their pitches (px), how much each shrinks over the pattern, and the first's sway. */
export const ANGLE_1 = 0.5, TURN_1 = 0.11, ANGLE_2 = -0.5, TURN_2 = -0.07;
export const PITCH_1 = 70, SHRINK_1 = 30, SWAY_1 = 14, SWAY_RATE = 0.9, PITCH_2 = 55, SHRINK_2 = 20;
/** The static's grey where lit (from this to white), and the dark between. */
export const LIT_FLOOR = 0.3, DARK = 0.05;
/** The shut: over the last seven frames of a 27-frame pattern (a frame being 1/26 of it), along a power, brightened, a band a sixth as tall. */
export const SHUT_FRAMES = 7, PATTERN_STEP = 1 / 26, SHUT_SPAN = SHUT_FRAMES * PATTERN_STEP;
export const SHUT_POWER = 2.2, SHUT_GAIN = 1.6, SHUT_LEAST = 2;

/** The static's block (px of the frame) at a position through the pattern. */
export function blockAt(t: number): number {
  return BLOCKS[Math.max(0, Math.min(BLOCKS.length - 1, Math.floor(t * BLOCKS.length)))] as number;
}

/** Whether a turn of the pattern is flipped (static where it was dark): its second of every three pairs. */
export function flipped(turn: number): boolean {
  return Math.floor(turn / 2) % 3 === 1;
}

/** The middle rows of the frame (px) the shut keeps at `t`; -1 where the pattern is not shutting. */
export function shutRows(t: number): number {
  const left = (1 - t) / PATTERN_STEP;
  if (!(left < SHUT_FRAMES - 1e-9)) return -1;
  return Math.max(1, Math.floor(FRAME_H * Math.pow(Math.max(0, left) / SHUT_FRAMES, SHUT_POWER)));
}

/** The shut's band (px of the frame) for the rows it keeps. */
export function shutBand(keep: number): number {
  return Math.max(SHUT_LEAST, Math.floor(keep / 6));
}

/** The gratings at a position and turn: each one's direction (cos, sin) over its pitch. */
type Gratings = { c1: number; s1: number; c2: number; s2: number };

function gratingsInto(g: Gratings, t: number, turn: number): void {
  const a1 = ANGLE_1 + TURN_1 * turn, a2 = ANGLE_2 + TURN_2 * turn;
  const p1 = PITCH_1 - SHRINK_1 * t + SWAY_1 * Math.sin(SWAY_RATE * turn), p2 = PITCH_2 - SHRINK_2 * t;
  g.c1 = Math.cos(a1) / p1;
  g.s1 = Math.sin(a1) / p1;
  g.c2 = Math.cos(a2) / p2;
  g.s2 = Math.sin(a2) / p2;
}

/** Whether a grating's sine is positive at `u` cycles: in the first half of each cycle. */
const up = (u: number): boolean => u - Math.floor(u) < 0.5;

/**
 * Whether the gratings' product is positive at a point `x`, `y` px from the frame's middle (either side: only the distance counts), at
 * position `t` and turn `turn`, before any flip: where the static shows.
 */
export function litAt(t: number, turn: number, x: number, y: number): boolean {
  const g = { c1: 0, s1: 0, c2: 0, s2: 0 };
  gratingsInto(g, t, turn);
  const X = Math.abs(x), Y = Math.abs(y);
  return up(X * g.c1 + Y * g.s1) === up(X * g.c2 + Y * g.s2);
}

/** A small hash of a number (the static's value for a block and a frame). */
function mix(n: number): number {
  let t = (n + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** The static's value, 0 to 1, of a block (by its column and row from the frame's corner) on a frame (`grain`). */
export function staticAt(grain: number, bx: number, by: number): number {
  return mix(Math.imul(grain >>> 0, 0x9e3779b1) ^ mix(by * 65_536 + bx)) / 4294967296;
}

export type PatternPainter = {
  /** The pattern at position `t` (0 to 1) and turn `turn`, its static the frame `grain`'s, into `out` (RGBA, `PATTERN_W` by `PATTERN_H`). */
  paint(out: Uint8ClampedArray, t: number, turn: number, grain: number): void;
};

/** A painter, with what it works in made once. */
export function createPatternPainter(): PatternPainter {
  const hw = PATTERN_W / 2, hh = PATTERN_H / 2;
  /** The quarter's values (top left, rows then columns), and the shut's column sums. */
  const quarter = new Float32Array(hw * hh);
  const column = new Float64Array(hw);
  const g: Gratings = { c1: 0, s1: 0, c2: 0, s2: 0 };
  /** The quarter's rows from `j0` to its middle, as the frame shows them at `t`. */
  const fill = (t: number, turn: number, grain: number, j0: number): void => {
    gratingsInto(g, t, turn);
    const block = blockAt(t);
    const flip = flipped(turn);
    for (let j = j0; j < hh; j++) {
      // The pixel's middle, in px of the frame from its corner, and its distance from the frame's middle.
      const py = SCALE * j + SCALE / 2;
      const Y = FRAME_H / 2 - py;
      const by = Math.floor(py / block);
      for (let i = 0; i < hw; i++) {
        const px = SCALE * i + SCALE / 2;
        const X = FRAME_W / 2 - px;
        const lit = up(X * g.c1 + Y * g.s1) === up(X * g.c2 + Y * g.s2);
        const s = LIT_FLOOR + (1 - LIT_FLOOR) * staticAt(grain, Math.floor(px / block), by);
        quarter[j * hw + i] = lit !== flip ? s : DARK;
      }
    }
  };
  const grey = (out: Uint8ClampedArray, p: number, byte: number): void => {
    out[p] = byte;
    out[p + 1] = byte;
    out[p + 2] = byte;
    out[p + 3] = 255;
  };
  const put = (out: Uint8ClampedArray, i: number, j: number, v: number): void => {
    const byte = Math.round(255 * (v < 0 ? 0 : v > 1 ? 1 : v));
    // The four mirrored places of the quarter's pixel.
    const i2 = PATTERN_W - 1 - i, j2 = PATTERN_H - 1 - j;
    grey(out, (j * PATTERN_W + i) * 4, byte);
    grey(out, (j * PATTERN_W + i2) * 4, byte);
    grey(out, (j2 * PATTERN_W + i) * 4, byte);
    grey(out, (j2 * PATTERN_W + i2) * 4, byte);
  };
  return {
    paint(out, t, turn, grain) {
      const keep = shutRows(t);
      if (keep < 0) {
        fill(t, turn, grain, 0);
        for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) put(out, i, j, quarter[j * hw + i] as number);
        return;
      }
      // Shutting: the middle rows kept (at least one of the picture's), averaged down each column, as one band across the middle.
      const rows = Math.max(1, Math.round(keep / SCALE / 2));
      fill(t, turn, grain, hh - rows);
      column.fill(0);
      for (let j = hh - rows; j < hh; j++) for (let i = 0; i < hw; i++) column[i] = (column[i] as number) + (quarter[j * hw + i] as number);
      const band = Math.max(1, Math.round(shutBand(keep) / SCALE / 2));
      for (let j = 0; j < hh; j++) {
        const on = j >= hh - band;
        for (let i = 0; i < hw; i++) put(out, i, j, on ? ((column[i] as number) / rows) * SHUT_GAIN : 0);
      }
    },
  };
}
