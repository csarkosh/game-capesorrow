/**
 * The town's own track on a river's estuary: where the spur leaves the railroad's main line, crosses the coast highway at grade once, runs along the industrial bank to the terminal's siding and on to the mill.
 *
 * The main line runs `RAIL_OFFSET` (16 m) seaward of the highway's centre all along the coast, so a spur that leaves it to cross the highway curves out of a line only 16 m from what it must cross: at the least radius a
 * train takes (`SPUR_MIN_RADIUS`, 65 m) the track is turned about 40 degrees from the highway's direction where it crosses (a long skew crossing), and that is as square as the geometry allows. The route is a few
 * waypoints (the junction on the main line, a point east of the highway, a leg that crosses the port road square and arrives at the siding's line from the west, the siding, and the mill) rounded with arcs (`roundedPath`).
 * It is searched, nearest first: the highway's crossing at distances from the axis outward (where the highway's grade stands low over the ground east of it, so that the bed can come down to the land at the grade a train
 * climbs, `spurBed.ts`), three turns off the main line, and the leg's place along the bank. A candidate is taken only if its least radius is 65 m, its bed (the same function the world builds it with) holds a grade of two in
 * a hundred and stays within `SPUR_CUT` of the ground along all of its length, it crosses the highway once at a good angle, crosses every street at a good angle or keeps clear of it, and is clear of the plan's blocks (the
 * terminal's and the mill's excepted), the estuary's water and the keep-out zones.
 *
 * Where no route reaches the mill the track serves the terminal only; where none reaches the terminal there is no spur and the history says so (`plan.ts`). Nothing here draws a random number.
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only.
 */
import { contains, dist, segCross, segSegDist, type Poly, type Vec } from "../../geom.js";
import { LAND_QUAY_HEIGHT, heightAt, inChannel, inEstuaryWater, type Land } from "../../land.js";
import { DECK_TOP } from "../../levels.js";
import { RAIL_OFFSET } from "../../rail.js";
import { roadAt } from "../../shore.js";
import type { TownSite } from "../../site.js";
import { RAIL_HEAD, SPUR_FLUSH_HALF, SPUR_GRADE, SPUR_PAVING_LIFT, bedOf, steepest, type BedPin } from "../../spurBed.js";
import type { Block, Spur, Street } from "../../types.js";
import { densify, leastRadius, relaxed, roundedPath, SPUR_MIN_RADIUS } from "../spur.js";
import { zoneBand, type EstuaryZones } from "./zones.js";

/** Every authored number of the route, metres unless said. */
export const SPUR_ROUTE = {
  /** The spur's points are at most this far apart, and (near the highway's bed) this far. */
  POINT_STEP: 8,
  FINE_STEP: 2,
  FINE_REACH: 16,
  /** The corner arcs' radius where the legs allow it. */
  RADIUS: 85,
  /** An arc is cut into 2^n chords: at 5, one chord of 85 m radius's quarter turn is 4 m. */
  ARC_BISECTIONS: 5,
  /** The leg "beyond" the junction along the main line, so that the first corner's arc begins on the line. */
  BEYOND: 140,
  /** The distances of the highway crossing from the axis tried, from the first to the last, and the step. */
  D_FROM: 165,
  D_TO: 640,
  D_STEP: 20,
  /** The first leg falls toward the axis by this share of its run east (0: due east), tried. */
  SLOPES: [0, 0.3, 0.6, 1, 1.5, 2.2],
  /** The square leg across the port road stands this far west of the siding's start, tried. */
  LEG_BACK: [60, 90, 130, 170, 220, 280, 340],
  /** A crossing of the highway or of a street is no sharper than this (the sine of the angle). */
  CROSS_SIN: 0.5,
  /** The track keeps this far from a street's edge that it does not cross, from any block (the terminal's and the mill's excepted), and from the estuary's water. */
  STREET_CLEAR: 7,
  NEAR_CROSSING: 30,
  BLOCK_CLEAR: 6,
  WATER_CLEAR: 8,
  ZONE_CLEAR: 12,
  /** The highest the highway stands over the land east of it at the crossing: where it is higher, the bed cannot come down. */
  HIGH_OVER: 6.5,
  /** The track ends this far past the siding's end, and the mill's block holds the track's end this far inside it. */
  SIDING_PAST: 20,
  MILL_INSET: 16,
} as const;

