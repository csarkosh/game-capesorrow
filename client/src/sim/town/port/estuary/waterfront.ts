/**
 * The downtown's waterfront on a bank of the estuary, as a record: the held plan's `Waterfront` (a front street along a quay, the rows behind it, the cross streets, the wharf street and its pier, handed to a
 * layout stage as plain data) written for a river's bank. `bankWaterfrontOf(site, side)` reads the bank's straight run and the road inland and decides nothing of the plat's draws, so a layout can lay blocks from it
 * without measuring the site again, and it draws no random number (nothing here has a stream).
 *
 * The quay lies along x. Its bearing is exact: the triple (1, 0, 1), `u` = (1, 0), and `v`, which points away from the water, is (0, side): there is no fit and no table. (The triple's own V is (0, -1), so on the north
 * bank `v` is its negative: a layout takes `u` and `v` from the record, and `mirrored` says which bank that is.) The wall of the quay stands `SETBACK` (8) m toward the water of the natural waterline, the quay's line
 * (where the front street's land begins) `APRON` (5, the quay's apron) behind the wall. Distances along `v` are measured from the line: the front street, row 0 (double-loaded, 55 to 65 m, one depth for the whole
 * downtown so that the streets are straight), the main street, then row 1 to the corridor of the road inland (double-loaded where 58 m or more is left, single-loaded from 26 m, none under that, and then a row 2
 * across the road). Cross streets stand every 72 to 104 m. The downtown may take 450 to 600 m of quay, never over 650.
 *
 * Where the downtown's bank is not the road's (the fallback of `zones.ts`) nothing runs behind it, and the record backs the rows with a street still to be laid, `MIRROR_BACK` behind the waterline. Where the bank's
 * straight run is under `SHORT_RUN` (380 m) the quay is a two-segment line: a chord along the funnel's waterline, then the run.
 */
import { COMPASS, nearestBearing, type Bearing } from "../../bearings.js";
import type { Vec } from "../../geom.js";
import { QUAY_APRON } from "../../levels.js";
import { estuaryEnd } from "../../shore.js";
import type { TownSite } from "../../site.js";
import { ROAD_CLEAR, lineD, runOf, waterD, zOf, type Edge } from "./bank.js";

/** Every authored number of the waterfront, metres. */
export const WATERFRONT = {
  /** The wall of the quay stands this far toward the water of the natural waterline (the ribbon's analytic depth there is about 3 m). */
  SETBACK: 8,
  /** The front street's width, and the main street's (20 after a fire). */
  FRONT: 14,
  MAIN: 18,
  MAIN_AFTER_FIRE: 20,
  /** Row 0's depth, double-loaded, and the depths row 1 may have: double-loaded from `ROW1_DOUBLE`, single-loaded from `ROW1_MIN`. */
  ROW0_MIN: 55,
  /** Where the room behind the quay is under what the narrowest row 0 needs (by a metre or two, in the shallowest of the 41 estuaries), row 0 may give up this much of its 55 m: the record says it did. */
  ROW0_SQUEEZE: 52,
  ROW0_MAX: 65,
  ROW1_DOUBLE: 58,
  ROW1_MIN: 26,
  ROW1_DOUBLE_MAX: 65,
  ROW1_SINGLE_MAX: 34,
  /** The depth of a row 2 across the road, taken where fewer than two rows fit. */
  ACROSS: 34,
  /** Cross streets stand this far apart, and are this wide. */
  CROSS_MIN: 72,
  CROSS_MAX: 104,
  CROSS: 14,
  /** The length of quay the downtown may take, and the length the record asks for where the run allows. */
  LENGTH_MIN: 450,
  LENGTH_MAX: 600,
  LENGTH_HARD: 650,
  LENGTH_WANT: 450,
  /** A bank's run shorter than this cannot hold the downtown's quay. */
  SHORT_RUN: 380,
  /** The road inland nearer the water's edge than this leaves the downtown too little room. */
  ROAD_NEAR: 90,
  /** The back street of a bank with no road inland stands this far behind the waterline (the median road, 155 m behind the water's edge). */
  MIRROR_BACK: 155,
  /** The public pier: its width, its longest length, and how near the axis it may come (the channel's 40 m kept clear, and a margin). */
  PIER_WIDTH: 8,
  PIER_LENGTH: 60,
  PIER_KEEP: 45,
  /** A two-segment quay's chord into the funnel is this long at least, and the downtown asks for this much more than the run's own length. */
  CHORD_MIN: 150,
  /** Depth is read along the rays every this many metres. */
  SAMPLE: 8,
} as const;

