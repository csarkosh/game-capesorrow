/**
 * The map's data: what a street map of the town draws, made once per world seed from the town's plan and site, in world metres (the plan's
 * frame less the site's anchor, as everything of the game's world is). Pure: no canvas and no DOM. Every feature is put in a grid of
 * `CELL`-metre cells (a feature that crosses several is in each), so that a view draws only the cells it shows.
 *
 * The map is a reader of the simulation's plan and rooms and nothing in `client/src/sim/` reads it.
 */
import { inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { hasPavement } from "../../sim/town/junctions.js";
import { pavementPolygon } from "../../sim/town/junctionShape.js";
import { planFor } from "../../sim/town/planFor.js";
import { RAIL_OFFSET, railCenterX } from "../../sim/town/rail.js";
import { mouthHalfAt } from "../../sim/town/shore.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { swingFor } from "../town/swingGeometry.js";
import { ARRIVE_OUT } from "../../sim/inside/rooms.js";
import type { Building, StreetKind } from "../../sim/town/types.js";
import { MAP_BAR_NAME, MAP_CAFE_NAME, MAP_LODGING_NAME, MAP_OFFICE_NAME, MAP_RESTAURANT_NAME } from "../words.js";

/** The side of a grid cell, metres. */
export const CELL = 64;
/** How far the highway and the shore are carried north and south of the site, metres from the anchor's z. */
export const REACH = 3000;
/** The pieces the highway's carried-on stretch is cut into, metres. */
const PIECE = 32;
/** The street classes, in drawing order of importance: what a street segment is, for its colour and its width. */
export const HIGHWAY = 0, AVENUE = 1, MAIN = 2, STREET = 3, ALLEY = 4, WHARF = 5, ROAD = 6, TRACK = 7, STAIR = 8, RAIL = 9;
export const CLASS_COUNT = 10;

/** A polygon as x, z pairs in a flat list. */
export type Poly = number[];

/** A straight stretch of a street, road, stair or railroad: its ends, its roadway's width and its class. */
export type Seg = {
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number; readonly w: number; readonly cls: number; readonly name: string;
  /** The right of way's width, edge to edge: a street that meets this one ends at its edge, half of this from the centre line. */
  readonly rw?: number;
  /** A stretch of street that is a bridge over the water (the highway's, over the estuary's narrows). */
  readonly bridge?: boolean;
  /** A stretch of railroad that is a trestle over the water. */
  readonly trestle?: boolean;
};

/**
 * The estuary's water as stations along x, in world metres: at each `x[i]` the water lies between `zS[i]` and `zN[i]`. It runs from the
 * beach (the channel kept clear through it, widening seaward) through the narrows, the harbour and its taper to the last station of the site's
 * record (the head of tide and 200 m past it). The one thing the drawing, the labels and the tests ask "is this water?" of.
 */
export type Channel = { readonly x: readonly number[]; readonly zN: readonly number[]; readonly zS: readonly number[] };

/** A grade crossing of the railroad: where, and the way's unit direction across the line (the street's), in world metres. */
export type MapCrossing = { readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly w: number };

/** The swing span of the railroad's trestle: its pivot's place, the unit vector along the line there and its half length, in world metres. */
export type MapSwing = { readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly half: number };

/** A landmark the large map names when it is zoomed in: its role, name and place. */
export type MapNamed = { readonly role: string; readonly name: string; readonly x: number; readonly z: number };

/** A street's name at a place along it: where, which way the street runs (a unit vector) and how long the run of street it belongs to is. */
export type Label = {
  readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly text: string; readonly run: number; readonly cls: number;
  /**
   * For the large map's candidates (`nameLinesOf`): how far the run goes either way from here (the least of the two, at most `NAME_FAR`), metres; how far the run strays from its straight line through here,
   * at most, within each 10 m of distance (`bend[k]`: within `(k + 1) * 10` m either way), metres; and the place of its street in `MapData.nameLines`. The text must lie within the run, and over the bend its map's scale allows.
   */
  readonly reach?: number;
  readonly bend?: readonly number[];
  readonly line?: number;
};

/**
 * A named street as the large map's labels count it: every stretch of one name and class, as x0, z0, x1, z1 in a flat list (what the drawing measures the street's length on screen by), whether it is one of the long ways
 * (the highway, the road inland and the roads out of town: named at most once for 800 m on screen where a street is for 400), and its class.
 */
export type NameLine = { readonly text: string; readonly cls: number; readonly long: boolean; readonly segs: readonly number[] };

export type PlaceKind = "bar" | "cafe" | "lodging" | "office" | "restaurant";

/** One of the four places a player can walk into: its id (the room's), its name, the point in the street at its door, and its building. */
export type MapPlace = { readonly id: number; readonly kind: PlaceKind; readonly name: string; readonly x: number; readonly z: number; readonly building: number };

export type MapCell = {
  readonly cx: number;
  readonly cz: number;
  readonly green: Poly[];
  readonly block: Poly[];
  readonly water: Poly[];
  readonly made: Poly[];
  readonly deck: Poly[];
  /** The decks that are detail: piers, sheds on piles, floats and gangways (drawn on the zoomed large map only). */
  readonly deckDetail: Poly[];
  readonly pavement: Poly[];
  readonly building: Poly[];
  readonly enterable: Poly[];
  readonly landmark: Poly[];
  readonly streets: Seg[];
  readonly stairs: Seg[];
  readonly rails: Seg[];
  /** The stretches of railroad over the water (they are in `rails` too). */
  readonly trestles: Seg[];
  readonly labels: Label[];
  /** The large map's candidates for a street's name: one about every 60 m of each run, found where the text could lie along the street (`nameLinesOf`). */
  readonly names: Label[];
};

export type MapCounts = {
  readonly cells: number;
  readonly segments: number;
  readonly pavements: number;
  readonly blocks: number;
  readonly buildings: number;
  readonly enterable: number;
  readonly landmarks: number;
  readonly woods: number;
  readonly water: number;
  readonly made: number;
  readonly decks: number;
  readonly labels: number;
  readonly names: number;
  readonly vertices: number;
};

export type MapData = {
  readonly seed: number;
  /** The shoreline as x, z pairs from south to north, the site's samples with the shore carried straight on (due south and due north, at the end samples' x) to `REACH`: `shoreExtended` says it was. The sea is west of it. */
  readonly shore: readonly number[];
  readonly shoreExtended: true;
  /** The land's east edge, and the world the map covers in z. */
  readonly east: number;
  readonly z0: number;
  readonly z1: number;
  readonly quay: { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number };
  /** Every quay: the downtown's first, then (on a river's estuary) the terminal's berth. */
  readonly quays: readonly { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number }[];
  /** The estuary's water, or null on a coast that has none. */
  readonly channel: Channel | null;
  /** The grade crossings of the railroad (the main line's and the spur's) and the trestle's swing span, or null. */
  readonly crossings: readonly MapCrossing[];
  /** The private drives to the station and the depot, as thin tracks (not in the street graph: routes end at the highway). */
  readonly drives: readonly (readonly { readonly x: number; readonly z: number }[])[];
  readonly swing: MapSwing | null;
  /** The landmarks the zoomed large map names (the depot, the terminal, the mill). */
  readonly named: readonly MapNamed[];
  readonly places: readonly MapPlace[];
  readonly landmarks: readonly { readonly name: string; readonly role: string; readonly x: number; readonly z: number; readonly building: number }[];
  /** Every street, road out, stair and highway stretch once (the railroad is apart: `rails`): what routes are made from. */
  readonly segments: readonly Seg[];
  readonly rails: readonly Seg[];
  readonly cells: ReadonlyMap<number, MapCell>;
  /** The named streets, whole, for the large map's labels (`names` of the cells point into this by `Label.line`). */
  readonly nameLines: readonly NameLine[];
  readonly counts: MapCounts;
  /** How long making the data took, milliseconds. */
  readonly buildMs: number;
};

/** A cell's key in `MapData.cells`. */
export function cellKey(cx: number, cz: number): number {
  return (cx + 4096) * 8192 + (cz + 4096);
}

const CLASS_OF: Record<StreetKind, number> = { highway: HIGHWAY, avenue: AVENUE, main: MAIN, street: STREET, alley: ALLEY, wharf: WHARF, rail: RAIL, stair: STAIR, route: AVENUE };

const DATA = new Map<number, MapData>();

/** The map's data for a world seed, made on first asking and kept. */
export function mapDataFor(seed: number): MapData {
  let data = DATA.get(seed);
  if (data === undefined) {
    data = buildMapData(seed);
    DATA.set(seed, data);
  }
  return data;
}

/** The shore's x at a z, along the shoreline (the sea lies to the west of it). */
export function shoreAt(data: Pick<MapData, "shore">, z: number): number {
  const s = data.shore;
  const n = s.length / 2;
  if (z <= (s[1] as number)) return s[0] as number;
  for (let i = 1; i < n; i++) {
    const z1 = s[i * 2 + 1] as number;
    if (z <= z1) {
      const z0 = s[i * 2 - 1] as number;
      const t = z1 > z0 ? (z - z0) / (z1 - z0) : 0;
      return (s[i * 2 - 2] as number) * (1 - t) + (s[i * 2] as number) * t;
    }
  }
  return s[(n - 1) * 2] as number;
}

function newCell(cx: number, cz: number): MapCell {
  return { cx, cz, green: [], block: [], water: [], made: [], deck: [], deckDetail: [], pavement: [], building: [], enterable: [], landmark: [], streets: [], stairs: [], rails: [], trestles: [], labels: [], names: [] };
}

/** Whether a point (world metres) is in the estuary's water: between the two waterlines at its x. A bridge or a deck over it is not asked about here. */
export function onWater(channel: Channel | null, x: number, z: number): boolean {
  if (channel === null) return false;
  const xs = channel.x;
  const last = xs.length - 1;
  if (x < (xs[0] as number) || x > (xs[last] as number)) return false;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) <= x) lo = mid;
    else hi = mid;
  }
  const t = ((xs[hi] as number) - (xs[lo] as number)) > 0 ? (x - (xs[lo] as number)) / ((xs[hi] as number) - (xs[lo] as number)) : 0;
  const n = (channel.zN[lo] as number) * (1 - t) + (channel.zN[hi] as number) * t;
  const s = (channel.zS[lo] as number) * (1 - t) + (channel.zS[hi] as number) * t;
  return z < n && z > s;
}