export type SpurMode = "full" | "terminal" | "none";

export type SpurRouteIn = {
  readonly site: TownSite;
  readonly zones: EstuaryZones;
  readonly land: Land;
  readonly streets: readonly Street[];
  /** Every block of the plan, and the ids of the terminal's and the mill's, which the track may pass through. */
  readonly blocks: readonly Block[];
  readonly terminalBlocks: readonly number[];
  readonly millBlocks: readonly number[];
  readonly name: string;
};

export type SpurRouteOut = {
  readonly spur: Spur | null;
  readonly mode: SpurMode;
  readonly why: string;
  /** What the search found, for the measure: the crossing's distance from the axis, the sine of its angle with the highway, the bed's steepest grade, candidates tried. */
  readonly found: { readonly d: number; readonly sin: number; readonly grade: number; readonly tried: number } | null;
};

type Pt = Vec;

/** The main line's centre at a z, in the frame (the highway's line shifted seaward). */
function mainAt(site: TownSite, z: number): Pt {
  return { x: roadAt(site, z) - RAIL_OFFSET, z };
}

/** The highway's grade line at a z, or undefined where the site has none. */
function gradeLine(site: TownSite, z: number): number | undefined {
  const g = site.grade;
  if (g === undefined) return undefined;
  const f = Math.max(0, Math.min(g.length - 1, (z - site.z0) / site.step));
  const i = Math.min(g.length - 2, Math.floor(f));
  return (g[i] as number) + ((g[i + 1] as number) - (g[i] as number)) * (f - i);
}

/** Whether a polyline touches a polygon (a point inside it, or an edge within `margin`). */
function touches(pts: readonly Pt[], poly: Poly, margin: number): boolean {
  for (let i = 0; i < pts.length; i++) if (contains(poly, pts[i] as Pt, margin)) return true;
  for (let i = 1; i < pts.length; i++) {
    for (let k = 0; k < poly.length; k++) {
      if (segSegDist(pts[i - 1] as Pt, pts[i] as Pt, poly[k] as Pt, poly[(k + 1) % poly.length] as Pt) < margin) return true;
    }
  }
  return false;
}

type Checked = { readonly ok: boolean; readonly why: string; readonly crossD: number; readonly sin: number; readonly grade: number; readonly bed?: { readonly heights: readonly number[]; readonly offs: readonly number[] } };

/** The route's points from the waypoints: corners rounded, cut every `POINT_STEP`, relaxed to the least radius, the first (beyond) dropped, and cut finer within reach of the highway. */
export function pointsOf(way: readonly Pt[]): Pt[] {
  return relaxed(densify(roundedPath(way, SPUR_ROUTE.RADIUS, SPUR_ROUTE.ARC_BISECTIONS), SPUR_ROUTE.POINT_STEP), SPUR_MIN_RADIUS, 4).slice(1);
}

/** The ground the plan guesses under a point (the terminal's yard is a level pad at the quay's height). */
function groundGuess(inp: SpurRouteIn, p: Pt): number {
  const y = inp.zones.terminal.yard;
  if (p.x >= y.x0 - 8 && p.x <= y.x1 + 8 && p.z >= Math.min(y.z0, y.z1) && p.z <= Math.max(y.z0, y.z1)) return LAND_QUAY_HEIGHT;
  return heightAt(inp.land, p.x, p.z);
}

/** The streets that count as ways a track crosses (not alleys, the wharf, the highway, a stair). */
function isWay(st: Street): boolean {
  return st.kind !== "alley" && st.kind !== "wharf" && st.kind !== "highway" && st.kind !== "stair" && st.kind !== "rail";
}

