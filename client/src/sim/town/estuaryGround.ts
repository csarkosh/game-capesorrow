/**
 * What the made ground leaves alone on a coast with an estuary (`site.estuary`): the river's water and banks, the channel through the beach, and the
 * valley's floor. The graded plane (`ground.ts`) climbs from the quay to the highway's grade line and on up a hill, and where the town's cover reaches
 * a valley floor that is a wall: at 400 m inland it stands 13 to 20 m over the flats, and it fills the river's mouth. Two windows hold it off:
 *
 * - **The valley window** (`F`): 1 in the valley inland of the highway, where the coast's plane does not stand (it would be a wall: the hill's own slope is the valley's, and
 *   the flats are the estuary plane's, `estuaryPlane.ts`), 0 on the open coast and in the cove. It rises over `FLOOR_U_FROM` to `FLOOR_U_TO` metres
 *   inland of the highway's centre and falls over `FLOOR_FAR_FROM` to `FLOOR_FAR_TO` metres beyond the farthest bank's foot (the line where the slope has passed 14 percent).
 * - **The dry window** (`D`): 0 over the estuary's water, its banks (to the bank's top) and the channel kept clear through the beach seaward of the
 *   narrows, rising over `DRY_BLEND` metres beyond.
 *
 * The coast's plane's weight where the town's cover holds is multiplied by `(1 - F) * D`; the estuary plane's is `F * D * E` (`estuaryPlane.ts`). The plan's fill is not (it
 * is where the plan put it, and the plan keeps it away from the mouth).
 *
 * The lines (a bank's foot and top, as distances from the axis at the estuary's stations) are smoothed over a few stations and joined by cubic Hermite
 * pieces, so each window has an exact derivative that is continuous. Simulation code: `+ - * /`, `floor`, `min`, `max`, `sqrt`, `abs` only.
 */
import { smootherstepInto, STEP_R } from "./fill.js";
import { ESTUARY_CHANNEL_HALF } from "./siteEstuary.js";
import { ESTUARY_MOUTH_EASE, estuaryEnd } from "./shore.js";
import type { TownSite } from "./site.js";
import { regs, readView } from "./regs.js";
import type { R2, R3 } from "./regs.js";

/** The floor window rises with the offset from the highway's centre between these, metres. */
export const FLOOR_U_FROM = 10;
export const FLOOR_U_TO = 60;
/** The valley window falls to 0 between these distances (metres) beyond the farthest bank's foot, measured from the axis. */
export const FLOOR_FAR_FROM = 100;
export const FLOOR_FAR_TO = 300;
/** The dry window rises over this many metres beyond the bank's top, and a bank's top seaward of the narrows stands this far outside the channel's reach. */
export const DRY_BLEND = 16;
export const DRY_BANK = 10;
/** The dry window's edge stands this far (metres) beyond the envelope of the bank's top. */
export const DRY_MARGIN = 3;
/** The estuary plane's own dry window (`ESTUARY_DP`): 0 within `PLANE_DRY_MARGIN` metres of the envelope of the waterline, rising over `PLANE_DRY_BLEND` metres beyond it, so the plane takes the bank from the water's edge up (the bank's own top stands 6 m back of it). */
export const PLANE_DRY_MARGIN = 2.5;
export const PLANE_DRY_BLEND = 8;
/** A bank's foot is smoothed over the stations this many either side of one, and a bank's top over these. */
export const FLOOR_SMOOTH = 3;
export const DRY_SMOOTH = 2;

export const ESTUARY_GROUND_TUNABLES: Readonly<Record<string, number>> = { FLOOR_U_FROM, FLOOR_U_TO, FLOOR_FAR_FROM, FLOOR_FAR_TO, DRY_BLEND, DRY_BANK, DRY_MARGIN, PLANE_DRY_MARGIN, PLANE_DRY_BLEND, FLOOR_SMOOTH, DRY_SMOOTH };

/** A smooth line through stations: values and tangents (per metre of x) at each. */
type Line = { readonly v: readonly number[]; readonly m: readonly number[] };