/** Puts features in the cells they touch. */
class Grid {
  readonly cells = new Map<number, MapCell>();
  vertices = 0;
  at(cx: number, cz: number): MapCell {
    const k = cellKey(cx, cz);
    let c = this.cells.get(k);
    if (c === undefined) {
      c = newCell(cx, cz);
      this.cells.set(k, c);
    }
    return c;
  }
  poly(field: "green" | "block" | "water" | "made" | "deck" | "deckDetail" | "pavement" | "building" | "enterable" | "landmark", p: Poly): void {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i] as number);
      x1 = Math.max(x1, p[i] as number);
      z0 = Math.min(z0, p[i + 1] as number);
      z1 = Math.max(z1, p[i + 1] as number);
    }
    this.vertices += p.length / 2;
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) this.at(cx, cz)[field].push(p);
  }
  seg(field: "streets" | "stairs" | "rails" | "trestles", s: Seg): void {
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const n = Math.max(1, Math.ceil(len / (CELL / 4)));
    const seen = new Set<number>();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = Math.floor((s.x0 + (s.x1 - s.x0) * t) / CELL);
      const cz = Math.floor((s.z0 + (s.z1 - s.z0) * t) / CELL);
      const k = cellKey(cx, cz);
      if (seen.has(k)) continue;
      seen.add(k);
      this.at(cx, cz)[field].push(s);
    }
  }
}

