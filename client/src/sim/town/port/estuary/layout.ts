/**
 * The large port laid on a river's estuary: `layoutEstuaryPort`, chosen by the recipe whenever the site has an estuary (`site.estuary`), returning the same `Layout` the rest of the plan reads.
 *
 * It is made from the records of `zones.ts` and `waterfront.ts`, and draws nothing of its own about where things stand:
 *
 * - **The old plat IS the downtown's waterfront plat**: from the quay's apron the FRONT STREET (named for the water), row 0 (double-loaded, so that the quay's face is a wall of shops and bars), the MAIN
 *   STREET along it, row 1 to the road inland (double-loaded or single-loaded by the column's room, as the record says) or, where fewer than two rows fit, a row ACROSS the road; cross streets stand every 72 to
 *   104 m from the front street and run on across the road up the hill; the wharf street carries the public pier. Every block of it is the downtown: one connected set that holds every business, its core
 *   the front-street and main-street blocks (row 0, and the row behind the main street near the wharf street), the rough waterfront the one block of the quay's row two columns from the wharf street.
 * - **The road inland is a plan street of a kind of its own, `route`**: its polyline is the engine's stations, cut where no street crosses (a street meets one segment, never the joint of two), never trimmed or
 *   pruned, its grade the engine's (the ground is not cut for it). Town streets meet it as ordinary junctions and stop for it.
 * - **The company plat is the compass grid** laid over the hill beyond the road on the downtown's bank and behind the industrial flats on the other, within the bands the zones give those uses (`hill`,
 *   `industrial blocks`, `mill housing`); its north-south lines are the downtown's cross streets carried on. `growth.ts` spends the history's block and lot budgets on it, the downtown's lots counted first.
 * - **The working waterfront stands where its zone is**: the terminal's yard as a block of the industrial bank's straight run, the mill's site as a block upriver of it (their harbour stage runs on them; the
 *   boat basin, the log pond, the fish dock, the spur and the depot are the next stages' and are left out).
 *
 * Nothing stands in the water or within the channel: the downtown's quay line is 3 m seaward of the natural waterline and its first lot is 14 m behind it.
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only; every draw is from the plat's or the streets' stream.
 */
import { COMPASS, bearingU, nearestBearing, type Bearing } from "../../bearings.js";
import { area, centroid, contains, convexHull, dist, frameOf, lerpVec, localRect, orient, segSegDist, type Frame, type Poly, type Vec } from "../../geom.js";
import { LAND_WATER_MARGIN, gradedHeight, groundUnder, heightAt, landOf, onEstuaryWater } from "../../land.js";
import { ordinal, type TownNames } from "../../names.js";
import { chance, int, pick, range, type Rng } from "../../rng.js";
import { RAIL_OFFSET } from "../../rail.js";
import { roadAt, shoreAt } from "../../shore.js";
import type { TownSite } from "../../site.js";
import { ALLEY_WIDTH, wayOf } from "../../ways.js";
import type { Block, District, History, Plat, Quay, Spur, Street, StreetKind, Woods } from "../../types.js";
import { pruneStreets } from "../ends.js";
import { BUDGET_MIN, blockBudget, eligible, grow, neighbours, type GrowCell } from "../growth.js";
import { HIGHWAY_WIDTH, type BlockMeta, type Layout } from "../layout.js";
import { SIZING } from "../sizing.js";
import { splitAtStairs, stairSpans } from "../stairs.js";
import { ROAD_CLEAR, waterD, zOf } from "./bank.js";
import { RUN_BEARING, WATERFRONT, backAt as backAtRecord, type QuaySegment } from "./waterfront.js";
import { QUAY_APRON } from "../../levels.js";
import { planWorking, type DockUse } from "./docks.js";
import { ZONES, estuaryZones, portRoadD, zoneBand, type Zone, type ZoneUse } from "./zones.js";
import { routeSpur } from "./spurRoute.js";
import { planDrives } from "./drives.js";


const FT = 0.3048;

/** The least whole number not under `v` (`Math.ceil` is not on the simulation's list). */
const ceilOf = (v: number): number => -Math.floor(-v);

/** Every authored number of this layout, metres. */
export const ESTUARY_LAYOUT = {
  /** The route's station within this far of a street that crosses it is moved to `JOINT_AWAY` from the crossing, so that a street meets one segment of the route, never a joint. */
  /** The passenger depot's block: along the track, how deep (the platform's room and the depot's), the front's distance from the line's centre, the beach left seaward of it, and the least depth worth a depot. */
  /** The Coast Guard station's block: along the shore, how deep (the house and its boat bay's room), the front's distance from the main line's centre (the yard between), the beach left seaward of it, the least depth worth a station, and its distance from a street. */
  GUARD_LONG: 26,
  GUARD_DEEP: 17,
  GUARD_DEEP_MIN: 13,
  GUARD_CLEAR: 13,
  GUARD_SHORE: 10,
  GUARD_STREET: 20,
  GUARD_FAR: 150,
  GUARD_BUILDABLE: 0.6,
  GUARD_SLOPE: 0.14,
  DEPOT_LONG: 26,
  DEPOT_DEEP: 17,
  DEPOT_DEEP_MIN: 12,
  DEPOT_CLEAR: 5.3,
  DEPOT_SHORE: 12,
  DEPOT_STREET: 28,
  DEPOT_BUILDABLE: 0.7,
  DEPOT_SLOPE: 0.11,
  CROSS_CLEAR: 7,
  JOINT_AWAY: 14,
  /** A segment that spans crossings runs straight across the engine's line: where that chord would stand more than `ROUTE_OFF` from the line, it is cut between two crossings (at the middle of their gap, which is on the line too), if the gap leaves `JOINT_LEAST` clear on each side. */
  ROUTE_OFF: 1.5,
  JOINT_LEAST: 12,
  /** The blocks keep this much more clear of the road inland for the slant of its corridor. */
  ROUTE_SLANT: 0.6,
  /** The company's blocks keep this much more clear of their band's near edge, metres. */
  NEAR_EXTRA: 0.5,
  /** The fill along the quay runs on this far past the ends of its streets, metres. */
  FILL_END: 8,
  /** The way to a dock's landing: it stops this far short of the pier's foot (its made end is clear of the deck), and the shortest worth laying. */
  DOCK_ROAD_STOP: 9,
  DOCK_ROAD_LEAST: 36,
  /** The industrial blocks behind the terminal: how many, and how far from the yard's rectangle the farthest corner of one may stand. */
  INDUSTRIAL_BLOCKS: 3,
  INDUSTRIAL_REACH: 135,
  /** The industrial bank's housing (mill housing and the flats behind the terminal) grows from the yard and the mill on a budget of this many blocks and lots. */
  MILL_HOUSING_BLOCKS: 3,
  MILL_HOUSING_LOTS: 30,
  /** The route runs on this far past the last block that stands on its bank. */
  ROUTE_PAST: 90,
  /** The highway strip's blocks (the history's): a block stands this far from the highway's centre line (the highway's right of way is half `HIGHWAY_WIDTH` and a verge), is at least this deep from there to the first company street, this long along the highway, and holds this much ground. */
  STRIP_SETBACK: 17,
  STRIP_DEEP: 30,
  STRIP_LONG: 44,
  STRIP_AREA: 1500,
  /** The strip's blocks are looked for from `STRIP_FROM` to `STRIP_TO` m of the axis along the road's bank, nearest the junction pad first. */
  STRIP_TO: 760,
  STRIP_FROM: 44,
  /** On the other bank the strip stands this far beyond the port road's corridor. */
  STRIP_PORT_GAP: 6,
  /** A candidate block of the company's plat is at least this deep in its band, and a band is read every this many metres. */
  BAND_LEAST: 16,
  SAMPLE: 8,
  /** The compass grid's rows (their depth along z) are this many feet times five. */
  ROW_FEET: [60, 92] as readonly [number, number],
  /** The fill's landward edge stands this far beyond the bank's top (or at the front street's back edge, if that is further). */
  FILL_BEYOND_TOP: 4,
  /** The mill's block keeps this far from the waterline, is at most this deep, and at least this long and deep. */
  MILL_SHORE: 6,
  MILL_DEEP: 140,
  MILL_LEAST: 40,
  MILL_LONG: 80,
  /** No company street runs within this far of the town bridge's street (closer than a company street is wide, so that their rights of way overlap), metres. */
  BRIDGE_CLEAR: 12,
  /** ... and no company street runs within this far of a street that is never cut back (the town bridge's, a dock's road): two streets this close meet the road in one junction that has no room for both (a 4-way cluster drops a leg, and its strips begin inside the road's roadway), metres. */
  WHOLE_CLEAR: 26,
  /** The mill's block is no longer than this: its near edge is a line from end to end, and a longer one would stand off the taper's waterline. */
  MILL_SITE: 200,
  /** The route's name. */
  ROUTE_NAMES: ["River Road", "Valley Road", "Estuary Road", "Bayview Road"] as readonly string[],
  /** The front street's name, for the water. */
  FRONT_NAMES: ["Water", "Bay", "Harbor", "Front"] as readonly string[],
} as const;

/** A street under construction. */
type RawStreet = { a: Vec; b: Vec; width: number; kind: StreetKind; plat: string | null; name: string; seam?: boolean; whole?: boolean };

const HILL_USES: readonly ZoneUse[] = ["hill", "industrial blocks", "mill housing"];

/** The point at `s` along a segment's line and `v` away from the water. */
function at(sg: Pick<QuaySegment, "a" | "u" | "v">, s: number, v: number): Vec {
  return { x: sg.a.x + sg.u.x * s + sg.v.x * v, z: sg.a.z + sg.u.z * s + sg.v.z * v };
}