/** One station's mean over the `radius` stations either side (the ends' means are of what is there). */
function smoothed(a: readonly number[], radius: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i++) {
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(a.length - 1, i + radius); j++) {
      s += a[j] as number;
      n++;
    }
    out.push(s / n);
  }
  return out;
}

/** The least value, over the stations `radius` either side of each, that no station within them stands over: the upper envelope of a line, so a smoothing of it never lies under the line it was made from. */
function envelope(a: readonly number[], radius: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i++) {
    let m = -Infinity;
    for (let j = Math.max(0, i - radius); j <= Math.min(a.length - 1, i + radius); j++) m = Math.max(m, a[j] as number);
    out.push(m);
  }
  return out;
}

function lineOf(a: readonly number[], radius: number, step: number): Line {
  const v = smoothed(a, radius);
  const m: number[] = [];
  const n = v.length;
  for (let i = 0; i < n; i++) {
    const lo = i > 0 ? i - 1 : i;
    const hi = i < n - 1 ? i + 1 : i;
    m.push(hi === lo ? 0 : ((v[hi] as number) - (v[lo] as number)) / ((hi - lo) * step));
  }
  return { v, m };
}

/** What a site's estuary windows are read from: each bank's foot and top as smoothed distances from the axis. */
export type EstuaryGround = {
  readonly x0: number;
  readonly step: number;
  readonly last: number;
  readonly axisZ: number;
  readonly footN: Line;
  readonly footS: Line;
  /** The sea-level waterline of each bank, as distances from the axis. */
  readonly waterN: Line;
  readonly waterS: Line;
  /** The road inland's bank (+1 north, -1 south) and where it leaves the highway (x). */
  readonly roadSide: 1 | -1;
  readonly roadStartX: number;
  readonly topN: Line;
  readonly topS: Line;
  /** The envelope of each waterline, as distances from the axis: what the estuary plane's dry window opens from. */
  readonly dryN: Line;
  readonly dryS: Line;
  /** The farthest any foot stands from the axis (past it the floor window is 0), and the least any top does (inside it the dry window is 0). */
  readonly footMax: number;
  readonly topMin: number;
};

const GROUNDS = new WeakMap<TownSite, EstuaryGround | null>();

/** The windows' lines of a site, made once; null where the site has no estuary. */
export function estuaryGroundOf(site: TownSite): EstuaryGround | null {
  const hit = GROUNDS.get(site);
  if (hit !== undefined) return hit;
  const est = site.estuary;
  let g: EstuaryGround | null = null;
  if (est !== undefined) {
    const dist = (a: readonly number[], sg: 1 | -1): number[] => a.map((z) => (z - est.axisZ) * sg);
    const footN = lineOf(dist(est.footN, 1), FLOOR_SMOOTH, est.step);
    const footS = lineOf(dist(est.footS, -1), FLOOR_SMOOTH, est.step);
    const waterN = lineOf(dist(est.waterN, 1), DRY_SMOOTH, est.step);
    const waterS = lineOf(dist(est.waterS, -1), DRY_SMOOTH, est.step);
    // The bank's top is the line the dry window opens from, so it is the envelope of the stations (a waterline that bulges at one station is not smoothed under the water) and a margin more.
    const topN = lineOf(envelope(dist(est.topN, 1), DRY_SMOOTH).map((v) => v + DRY_MARGIN), DRY_SMOOTH, est.step);
    const topS = lineOf(envelope(dist(est.topS, -1), DRY_SMOOTH).map((v) => v + DRY_MARGIN), DRY_SMOOTH, est.step);
    g = {
      x0: est.x0,
      step: est.step,
      last: estuaryEnd(est),
      axisZ: est.axisZ,
      footN,
      footS,
      waterN,
      waterS,
      roadSide: est.road.side,
      roadStartX: est.road.startX,
      topN,
      topS,
      dryN: lineOf(envelope(dist(est.waterN, 1), DRY_SMOOTH).map((v) => v + PLANE_DRY_MARGIN), DRY_SMOOTH, est.step),
      dryS: lineOf(envelope(dist(est.waterS, -1), DRY_SMOOTH).map((v) => v + PLANE_DRY_MARGIN), DRY_SMOOTH, est.step),
      footMax: Math.max(...footN.v, ...footS.v),
      topMin: Math.min(...topN.v, ...topS.v),
    };
  }
  GROUNDS.set(site, g);
  return g;
}