/** The corners of a building's footprint as a flat polygon, in the plan's frame. */
function footprintOf(b: Building, ax: number, az: number): Poly {
  const ux = b.bearing.a / b.bearing.c;
  const uz = b.bearing.b / b.bearing.c;
  const vx = uz;
  const vz = -ux;
  const out: Poly = [];
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    out.push(ax + b.centre.x + ux * b.halfAlong * su + vx * b.halfAcross * sv, az + b.centre.z + uz * b.halfAlong * su + vz * b.halfAcross * sv);
  }
  return out;
}

/** A segment cut where it crosses the z of `lo` and of `hi`, each piece with whether it lies between them. */
function cutAtZ(s: Seg, lo: number, hi: number): { seg: Seg; inside: boolean }[] {
  const dz = s.z1 - s.z0;
  const ts = [0, 1];
  if (Math.abs(dz) > 1e-9) {
    for (const z of [lo, hi]) {
      const t = (z - s.z0) / dz;
      if (t > 1e-6 && t < 1 - 1e-6) ts.push(t);
    }
  }
  ts.sort((a, b) => a - b);
  const out: { seg: Seg; inside: boolean }[] = [];
  for (let i = 1; i < ts.length; i++) {
    const a = ts[i - 1] as number;
    const b = ts[i] as number;
    const x0 = s.x0 + (s.x1 - s.x0) * a;
    const z0 = s.z0 + dz * a;
    const x1 = s.x0 + (s.x1 - s.x0) * b;
    const z1 = s.z0 + dz * b;
    const mid = (z0 + z1) / 2;
    out.push({ seg: { ...s, x0, z0, x1, z1 }, inside: mid > lo && mid < hi });
  }
  return out;
}

/** The landmarks the zoomed large map names beside their buildings. */
const NAMED_ROLES: readonly string[] = ["depot", "coast guard", "port terminal", "mill"];

/** The stations' intervals one piece of the water's polygon holds. */
const WATER_RUN = 8;

/** The ramps beyond the water's edge at each end of a trestle, metres. */
const TRESTLE_ENDS = 4;

/** The pieces the road inland is carried on in, metres. */
const INLAND_PIECE = 32;

