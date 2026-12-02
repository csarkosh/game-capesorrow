/**
 * The height of the town's spur's bed along its track, as one pure function that the plan (which asks whether a route can be laid at a railroad's
 * grade, from the heights the site knows) and the world (`railSpur.ts`, from the heights the engine leaves) both call, so that what the plan
 * accepts is what the world builds.
 *
 * By arclength `s`: the bed starts at the main line's grade line (`g0`: the spur leaves the main line's bench there, so the two beds are one), is
 * PINNED flush at each place the spur crosses the highway (the highway's paving is the grade line and the rails' heads lie in it: the bed is
 * `RAIL_HEAD` under it, and is held exactly there across the highway's bed), eases from the last pin (or the start) to the made ground's own height
 * over `SPUR_EASE` metres (more where the ground stands far off), is smoothed, and has its grade held to `SPUR_GRADE`. A trestle's stretch stays at
 * the deck's level. The bed is graded into the ground (`spurGround.ts`, a bench and its banks), so that it may stand off the natural ground; the track
 * ENDS where it would stand more than `SPUR_CUT` metres off it (past `SPUR_FREE` metres from the start): the plan refuses such a route, so it never ends early.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */

/** The bed eases from its start (or the last pin) to the ground's height over this many metres of track. */
export const SPUR_EASE = 45;
/** ... or this many metres for each metre the ground stands off the start's height 100 m along (a railroad's grade of 2.5 percent). */
export const SPUR_EASE_PER_M = 50;
/** The bed's grade is held to this (rise over run): a train does not climb more than two in a hundred on a spur. */
export const SPUR_GRADE = 0.02;
/** ... and the plan holds the bed to this, a little under, so that what the world sets exactly (the first point, the crossing's pins) cannot take it over `SPUR_GRADE`. */
export const SPUR_PLAN_GRADE = 0.019;
/** The bed is graded into the ground (`spurGround.ts`), but a cut or a fill deeper than this is no spur: the plan's route is refused where the bed stands further than this off the ground, metres. */
export const SPUR_CUT = 9;
export const SPUR_FREE = 100;
/** The bed's height is smoothed by this many passes of a three-point average along the track's points. */
export const SPUR_SMOOTH = 4;
/** A rail's head stands this far over its bed (`RAIL_TOP` of the drawing): the bed under a flush crossing is this much under the paving. */
export const RAIL_HEAD = 0.36;
/** Where the spur crosses the highway its rails lie in the paving: a point of the track within this far of the highway's centre is held (the bed is `RAIL_HEAD` under the paving, less `SPUR_PAVING_LIFT`), metres. The highway's bed is 5.5 m a side and the shoulder 1 m more. */
export const SPUR_FLUSH_HALF = 6.5;
/** The rails' heads stand this far over the highway's grade line (a finger over the paving, which lies 1.2 cm over it, so the two are no face in one plane), metres. */
export const SPUR_PAVING_LIFT = 0.035;

/** A point of the bed held at a height (a crossing of the highway): its index and height. */
export type BedPin = { readonly i: number; readonly h: number };

export type BedIn = {
  /** Arclength of each point, metres. */
  readonly s: readonly number[];
  /** Whether each point is on a trestle. */
  readonly wet: readonly boolean[];
  /** The ground's height under each point, no lower than the deck's level. */
  readonly ground: readonly number[];
  /** The main line's grade line where the spur leaves it, and the deck's level (a trestle's bed). */
  readonly g0: number;
  readonly deck: number;
  /** The pins, ascending by index. */
  readonly pins: readonly BedPin[];
};

export type Bed = {
  readonly h: number[];
  /** The number of points the track keeps (the rest is cut off where the bed stands too far off the ground). */
  readonly end: number;
};