/** A quad of a plat's frame from two edges (each a pair of v at s0 and s1): the block's seaward edge and its landward edge. */
function quadOf(sg: Pick<QuaySegment, "a" | "u" | "v">, s0: number, s1: number, va0: number, va1: number, vb0: number, vb1: number): Poly {
  return orient([at(sg, s0, va0), at(sg, s1, va1), at(sg, s1, vb1), at(sg, s0, vb0)]);
}

type Cand = { poly: Poly; i: number; j: number; bank: 1 | -1; district: District };

export function layoutEstuaryPort(site: TownSite, history: History, names: TownNames, rngP: Rng, rngS: Rng, rngStrip: Rng): Layout {
  const est = site.estuary;
  if (est === undefined) throw new Error("layoutEstuaryPort: the site has no estuary");
  const E = ESTUARY_LAYOUT;
  const zn = estuaryZones(site, history);
  const D = zn.downtownBank;
  const I = zn.industrialBank;
  const roadBank = zn.roadBank;
  const dt = zn.downtown;
  const bridge = zn.townBridge;
  /** The docks and float reaches of the working waterfront, whose landings the streets are laid to. */
  const working = planWorking(site, zn, history);
  const WF = dt.widths;
  const axis = est.axisZ;
  const land = landOf(site);
  const fire = history.fire;

  // ---- The draws: the alley, the front street's name, the compass grid's depth along z and its offset, the streets' width, the route's name.
  const oldAlley = chance(rngP, 0.5) ? ALLEY_WIDTH : null;
  const frontName = `${pick(rngP, E.FRONT_NAMES)} Street`;
  const wCo = pick(rngP, [14, 15, 15, 16]);
  const pUc = FT * 5 * int(rngP, E.ROW_FEET[0], E.ROW_FEET[1]);
  const zOff = range(rngP, 0, pUc);
  const routeName = pick(rngS, E.ROUTE_NAMES);
  const dockDir: -1 | 1 = -1;

  // ---- The downtown's frames and blocks.
  const segs = dt.segments;
  const run = segs[segs.length - 1] as QuaySegment;
  const frameOfSeg = (sg: QuaySegment): Frame => ({ o: sg.a, U: sg.u, V: sg.v });
  const oldFrame = frameOfSeg(run);
  const pitch = run.columns.length > 0 ? run.length / run.columns.length : run.length;
  const v0a = WF.front;
  const v0b = v0a + WF.row0;
  const v1a = v0b + WF.main;
  const rowW = dt.back === "road" ? 2 * ROAD_CLEAR : ROAD_CLEAR;
  // ---- The compass grid's lines: north-south lines on the downtown's cross streets carried on, east-west lines `pUc` apart.
  const gx = (segs[segs.length - 1] as QuaySegment).cross.length > 0 ? ((segs[segs.length - 1] as QuaySegment).cross[0] as { at: Vec }).at.x : run.a.x;
  const xLo = Math.max(est.x0 + 60, Math.min(...zn.zones.filter((z) => z.reach === "estuary").map((z) => z.x0)));
  const xHi = Math.min(est.headX + 40, Math.max(...zn.zones.filter((z) => z.reach === "estuary").map((z) => z.x1)));
  const j0 = Math.floor((xLo - gx) / pitch);
  const j1 = ceilOf((xHi - gx) / pitch);
  const lineX = (j: number): number => gx + j * pitch;
  // The highway strip (where the history has one) stands between the highway and the first company street that clears it: the grid's lines run from there on, and the road inland is cut at each of them.
  const stripOn = history.present.highwayStrip;
  let xHwMin = Infinity;
  if (stripOn) for (let d = 40; d <= E.STRIP_TO; d += 16) xHwMin = Math.min(xHwMin, roadAt(site, zOf(site, roadBank, d)));
  const jS0 = stripOn ? Math.min(j0, Math.floor((xHwMin - gx) / pitch) - 1) : j0;
  // ---- The road inland: the engine's stations from where it leaves the highway to past the last block of the plan (and the town bridge's landing), a station within `CROSS_CLEAR` of a street's crossing
  // moved clear of it. Made first: the downtown's back limit is read from this polyline (the blocks keep the corridor's half width clear of the street as it is laid, not of the engine's line).
  const downtownCrossX: number[] = [];
  for (const sg of segs) if (sg.kind === "run") for (const c of sg.cross) downtownCrossX.push(c.at.x);
  const routePts: Vec[] = [];
  {
    const xEnd = Math.min(est.x0 + (est.road.z.length - 1) * est.step, Math.max(xHi, bridge === null ? 0 : bridge.x + E.JOINT_AWAY * 3) + E.ROUTE_PAST);
    const crossings: number[] = [];
    // (A line of the grid between the highway and the hill is a crossing only where a strip's street could stand on it: not within `STRIP_FROM` of the road's start, which would leave its first segment a stub.)
    for (let j = jS0 - 2; j <= j1 + 2; j++) if (j >= j0 - 2 || lineX(j) >= est.road.startX + E.STRIP_FROM) crossings.push(lineX(j));
    for (const x of downtownCrossX) crossings.push(x);
    if (bridge !== null) crossings.push(bridge.x);
    for (const dk of working.docks) if (dk.bank === roadBank) crossings.push(dk.x);
    const pts: Vec[] = [{ x: est.road.startX, z: est.road.startZ }];
    for (let i = 0; i < est.road.z.length; i++) {
      const x = est.x0 + i * est.step;
      if (x <= est.road.startX + 4 || x > xEnd) continue;
      pts.push({ x, z: est.road.z[i] as number });
    }
    // A street meets one segment of the route, never a joint: the stations within `JOINT_AWAY` of a crossing are replaced by two points on the engine's line, that far from the crossing on each side.
    const sorted = [...crossings].sort((p, q) => p - q);
    // Crossings closer than twice `JOINT_AWAY` are one: a segment spans them all, its two ends `JOINT_AWAY` clear of the first and the last, so that no street meets the route a few metres from a joint (the town bridge's street and a company street 10 m beyond it did, and merged four junctions into one).
    const groups: { lo: number; hi: number; cs: number[] }[] = [];
    for (const c of sorted) {
      const last = groups[groups.length - 1];
      if (last !== undefined && c - E.JOINT_AWAY <= last.hi + E.JOINT_AWAY) {
        last.hi = c;
        last.cs.push(c);
      } else groups.push({ lo: c, hi: c, cs: [c] });
    }
    // The engine's line at x (linear between its stations), and how far a straight chord from `from` to `to` strays from it.
    const lineZ = (x: number): number => {
      const f = (x - est.x0) / est.step;
      const i = Math.max(0, Math.min(est.road.z.length - 2, Math.floor(f)));
      const q = est.road.z[i] as number;
      return q + ((est.road.z[i + 1] as number) - q) * (f - i);
    };
    const strayOf = (from: number, to: number): number => {
      const z0 = lineZ(from);
      const z1 = lineZ(to);
      let worst = 0;
      for (let k = Math.floor((from - est.x0) / est.step) + 1; est.x0 + k * est.step < to; k++) {
        const x = est.x0 + k * est.step;
        worst = Math.max(worst, Math.abs(lineZ(x) - (z0 + ((z1 - z0) * (x - from)) / (to - from))));
      }
      return worst;
    };
    // The spans: a group's, cut where its chord strays and the crossings leave room for a joint.
    const spans: { from: number; to: number }[] = [];
    const cut = (from: number, to: number, cs: number[]): void => {
      let at = -1;
      let gap = 0;
      for (let k = 0; k + 1 < cs.length; k++) {
        const g = (cs[k + 1] as number) - (cs[k] as number);
        if (g > gap) {
          gap = g;
          at = k;
        }
      }
      if (at < 0 || gap < 2 * E.JOINT_LEAST || strayOf(from, to) <= E.ROUTE_OFF) {
        spans.push({ from, to });
        return;
      }
      const mid = ((cs[at] as number) + (cs[at + 1] as number)) / 2;
      cut(from, mid, cs.slice(0, at + 1));
      cut(mid, to, cs.slice(at + 1));
    };
    for (const grp of groups) cut(grp.lo - E.JOINT_AWAY, grp.hi + E.JOINT_AWAY, grp.cs);
    let route = pts.slice();
    for (const span of spans) {
      const from = span.from;
      const to = span.to;
      if (from <= (route[0] as Vec).x || to >= (route[route.length - 1] as Vec).x) continue;
      const here = route.slice();
      const at2 = (x: number): Vec => {
        let k = 0;
        while (k < here.length - 2 && (here[k + 1] as Vec).x < x) k++;
        const q = here[k] as Vec;
        const r = here[k + 1] as Vec;
        return { x, z: q.z + ((r.z - q.z) * (x - q.x)) / (r.x - q.x) };
      };
      const lo = at2(from);
      const hi = at2(to);
      route = [...here.filter((p) => p.x < from - 0.5), lo, hi, ...here.filter((p) => p.x > to + 0.5)];
    }
    routePts.push(...route);
  }
  /** The road inland's centre line at x (the polyline's own), as a point; and its distance from the axis on its bank. */
  const routeAt = (x: number): Vec => {
    let k = 0;
    while (k < routePts.length - 2 && (routePts[k + 1] as Vec).x < x) k++;
    const q = routePts[k] as Vec;
    const r = routePts[k + 1] as Vec;
    const t = Math.max(0, Math.min(1, (x - q.x) / (r.x - q.x)));
    return { x, z: q.z + (r.z - q.z) * t };
  };
  const routeD = (x: number): number => (routeAt(x).z - axis) * roadBank;
  /** How much further than the corridor's half width a line along x must stand from the road's centre to clear a street that slants by m: the half width over the cosine of the slant, less the half width, and a little more. */
  const slantAt = (x: number): number => {
    const m = (routeAt(x + 4).z - routeAt(x - 4).z) / 8;
    return E.ROUTE_SLANT + ROAD_CLEAR * (Math.sqrt(1 + m * m) - 1);
  };

  /** The distance along `v` from a segment's line to the back limit at `s`: exact on the run (the record's own lines), the column's own on a chord. */
  const backV = (sg: QuaySegment, s: number, col: QuaySegment["columns"][number]): number => {
    if (sg.kind === "funnel") return col.depth;
    const x = sg.a.x + sg.u.x * s;
    // (Where the road inland is the back limit, it is the street as laid, with a little for the corridor's slant.)
    if (dt.back === "road") return routeD(x) + dt.backEdge.offset - slantAt(x) - Math.abs(sg.a.z - axis);
    return backAtRecord(site, D, dt.back, dt.backEdge, x) - Math.abs(sg.a.z - axis);
  };

  const blocks: Block[] = [];
  const meta: BlockMeta[] = [];
  const baseMeta = { site: null, shoreFront: false } as const;
  // The wharf street's column index: the number of columns before it.
  let wharfCol = 0;
  {
    let before = 0;
    let found = false;
    for (let si = 0; si < segs.length && !found; si++) {
      const sg = segs[si] as QuaySegment;
      // On a run that follows a chord the cross streets exclude the shared first, so the unsliced index is one more.
      const off = si > 0 ? 1 : 0;
      for (let k = 0; k < sg.cross.length; k++) {
        if ((sg.cross[k] as { wharf: boolean }).wharf) {
          wharfCol = before + k + off;
          found = true;
          break;
        }
      }
      before += sg.columns.length;
    }
    if (!found) wharfCol = Math.floor(segs.reduce((n, sg) => n + sg.columns.length, 0) / 2);
  }
  let gi = 0;
  let C = 0;
  for (let si = 0; si < segs.length; si++) {
    const sg = segs[si] as QuaySegment;
    const frame = si === segs.length - 1 ? oldFrame : frameOfSeg(sg);
    const bearing: Bearing = sg.kind === "run" ? RUN_BEARING : sg.bearing;
    for (let ci = 0; ci < sg.columns.length; ci++, gi++) {
      const col = sg.columns[ci] as QuaySegment["columns"][number];
      const d = (gi + 0.5 - wharfCol) * dockDir;
      const push = (poly: Poly, row: number, district: District, single: boolean, edge: boolean): void => {
        blocks.push({ id: blocks.length, plat: "old", polygon: poly, district, cell: { col: gi, row } });
        meta.push({ frame, bearing, tag: "old", col: gi, row, d, ...baseMeta, edge, along: "u", single, front: row === 0 });
      };
      // The rough waterfront: the one block of the quay's row whose distance from the wharf street is in the dock's band.
      const dockHere = d >= SIZING.DOCK_FROM && d < SIZING.DOCK_TO;
      const near = Math.abs(d) <= 1.5;
      push(quadOf(sg, col.s0, col.s1, v0a, v0a, v0b, v0b), 0, dockHere ? "dock" : "core", false, false);
      if (col.rows === 2) {
        const single = col.row1 === "single";
        const cap = single ? WATERFRONT.ROW1_SINGLE_MAX : WATERFRONT.ROW1_DOUBLE_MAX;
        const vb0 = Math.min(v1a + cap, backV(sg, col.s0, col));
        const vb1 = Math.min(v1a + cap, backV(sg, col.s1, col));
        push(quadOf(sg, col.s0, col.s1, v1a, v1a, vb0, vb1), 1, "core", single, !near);
      } else if (col.across) {
        // (`backV` keeps the slant's share clear on the water's side of the road; the row across the road keeps it clear on its own, far side too.)
        const slantS = (sK: number): number => slantAt(sg.a.x + sg.u.x * sK);
        let va0 = backV(sg, col.s0, col) + rowW + 2 * slantS(col.s0);
        let va1 = backV(sg, col.s1, col) + rowW + 2 * slantS(col.s1);
        // The road bends within a column: the row's near edge, a straight line between its two corners, is lifted where the road inland stands further out between them.
        let lift = 0;
        for (let k = 1; k < 24; k++) {
          const t = k / 24;
          const sK = col.s0 + (col.s1 - col.s0) * t;
          lift = Math.max(lift, backV(sg, sK, col) + rowW + 2 * slantS(sK) - (va0 + (va1 - va0) * t));
        }
        va0 += lift + 0.1;
        va1 += lift + 0.1;
        push(quadOf(sg, col.s0, col.s1, va0, va1, va0 + WATERFRONT.ACROSS, va1 + WATERFRONT.ACROSS), 2, "core", true, true);
      }
    }
    C += sg.columns.length;
  }
  const downtownIds = blocks.map((b) => b.id);
  // The core is what the landmarks and the vacancy rules read: the districts already say it.

  // ---- Bands of the company's plat: the zones' hill, industrial blocks and mill housing, read at x.
  const bandZones = (bank: 1 | -1): Zone[] => zn.zones.filter((z) => z.bank === bank && HILL_USES.includes(z.use));
  const bandsOf: Record<string, Zone[]> = { "1": bandZones(1), "-1": bandZones(-1) };
  type Band = { readonly near: number; readonly far: number; readonly use: ZoneUse };
  const bandAt = (bank: 1 | -1, x: number): Band | null => {
    let best: Band | null = null;
    for (const z of bandsOf[String(bank)] as Zone[]) {
      if (x < z.x0 || x > z.x1) continue;
      const b = zoneBand(site, z, x);
      if (b.far - b.near < E.BAND_LEAST) continue;
      if (best === null || b.near > best.near) best = { near: b.near, far: b.far, use: z.use };
    }
    return best;
  };
  /** The band over [xa, xb]: its nearest near and farthest far, or null where any sample has none. */
  const bandOver = (bank: 1 | -1, xa: number, xb: number): Band | null => {
    let near = -Infinity;
    let far = Infinity;
    let use: ZoneUse | null = null;
    const n = Math.max(2, ceilOf((xb - xa) / E.SAMPLE));
    for (let k = 0; k <= n; k++) {
      const x = xa + ((xb - xa) * k) / n;
      const b = bandAt(bank, x);
      if (b === null) return null;
      near = Math.max(near, b.near);
      far = Math.min(far, b.far);
      if (k === Math.floor(n / 2)) use = b.use;
    }
    return far - near >= E.BAND_LEAST && use !== null ? { near, far, use } : null;
  };

  const zo = axis - 640 - zOff;
  const NZ = ceilOf((2 * 640 + zOff) / pUc);
  const coXo = lineX(jS0);
  const coFrame = frameOf({ x: coXo, z: zo }, COMPASS);

  // ---- Candidate blocks of the company's plat: each grid cell clipped by the band it stands in.
  const cands: Cand[] = [];
  for (const bank of [1, -1] as const) {
    if (bandsOf[String(bank)]!.length === 0) continue;
    for (let i = 0; i < NZ; i++) {
      const zc0 = zo + i * pUc + wCo / 2;
      const zc1 = zo + (i + 1) * pUc - wCo / 2;
      // Only cells on this bank's side of the axis.
      if (bank === 1 ? zc1 <= axis : zc0 >= axis) continue;
      for (let j = j0; j < j1; j++) {
        const xa = lineX(j) + wCo / 2;
        const xb = lineX(j + 1) - wCo / 2;
        const band = bandOver(bank, xa, xb);
        if (band === null) continue;
        // (The near edge keeps `NEAR_EXTRA` more clear of the road inland: its stations are 8 m apart and the polyline's chords lie a little off the curve between them.)
        const nearD = band.near + E.NEAR_EXTRA;
        const zlo = bank === 1 ? Math.max(zc0, axis + nearD) : Math.max(zc0, axis - band.far);
        const zhi = bank === 1 ? Math.min(zc1, axis + band.far) : Math.min(zc1, axis - nearD);
        if (zhi - zlo < E.BAND_LEAST || xb - xa < E.BAND_LEAST) continue;
        const poly = localRect(coFrame, zlo - zo, zhi - zo, xa - coXo, xb - coXo);
        if (Math.abs(area(poly)) < 900) continue;
        const district: District = band.use === "industrial blocks" ? "industrial" : band.use === "mill housing" ? "mill housing" : "residential";
        cands.push({ poly, i, j, bank, district });
      }
    }
  }

  // ---- The town grows from the downtown over the land (`growth.ts`): the history's budgets, the downtown's lots counted first.
  const woods: Woods[] = [];
  /** The candidate cell each of the woods is (the same order). */
  const woodCands: Cand[] = [];
  const wharfCross = ((): { at: Vec; s: number } => {
    for (const sg of segs) for (const c of sg.cross) if (c.wharf) return { at: c.at, s: c.s };
    const sg = run;
    const c = sg.cross[Math.floor(sg.cross.length / 2)] as { at: Vec; s: number };
    return { at: c.at, s: c.s };
  })();
  const coreCentre = at({ a: wharfCross.at, u: run.u, v: run.v }, 0, v0b + WF.main / 2);
  const wharfFoot = wharfCross.at;
  const nearOf = (poly: Poly, bank: 1 | -1): { hw: number; shore: number } => {
    let hw = Infinity;
    let sh = Infinity;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k] as Vec;
      const b = poly[(k + 1) % poly.length] as Vec;
      for (const q of [a, lerpVec(a, b, 0.5)]) {
        hw = Math.min(hw, Math.abs(q.x - roadAt(site, q.z)));
        sh = Math.min(sh, (q.z - axis) * bank - waterD(site, bank, q.x));
      }
    }
    return { hw, shore: Math.max(0, sh) };
  };
  const cellOf = (poly: Poly, bank: 1 | -1, lots: number, downtown: boolean): GrowCell => {
    const centre = centroid(poly);
    const n = nearOf(poly, bank);
    if (downtown) return { poly, centre, share: 1, slope: 0, fit: 0, hwGap: n.hw, shoreGap: n.shore, lots };
    const g = groundUnder(land, poly);
    return { poly, centre, share: onEstuaryWater(site, poly) ? 0 : g.share, slope: g.slope, fit: g.hMean - gradedHeight(site, land, centre.x, centre.z), hwGap: n.hw, shoreGap: n.shore, lots };
  };
  const cells: GrowCell[] = [
    ...blocks.map((b) => cellOf(b.polygon, D, Math.max(1, Math.floor(Math.abs(area(b.polygon)) / SIZING.DT_LOT)), true)),
    ...cands.map((c) => cellOf(c.poly, c.bank, Math.floor(Math.abs(area(c.poly)) / SIZING.LOT_AREA), false)),
  ];
  const taken = blocks.map((_, k) => k);
  // The downtown's blocks and lots are not charged to the houses: the history's budgets are the company plat's (the hill and the industrial bank's back) on top of the waterfront plat, which the founding laid first.
  let downtownLots = 0;
  for (const k of taken) downtownLots += (cells[k] as GrowCell).lots;
  const { order } = grow(cells, neighbours(cells), taken, coreCentre, blockBudget(history) + taken.length, SIZING.EST_LOTS_BASE + (blockBudget(history) - BUDGET_MIN) * SIZING.EST_LOTS_PER_BLOCK + downtownLots);
  const chosen: boolean[] = cands.map(() => false);
  for (const idx of order) chosen[idx - blocks.length] = true;
  for (let k = 0; k < cands.length; k++) {
    if (chosen[k]) continue;
    const c = cells[blocks.length + k] as GrowCell;
    let nearTown = false;
    for (const idx of [...taken, ...order]) if (dist((cells[idx] as GrowCell).centre, c.centre) < 260) nearTown = true;
    if (nearTown) {
      woods.push({ polygon: c.poly, why: eligible(c) ? "budget" : "land" });
      woodCands.push(cands[k] as Cand);
    }
  }
  const pieces = cands.filter((_, k) => chosen[k]);
  for (const c of pieces) {
    blocks.push({ id: blocks.length, plat: "company", polygon: c.poly, district: c.district, cell: { col: c.i, row: c.j } });
    meta.push({ frame: coFrame, bearing: COMPASS, tag: "compass", col: c.i, row: c.j, d: 0, ...baseMeta, edge: false });
  }

  // ---- The highway strip (where the history has one): one or two blocks of the company's plat on the road's bank, between the highway and the first company street that clears it, nearest the junction pad
  // where the road inland leaves the highway (the engine cuts the hill there level); each stands `STRIP_SETBACK` from the highway's centre, behind the harbour's land and the road's corridor, on buildable land.
  // The draw (one block or two) is the strip's own stream's, made in every town.
  type StripPick = { readonly poly: Poly; readonly i: number; readonly js: number; readonly near: number; readonly far: number; readonly score: number };
  const stripPicks: StripPick[] = [];
  let stripBank: 1 | -1 = roadBank;
  const stripBoth = chance(rngStrip, SIZING.STRIP_BOTH);
  if (stripOn) {
    const pad: Vec = { x: est.road.startX, z: est.road.startZ };
    const clashes = (poly: Poly): boolean => {
      for (const bl of blocks) {
        const q = bl.polygon;
        for (let k = 0; k < poly.length; k++) {
          const a = poly[k] as Vec;
          const b = poly[(k + 1) % poly.length] as Vec;
          if (contains(orient(q), a) || contains(orient(poly), q[0] as Vec)) return true;
          for (let m = 0; m < q.length; m++) if (segSegDist(a, b, q[m] as Vec, q[(m + 1) % q.length] as Vec) < 1) return true;
        }
      }
      return false;
    };
    const stripRow = (bank: 1 | -1, i: number, jsWant: number | null): StripPick | null => {
      const zc0 = zo + i * pUc + wCo / 2;
      const zc1 = zo + (i + 1) * pUc - wCo / 2;
      if (bank === 1 ? zc1 <= axis : zc0 >= axis) return null;
      const hwOver = (za: number, zb: number): number => {
        let m = -Infinity;
        for (let k = 0; k <= 8; k++) m = Math.max(m, roadAt(site, za + ((zb - za) * k) / 8));
        return m + E.STRIP_SETBACK;
      };
      const xa0 = Math.max(hwOver(zc0, zc1), coXo);
      const js = jsWant ?? ceilOf((xa0 + E.STRIP_DEEP + wCo / 2 - gx) / pitch);
      const xb = lineX(js) - wCo / 2;
      if (js > j1 || xb - xa0 < E.STRIP_DEEP) return null;
      // Its near edge: behind the road inland's corridor and the harbour's land across it (the road's bank), or behind the port road (the other bank).
      let near = -Infinity;
      const far = E.STRIP_TO;
      for (let k = 0; k <= 8; k++) {
        const x = xa0 + ((xb - xa0) * k) / 8;
        near = Math.max(near, bank === roadBank ? routeD(x) + ROAD_CLEAR + slantAt(x) + ZONES.HARBOUR_BEHIND + E.NEAR_EXTRA : portRoadD(site, zn.portRoad, x) + zn.portRoad.width / 2 + wCo / 2 + E.STRIP_PORT_GAP);
      }
      const lo = Math.max(bank === 1 ? zc0 - axis : axis - zc1, near);
      const hi = Math.min(bank === 1 ? zc1 - axis : axis - zc0, far);
      // The block is as long as the highway's bend lets it be and still stand within reach of it: from the near end, the longest stretch whose far corner is within `STRIP_REACH` of the highway.
      let hiUse = hi;
      let zlo = 0;
      let zhi = 0;
      let xa = 0;
      for (; ; hiUse -= 8) {
        if (hiUse - lo < E.STRIP_LONG) return null;
        zlo = bank === 1 ? axis + lo : axis - hiUse;
        zhi = bank === 1 ? axis + hiUse : axis - lo;
        xa = Math.max(hwOver(zlo, zhi), coXo);
        let spread = 0;
        for (let k = 0; k <= 8; k++) spread = Math.max(spread, xa - roadAt(site, zlo + ((zhi - zlo) * k) / 8));
        if (spread <= SIZING.DT_STRIP_NEAR - 2) break;
      }
      if (xb - xa < E.STRIP_DEEP) return null;
      const poly = localRect(coFrame, zlo - zo, zhi - zo, xa - coXo, xb - coXo);
      if (Math.abs(area(poly)) < E.STRIP_AREA) return null;
      if (!eligible(cellOf(poly, bank, 0, false)) || clashes(poly)) return null;
      // Its two streets, from the highway to the company street, are laid whole (never cut back, so never a flight of steps): no stretch of either may climb over 15 percent.
      if (site.ground !== undefined) {
        for (const zl of [zo + i * pUc, zo + (i + 1) * pUc]) {
          const hwx = roadAt(site, zl);
          if (stairSpans(site.ground, { x: hwx, z: zl }, { x: lineX(js), z: zl }).length > 0) return null;
        }
      }
      return { poly, i, js, near, far, score: dist(centroid(poly), pad) };
    };
    // The road's bank first; where its land beside the highway is a headland (the valley's sides come down to the road) the strip stands on the other bank behind the port road.
    for (const bank of [roadBank, roadBank === 1 ? -1 : 1] as const) {
      let first: StripPick | null = null;
      for (let i = 0; i < NZ; i++) {
        const row = stripRow(bank, i, null);
        if (row !== null && (first === null || row.score < first.score)) first = row;
      }
      if (first === null) continue;
      stripPicks.push(first);
      if (stripBoth) {
        const a = stripRow(bank, first.i - 1, first.js);
        const b = stripRow(bank, first.i + 1, first.js);
        const next = a !== null && (b === null || a.score <= b.score) ? a : b;
        if (next !== null) stripPicks.push(next);
      }
      stripBank = bank;
      break;
    }
    // (The candidate cells of the company's plat the strip stands on are no woods.)
    for (let k = woods.length - 1; k >= 0; k--) {
      const w = (woods[k] as Woods).polygon;
      const c = centroid(w);
      if (stripPicks.some((q) => contains(orient(q.poly), c) || w.some((v) => contains(orient(q.poly), v)))) {
        woods.splice(k, 1);
        woodCands.splice(k, 1);
      }
    }
    for (const pick2 of stripPicks) {
      blocks.push({ id: blocks.length, plat: "company", polygon: pick2.poly, district: "highway strip", cell: { col: pick2.i, row: pick2.js - 1 } });
      meta.push({ frame: coFrame, bearing: COMPASS, tag: "compass", col: pick2.i, row: pick2.js - 1, d: 0, ...baseMeta, edge: false });
    }
  }

  // ---- The terminal's yard and the mill's site: blocks of the industrial bank where their zones are.
  const terminalIds: number[] = [];
  const millIds: number[] = [];
  const frameI = (o: Vec): Frame => ({ o, U: { x: 1, z: 0 }, V: { x: 0, z: I } });
  const tm = zn.terminal;
  if (zn.terminalOption === "estuary" && tm.valid) {
    const tz = zn.zones.find((z) => z.id === tm.zone);
    if (tz !== undefined) {
      const x0 = tm.yard.x0;
      const x1 = tm.yard.x1;
      // The block runs from the berth's apron to the yard's far edge: the row of sheds faces the quay across paved ground.
      // (No nearer the axis than a metre landward of the natural waterline along it: the quay's fill runs from the berth, and the block begins on land.)
      let wlMax = 0;
      for (let x = x0; x <= x1 + 0.001; x += E.SAMPLE) wlMax = Math.max(wlMax, waterD(site, I, x));
      const near = Math.max(Math.abs(tm.berth.a.z - axis) + QUAY_APRON, wlMax + LAND_WATER_MARGIN + 0.5);
      const far = zoneBand(site, tz, x0).far;
      if (far - near >= 30) {
        const f = frameI({ x: x0, z: zOf(site, I, near) });
        terminalIds.push(blocks.length);
        blocks.push({ id: blocks.length, plat: "company", polygon: localRect(f, 0, x1 - x0, 0, far - near), district: "waterfront", cell: null });
        meta.push({ frame: f, bearing: RUN_BEARING, tag: "compass", col: 0, row: 0, d: 0, site: "terminal", shoreFront: true, edge: false, along: "u", single: true });
      }
    }
  }
  const mill = zn.mill;
  if (mill !== null) {
    const mz = zn.zones.find((z) => z.id === mill.zone);
    if (mz !== undefined) {
      // The mill's site is one block along the bank, no longer than `MILL_SITE`, with its near edge following the waterline (a straight line from end to end, drawn landward until it keeps `MILL_SHORE` m off the water everywhere
      // along it), so that the taper's narrowing does not leave its sheds far from the water.
      const n = 1;
      const xEnd = Math.min(mz.x1, mz.x0 + E.MILL_SITE);
      for (let k = 0; k < n; k++) {
        const xa = mz.x0 + ((xEnd - mz.x0) * k) / n;
        const xb = mz.x0 + ((xEnd - mz.x0) * (k + 1)) / n;
        let farD = Infinity;
        for (let x = xa; x <= xb + 0.001; x += E.SAMPLE) farD = Math.min(farD, zoneBand(site, mz, x).far);
        const nearA = zoneBand(site, mz, xa).near;
        const nearB = zoneBand(site, mz, xb).near;
        // The line's lift: the most the waterline stands landward of the chord along the block, so that the line keeps off the water at its nearest.
        let lift = 0;
        for (let x = xa; x <= xb + 0.001; x += E.SAMPLE) {
          const t = (x - xa) / (xb - xa);
          lift = Math.max(lift, zoneBand(site, mz, x).near - (nearA + (nearB - nearA) * t));
        }
        const dA = nearA + lift + E.MILL_SHORE;
        const dB = nearB + lift + E.MILL_SHORE;
        const far = Math.min(farD, Math.max(dA, dB) + E.MILL_DEEP);
        if (far - Math.max(dA, dB) >= E.MILL_LEAST && xb - xa >= E.MILL_LONG * 0.9) {
          const f = frameI({ x: xa, z: zOf(site, I, Math.min(dA, dB)) });
          millIds.push(blocks.length);
          blocks.push({ id: blocks.length, plat: "company", polygon: orient([{ x: xa, z: zOf(site, I, dA) }, { x: xb, z: zOf(site, I, dB) }, { x: xb, z: zOf(site, I, far) }, { x: xa, z: zOf(site, I, far) }]), district: "mill", cell: null });
          meta.push({ frame: f, bearing: RUN_BEARING, tag: "compass", col: k, row: 0, d: 0, site: "mill", shoreFront: true, edge: false, along: "u", single: true });
        }
      }
    }
  }
  // ---- The industrial bank's own housing: the downtown's growth never reaches across the water, so the mill's housing and the flats behind the terminal grow from the terminal's yard and the mill's site,
  // on a budget of their own (`MILL_HOUSING_BLOCKS` blocks and `MILL_HOUSING_LOTS` lots), the cheapest land first.
  {
    const anchors = [...terminalIds, ...millIds];
    const free = cands.map((c, k) => ({ c, k })).filter(({ c, k }) => c.bank === I && c.district === "mill housing" && !chosen[k]);
    if (anchors.length > 0 && free.length > 0) {
      const cells2: GrowCell[] = [
        ...anchors.map((id) => cellOf((blocks[id] as Block).polygon, I, 0, true)),
        ...free.map(({ c }) => cellOf(c.poly, c.bank, Math.floor(Math.abs(area(c.poly)) / SIZING.LOT_AREA), false)),
      ];
      const first = grow(cells2, neighbours(cells2), anchors.map((_, i) => i), (cells2[0] as GrowCell).centre, anchors.length + E.MILL_HOUSING_BLOCKS, E.MILL_HOUSING_LOTS);
      for (const idx of first.order) {
        const { c, k } = free[idx - anchors.length] as { c: Cand; k: number };
        chosen[k] = true;
        blocks.push({ id: blocks.length, plat: "company", polygon: c.poly, district: c.district, cell: { col: c.i, row: c.j } });
        meta.push({ frame: coFrame, bearing: COMPASS, tag: "compass", col: c.i, row: c.j, d: 0, ...baseMeta, edge: false });
        // (No longer woods.)
        const at = woods.findIndex((w) => w.polygon === c.poly);
        if (at >= 0) woods.splice(at, 1);
      }
    }
  }
  // ---- Behind the terminal, along the port road: the industrial blocks (warehouses, a freight depot, a machine shop, marine supply, a substation), the nearest cells of the band to the yard, none that stands further than
  // `INDUSTRIAL_REACH` from it (so that each warehouse is within 150 m of the yard).
  if (terminalIds.length > 0) {
    const yardBox = tm.yard;
    const toYard = (p: Vec): number => {
      const dx = Math.max(yardBox.x0 - p.x, 0, p.x - yardBox.x1);
      const dz = Math.max(yardBox.z0 - p.z, 0, p.z - yardBox.z1);
      return Math.sqrt(dx * dx + dz * dz);
    };
    const yc = { x: (yardBox.x0 + yardBox.x1) / 2, z: (yardBox.z0 + yardBox.z1) / 2 };
    const near = cands
      .map((c, k) => ({ c, k, far: Math.max(...c.poly.map(toYard)), d: dist(centroid(c.poly), yc) }))
      .filter(({ c, k, far }) => c.bank === I && c.district === "industrial" && !chosen[k] && far <= E.INDUSTRIAL_REACH)
      .sort((p, q) => p.d - q.d || p.k - q.k);
    for (const { c, k } of near.slice(0, E.INDUSTRIAL_BLOCKS)) {
      chosen[k] = true;
      blocks.push({ id: blocks.length, plat: "company", polygon: c.poly, district: c.district, cell: { col: c.i, row: c.j } });
      meta.push({ frame: coFrame, bearing: COMPASS, tag: "compass", col: c.i, row: c.j, d: 0, ...baseMeta, edge: false });
      const at = woods.findIndex((w) => w.polygon === c.poly);
      if (at >= 0) woods.splice(at, 1);
    }
  }
  const centreOfIds = (ids: readonly number[], fallback: Vec): Vec => {
    if (ids.length === 0) return fallback;
    let x = 0;
    let z = 0;
    for (const id of ids) {
      const c = centroid((blocks[id] as Block).polygon);
      x += c.x;
      z += c.z;
    }
    return { x: x / ids.length, z: z / ids.length };
  };
  const terminalCentre = centreOfIds(terminalIds, { x: coreCentre.x - 300, z: zOf(site, I, 200) });
  const millCentre = centreOfIds(millIds, { x: coreCentre.x + 500, z: zOf(site, I, 150) });

  // ---- Streets.
  const raw: RawStreet[] = [];
  /** The streets laid after the others are cut back: the port road, and the ways to the town bridge's landings. */
  const portRoad: RawStreet[] = [];
  // The highway, as given.
  for (let i = 0; i < site.roadX.length - 1; i++) {
    const z0 = site.z0 + i * site.step;
    raw.push({ a: { x: site.roadX[i]!, z: z0 }, b: { x: site.roadX[i + 1]!, z: z0 + site.step }, width: HIGHWAY_WIDTH, kind: "highway", plat: null, name: names.highway });
  }
  // The downtown's streets: the front street and the main street along each segment, the cross streets from the front street on up the hill, the wharf street, and the back street of a bank with no road.
  const farAt = (x: number, fallback: Vec): Vec => {
    const b = bandAt(D, x);
    return b === null ? fallback : { x, z: zOf(site, D, b.far - 3) };
  };
  const hillStart = (bank: 1 | -1, x: number): Vec => {
    if (bank === roadBank) return routeAt(x);
    // The industrial bank: the port road, where it runs; else the band's own near edge.
    const b = bandAt(bank, x);
    const pr = zn.portRoad;
    if (pr.bank === bank && pr.line.line === "axis" && x >= pr.x0 && x <= pr.x1) return { x, z: zOf(site, bank, portRoadD(site, pr, x)) };
    return b === null ? { x, z: zOf(site, bank, 200) } : { x, z: zOf(site, bank, b.near) };
  };
  const mainName = `${names.along[1]!} Street`;
  let crossNo = 0;
  for (let si = 0; si < segs.length; si++) {
    const sg = segs[si] as QuaySegment;
    raw.push({ a: at(sg, 0, WF.front / 2), b: at(sg, sg.length, WF.front / 2), width: WF.front, kind: "street", plat: "old", name: frontName });
    raw.push({ a: at(sg, 0, v0b + WF.main / 2), b: at(sg, sg.length, v0b + WF.main / 2), width: WF.main, kind: "main", plat: "old", name: mainName });
    for (const c of sg.cross) {
      const a0 = at(sg, c.s, WF.front / 2);
      let b0: Vec;
      if (sg.kind === "run") {
        const centre = dt.back === "road" ? routeAt(c.at.x) : { x: c.at.x, z: zOf(site, D, Math.abs(c.back.z - axis) + ROAD_CLEAR / 2) };
        b0 = farAt(c.at.x, { x: centre.x, z: centre.z + D * 30 });
      } else b0 = { x: c.back.x + sg.v.x * (ROAD_CLEAR / 2), z: c.back.z + sg.v.z * (ROAD_CLEAR / 2) };
      raw.push({ a: a0, b: b0, width: c.width, kind: "street", plat: "old", name: `${names.cross[crossNo % names.cross.length]!} Street` });
      crossNo++;
    }
  }
  // The wharf street and its public pier.
  {
    const w = dt.wharf;
    raw.push({ a: wharfFoot, b: w.pier.b, width: w.pier.width, kind: "wharf", plat: "old", name: names.wharf });
  }
  // A bank with no road inland behind the downtown has a back street laid, 14 m wide, at the record's back edge: it runs on seaward to the coast highway (the downtown's way out, as the road inland is on the road's bank) and, where
  // the town bridge lands on this bank, upriver to it, and is never cut back.
  if (dt.back === "street") {
    const dBack = dt.backEdge.offset + ROAD_CLEAR / 2;
    const zBack = zOf(site, D, dBack);
    raw.push({ a: { x: roadAt(site, zBack), z: zBack }, b: { x: bridge !== null ? Math.max(run.b.x, bridge.x) : run.b.x, z: zBack }, width: ROAD_CLEAR, kind: "street", plat: "old", name: `${names.along[2]!} Street`, whole: true });
  }
  // The company's north-south lines (the downtown's own cross streets carry on up the hill) and east-west lines.
  /** The x of every street that is never cut back and meets the road or the port road: the town bridge's two landing streets and each dock's road (a dock's road runs on from a road to a pier's foot). */
  const wholeX: number[] = [...(bridge === null ? [] : [bridge.x]), ...working.docks.map((dk) => dk.x)];
  const dtx0 = Math.min(...downtownCrossX);
  const dtx1 = Math.max(...downtownCrossX);
  for (const bank of [1, -1] as const) {
    if (bandsOf[String(bank)]!.length === 0) continue;
    for (let j = j0; j <= j1; j++) {
      const x = lineX(j);
      const b = bandAt(bank, x);
      if (b === null) continue;
      if (bank === D && x >= dtx0 - 0.5 && x <= dtx1 + 0.5) continue;
      // A company line within `BRIDGE_CLEAR` of the town bridge's street would run beside it, two streets 10 m apart that no junction can tell apart (it is the bridge's own landing street that serves there).
      if (bridge !== null && Math.abs(x - bridge.x) < E.BRIDGE_CLEAR) continue;
      if (wholeX.some((wx) => Math.abs(x - wx) < E.WHOLE_CLEAR)) continue;
      raw.push({ a: hillStart(bank, x), b: { x, z: zOf(site, bank, b.far - 3) }, width: wCo, kind: "street", plat: "company", name: `${names.named[(j - j0) % names.named.length]!} Street` });
    }
    // The highway strip's column: the company street east of it, where the grid's own line does not stand in a band (it stands between the highway and the hill's).
    const stripJs = bank === stripBank && stripPicks.length > 0 ? (stripPicks[0] as StripPick).js : null;
    if (stripJs !== null && (stripJs < j0 || bandAt(bank, lineX(stripJs)) === null)) {
      const x = lineX(stripJs);
      const far = Math.max(...stripPicks.flatMap((q) => q.poly.map((v) => (v.z - axis) * bank)));
      raw.push({ a: hillStart(bank, x), b: { x, z: zOf(site, bank, far) }, width: wCo, kind: "street", plat: "company", name: `${names.named[(((stripJs - jS0) % names.named.length) + names.named.length) % names.named.length]!} Street` });
    }
    for (let i = 0; i <= NZ; i++) {
      const z = zo + i * pUc;
      const d = (z - axis) * bank;
      if (d <= 0) continue;
      // A line that bounds a strip block runs from the highway: it is a street that ends on it.
      const stripLine = bank === stripBank ? stripPicks.find((q) => i === q.i || i === q.i + 1) : undefined;
      const hwx = roadAt(site, z);
      let xBand = -Infinity;
      if (stripLine !== undefined) {
        const xs = lineX(stripLine.js);
        xBand = xs;
        for (let x = lineX(jS0); x <= lineX(j1) + 0.001; x += E.SAMPLE) {
          if (x < xs) continue;
          const b = bandAt(bank, x);
          if (b !== null && d >= b.near + wCo / 2 && d <= b.far - wCo / 2) {
            xBand = x;
            break;
          }
        }
      }
      // The runs of the line in the band: every sample has the line between the band's near and far edges (less the street's half width).
      let start = NaN;
      const flush = (end: number): void => {
        if (Number.isNaN(start)) return;
        const name = `${ordinal(names.numberedFrom + i)} Street`;
        if (stripLine !== undefined && start === hwx && end > hwx) {
          // The strip's own stretch, from the highway to the company street east of its blocks, is never cut back (it is the strip's way to the highway); the line runs on from there as any other.
          const xs = lineX(stripLine.js);
          if (end - hwx >= 24) raw.push({ a: { x: hwx, z }, b: { x: Math.min(xs, end), z }, width: wCo, kind: "street", plat: "company", name, whole: true });
          if (end - xs >= 24) raw.push({ a: { x: xs, z }, b: { x: end, z }, width: wCo, kind: "street", plat: "company", name });
        } else if (end - start >= 24) raw.push({ a: { x: start, z }, b: { x: end, z }, width: wCo, kind: "street", plat: "company", name });
        start = NaN;
      };
      let last = NaN;
      for (let x = lineX(stripLine !== undefined ? jS0 : j0); x <= lineX(j1) + 0.001; x += E.SAMPLE) {
        const b = bandAt(bank, x);
        const inStrip = stripLine !== undefined && x >= hwx && x <= xBand && d >= stripLine.near + wCo / 2 && d <= stripLine.far - wCo / 2;
        const ok = (b !== null && d >= b.near + wCo / 2 && d <= b.far - wCo / 2) || inStrip;
        if (ok && Number.isNaN(start)) start = inStrip && x <= xBand ? hwx : x;
        if (!ok) flush(last);
        last = x;
      }
      flush(last);
    }
  }
  // The port road, where the industrial bank is not the road's: from the highway along the port line to the mill's inland end. It is not cut back to what it serves (it is the way to them from the highway).
  if (zn.portRoad.bank !== roadBank && zn.portRoad.line.line === "axis") {
    const pr = zn.portRoad;
    // (One straight street where the ground allows it, else three: from the highway along the flats, across, and along the line: `zones.ts`.)
    for (const sg of pr.segments) portRoad.push({ a: sg.a, b: sg.b, width: pr.width, kind: "avenue", plat: "company", name: names.avenue });
  }

  // The road inland: the route's polyline (made above, where the downtown's back limit is read from it).
  for (let k = 0; k + 1 < routePts.length; k++) raw.push({ a: routePts[k] as Vec, b: routePts[k + 1] as Vec, width: 2 * ROAD_CLEAR, kind: "route", plat: "old", name: routeName });

  // The ways to the docks' landings: from the road inland (or, for the marina's, the port road) straight to the pier's foot, a street of its own that is never cut back; a dock on the road's own edge needs none.
  const DOCK_ROAD: Record<DockUse, string> = { "harbour dock": "Harbor Master Road", "fish dock": "Fish Dock Road", "net dock": "Net Dock Road", boatyard: "Boatyard Road", marina: "Marina Road" };
  for (const dk of working.docks) {
    if (dk.bank === roadBank) {
      const from = routeAt(dk.x);
      if (dist(from, dk.landing) >= E.DOCK_ROAD_LEAST) portRoad.push({ a: from, b: lerpVec(dk.landing, from, E.DOCK_ROAD_STOP / dist(from, dk.landing)), width: WF.cross, kind: "street", plat: "old", name: DOCK_ROAD[dk.use], whole: true });
    } else if (zn.portRoad.bank === dk.bank && zn.portRoad.line.line === "axis") {
      const from = { x: dk.x, z: zOf(site, dk.bank, portRoadD(site, zn.portRoad, dk.x)) };
      if (dist(from, dk.landing) >= E.DOCK_ROAD_LEAST) portRoad.push({ a: from, b: lerpVec(dk.landing, from, E.DOCK_ROAD_STOP / dist(from, dk.landing)), width: WF.cross, kind: "street", plat: "company", name: DOCK_ROAD[dk.use], whole: true });
    }
  }
  // The town bridge's landings: on each bank a street runs to the landing from the road inland (or, on the industrial bank, the port road; on a downtown bank with no road, the back street, run on), with no block, lot or house in its right of way. The span is not built.
  if (bridge !== null) {
    const bx = bridge.x;
    const landing = (bank: 1 | -1, to: Vec): void => {
      let from: Vec;
      let plat: string | null = "old";
      if (bank === roadBank) from = routeAt(bx);
      else if (bank === I && zn.portRoad.line.line === "axis") {
        from = { x: bx, z: zOf(site, bank, portRoadD(site, zn.portRoad, bx)) };
        plat = "company";
      } else {
        from = { x: bx, z: zOf(site, D, dt.backEdge.offset + ROAD_CLEAR / 2) };
      }
      portRoad.push({ a: from, b: to, width: WF.cross, kind: "street", plat, name: "Bridge Street", whole: true });
    };
    landing(D, bridge.a);
    landing(I, bridge.b);
    // The port road is the way to the bridge's landing: it is never cut back.
    for (let k = 0; k < portRoad.length; k++) if ((portRoad[k] as RawStreet).kind === "avenue") portRoad[k] = { ...(portRoad[k] as RawStreet), whole: true };
  }

  // The made ground behind the downtown's quay: from the quay's line to a little past the bank's top (and at least the front street's back edge), one convex piece for each segment.
  const fill: { polygon: Poly }[] = [];
  for (const sg of segs) {
    const pts: { u: number; v: number }[] = [];
    const n = Math.max(2, ceilOf(sg.length / 16));
    for (let k = 0; k <= n; k++) {
      const s = (sg.length * k) / n;
      let v = WF.front;
      if (sg.kind === "run") {
        const x = sg.a.x + sg.u.x * s;
        v = Math.max(v, topDistance(site, D, x) + E.FILL_BEYOND_TOP - Math.abs(sg.a.z - axis));
      }
      pts.push({ u: s, v: 0 }, { u: s, v });
      // The fill runs on past the ends of the quay's streets by `FILL_END`, so that the bank down to the water (the fill's own 6 m edge) begins beyond the front street's end and no street surface is drawn on it.
      if (sg.kind === "run" && (k === 0 || k === n)) pts.push({ u: k === 0 ? -E.FILL_END : sg.length + E.FILL_END, v: 0 }, { u: k === 0 ? -E.FILL_END : sg.length + E.FILL_END, v });
    }
    const hull = convexHull(pts);
    fill.push({ polygon: orient(hull.map((q) => at(sg, q.u, q.v))) });
  }

  // The made ground behind the terminal's berth: from the berth's line to a little past the bank's top, one convex piece along the berth (the quay's wall and apron stand on its edge as on the downtown's).
  if (terminalIds.length > 0) {
    const bz = Math.abs(tm.berth.a.z - axis);
    const sgT = { a: { x: tm.berth.a.x - E.FILL_END, z: tm.berth.a.z }, u: { x: 1, z: 0 }, v: { x: 0, z: I } };
    const length = tm.berth.b.x - tm.berth.a.x + 2 * E.FILL_END;
    const pts: { u: number; v: number }[] = [];
    const n = Math.max(2, ceilOf(length / 16));
    for (let k = 0; k <= n; k++) {
      const u = (length * k) / n;
      const v = Math.max(QUAY_APRON + 8, topDistance(site, I, sgT.a.x + u) + E.FILL_BEYOND_TOP - bz);
      pts.push({ u, v: 0 }, { u, v });
    }
    fill.push({ polygon: orient(convexHull(pts).map((q) => at(sgT, q.u, q.v))) });
  }

  // The company's east-west streets stop short of the downtown's blocks (the row across the road inland lies on the hill's first band): a street that would run into one ends at its side.
  for (const st of raw) {
    if (st.plat !== "company" || st.kind !== "street" || Math.abs(st.a.z - st.b.z) > 1e-6) continue;
    const lo = Math.min(st.a.x, st.b.x);
    const hi = Math.max(st.a.x, st.b.x);
    let cut = hi;
    for (const id of downtownIds) {
      const poly = (blocks[id] as Block).polygon;
      const zs = poly.map((q) => q.z);
      const xs = poly.map((q) => q.x);
      const half = st.width / 2 + 1;
      if (Math.min(...zs) > st.a.z + half || Math.max(...zs) < st.a.z - half) continue;
      const x0 = Math.min(...xs) - half;
      const x1 = Math.max(...xs) + half;
      if (x1 < lo || x0 > hi) continue;
      cut = Math.min(cut, Math.max(lo, x0));
    }
    if (cut < hi) {
      if (st.a.x <= st.b.x) st.b = { x: cut, z: st.b.z };
      else st.a = { x: cut, z: st.a.z };
    }
  }

  // A street that would climb more than 15 percent is a public stair there.
  const levelAt = (p: Vec): boolean => fill.some((f) => contains(f.polygon, p, 10));
  const pruned = [...pruneStreets(raw, blocks.map((b) => b.polygon)), ...portRoad];
  const cut: RawStreet[] = [];
  for (const st of pruned) {
    if (site.ground !== undefined && (st.kind === "street" || st.kind === "avenue") && st.whole !== true) cut.push(...splitAtStairs(st, site.ground, levelAt));
    else cut.push(st);
  }
  // Streets cut off from the rest are dropped.
  {
    const parent = cut.map((_, i) => i);
    const find = (i: number): number => {
      let r = i;
      while (parent[r] !== r) r = parent[r]!;
      return r;
    };
    for (let i = 0; i < cut.length; i++) {
      for (let j = i + 1; j < cut.length; j++) {
        const a = cut[i]!;
        const b = cut[j]!;
        if (segSegDist(a.a, a.b, b.a, b.b) <= (a.width + b.width) / 2 + 0.5) parent[find(i)] = find(j);
      }
    }
    const root = find(0);
    const keptRaw = cut.filter((s2, i) => find(i) === root || s2.kind === "highway");
    cut.length = 0;
    cut.push(...keptRaw);
  }
  const streets: Street[] = cut.map((s2, id) => ({ id, a: s2.a, b: s2.b, width: s2.width, ...wayOf(s2.kind, s2.width), kind: s2.kind, plat: s2.plat, name: s2.name, ...(s2.seam ? { seam: true } : {}), ...(s2.whole ? { whole: true } : {}) }));
  const touchesStreet = (poly: Poly): boolean => {
    for (const st of streets) {
      let d = Infinity;
      for (let k = 0; k < poly.length; k++) d = Math.min(d, segSegDist(poly[k]!, poly[(k + 1) % poly.length]!, st.a, st.b));
      if (contains(orient(poly), st.a) || contains(orient(poly), st.b)) d = 0;
      if (d - st.width / 2 <= 0.6) return true;
    }
    return false;
  };
  // A block that touches none of the streets left goes with them (the downtown's never does).
  const keepBlock = blocks.map((b) => downtownIds.includes(b.id) || touchesStreet(b.polygon));
  const remap: number[] = [];
  const blocksOut: Block[] = [];
  const metaOut: BlockMeta[] = [];
  for (let k = 0; k < blocks.length; k++) {
    if (!keepBlock[k]) {
      remap.push(-1);
      continue;
    }
    remap.push(blocksOut.length);
    blocksOut.push({ ...(blocks[k] as Block), id: blocksOut.length });
    metaOut.push(meta[k] as BlockMeta);
  }
  const downtown = downtownIds.map((id) => remap[id] as number);

  // A budget wood that the streets wrap on every side (the strip's streets keep alive the streets round the cells beside it, which nothing else would) is a block of the plat: a hole in the town is made no hole.
  {
    const along = (a: Vec, b: Vec): boolean => {
      const len = dist(a, b);
      if (len < 15) return true;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      for (const st of streets) {
        if (st.kind === "alley" || st.kind === "wharf" || st.kind === "rail") continue;
        const sl = dist(st.a, st.b);
        if (sl < 1) continue;
        if (Math.abs(((st.b.x - st.a.x) * dx + (st.b.z - st.a.z) * dz) / sl) < 0.97) continue;
        if (segSegDist(mid, mid, st.a, st.b) <= st.width / 2 + 3) return true;
      }
      return false;
    };
    for (let k = woods.length - 1; k >= 0; k--) {
      const w = woods[k] as Woods;
      if (w.why !== "budget" || !w.polygon.every((q, i) => along(q, w.polygon[(i + 1) % w.polygon.length] as Vec))) continue;
      const cd = woodCands[k] as Cand;
      woods.splice(k, 1);
      woodCands.splice(k, 1);
      blocksOut.push({ id: blocksOut.length, plat: "company", polygon: cd.poly, district: cd.district, cell: { col: cd.i, row: cd.j } });
      metaOut.push({ frame: coFrame, bearing: COMPASS, tag: "compass", col: cd.i, row: cd.j, d: 0, ...baseMeta, edge: false });
    }
  }

  // A street that runs between shops, yards or the strip has its sidewalk where a street of houses has its verge.
  const SHOPS: readonly District[] = ["core", "dock", "waterfront", "mill", "industrial", "highway strip"];
  const edgeDist = (poly: Poly, a: Vec, b: Vec): number => {
    let d = Infinity;
    for (let k = 0; k < poly.length; k++) d = Math.min(d, segSegDist(poly[k]!, poly[(k + 1) % poly.length]!, a, b));
    return d;
  };
  const streetsOut: Street[] = streets.map((st) => {
    if (st.kind !== "street" && st.kind !== "route") return st;
    // (The road inland has its sidewalk wherever a block stands beside it, a house's or a shop's: the church, lodge or school on a hill block has its door on it too.)
    const shops = blocksOut.some((bl) => (st.kind === "route" || SHOPS.includes(bl.district)) && edgeDist(bl.polygon, st.a, st.b) <= st.width / 2 + (st.kind === "route" ? 10 : 1));
    return shops ? { ...st, ...wayOf(st.kind, st.width, true) } : st;
  });

  // ---- The plats as records.
  const lastBack = Math.max(...segs.flatMap((sg) => sg.columns.map((c) => v1a + (c.rows === 2 ? (c.row1 === "single" ? WATERFRONT.ROW1_SINGLE_MAX : WATERFRONT.ROW1_DOUBLE_MAX) : 0))));
  const platOld: Plat = {
    id: "old",
    name: `${names.claimant}'s plat`,
    origin: oldFrame.o,
    bearing: RUN_BEARING,
    block: { along: pitch, across: WF.row0 },
    streetWidth: WF.cross,
    alley: oldAlley,
    columns: C,
    rows: 2,
    polygon: localRect(oldFrame, -WF.cross / 2, run.length + WF.cross / 2, 0, lastBack),
    by: history.firstPlat.by,
    year: history.firstPlat.year,
    avenue: null,
  };
  const platCompany: Plat = {
    id: "company",
    name: `${history.secondPlat.company}'s addition`,
    origin: coFrame.o,
    bearing: COMPASS,
    block: { along: pUc, across: pitch },
    streetWidth: wCo,
    alley: ALLEY_WIDTH,
    columns: NZ,
    rows: j1 - jS0,
    polygon: localRect(coFrame, 0, NZ * pUc, 0, (j1 - jS0) * pitch),
    by: history.secondPlat.company,
    year: history.secondPlat.year,
    avenue: null,
  };

  // ---- The quay: the downtown's line from its seaward end to its landward end, wet all along; and the terminal's berth, a record.
  const wall: Quay["wall"] = fire !== null && fire.burned === "both" && fire.year >= 1922 ? "sheet" : "timber";
  const seaward = { x: -run.v.x, z: -run.v.z };
  const quay: Quay = { a: (segs[0] as QuaySegment).a, b: run.b, wet: segs.map((sg) => ({ a: sg.a, b: sg.b })), seaward, wall };
  const quays: Quay[] = [quay];
  if (terminalIds.length > 0) quays.push({ a: tm.berth.a, b: tm.berth.b, wet: [{ a: tm.berth.a, b: tm.berth.b }], seaward: { x: 0, z: -I }, wall });

  // ---- The town's own track (`spurRoute.ts`), where the history has a railroad: found on the finished blocks and streets, so that it crosses none of the first and keeps clear of or crosses square each of the second.
  const spurOut = history.railroad === null
    ? null
    : routeSpur({ site, zones: zn, land, streets: streetsOut, blocks: blocksOut, terminalBlocks: terminalIds.map((id) => remap[id] as number).filter((id) => id >= 0), millBlocks: millIds.map((id) => remap[id] as number).filter((id) => id >= 0), name: names.railroad });
  const spurs: Spur[] = spurOut?.spur != null ? [spurOut.spur] : [];

  // ---- The passenger depot's block: where the spur was laid, on the downtown bank's cove strip seaward of the main line, one lot along the track: its front (the track's side) at least `DEPOT_CLEAR` m from the line's centre
  // everywhere along it, the platform between. Where the strip's beach is too narrow it is as deep as the beach allows.
  let depotBlock: number | null = null;
  if (spurs.length > 0) {
    const cs = zn.coves.find((c) => c.bank === D);
    if (cs !== undefined) {
      const lineX = (z: number): number => roadAt(site, z) - RAIL_OFFSET;
      let best: { z: number; cost: number; depth: number; f: Frame } | null = null;
      for (let d = cs.d0 + 14; d + E.DEPOT_LONG <= cs.d1 - 20; d += 8) {
        const za = zOf(site, D, d);
        const zb = zOf(site, D, d + E.DEPOT_LONG);
        const zlo = Math.min(za, zb);
        const zhi = zlo + E.DEPOT_LONG;
        // The block's axes: the grid bearing nearest the line's chord over it (exact arithmetic: a Pythagorean triple), its v pointing seaward.
        const A = { x: lineX(zlo), z: zlo };
        const B = { x: lineX(zhi), z: zhi };
        const bearing = nearestBearing(B.x - A.x, B.z - A.z);
        const U = bearingU(bearing);
        const V = { x: -U.z, z: U.x };
        // The line's most seaward point along the block, and the grade line's height over the ground seaward of it (the bank the main line's bench makes there).
        let ve = -Infinity;
        let over = 0;
        let shore = -Infinity;
        for (let k = 0; k <= 4; k++) {
          const z = zlo + (E.DEPOT_LONG * k) / 4;
          const P = { x: lineX(z), z };
          ve = Math.max(ve, (P.x - A.x) * V.x + (P.z - A.z) * V.z);
          const g = site.grade === undefined ? 0 : (site.grade[Math.max(0, Math.min(site.grade.length - 1, Math.round((z - site.z0) / site.step)))] as number);
          over = Math.max(over, g - heightAt(land, P.x - 12, z));
          shore = Math.max(shore, shoreAt(site, z));
        }
        const v0 = ve + E.DEPOT_CLEAR;
        const o = { x: A.x + V.x * v0, z: A.z + V.z * v0 };
        const depth = Math.min(E.DEPOT_DEEP, o.x - shore - E.DEPOT_SHORE);
        if (depth < E.DEPOT_DEEP_MIN) continue;
        // The land under it must be what a block may stand on (the rule every block of the plan is held to).
        const poly = localRect({ o, U, V }, 0, E.DEPOT_LONG, 0, depth);
        const gu = groundUnder(land, poly);
        if (gu.share < E.DEPOT_BUILDABLE || gu.slope > E.DEPOT_SLOPE) continue;
        // Not a front on a street of the grid (a shop's door opens onto a sidewalk: the strip's streets that cross the highway to the cove are such): it keeps `DEPOT_STREET` m from every street's edge.
        if (streetsOut.some((st) => (st.kind === "street" || st.kind === "main" || st.kind === "avenue" || st.kind === "route") && edgeDist(poly, st.a, st.b) - st.width / 2 < E.DEPOT_STREET)) continue;
        const cost = over + (d - cs.d0) * 0.002;
        if (best === null || cost < best.cost) best = { z: zlo, cost, depth, f: { o, U, V } };
      }
      if (best !== null) {
        depotBlock = blocksOut.length;
        blocksOut.push({ id: depotBlock, plat: "company", polygon: localRect(best.f, 0, E.DEPOT_LONG, 0, best.depth), district: "waterfront", cell: null });
        metaOut.push({ frame: best.f, bearing: nearestBearing(best.f.U.x, best.f.U.z), tag: "compass", col: 0, row: 0, d: 0, site: "depot", shoreFront: false, edge: false, along: "u", single: true });
      }
    }
  }

  // ---- The Coast Guard station's block: on the industrial bank's cove strip, seaward of the main line, its front 13 m from the line (the yard and drive between) and its back to the sea, one lot along the shore.
  let guardBlock: number | null = null;
  {
    const cs = zn.coves.find((c) => c.bank === I);
    if (cs !== undefined) {
      const lineX = (z: number): number => roadAt(site, z) - RAIL_OFFSET;
      let best: { cost: number; depth: number; f: Frame } | null = null;
      for (let d = cs.d0 + 14; d + E.GUARD_LONG <= cs.d1 - 20; d += 8) {
        const za = zOf(site, I, d);
        const zb = zOf(site, I, d + E.GUARD_LONG);
        const zlo = Math.min(za, zb);
        const zhi = zlo + E.GUARD_LONG;
        const A = { x: lineX(zlo), z: zlo };
        const B = { x: lineX(zhi), z: zhi };
        const bearing = nearestBearing(B.x - A.x, B.z - A.z);
        const U = bearingU(bearing);
        const V = { x: -U.z, z: U.x };
        let ve = -Infinity;
        let shore = -Infinity;
        for (let k = 0; k <= 4; k++) {
          const z = zlo + (E.GUARD_LONG * k) / 4;
          const P = { x: lineX(z), z };
          ve = Math.max(ve, (P.x - A.x) * V.x + (P.z - A.z) * V.z);
          shore = Math.max(shore, shoreAt(site, z));
        }
        const o = { x: A.x + V.x * (ve + E.GUARD_CLEAR), z: A.z + V.z * (ve + E.GUARD_CLEAR) };
        const depth = Math.min(E.GUARD_DEEP, o.x - shore - E.GUARD_SHORE);
        if (depth < E.GUARD_DEEP_MIN) continue;
        const poly = localRect({ o, U, V }, 0, E.GUARD_LONG, 0, depth);
        const gu = groundUnder(land, poly);
        if (gu.share < E.GUARD_BUILDABLE || gu.slope > E.GUARD_SLOPE) continue;
        let streetD = Infinity;
        for (const st of streetsOut) if (st.kind === "street" || st.kind === "main" || st.kind === "avenue" || st.kind === "route") streetD = Math.min(streetD, edgeDist(poly, st.a, st.b) - st.width / 2);
        if (streetD < E.GUARD_STREET) continue;
        // Farthest from the town's streets (the made ground is graded toward a block, and a junction on the highway's bank wants none beside it), on the flattest land, nearest the strip's middle.
        const cost = gu.slope * 100 - Math.min(streetD, E.GUARD_FAR) * 0.2 + Math.abs(d - (cs.d0 + cs.d1) / 2) * 0.01;
        if (best === null || cost < best.cost) best = { cost, depth, f: { o, U, V } };
      }
      if (best !== null) {
        guardBlock = blocksOut.length;
        blocksOut.push({ id: guardBlock, plat: "company", polygon: localRect(best.f, 0, E.GUARD_LONG, 0, best.depth), district: "waterfront", cell: null });
        metaOut.push({ frame: best.f, bearing: nearestBearing(best.f.U.x, best.f.U.z), tag: "compass", col: 0, row: 0, d: 0, site: "guard", shoreFront: false, edge: false, along: "u", single: true });
      }
    }
  }

  // ---- The drives to the station and the depot: a gravel drive of its own from the highway's edge across the main line to the yard (`drives.ts`), where the land gives a line for one.
  const driven = planDrives(
    site, land, streetsOut, blocksOut,
    guardBlock === null ? null : { block: guardBlock, frame: (metaOut[guardBlock] as BlockMeta).frame, long: E.GUARD_LONG },
    depotBlock === null ? null : { block: depotBlock, frame: (metaOut[depotBlock] as BlockMeta).frame },
  );

  return {
    plats: [platOld, platCompany],
    seams: [],
    streets: streetsOut,
    blocks: blocksOut,
    meta: metaOut,
    old: { frame: oldFrame, bearing: RUN_BEARING, columns: C, rows: 2, pU: pitch, pV: WF.row0, wharfCol, dockDir, mainLine: 1, coreRows: [0, 1], roadBasis: true, railPresent: history.railroad !== null, mainWidth: WF.main, streetWidth: WF.front, quayV: 0 },
    company: { frame: coFrame, pU: pUc, pV: pitch, streetWidth: wCo },
    fill,
    quay,
    quays,
    townBridge: bridge === null ? null : { x: bridge.x, a: bridge.a, b: bridge.b, length: bridge.length, waterHalf: bridge.waterHalf, deck: bridge.deck },
    pierSpots: [],
    zones: zn,
    working,
    spurs,
    depotBlock,
    guardBlock,
    drives: driven.drives,
    driveNotes: driven.notes,
    spurNote: spurOut === null ? null : { mode: spurOut.mode, why: spurOut.why },
    woods,
    downtown,
    coreCentre,
    millCentre,
    terminalCentre,
    wharfFoot,
  };
}

/** The distance from the axis of a bank's top at x. */
function topDistance(site: TownSite, bank: 1 | -1, x: number): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const arr = bank === 1 ? est.topN : est.topS;
  const f = Math.max(0, Math.min(arr.length - 1, (x - est.x0) / est.step));
  const i = Math.min(arr.length - 2, Math.floor(f));
  const z = (arr[i] as number) + ((arr[i + 1] as number) - (arr[i] as number)) * (f - i);
  return (z - est.axisZ) * bank;
}