function buildMapData(seed: number): MapData {
  const t0 = performance.now();
  const plan = planFor(seed);
  const site = siteFor(seed);
  const ax = site.anchor.x;
  const az = site.anchor.z;
  const grid = new Grid();
  const segments: Seg[] = [];
  const rails: Seg[] = [];

  // The shore, carried straight on north and south of the site's samples.
  const shore: number[] = [];
  const n = site.shoreX.length;
  shore.push(ax + (site.shoreX[0] as number), az - REACH);
  for (let i = 0; i < n; i++) shore.push(ax + (site.shoreX[i] as number), az + site.z0 + i * site.step);
  shore.push(ax + (site.shoreX[n - 1] as number), az + REACH);

  const est = site.estuary;
  const bridgeZ = est === undefined ? null : { lo: az + Math.min(est.bridge.zA, est.bridge.zB), hi: az + Math.max(est.bridge.zA, est.bridge.zB) };

  // Streets, stairs and the highway.
  let highZ0 = Infinity, highZ1 = -Infinity;
  let highS: { x: number; z: number } | null = null;
  let highN: { x: number; z: number } | null = null;
  const addStreet = (s: Seg): void => {
    segments.push(s);
    grid.seg(s.cls === STAIR ? "stairs" : "streets", s);
  };
  for (const st of plan.streets) {
    const cls = CLASS_OF[st.kind];
    const s: Seg = { x0: ax + st.a.x, z0: az + st.a.z, x1: ax + st.b.x, z1: az + st.b.z, w: st.kind === "stair" ? Math.max(st.roadway, 3) : st.roadway, cls, name: st.name, rw: st.width };
    if (cls === RAIL) {
      rails.push(s);
      grid.seg("rails", s);
      continue;
    }
    if (cls === HIGHWAY && bridgeZ !== null) {
      // The highway over the estuary's narrows is a bridge: cut at the span's two ends, the piece between them marked.
      for (const piece of cutAtZ(s, bridgeZ.lo, bridgeZ.hi)) addStreet(piece.inside ? { ...piece.seg, bridge: true } : piece.seg);
    } else addStreet(s);
    if (cls === HIGHWAY) {
      if (s.z0 < highZ0) {
        highZ0 = s.z0;
        highS = { x: s.x0, z: s.z0 };
      }
      if (s.z1 > highZ1) {
        highZ1 = s.z1;
        highN = { x: s.x1, z: s.z1 };
      }
    }
  }
  // The town bridge: Bridge Street carried over the river from landing to landing (the plan's two streets end at its landings), the stretch marked as a bridge as the highway's is.
  if (plan.townBridge !== null) {
    const tb = plan.townBridge;
    const bs = plan.streets.find((q) => q.name === "Bridge Street");
    if (bs !== undefined) addStreet({ x0: ax + tb.a.x, z0: az + tb.a.z, x1: ax + tb.b.x, z1: az + tb.b.z, w: bs.roadway, cls: CLASS_OF[bs.kind], name: bs.name, rw: bs.width, bridge: true });
  }
  // The highway carried on, by the world's own line for it.
  const carry = (from: { x: number; z: number } | null, to: number, name: string): void => {
    if (from === null) return;
    const dir = to > from.z ? 1 : -1;
    let px = from.x;
    let pz = from.z;
    while ((to - pz) * dir > 1e-6) {
      const z = dir > 0 ? Math.min(to, pz + PIECE) : Math.max(to, pz - PIECE);
      const x = roadCenterX(seed, z);
      addStreet({ x0: px, z0: pz, x1: x, z1: z, w: 11, cls: HIGHWAY, name, rw: 24 });
      px = x;
      pz = z;
    }
  };
  const hwName = plan.streets.find((s) => s.kind === "highway")?.name ?? "";
  carry(highN, az + REACH, hwName);
  carry(highS, az - REACH, hwName);

  // Roads out of town.
  for (const road of plan.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      addStreet({ x0: ax + a.x, z0: az + a.z, x1: ax + b.x, z1: az + b.z, w: (a.width + b.width) / 2, cls: b.surface === "paved" ? ROAD : TRACK, name: road.name, rw: (a.width + b.width) / 2 + 4 });
    }
  }

  // The estuary's water: between the waterlines from the beach to the last station, in polygons of a few stations' run (a feature in each cell it touches, drawn before the made ground over it).
  let channel: Channel | null = null;
  if (est !== undefined) {
    const xs: number[] = [];
    const zN: number[] = [];
    const zS: number[] = [];
    // Seaward of the narrows the channel kept clear through the beach widens: stations every 20 m back to 300 m.
    for (let x = est.x0 - 300; x < est.x0; x += 20) {
      const half = mouthHalfAt(est, x);
      xs.push(ax + x);
      zN.push(az + est.axisZ + half);
      zS.push(az + est.axisZ - half);
    }
    for (let i = 0; i < est.waterN.length; i++) {
      xs.push(ax + est.x0 + i * est.step);
      zN.push(az + (est.waterN[i] as number));
      zS.push(az + (est.waterS[i] as number));
    }
    channel = { x: xs, zN, zS };
    // In pieces of up to eight intervals (a polygon along one waterline and back along the other: 16 segments for 8 stations, where quadrilaterals would be 32).
    for (let i0 = 0; i0 < xs.length - 1; i0 += WATER_RUN) {
      const i1 = Math.min(xs.length - 1, i0 + WATER_RUN);
      const piece: Poly = [];
      for (let i = i0; i <= i1; i++) piece.push(xs[i] as number, zN[i] as number);
      for (let i = i1; i >= i0; i--) piece.push(xs[i] as number, zS[i] as number);
      grid.poly("water", piece);
    }
  }
  // The road inland of a river's estuary, carried on up the valley past the plan's last point by the engine's own line for it, as the highway is.
  if (est !== undefined) {
    let tail: Seg | null = null;
    for (const sg of segments) if (sg.name !== "" && plan.streets.some((st) => st.kind === "route" && st.name === sg.name) && (tail === null || sg.x1 > tail.x1)) tail = sg;
    if (tail !== null) {
      let px = tail.x1;
      let pz = tail.z1;
      for (let x = px + INLAND_PIECE; x < ax + REACH; x += INLAND_PIECE) {
        const r = inlandRoadAt(seed, 0, x);
        if (r === null) break;
        addStreet({ x0: px, z0: pz, x1: x, z1: r.centreZ, w: tail.w, cls: tail.cls, name: tail.name, rw: tail.rw });
        px = x;
        pz = r.centreZ;
      }
    }
  }

  // The railroad: the main line, carried on by the world's line for it, and the town's spur. Where the line is on a trestle over the sea or the estuary the stretch is marked.
  // Where the main line crosses the estuary's water is a trestle: the stretch of its line, along z, that lies in the water the map draws, with a few metres more each end for its ramps
  // (the stretch the world's own spans find, to within 18 m at either end: `test/map/estuary.test.ts` holds them to it). Found here, from the water, so that no span of the coast is made for the map.
  const trestles: { a: number; b: number }[] = [];
  if (est !== undefined && channel !== null) {
    const axis = az + est.axisZ;
    let lo = Infinity;
    let hi = -Infinity;
    // (Seaward of the narrows the channel kept clear through the beach widens, which is room kept and no water: the line is held to the narrows' own width there.)
    for (let z = axis - 200; z <= axis + 200; z += 2) {
      const x = railCenterX(seed, z);
      const wet = x < ax + est.x0 ? Math.abs(z - axis) < est.bridge.waterHalf && onWater(channel, x, z) : onWater(channel, x, z);
      if (wet) {
        lo = Math.min(lo, z);
        hi = Math.max(hi, z);
      }
    }
    if (hi > lo) trestles.push({ a: lo - TRESTLE_ENDS, b: hi + TRESTLE_ENDS });
  }
  const addRail = (s: Seg): void => {
    let pieces: { seg: Seg; inside: boolean }[] = [{ seg: s, inside: false }];
    for (const t of trestles) pieces = pieces.flatMap((q) => (q.inside ? [q] : cutAtZ(q.seg, t.a, t.b)));
    for (const q of pieces) {
      const piece = q.inside ? { ...q.seg, trestle: true } : q.seg;
      rails.push(piece);
      grid.seg("rails", piece);
      if (q.inside) grid.seg("trestles", piece);
    }
  };
  const main = plan.rail.main;
  if (main.length > 1) {
    for (let i = 1; i < main.length; i++) {
      const a = main[i - 1]!;
      const b = main[i]!;
      addRail({ x0: ax + a.x, z0: az + a.z, x1: ax + b.x, z1: az + b.z, w: 1.6, cls: RAIL, name: "" });
    }
    const carryRail = (from: { x: number; z: number }, to: number): void => {
      const dir = to > from.z ? 1 : -1;
      let px = ax + from.x;
      let pz = az + from.z;
      while ((to - pz) * dir > 1e-6) {
        const z = dir > 0 ? Math.min(to, pz + PIECE * 2) : Math.max(to, pz - PIECE * 2);
        const x = roadCenterX(seed, z) - RAIL_OFFSET;
        addRail({ x0: px, z0: pz, x1: x, z1: z, w: 1.6, cls: RAIL, name: "" });
        px = x;
        pz = z;
      }
    };
    carryRail(main[main.length - 1]!, az + REACH);
    carryRail(main[0]!, az - REACH);
  }
  for (const sp of plan.rail.spurs) {
    for (let i = 1; i < sp.points.length; i++) {
      const a = sp.points[i - 1]!;
      const b = sp.points[i]!;
      const s: Seg = { x0: ax + a.x, z0: az + a.z, x1: ax + b.x, z1: az + b.z, w: 1.6, cls: RAIL, name: "" };
      const wet = sp.wet.some((r) => i - 1 >= r.from && i <= r.to);
      const piece = wet ? { ...s, trestle: true } : s;
      rails.push(piece);
      grid.seg("rails", piece);
      if (wet) grid.seg("trestles", piece);
    }
  }
  const drives = plan.rail.drives.map((d) => d.points.map((p) => ({ x: ax + p.x, z: az + p.z })));
  const crossings: MapCrossing[] = plan.rail.crossings.map((c) => ({ x: ax + c.x, z: az + c.z, dx: c.dx, dz: c.dz, w: c.roadway }));
  // The swing span on the trestle that crosses the estuary's channel.
  let swing: MapSwing | null = null;
  if (est !== undefined) {
    const axis = az + est.axisZ;
    for (const t of trestles) {
      if (t.a > axis || t.b < axis) continue;
      const sw = swingFor(t.a, t.b, axis);
      if (sw === null) break;
      const dx = railCenterX(seed, sw.zc + 1) - railCenterX(seed, sw.zc - 1);
      const l = Math.hypot(dx, 2);
      swing = { x: railCenterX(seed, sw.zc), z: sw.zc, dx: dx / l, dz: 2 / l, half: sw.half };
      break;
    }
  }

  // Ground: made ground, woods, blocks, the decks over the water, and the junctions' pavements.
  const shift = (poly: readonly { x: number; z: number }[]): Poly => {
    const out: Poly = [];
    for (const p of poly) out.push(ax + p.x, az + p.z);
    return out;
  };
  for (const f of plan.fill) grid.poly("made", shift(f.polygon));
  // A jetty at the river's mouth is land, as far as its mound reaches over the sea: the cap and its sides' upper part (a quadrilateral, drawn as made ground and never as water).
  for (const j of plan.harbour.jetties) {
    const half = j.halfCap + 2;
    grid.poly("made", shift([{ x: j.tip.x, z: j.root.z - half }, { x: j.root.x, z: j.root.z - half }, { x: j.root.x, z: j.root.z + half }, { x: j.tip.x, z: j.root.z + half }]));
  }
  for (const w of plan.woods) grid.poly("green", shift(w.polygon));
  for (const b of plan.blocks) grid.poly("block", shift(b.polygon));
  for (const d of plan.decks) {
    const px = d.axis.z;
    const pz = -d.axis.x;
    const p: Poly = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) p.push(ax + d.centre.x + d.axis.x * d.halfAlong * a + px * d.halfAcross * b, az + d.centre.z + d.axis.z * d.halfAlong * a + pz * d.halfAcross * b);
    // The apron and the wharf are the ground the map shows from afar; the piers, sheds on piles, floats and gangways are detail.
    grid.poly(d.kind === "apron" || d.kind === "wharf" ? "deck" : "deckDetail", p);
  }
  let pavements = 0;
  for (const j of plan.junctions) {
    if (j.kind === "alley" || !hasPavement(j)) continue;
    const shape = pavementPolygon(j.legs, j.corners);
    if (shape.length < 3) continue;
    grid.poly("pavement", shift(shape));
    pavements++;
  }

  // The four places, from the plan alone: the rooms' own list would build every room's design first.
  const landmarkBuildings = new Set<number>();
  for (const l of plan.landmarks) if (l.building >= 0) landmarkBuildings.add(l.building);
  const hall = plan.landmarks.find((l) => l.role === "municipal building");
  const places: MapPlace[] = [];
  const specs = [["bar", plan.places.bar, MAP_BAR_NAME], ["cafe", plan.places.cafe, MAP_CAFE_NAME], ["lodging", plan.places.lodging, MAP_LODGING_NAME], ["office", plan.places.office, MAP_OFFICE_NAME], ["restaurant", plan.places.restaurant, MAP_RESTAURANT_NAME]] as const;
  for (let i = 0; i < specs.length; i++) {
    const [kind, place, fallback] = specs[i] as (typeof specs)[number];
    const use = plan.uses[place.building];
    const fr = use?.frame;
    if (fr === undefined || fr === null) continue;
    let doorS: number;
    let name: string;
    if (kind === "office") {
      if (place.door === null) continue;
      doorS = place.door.s;
      name = hall?.name ?? fallback;
    } else {
      const unit = use?.units.find((u) => u.id === place.unit);
      if (unit === undefined) continue;
      doorS = unit.door.s;
      name = unit.tenant?.name ?? fallback;
    }
    // The point `arriveOut` of the room gives: 0.9 m out from the street door, along the front's outward normal.
    places.push({ id: i + 1, kind, name: name.length > 0 ? name : fallback, x: ax + fr.origin.x + fr.t.x * doorS + fr.n.x * ARRIVE_OUT, z: az + fr.origin.z + fr.t.z * doorS + fr.n.z * ARRIVE_OUT, building: place.building });
  }
  const enterable = new Set<number>(places.map((p) => p.building));
  let nEnterable = 0;
  let nLandmark = 0;
  for (const b of plan.buildings) {
    const fp = footprintOf(b, ax, az);
    if (enterable.has(b.id)) {
      grid.poly("enterable", fp);
      nEnterable++;
    } else if (landmarkBuildings.has(b.id)) {
      grid.poly("landmark", fp);
      nLandmark++;
    } else grid.poly("building", fp);
  }
  const landmarks = plan.landmarks.map((l) => {
    const b = plan.buildings[l.building];
    return { name: l.name, role: l.role, x: ax + (l.at?.x ?? b?.centre.x ?? 0), z: az + (l.at?.z ?? b?.centre.z ?? 0), building: l.building };
  });

  const labels = labelsOf(segments, (x, z) => onWater(channel, x, z));
  for (const l of labels) grid.at(Math.floor(l.x / CELL), Math.floor(l.z / CELL)).labels.push(l);
  // The road inland is the plan's own `route` streets and what carries them on up the valley (the same name); the large map names it as it names the highway.
  const roadNames = new Set<string>(plan.streets.filter((st) => st.kind === "route").map((st) => st.name));
  const { lines: nameLines, names } = nameLinesOf(segments, (x, z) => onWater(channel, x, z), roadNames);
  for (const l of names) grid.at(Math.floor(l.x / CELL), Math.floor(l.z / CELL)).names.push(l);

  const data: MapData = {
    seed,
    shore,
    shoreExtended: true,
    east: ax + 6000,
    z0: az - REACH,
    z1: az + REACH,
    quay: { x0: ax + plan.quay.a.x, z0: az + plan.quay.a.z, x1: ax + plan.quay.b.x, z1: az + plan.quay.b.z },
    quays: plan.quays.map((q) => ({ x0: ax + q.a.x, z0: az + q.a.z, x1: ax + q.b.x, z1: az + q.b.z })),
    channel,
    crossings,
    drives,
    swing,
    named: landmarks.filter((l) => NAMED_ROLES.includes(l.role)).map((l) => ({ role: l.role, name: l.name, x: l.x, z: l.z })),
    places,
    landmarks,
    segments,
    rails,
    cells: grid.cells,
    nameLines,
    counts: {
      cells: grid.cells.size,
      segments: segments.length,
      pavements,
      blocks: plan.blocks.length,
      buildings: plan.buildings.length,
      enterable: nEnterable,
      landmarks: nLandmark,
      woods: plan.woods.length,
      water: channel === null ? 0 : channel.x.length - 1,
      made: plan.fill.length,
      decks: plan.decks.length,
      labels: labels.length,
      names: names.length,
      vertices: grid.vertices,
    },
    buildMs: 0,
  };
  return { ...data, buildMs: performance.now() - t0 };
}