/** The bed's heights and the validity of a route, on the plan's own guesses of the ground. */
function check(inp: SpurRouteIn, pts: readonly Pt[], serves: SpurMode, end: Pt): Checked {
  const site = inp.site;
  const bad = (why: string): Checked => ({ ok: false, why, crossD: 0, sin: 0, grade: 0 });
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const n = pts.length;
  if (n < 12) return bad("too short");
  if (leastRadius(pts) < SPUR_MIN_RADIUS) return bad("radius");
  // Water, land, zones.
  const ss: number[] = [0];
  const ground: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i] as Pt;
    if (i > 0) ss.push((ss[i - 1] as number) + dist(pts[i - 1] as Pt, p));
    const gh = groundGuess(inp, p);
    if (!(gh >= 0)) return bad("off the land");
    if (inEstuaryWater(site, p, SPUR_ROUTE.WATER_CLEAR) || inChannel(site, p, SPUR_ROUTE.WATER_CLEAR)) return bad("water");
    ground.push(Math.max(DECK_TOP, gh));
  }
  for (const z of inp.zones.zones) {
    if (z.bank !== inp.zones.industrialBank) continue;
    if (z.use !== "tank farm" && z.use !== "coast guard") continue;
    for (let i = 0; i < n; i++) {
      const p = pts[i] as Pt;
      if (p.x < z.x0 - SPUR_ROUTE.ZONE_CLEAR || p.x > z.x1 + SPUR_ROUTE.ZONE_CLEAR) continue;
      const d = (p.z - est.axisZ) * z.bank;
      const band = zoneBand(site, z, p.x);
      if (d > band.near - SPUR_ROUTE.ZONE_CLEAR && d < band.far + SPUR_ROUTE.ZONE_CLEAR) return bad("zone");
    }
  }
  // The highway: once, at a good angle, and never again nearer than `HIGHWAY_AFTER` east of it.
  let crossings = 0;
  let sin = 0;
  let crossD = 0;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1] as Pt;
    const b = pts[i] as Pt;
    const za = Math.min(a.z, b.z);
    const zb = Math.max(a.z, b.z);
    const k0 = Math.max(0, Math.floor((za - site.z0) / site.step) - 1);
    const k1 = Math.min(site.roadX.length - 2, Math.floor((zb - site.z0) / site.step) + 1);
    for (let k = k0; k <= k1; k++) {
      const hz = site.z0 + k * site.step;
      const c = segCross(a, b, { x: site.roadX[k] as number, z: hz }, { x: site.roadX[k + 1] as number, z: hz + site.step });
      if (c === null) continue;
      crossings++;
      const ux = (b.x - a.x) / Math.max(1e-9, dist(a, b));
      const uz = (b.z - a.z) / Math.max(1e-9, dist(a, b));
      const lx = (site.roadX[k + 1] as number) - (site.roadX[k] as number);
      const ll = Math.sqrt(lx * lx + site.step * site.step);
      sin = Math.abs(ux * (site.step / ll) - uz * (lx / ll));
      crossD = Math.abs(hz + site.step * c.s - est.axisZ);
    }
  }
  if (crossings !== 1) return bad(`highway ${crossings}`);
  if (sin < SPUR_ROUTE.CROSS_SIN) return bad("crossing angle");
  // The bed, as the world will make it.
  const g0 = gradeLine(site, (pts[0] as Pt).z) ?? (ground[0] as number);
  const pins: BedPin[] = [];
  for (let i = 1; i < n; i++) {
    const p = pts[i] as Pt;
    if (Math.abs(p.x - roadAt(site, p.z)) <= SPUR_FLUSH_HALF) {
      const gl = gradeLine(site, p.z);
      if (gl !== undefined) pins.push({ i, h: gl - RAIL_HEAD + SPUR_PAVING_LIFT });
    }
  }
  const bed = bedOf({ s: ss, wet: pts.map(() => false), ground, g0, deck: DECK_TOP, pins });
  if (bed.end < n) {
    return bad("bed leaves the ground");
  }
  const grade = steepest(ss, bed.h, n);
  if (grade > SPUR_GRADE + 1e-6) return bad("grade");
  // The main line, not run beside again after the junction.
  for (let i = 0; i < n; i++) {
    if ((ss[i] as number) < 110) continue;
    const p = pts[i] as Pt;
    if (Math.abs(p.x - (roadAt(site, p.z) - RAIL_OFFSET)) < 10) {
      return bad("back on the main line");
    }
  }
  // Blocks: none but the terminal's and the mill's.
  for (const b of inp.blocks) {
    if (inp.terminalBlocks.includes(b.id) || inp.millBlocks.includes(b.id)) continue;
    if (touches(pts, b.polygon, SPUR_ROUTE.BLOCK_CLEAR)) return bad(`block ${b.id}`);
  }
  // Streets: crossed at a good angle or kept clear (the track's stretch within `NEAR_CROSSING` m of a crossing is the crossing's own).
  for (const st of inp.streets) {
    if (!isWay(st)) continue;
    const reach = st.width / 2 + SPUR_ROUTE.STREET_CLEAR;
    const at: number[] = [];
    // The street's box: a piece of the route whose own box lies clear of it (by more than the clearance asked) neither crosses it nor comes within that of it.
    const sx0 = Math.min(st.a.x, st.b.x);
    const sx1 = Math.max(st.a.x, st.b.x);
    const sz0 = Math.min(st.a.z, st.b.z);
    const sz1 = Math.max(st.a.z, st.b.z);
    const clear = (a: Pt, b: Pt, gap: number): boolean => Math.min(a.x, b.x) - sx1 > gap || sx0 - Math.max(a.x, b.x) > gap || Math.min(a.z, b.z) - sz1 > gap || sz0 - Math.max(a.z, b.z) > gap;
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1] as Pt;
      const b = pts[i] as Pt;
      if (clear(a, b, 1e-6)) continue;
      const c = segCross(a, b, st.a, st.b);
      if (c === null) continue;
      const sl = Math.max(1e-9, dist(st.a, st.b));
      const tl = Math.max(1e-9, dist(a, b));
      const s1 = Math.abs(((b.x - a.x) * (st.b.z - st.a.z) - (b.z - a.z) * (st.b.x - st.a.x)) / (sl * tl));
      if (s1 < SPUR_ROUTE.CROSS_SIN) return bad(`street ${st.id} angle`);
      at.push((ss[i - 1] as number) + c.t * tl);
    }
    for (let i = 1; i < n; i++) {
      if (clear(pts[i - 1] as Pt, pts[i] as Pt, reach + 1e-6)) continue;
      const mid = ((ss[i - 1] as number) + (ss[i] as number)) / 2;
      if (at.some((q) => Math.abs(q - mid) < SPUR_ROUTE.NEAR_CROSSING)) continue;
      if (segSegDist(pts[i - 1] as Pt, pts[i] as Pt, st.a, st.b) < reach) return bad(`street ${st.id} near`);
    }
  }
  // It reaches what it serves.
  const last = pts[n - 1] as Pt;
  if (dist(last, end) > 12) return bad("end");
  void serves;
  return { ok: true, why: "", crossD, sin, grade, bed: { heights: bed.h, offs: bed.h.map((h, i) => h - (ground[i] as number)) } };
}