/** The bearing of every quay on a run: the triple (1, 0, 1), along x. */
export const RUN_BEARING: Bearing = { a: 1, b: 0, c: 1, deg: 90 };

/** A stretch of quay along one direction: its line, its wall, the rows' columns between the cross streets and the cross streets. */
export type QuaySegment = {
  readonly kind: "run" | "funnel";
  /** The quay line's ends, the seaward one first (the smaller x). */
  readonly a: Vec;
  readonly b: Vec;
  /** The wall of the quay: the line moved `APRON` toward the water. */
  readonly wall: { readonly a: Vec; readonly b: Vec };
  /** The unit vectors along the line and away from the water, and the bearing (the triple (1, 0, 1) on a run; the nearest of the table to a chord). */
  readonly u: Vec;
  readonly v: Vec;
  readonly bearing: Bearing;
  readonly length: number;
  /** The blocks' columns between the cross streets, from the seaward end. */
  readonly columns: readonly Column[];
  /** The cross streets from the seaward end (the first of a run that follows a funnel chord is the chord's last). */
  readonly cross: readonly CrossStreet[];
};

/** A column of the downtown between two cross streets, from `s0` to `s1` along the segment's line (the blocks' net span), and what fits behind it. */
export type Column = {
  readonly s0: number;
  readonly s1: number;
  /** The least distance along `v` from the quay's line to the back limit (the road's corridor, or the mirrored street) across the column. */
  readonly depth: number;
  /** What is left for row 1 after the front street, row 0 and the main street (may be negative). */
  readonly room: number;
  /** Row 0 always; row 1 where 26 m or more is left, double-loaded where 58 m or more. */
  readonly row1: "double" | "single" | "none";
  /** The depth row 1 takes (0 where none). */
  readonly row1Depth: number;
  /** Rows in all (1 or 2), and whether a row 2 stands across the road (where fewer than two rows fit). */
  readonly rows: 1 | 2;
  readonly across: boolean;
};

export type CrossStreet = {
  /** Its distance along the segment from `a`, its width, and its point on the quay line and the point where it meets the back limit. */
  readonly s: number;
  readonly width: number;
  readonly at: Vec;
  readonly back: Vec;
  /** The wharf street, which carries the public pier. */
  readonly wharf: boolean;
};

export type Waterfront = {
  /** The bank (+1 north, -1 south) and what stands behind the rows: the road inland, or a street still to be laid. */
  readonly bank: 1 | -1;
  readonly back: "road" | "street";
  /** The run's bearing, always the triple (1, 0, 1); on the north bank `v` is the triple's V turned about, and `mirrored` is true. */
  readonly bearing: Bearing;
  readonly mirrored: boolean;
  /** Along the run, and away from the water. */
  readonly u: Vec;
  readonly v: Vec;
  /** The segments from the seaward one: the run alone, or the funnel's chord and then the run. */
  readonly segments: readonly QuaySegment[];
  /** The quay line's total length, the length the downtown may take, and the stretch of the run it stands on. */
  readonly length: number;
  readonly limit: { readonly min: number; readonly max: number; readonly hard: number };
  readonly run: { readonly x0: number; readonly x1: number; readonly z: number; readonly length: number };
  /** The x range the quay line covers. */
  readonly span: { readonly x0: number; readonly x1: number };
  /** The widths of the strips from the quay's wall: the apron, the front street, row 0, the main street, the cross streets. */
  readonly widths: { readonly setback: number; readonly apron: number; readonly front: number; readonly row0: number; readonly main: number; readonly cross: number };
  /** The back limit as an edge (the road's corridor edge, or the mirrored street), the shallowest and the median depth to it from the line. */
  readonly backEdge: Edge;
  readonly depth: { readonly min: number; readonly median: number };
  /** How many columns have two rows, and how many have one and a row across the road. */
  readonly rows: { readonly two: number; readonly oneAndAcross: number };
  /** The wharf street's index among the cross streets of the segment that carries it, its x, and the public pier off it: the wall's point, its far end, its width. */
  readonly wharf: { readonly segment: number; readonly index: number; readonly x: number; readonly pier: { readonly a: Vec; readonly b: Vec; readonly width: number } };
  /** Every column has the front street, row 0 and the main street, and two rows or one and a row across the road; the least depth along the downtown and the reasons it does not fit, if it does not. */
  readonly squeezed: boolean;
  readonly fits: boolean;
  readonly problems: readonly string[];
};