/** A run of street: the segments of one name and class joined end to start, as points, with its length, name and class. */
type Run = { readonly pts: readonly { readonly x: number; readonly z: number }[]; /** The length along the run at each point. */ readonly at: readonly number[]; readonly len: number; readonly text: string; readonly cls: number };

/** Whether a segment is one the map names: any with a name but an alley's, a stair's and a wheel track's. */
function named(s: Seg): boolean {
  return !(s.name === "" || s.cls === ALLEY || s.cls === STAIR || s.cls === TRACK);
}

/** The runs of the named segments: those of one name and class joined into runs wherever one's end is another's start, in the order of the first segment of each. */
function runsOf(segments: readonly Seg[]): Run[] {
  const byName = new Map<string, Seg[]>();
  for (const s of segments) {
    if (!named(s)) continue;
    const key = `${s.name}|${s.cls}`;
    const list = byName.get(key);
    if (list === undefined) byName.set(key, [s]);
    else list.push(s);
  }
  const out: Run[] = [];
  const at = (x: number, z: number): string => `${x.toFixed(1)},${z.toFixed(1)}`;
  for (const list of byName.values()) {
    // The segments by the ends they have.
    const ends = new Map<string, number[]>();
    list.forEach((s, i) => {
      for (const k of [at(s.x0, s.z0), at(s.x1, s.z1)]) {
        const e = ends.get(k);
        if (e === undefined) ends.set(k, [i]);
        else e.push(i);
      }
    });
    const used = new Array<boolean>(list.length).fill(false);
    const other = (k: string): number => (ends.get(k) ?? []).find((j) => !used[j]) ?? -1;
    for (let i = 0; i < list.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      const first = list[i] as Seg;
      const pts: { x: number; z: number }[] = [{ x: first.x0, z: first.z0 }, { x: first.x1, z: first.z1 }];
      // Forward from the last point, then backward from the first.
      for (const dir of [1, -1]) {
        for (;;) {
          const tip = dir > 0 ? pts[pts.length - 1]! : pts[0]!;
          const j = other(at(tip.x, tip.z));
          if (j < 0) break;
          used[j] = true;
          const s = list[j] as Seg;
          const far = at(s.x0, s.z0) === at(tip.x, tip.z) ? { x: s.x1, z: s.z1 } : { x: s.x0, z: s.z0 };
          if (dir > 0) pts.push(far);
          else pts.unshift(far);
        }
      }
      let len = 0;
      const at0: number[] = [0];
      for (let k = 1; k < pts.length; k++) {
        len += Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.z - pts[k - 1]!.z);
        at0.push(len);
      }
      out.push({ pts, at: at0, len, text: first.name, cls: first.cls });
    }
  }
  return out;
}