/** The d interval of a polygon at an x: the nearest and farthest distance from the axis of its points there (sampled), or null. */
function bandOf(poly: Poly, axisZ: number, bank: 1 | -1, x: number): { lo: number; hi: number } | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let z = -2000; z <= 2000; z += 4) {
    if (contains(poly, { x, z: axisZ + bank * z }, 0)) {
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
  }
  return lo === Infinity ? null : { lo, hi };
}

/** Routes the spur for a town on a river's estuary: the best route that serves the terminal and the mill, else the terminal only, else none. */
export function routeSpur(inp: SpurRouteIn): SpurRouteOut {
  const site = inp.site;
  const est = site.estuary;
  const none = (why: string, tried = 0): SpurRouteOut => ({ spur: null, mode: "none", why, found: tried > 0 ? { d: 0, sin: 0, grade: 0, tried } : null });
  if (est === undefined) return none("no estuary");
  const zn = inp.zones;
  const tm = zn.terminal;
  if (zn.terminalOption !== "estuary" || !tm.valid || inp.terminalBlocks.length === 0) return none("no terminal on the estuary");
  const I = zn.industrialBank;
  const axis = est.axisZ;
  const zOfD = (d: number): number => axis + I * d;
  const sidingZ = tm.siding.a.z;
  const sidingD = Math.abs(sidingZ - axis);
  const ax = Math.min(tm.siding.a.x, tm.siding.b.x);
  const bx = Math.max(tm.siding.a.x, tm.siding.b.x);
  const millPoly = inp.millBlocks.length > 0 ? (inp.blocks[inp.millBlocks[0] as number] as Block).polygon : null;
  // The mill's end: inside its block, at the siding's distance from the axis where the block allows it.
  let millEnd: Pt | null = null;
  if (millPoly !== null && zn.mill !== null) {
    let mx0 = Infinity;
    let mx1 = -Infinity;
    for (const q of millPoly) {
      mx0 = Math.min(mx0, q.x);
      mx1 = Math.max(mx1, q.x);
    }
    const xe = mx0 + (mx1 - mx0) * 0.55;
    const band = bandOf(millPoly, axis, I, xe);
    if (band !== null) {
      const lo = band.lo + SPUR_ROUTE.MILL_INSET;
      const hi = band.hi - SPUR_ROUTE.MILL_INSET;
      const d = hi >= lo ? Math.max(lo, Math.min(hi, sidingD)) : (band.lo + band.hi) / 2;
      millEnd = { x: xe, z: zOfD(d) };
    }
  }
  const modes: SpurMode[] = millEnd !== null ? ["full", "terminal"] : ["terminal"];
  const rail = site.grade !== undefined;
  let tried = 0;
  for (const mode of modes) {
    const tail: Pt[] = mode === "full" ? [{ x: bx + SPUR_ROUTE.SIDING_PAST, z: sidingZ }, millEnd as Pt] : [{ x: bx, z: sidingZ }];
    const endPt = tail[tail.length - 1] as Pt;
    for (let dc = SPUR_ROUTE.D_FROM; dc <= SPUR_ROUTE.D_TO; dc += SPUR_ROUTE.D_STEP) {
      const zc = zOfD(dc);
      if (zc < site.z0 + 120 || zc > site.z0 + (site.roadX.length - 1) * site.step - 120) continue;
      // Where the highway stands too high over the land east of it, the bed cannot come down to the ground (the crossing is about 35 m toward the axis of the junction, the arc's own run).
      if (rail) {
        const zq = zOfD(dc + 35);
        const gl = gradeLine(site, zq) as number;
        const east = heightAt(inp.land, roadAt(site, zq) + 60, zq);
        if (!(east >= 0) || gl - east > SPUR_ROUTE.HIGH_OVER) continue;
      }
      const J = mainAt(site, zc);
      const beyond = mainAt(site, zOfD(dc + SPUR_ROUTE.BEYOND));
      if (Math.abs(beyond.z - zc) < SPUR_ROUTE.BEYOND - 30) continue;
      for (const slope of SPUR_ROUTE.SLOPES) {
        for (const legBack of SPUR_ROUTE.LEG_BACK) {
          const xp = ax - legBack;
          if (xp < J.x + 120) continue;
          // The first leg runs east from the junction (falling toward the axis by `slope` of its run) to the square leg's x; the square leg runs toward the axis to the siding's line.
          const dP = dc - (xp - J.x) * slope;
          if (dP < sidingD + 110) continue;
          const P = { x: xp, z: zOfD(dP) };
          const A = { x: xp, z: sidingZ };
          tried++;
          const way: Pt[] = [beyond, J, P, A, ...tail];
          const pts = pointsOf(way);
          const c = check(inp, pts, mode, endPt);
          if (!c.ok) continue;
          const spur: Spur = { id: 0, name: `${inp.name} spur`, points: pts, radius: leastRadius(pts), serves: mode === "full" ? ["terminal", "mill"] : ["terminal"], wet: [], ...(c.bed === undefined ? {} : { bed: c.bed }) };
          return { spur, mode, why: "", found: { d: c.crossD, sin: c.sin, grade: c.grade, tried } };
        }
      }
    }
  }
  return none("no route of 65 m radius and 2 percent reaches the terminal", tried);
}