function smootherstep(a: number, b: number, x: number): number {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** The bed's heights, and where the track ends. */
export function bedOf(inp: BedIn): Bed {
  const n = inp.s.length;
  const s = inp.s;
  const pinAt: (number | undefined)[] = [];
  for (let i = 0; i < n; i++) pinAt.push(undefined);
  for (const p of inp.pins) pinAt[p.i] = p.h;
  const first = inp.pins.length > 0 ? (inp.pins[0] as BedPin) : null;
  const last = inp.pins.length > 0 ? (inp.pins[inp.pins.length - 1] as BedPin) : null;
  const startOf = last === null ? 0 : (s[last.i] as number);
  const hStart = last === null ? inp.g0 : last.h;
  let k100 = n - 1;
  for (let i = 0; i < n; i++) {
    if ((s[i] as number) >= startOf + 100) {
      k100 = i;
      break;
    }
  }
  const ease = Math.max(SPUR_EASE, SPUR_EASE_PER_M * Math.abs((inp.ground[k100] as number) - hStart));
  let h: number[] = [];
  for (let i = 0; i < n; i++) {
    const pin = pinAt[i];
    if (pin !== undefined) {
      h.push(pin);
      continue;
    }
    if (inp.wet[i]) {
      h.push(inp.deck);
      continue;
    }
    const si = s[i] as number;
    if (first !== null && i < first.i) {
      // Before the first pin: from the main line's height to the pin's, by length.
      const sp = s[first.i] as number;
      h.push(sp > 1e-9 ? inp.g0 + (first.h - inp.g0) * (si / sp) : first.h);
      continue;
    }
    if (last !== null && i < last.i) {
      // Between pins (a crossing's two ends): joined straight.
      let lo = 0;
      for (const p of inp.pins) if (p.i < i) lo = p.i;
      let hi = last.i;
      for (const p of inp.pins) if (p.i > i) {
        hi = p.i;
        break;
      }
      const a = s[lo] as number;
      const b = s[hi] as number;
      const ha = pinAt[lo] as number;
      const hb = pinAt[hi] as number;
      h.push(b - a > 1e-9 ? ha + (hb - ha) * ((si - a) / (b - a)) : ha);
      continue;
    }
    const e = smootherstep(0, ease, si - startOf);
    h.push(hStart + ((inp.ground[i] as number) - hStart) * e);
  }
  for (let pass = 0; pass < SPUR_SMOOTH; pass++) {
    const next = h.slice();
    for (let i = 1; i < n - 1; i++) if (!inp.wet[i] && pinAt[i] === undefined) next[i] = ((h[i - 1] as number) + 2 * (h[i] as number) + (h[i + 1] as number)) / 4;
    h = next;
  }
  // The grade held: forward from the start, then back from the end, then forward again; the deck's level on a trestle and the pins stay.
  for (const dir of [1, -1, 1]) {
    for (let k = 1; k < n; k++) {
      const i = dir === 1 ? k : n - 1 - k;
      const j = dir === 1 ? i - 1 : i + 1;
      if (i === 0 || inp.wet[i] || pinAt[i] !== undefined) continue;
      const lim = SPUR_PLAN_GRADE * Math.abs((s[i] as number) - (s[j] as number));
      h[i] = Math.max((h[j] as number) - lim, Math.min((h[j] as number) + lim, h[i] as number));
    }
  }
  let end = n;
  for (let i = 0; i < n; i++) {
    if ((s[i] as number) > SPUR_FREE && !inp.wet[i] && Math.abs((h[i] as number) - (inp.ground[i] as number)) > SPUR_CUT) {
      end = i;
      break;
    }
  }
  while (end > 1 && inp.wet[end - 1]) end--;
  return { h, end };
}

/** The steepest grade along a bed, rise over run, between consecutive points of the first `end`. */
export function steepest(s: readonly number[], h: readonly number[], end: number): number {
  let g = 0;
  for (let i = 1; i < end; i++) {
    const run = (s[i] as number) - (s[i - 1] as number);
    if (run > 1e-9) g = Math.max(g, Math.abs((h[i] as number) - (h[i - 1] as number)) / run);
  }
  return g;
}