/** The point and direction (a unit vector) at a distance along a run. */
function alongRun(r: Run, d0: number): { x: number; z: number; dx: number; dz: number } {
  const pts = r.pts;
  const want = Math.max(0, Math.min(r.len, d0));
  // The last segment that begins at or before the distance (the first of them where several stand at one place).
  let lo = 1;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((r.at[mid] as number) >= want) hi = mid;
    else lo = mid + 1;
  }
  const a = pts[lo - 1]!;
  const b = pts[lo]!;
  const l = (r.at[lo] as number) - (r.at[lo - 1] as number);
  const t = l > 0 ? Math.min(1, (want - (r.at[lo - 1] as number)) / l) : 0;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: l > 0 ? (b.x - a.x) / l : 1, dz: l > 0 ? (b.z - a.z) / l : 0 };
}

/** Where along a run, nearest to `want` by steps of 12 m to 96 m either way, a label and 18 m of the street either side of it are dry (`wet` says not): NaN where nowhere is. */
function dryAlong(r: Run, want: number, wet: (x: number, z: number) => boolean): number {
  const dry = (d: number): boolean => {
    for (const o of [-18, 0, 18]) {
      const q = alongRun(r, d + o);
      if (wet(q.x, q.z)) return false;
    }
    return true;
  };
  for (let step = 0; step <= 8; step++) {
    for (const sign of step === 0 ? [1] : [1, -1]) {
      const d = want + sign * step * 12;
      if (d >= 0 && d <= r.len && dry(d)) return d;
    }
  }
  return Number.NaN;
}