export type WaterfrontOptions = {
  /** 1 for the run alone, 2 for a chord into the funnel and then the run; by default 2 where the run is under `SHORT_RUN`. */
  readonly segments?: 1 | 2;
  /** What stands behind the rows; by default the road inland where the bank is the road's. */
  readonly back?: "road" | "street";
  /** The main street is 20 m wide after a fire. */
  readonly fire?: boolean;
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The back limit of a bank as an edge: the road's corridor edge toward the water, or a street `MIRROR_BACK` behind the straight run's waterline. */
export function backEdgeOf(site: TownSite, bank: 1 | -1, back: "road" | "street"): Edge {
  if (back === "road") return { line: "road", offset: -ROAD_CLEAR };
  const run = runOf(site, bank);
  return { line: "axis", offset: Math.abs(run.z - (site.estuary as NonNullable<TownSite["estuary"]>).axisZ) + WATERFRONT.MIRROR_BACK };
}

/** The distance of a back limit from the axis at x (a street behind the bank is also held inside the floor's foot). */
export function backAt(site: TownSite, bank: 1 | -1, back: "road" | "street", edge: Edge, x: number): number {
  if (back === "road") return lineD(site, bank, "road", x) + edge.offset;
  return Math.min(edge.offset, lineD(site, bank, "foot", x) - 20);
}

/** The window of a run that suits a downtown of `length`: the one whose shallowest depth to the back limit is greatest, the seaward one of those within 6 m of it. */
export function downtownWindow(site: TownSite, bank: 1 | -1, back: "road" | "street", length: number): { readonly x0: number; readonly x1: number; readonly minDepth: number } {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const run = runOf(site, bank);
  const edge = backEdgeOf(site, bank, back);
  const lineQ = Math.abs(run.z - est.axisZ) - (WATERFRONT.SETBACK - QUAY_APRON);
  const total = run.x1 - run.x0;
  const len = Math.min(length, total);
  const minOver = (xa: number): number => {
    let m = Infinity;
    for (let x = xa; x <= xa + len + 0.001; x += est.step) m = Math.min(m, backAt(site, bank, back, edge, x) - lineQ);
    return m;
  };
  const starts: number[] = [];
  for (let xa = run.x0; xa + len <= run.x1 + 0.001; xa += est.step) starts.push(xa);
  let best = -Infinity;
  const mins = starts.map((xa) => {
    const m = minOver(xa);
    best = Math.max(best, m);
    return m;
  });
  for (let i = 0; i < starts.length; i++) if (mins[i]! >= best - 6) return { x0: starts[i]!, x1: starts[i]! + len, minDepth: mins[i]! };
  return { x0: run.x0, x1: run.x0 + len, minDepth: best };
}

/**
 * The downtown's window on a run: the length asked for (`LENGTH_WANT`, or the run's) at the best place, and a shorter one down to `LENGTH_MIN` (in steps of a station) only where the longer cannot keep the least
 * depth to the back limit at `need` (the front street, the narrowest row 0 and the main street); where none can, the longest whose shallowest depth is the greatest.
 */
function downtownLength(site: TownSite, bank: 1 | -1, back: "road" | "street", runLength: number, need: number): { readonly x0: number; readonly x1: number; readonly minDepth: number } {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const top = Math.min(WATERFRONT.LENGTH_WANT, runLength);
  const floor = Math.min(WATERFRONT.LENGTH_MIN, runLength);
  let best = downtownWindow(site, bank, back, top);
  if (best.minDepth >= need) return best;
  for (let len = top - est.step; len >= floor - 0.001; len -= est.step) {
    const w = downtownWindow(site, bank, back, len);
    if (w.minDepth >= need) return w;
    if (w.minDepth > best.minDepth + 0.001) best = w;
  }
  return best;
}

/** The distance along `v` from a point on the quay line to the back limit (exact where `v` is along z, bisected over a ray otherwise). */
function depthFrom(site: TownSite, bank: 1 | -1, back: "road" | "street", edge: Edge, p: Vec, v: Vec): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const dOf = (t: number): number => (p.z + v.z * t - est.axisZ) * bank - backAt(site, bank, back, edge, p.x + v.x * t);
  if (v.x === 0) return -dOf(0) / (v.z * bank);
  let lo = 0;
  let hi = 4;
  while (dOf(hi) < 0 && hi < 600) {
    lo = hi;
    hi += 4;
  }
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (dOf(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The point at `s` along a segment's line. */
function along(a: Vec, u: Vec, s: number): Vec {
  return { x: a.x + u.x * s, z: a.z + u.z * s };
}

/** The cross streets' count for a stretch: the one that makes the pitch nearest 88 m within 72 to 104 (or the fewest that is nearest, for a stretch too short for any). */
function crossCount(length: number): number {
  const lo = Math.max(1, -Math.floor(-length / WATERFRONT.CROSS_MAX + 1e-9));
  const hi = Math.max(lo, Math.floor(length / WATERFRONT.CROSS_MIN + 1e-9));
  return clamp(Math.round(length / 88), lo, hi);
}

/**
 * The waterfront record on a bank's straight run. A site with no estuary has none: this throws.
 */
export function bankWaterfrontOf(site: TownSite, side: 1 | -1, options: WaterfrontOptions = {}): Waterfront {
  const est = site.estuary;
  if (est === undefined) throw new Error("bankWaterfrontOf: the site has no estuary");
  const W = WATERFRONT;
  const run = runOf(site, side);
  const runLength = run.x1 - run.x0;
  const back = options.back ?? (side === est.road.side ? "road" : "street");
  const segmentsAsked = options.segments ?? (runLength < W.SHORT_RUN ? 2 : 1);
  const edge = backEdgeOf(site, side, back);
  const runD = Math.abs(run.z - est.axisZ);
  const lineRun = runD - (W.SETBACK - QUAY_APRON);
  const mainWidth = options.fire === true ? W.MAIN_AFTER_FIRE : W.MAIN;
  const u: Vec = { x: 1, z: 0 };
  const v: Vec = { x: 0, z: side };

  // The stretch of the run the downtown takes, and for a two-segment quay the chord that makes up the length.
  const mainWidth0 = options.fire === true ? W.MAIN_AFTER_FIRE : W.MAIN;
  const win = segmentsAsked === 2 ? { x0: run.x0, x1: run.x0 + Math.min(runLength, W.LENGTH_MAX), minDepth: 0 } : downtownLength(site, side, back, runLength, W.FRONT + W.ROW0_MIN + mainWidth0);
  const lines: { kind: "run" | "funnel"; a: Vec; b: Vec }[] = [];
  if (segmentsAsked === 2) {
    const chord = Math.max(W.CHORD_MIN, W.LENGTH_MIN - (win.x1 - win.x0));
    const xa = Math.max(est.x0 + 120, win.x0 - (chord - 8));
    lines.push({ kind: "funnel", a: { x: xa, z: zOf(site, side, waterD(site, side, xa) - (W.SETBACK - QUAY_APRON)) }, b: { x: win.x0, z: zOf(site, side, lineRun) } });
  }
  lines.push({ kind: "run", a: { x: win.x0, z: zOf(site, side, lineRun) }, b: { x: win.x1, z: zOf(site, side, lineRun) } });

  const segments: QuaySegment[] = [];
  const depthsAll: number[] = [];
  let wharfAt: { segment: number; index: number; x: number } | null = null;
  let two = 0;
  let oneAndAcross = 0;
  const problems: string[] = [];
  let total = 0;

  // One depth for row 0 over the whole downtown, so that its streets are straight: the deeper the room behind, the deeper the row.
  const probes: number[] = [];
  for (const ln of lines) {
    const dx = ln.b.x - ln.a.x;
    const dz = ln.b.z - ln.a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    const uu: Vec = { x: dx / len, z: dz / len };
    const vv: Vec = side === 1 ? { x: 0 - uu.z, z: uu.x } : { x: uu.z, z: 0 - uu.x };
    for (let s = 0; s <= len + 0.001; s += W.SAMPLE) probes.push(depthFrom(site, side, back, edge, along(ln.a, uu, Math.min(s, len)), vv));
  }
  const sortedProbes = [...probes].sort((p, q) => p - q);
  const median = sortedProbes[Math.floor(sortedProbes.length / 2)] as number;
  const minDepthAll = sortedProbes[0] as number;
  const roomForRow0 = Math.floor(minDepthAll - W.FRONT - mainWidth);
  const rich = Math.floor(clamp((median - 100) / 60, 0, 0.999) * 6);
  const row0 = clamp(Math.min(W.ROW0_MIN + 2 * rich, roomForRow0), W.ROW0_SQUEEZE, W.ROW0_MAX);

  for (let si = 0; si < lines.length; si++) {
    const ln = lines[si] as (typeof lines)[number];
    const dx = ln.b.x - ln.a.x;
    const dz = ln.b.z - ln.a.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    const uu: Vec = { x: dx / len, z: dz / len };
    const vv: Vec = side === 1 ? { x: 0 - uu.z, z: uu.x } : { x: uu.z, z: 0 - uu.x };
    const bearing = ln.kind === "run" ? RUN_BEARING : nearestBearing(dx, dz);
    const count = crossCount(len);
    const pitch = len / count;
    const columns: Column[] = [];
    const cross: CrossStreet[] = [];
    const wharfIndex = ln.kind === "run" ? Math.floor(count / 2) : -1;
    for (let i = 0; i <= count; i++) {
      const s = i * pitch;
      const at = along(ln.a, uu, s);
      const d = depthFrom(site, side, back, edge, at, vv);
      cross.push({ s, width: W.CROSS, at, back: { x: at.x + vv.x * d, z: at.z + vv.z * d }, wharf: i === wharfIndex && i > 0 && i < count });
      if (i === wharfIndex) wharfAt = { segment: si, index: i, x: at.x };
    }
    for (let i = 0; i < count; i++) {
      const s0 = i * pitch + W.CROSS / 2;
      const s1 = (i + 1) * pitch - W.CROSS / 2;
      let depth = Infinity;
      for (let s = i * pitch; s <= (i + 1) * pitch + 0.001; s += W.SAMPLE) depth = Math.min(depth, depthFrom(site, side, back, edge, along(ln.a, uu, Math.min(s, (i + 1) * pitch)), vv));
      depth = Math.min(depth, depthFrom(site, side, back, edge, along(ln.a, uu, (i + 1) * pitch), vv));
      const room = depth - W.FRONT - row0 - mainWidth;
      const row1: Column["row1"] = room >= W.ROW1_DOUBLE ? "double" : room >= W.ROW1_MIN ? "single" : "none";
      const row1Depth = row1 === "double" ? Math.min(room, W.ROW1_DOUBLE_MAX) : row1 === "single" ? Math.min(room, W.ROW1_SINGLE_MAX) : 0;
      const rows: 1 | 2 = row1 === "none" ? 1 : 2;
      if (rows === 2) two++;
      else oneAndAcross++;
      depthsAll.push(depth);
      if (depth < W.FRONT + row0 + mainWidth) problems.push(`column ${i} of segment ${si} is ${depth.toFixed(0)} m deep: the front street, row 0 and the main street need ${W.FRONT + row0 + mainWidth}`);
      columns.push({ s0, s1, depth, room, row1, row1Depth, rows, across: rows === 1 });
    }
    // A run that follows a chord shares its first cross street with it.
    const crossOut = ln.kind === "run" && si > 0 ? cross.slice(1) : cross;
    const wall = { a: { x: ln.a.x - vv.x * QUAY_APRON, z: ln.a.z - vv.z * QUAY_APRON }, b: { x: ln.b.x - vv.x * QUAY_APRON, z: ln.b.z - vv.z * QUAY_APRON } };
    segments.push({ kind: ln.kind, a: ln.a, b: ln.b, wall, u: uu, v: vv, bearing, length: len, columns, cross: crossOut });
    total += len;
  }

  const wh = wharfAt as { segment: number; index: number; x: number } | null;
  const wharfSeg = segments[wh === null ? segments.length - 1 : wh.segment] as QuaySegment;
  const wharfStreet = wharfSeg.cross.find((c) => c.wharf) ?? (wharfSeg.cross[Math.floor(wharfSeg.cross.length / 2)] as CrossStreet);
  const wallD = Math.abs(wharfStreet.at.z - est.axisZ) - QUAY_APRON;
  const pierLen = clamp(wallD - W.PIER_KEEP, 0, W.PIER_LENGTH);
  const wallPt: Vec = { x: wharfStreet.at.x, z: zOf(site, side, wallD) };
  const pier = { a: wallPt, b: { x: wallPt.x, z: zOf(site, side, wallD - pierLen) }, width: W.PIER_WIDTH };
  if (pierLen < 20) problems.push(`the public pier has only ${pierLen.toFixed(0)} m before the channel's kept clear`);
  if (total > W.LENGTH_HARD) problems.push(`the quay is ${total.toFixed(0)} m, over the ${W.LENGTH_HARD} m the downtown may take`);
  const sortedDepths = [...depthsAll].sort((p, q) => p - q);
  const x0 = (segments[0] as QuaySegment).a.x;
  const x1 = (segments[segments.length - 1] as QuaySegment).b.x;
  return {
    bank: side,
    back,
    bearing: RUN_BEARING,
    mirrored: side === 1,
    u,
    v,
    segments,
    length: total,
    limit: { min: W.LENGTH_MIN, max: W.LENGTH_MAX, hard: W.LENGTH_HARD },
    run: { x0: run.x0, x1: run.x1, z: run.z, length: runLength },
    span: { x0, x1 },
    widths: { setback: W.SETBACK, apron: QUAY_APRON, front: W.FRONT, row0, main: mainWidth, cross: W.CROSS },
    backEdge: edge,
    depth: { min: sortedDepths[0] as number, median: sortedDepths[Math.floor(sortedDepths.length / 2)] as number },
    rows: { two, oneAndAcross },
    wharf: { segment: wh === null ? segments.length - 1 : wh.segment, index: wh === null ? 0 : wh.index, x: wharfStreet.at.x, pier },
    squeezed: row0 < W.ROW0_MIN,
    fits: problems.length === 0,
    problems,
  };
}

/** The last station's x of the estuary, re-exported for the record's readers. */
export function stationsEnd(site: TownSite): number {
  return estuaryEnd(site.estuary as NonNullable<TownSite["estuary"]>);
}

/** The compass bearing, for a reader that wants the bearing of a street that crosses the run (the cross streets run along z: the triple (0, 1, 1)). */
export const CROSS_BEARING: Bearing = COMPASS;