/** Where `lineInto` leaves its answer: the line's value at x and its slope in x. */
export const AT_R = regs<R2>(2);
/** `AT` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `AT_R`. */
export const AT = readView(AT_R, ["v", "d"] as const);

/** A line at x (clamped to the stations: past the ends the end's value, with no slope). Left in `AT`. */
export function lineInto(g: EstuaryGround, line: Line, x: number): void {
  const f = (x - g.x0) / g.step;
  const n = line.v.length;
  if (f <= 0) {
    AT_R[0] = line.v[0] as number;
    AT_R[1] = 0;
    return;
  }
  if (f >= n - 1) {
    AT_R[0] = line.v[n - 1] as number;
    AT_R[1] = 0;
    return;
  }
  const i = Math.floor(f);
  const t = f - i;
  const t2 = t * t;
  const t3 = t2 * t;
  const v0 = line.v[i] as number;
  const v1 = line.v[i + 1] as number;
  const m0 = (line.m[i] as number) * g.step;
  const m1 = (line.m[i + 1] as number) * g.step;
  AT_R[0] = (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * m1;
  AT_R[1] = ((6 * t2 - 6 * t) * v0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * v1 + (3 * t2 - 2 * t) * m1) / g.step;
}

/** Where `estuaryWindowInto` leaves its answer: the weight `(1 - F) * D` the coast's plane is multiplied by, with its partials. Read at once, before any other call. */
export const ESTUARY_WINDOW_R = regs<R3>(3);
ESTUARY_WINDOW_R[0] = 1;
/** `ESTUARY_WINDOW` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `ESTUARY_WINDOW_R`. */
export const ESTUARY_WINDOW = readView(ESTUARY_WINDOW_R, ["v", "dx", "dz"] as const);
/** And its two factors: the dry window `D` and the valley window `F`, each with its partials. */
export const ESTUARY_D_R = regs<R3>(3);
ESTUARY_D_R[0] = 1;
/** `ESTUARY_D` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `ESTUARY_D_R`. */
export const ESTUARY_D = readView(ESTUARY_D_R, ["v", "dx", "dz"] as const);
export const ESTUARY_F_R = regs<R3>(3);
/** `ESTUARY_F` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `ESTUARY_F_R`. */
export const ESTUARY_F = readView(ESTUARY_F_R, ["v", "dx", "dz"] as const);
/** And the estuary plane's dry window `Dp`: the dry window's, but opened from the waterline's envelope and not from the bank's top. */
export const ESTUARY_DP_R = regs<R3>(3);
ESTUARY_DP_R[0] = 1;
/** `ESTUARY_DP` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `ESTUARY_DP_R`. */
export const ESTUARY_DP = readView(ESTUARY_DP_R, ["v", "dx", "dz"] as const);

/**
 * The factor the plane's weight is multiplied by at a point of the site's frame (`xf`, `zr`), whose offset from the highway's centre is `u` (with slope
 * `uDz` in z): `(1 - F) * D` with its partials, left in `ESTUARY_WINDOW`; 1 with no partials (writing nothing else) where neither window has a say.
 */
export function estuaryWindowInto(g: EstuaryGround, xf: number, zr: number, u: number, uDz: number): void {
  const rz = zr - g.axisZ;
  const north = rz >= 0;
  const d = north ? rz : -rz;
  const dDz = north ? 1 : -1;
  // The dry window: 0 inside the bank's top (the water, the bank, and the channel through the beach), rising over `DRY_BLEND`.
  let dV = 1;
  let dDx = 0;
  let dDzp = 0;
  let dpV = 1;
  let dpDx = 0;
  let dpDz = 0;
  if (xf > g.x0 - 480 && d < g.footMax) {
    const topLine = north ? g.topN : g.topS;
    let edge = 0;
    let edgeDx = 0;
    if (xf >= g.x0) {
      lineInto(g, topLine, xf);
      edge = AT_R[0];
      edgeDx = AT_R[1];
    } else {
      // Seaward of the narrows the channel through the beach: the top at the narrows eases to the channel's reach and its bank over `ESTUARY_MOUTH_EASE`.
      lineInto(g, topLine, g.x0);
      const top0 = AT_R[0];
      const r = (g.x0 - xf) / ESTUARY_MOUTH_EASE;
      const t = r >= 1 ? 1 : r;
      const e = t * t * (3 - 2 * t);
      const eD = r >= 1 ? 0 : (-6 * t * (1 - t)) / ESTUARY_MOUTH_EASE;
      const far = ESTUARY_CHANNEL_HALF + DRY_BANK;
      edge = top0 + (far - top0) * e;
      edgeDx = (far - top0) * eD;
    }
    // Past the last station the lines hold their end.
    smootherstepInto(edge, edge + DRY_BLEND, d);
    dV = STEP_R[0];
    const s = STEP_R[1];
    // The estuary plane's: from the waterline's envelope (inland of the narrows; seaward of them the channel's, as above).
    if (xf >= g.x0) {
      lineInto(g, north ? g.dryN : g.dryS, xf);
      const wedge = AT_R[0];
      const wedgeDx = AT_R[1];
      smootherstepInto(wedge, wedge + PLANE_DRY_BLEND, d);
      dpV = STEP_R[0];
      dpDx = -STEP_R[1] * wedgeDx;
      dpDz = STEP_R[1] * dDz;
    } else {
      dpV = dV;
      dpDx = -s * edgeDx;
      dpDz = s * dDz;
    }
    // d(step)/dx through the edge: -s * edgeDx (the step's argument is d, its edges move with x).
    // smootherstep(e0, e1, d)'s partial in an edge that moves together is the negative of its partial in d: both edges shift by edgeDx.
    dDx = -s * edgeDx;
    dDzp = s * dDz;
  }
  // The valley window: 1 inland of the highway's first metres and out to the farthest foot, falling to 0 over `FLOOR_FAR_FROM` to `FLOOR_FAR_TO` beyond it.
  let fV = 0;
  let fDx = 0;
  let fDzp = 0;
  if (u > FLOOR_U_FROM && d < g.footMax + FLOOR_FAR_TO) {
    smootherstepInto(FLOOR_U_FROM, FLOOR_U_TO, u);
    const aV = STEP_R[0];
    const aD = STEP_R[1];
    smootherstepInto(g.footMax + FLOOR_FAR_FROM, g.footMax + FLOOR_FAR_TO, d);
    const cV = 1 - STEP_R[0];
    const cD = -STEP_R[1] * dDz;
    fV = aV * cV;
    fDx = aD * cV;
    fDzp = aD * uDz * cV + aV * cD;
  }
  // The product (1 - F) * D.
  const oneMinus = 1 - fV;
  ESTUARY_WINDOW_R[0] = oneMinus * dV;
  ESTUARY_WINDOW_R[1] = -fDx * dV + oneMinus * dDx;
  ESTUARY_WINDOW_R[2] = -fDzp * dV + oneMinus * dDzp;
  ESTUARY_DP_R[0] = dpV;
  ESTUARY_DP_R[1] = dpDx;
  ESTUARY_DP_R[2] = dpDz;
  ESTUARY_D_R[0] = dV;
  ESTUARY_D_R[1] = dDx;
  ESTUARY_D_R[2] = dDzp;
  ESTUARY_F_R[0] = fV;
  ESTUARY_F_R[1] = fDx;
  ESTUARY_F_R[2] = fDzp;
}