/**
 * The street-name labels: the segments of one name and class are joined into runs wherever one's end is another's start, and each run
 * of 20 m or more takes one label for every 250 m of its length, each in the middle of its share, turned along the street there.
 * Alleys, stairs and wheel tracks carry none. A label that would stand over water (`wet`: on a bridge or off a street's end into the harbour) is moved along its run
 * by steps of 12 m, to 96 m either way, to the nearest place where it and 18 m of the street either side of it are on land, and dropped if there is none.
 * These are the corner map's and the watch's; the large map chooses among `nameLinesOf`'s candidates, by what is on screen.
 */
export function labelsOf(segments: readonly Seg[], wet: (x: number, z: number) => boolean = () => false): Label[] {
  const out: Label[] = [];
  for (const r of runsOf(segments)) {
    if (r.len < 20) continue;
    const count = Math.max(1, Math.round(r.len / 250));
    for (let c = 0; c < count; c++) {
      const at = dryAlong(r, ((c + 0.5) * r.len) / count, wet);
      if (Number.isNaN(at)) continue;
      const q = alongRun(r, at);
      out.push({ x: q.x, z: q.z, dx: q.dx, dz: q.dz, text: r.text, run: r.len, cls: r.cls });
    }
  }
  return out;
}

/** The spacing of the large map's candidates along a run, metres at the least: a run takes one for each 60 m of it, and one at the least. */
export const NAME_SPACING = 60;
/** How far along a run, either way, a candidate looks for where the run strays from its straight line, metres, and the step it measures at. */
export const NAME_FAR = 400, NAME_STEP = 10;

/** How far a run is from its end, the less of the two ways (at most `NAME_FAR`), and how far it strays from its straight line through the point at distance `d` along it, within each `NAME_STEP` of distance either way. */
function bendReach(r: Run, d: number): { reach: number; bend: number[] } {
  const q = alongRun(r, d);
  const reach = Math.min(NAME_FAR, d, r.len - d);
  const bend: number[] = [];
  let worst = 0;
  for (let k = 0; (k + 1) * NAME_STEP <= reach; k++) {
    for (const sign of [1, -1]) {
      for (let o = k * NAME_STEP + 5; o <= (k + 1) * NAME_STEP; o += 5) {
        const p = alongRun(r, d + sign * o);
        worst = Math.max(worst, Math.abs((p.x - q.x) * q.dz - (p.z - q.z) * q.dx));
      }
    }
    bend.push(worst);
  }
  return { reach, bend };
}

/**
 * The large map's street names: the named streets whole (`NameLine`: what a name's length on screen is measured by), and the candidates for a name (a `Label` with its `reach` and `bend`), about
 * one for each 60 m of each run of 20 m or more, in the middle of its share and moved off water as `labelsOf` does. The drawing chooses among them by the room there is.
 * `roads`: the names that are the road inland's (they are named as the highway is).
 */
export function nameLinesOf(segments: readonly Seg[], wet: (x: number, z: number) => boolean, roads: ReadonlySet<string>): { lines: NameLine[]; names: Label[] } {
  const keys = new Map<string, number>();
  const flat: number[][] = [];
  const lines: NameLine[] = [];
  for (const s of segments) {
    if (!named(s)) continue;
    const key = `${s.name}|${s.cls}`;
    let i = keys.get(key);
    if (i === undefined) {
      i = lines.length;
      keys.set(key, i);
      const segs: number[] = [];
      flat.push(segs);
      lines.push({ text: s.name, cls: s.cls, long: s.cls === HIGHWAY || s.cls === ROAD || roads.has(s.name), segs });
    }
    (flat[i] as number[]).push(s.x0, s.z0, s.x1, s.z1);
  }
  const names: Label[] = [];
  for (const r of runsOf(segments)) {
    if (r.len < 20) continue;
    const line = keys.get(`${r.text}|${r.cls}`) as number;
    const count = Math.max(1, Math.floor(r.len / NAME_SPACING));
    let last = -Infinity;
    for (let c = 0; c < count; c++) {
      const at = dryAlong(r, ((c + 0.5) * r.len) / count, wet);
      if (Number.isNaN(at) || at - last < 20) continue;
      last = at;
      const q = alongRun(r, at);
      names.push({ x: q.x, z: q.z, dx: q.dx, dz: q.dz, text: r.text, run: r.len, cls: r.cls, ...bendReach(r, at), line });
    }
  }
  return { lines, names };
}
