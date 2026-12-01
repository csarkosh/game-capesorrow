/**
 * The zones of a working port town on both banks of the estuary: what each stretch of each bank is for, as plain data, before any block is laid on it. `estuaryZones(site, history)` returns every zone as an
 * interval of x on a bank and a band across it (an edge near the water and an edge far from it, each a line of the site's record and an offset), the downtown's waterfront record, the terminal as one record, the
 * mill and its log pond, the port road's corridor, and the cove strips; and it decides the plan's fallbacks (`fallback`, `mirrored`, `downtownBank`, `quaySegments`).
 *
 * The plan's table, on the road's bank (sigma): the cove strip (passenger depot, beach park), the mouth funnel (boat basin, fish dock and plant, ice house, fuel float, net sheds, harbour master, boatyard), the straight
 * bank (the DOWNTOWN), upriver (housing; a closed mill's pilings), behind (the hill: houses, school, hospital, churches), the highway strip on the junction pad; on the other bank (-sigma) the Coast Guard and jetty root,
 * the tank farm and marina, the TERMINAL on the straight run, the MILL upriver with its log pond in the taper where the water's half width is at least 60 m, and the industrial blocks behind along a port road.
 *
 * Fallbacks: where the road's straight run is under 380 m or the road is within 90 m of the water's edge along the downtown, the downtown takes the other bank and the zones mirror (`mirrored`): the road's bank
 * becomes the industrial one and the road inland is its port road; where both runs are under 380 m the downtown's quay is a two-segment line into the funnel (`quaySegments` 2).
 *
 * The terminal is ONE record (`terminal`), and its seaward variant, on the cove strip between the highway and the shore of the industrial bank, is a change of that record (`options.terminal` = "cove"), never of layout code.
 * Nothing here draws a random number.
 */
import type { Vec } from "../../geom.js";
import { QUAY_APRON } from "../../levels.js";
import { LAND_HIGHWAY_HALF, LAND_MIN_HEIGHT, buildableAt, heightAt, inEstuaryWater, landOf } from "../../land.js";
import { RAIL_CORRIDOR_HALF, RAIL_OFFSET } from "../../rail.js";
import { ESTUARY_COVE_FROM, estuaryEnd, roadAt, shoreAt } from "../../shore.js";
import { groundAt, type TownSite } from "../../site.js";
import type { History } from "../../types.js";
import { ROAD_CLEAR, edgeD, lineD, runOf, waterD, zOf, type Edge } from "./bank.js";
import { WATERFRONT, bankWaterfrontOf, type Waterfront } from "./waterfront.js";

/** Every authored number of the zones, metres. */
export const ZONES = {
  /** The cove strips: seaward of the highway, between this distance of the axis and this much further along the shore (the plan's 100 by 250 m). */
  COVE_FROM: ESTUARY_COVE_FROM,
  COVE_LENGTH: 250,
  /** The highway's bed half width, kept clear; a lot of the highway strip stands within this much of the highway's centre. */
  HIGHWAY_HALF: LAND_HIGHWAY_HALF,
  STRIP_REACH: 60,
  /** The kept channel's half width (nothing is filled within 75 m of the axis), and what floats and decks keep clear of the axis. */
  CHANNEL: 75,
  FLOAT_KEEP: 40,
  /** A water use needs the water's half width to be this much to have 30 m of water off the kept 40 m. */
  BASIN_MIN_HALF: 70,
  /** The tank farm by the highway junction: its length along the bank. */
  TANK_FARM: 140,
  /** The terminal: the berth's length wanted and the shortest allowed, the yard's area and nominal depth, the strip between the quay and the yard, the room off the run's ends. */
  BERTH: 300,
  BERTH_MIN: 200,
  YARD_AREA: 25000,
  YARD_DEPTH: 85,
  YARD_SETBACK: 24,
  /** The siding's line stands this far from the berth's line (behind the transit sheds), and no further than the yard's far edge less this. */
  SIDING_AT: 62,
  RUN_MARGIN: 16,
  /** The port road: its width, and its gap from the yard. */
  PORT_ROAD: 20,
  PORT_GAP: 10,
  /** Where the straight port line is steeper than a street may climb (`PORT_GRADE` over 16 m) the road starts on the gentle flats nearer the water and a street across joins it to the line, the segments overshooting their joints by `PORT_OVERSHOOT`; it keeps `PORT_SHORE` m off the water. */
  PORT_GRADE: 0.1,
  PORT_OVERSHOOT: 0,
  PORT_SHORE: 34,
  /** The mill's zone stops this far short of the road's near edge: its yard is a level pad cut into the flats that rise inland (the pad's level is the mean of the ground over it, up to 3.5 m under the road's side), and the bank of that cut (`PAD_BANK`, 6 m) and a metre or two of shoulder lie between the pad and the road, not under its roadway. */
  MILL_BACK: 8,
  /** Water 20 m off the berth must be at least this deep (read from the site's grid, which holds the valley's ground under the water). */
  BERTH_DEPTH: 4.5,
  /** The mill: the log pond's water must be at least this half width, the mill's length and the pond's shortest, the room off the terminal. */
  POND_HALF: 60,
  MILL_LENGTH: 300,
  POND_MIN: 120,
  MILL_GAP: 60,
  /** A closed mill's pilings field: its length, how far into the water it reaches, the half width of water it needs, and its distance from the downtown's upriver end. */
  PILINGS: 160,
  PILINGS_REACH: 30,
  PILINGS_HALF: 75,
  PILINGS_GAP: 60,
  /** The cove variant of the terminal: the yard's length along the shore; made ground may be laid seaward of the shore this far where the beach is no deeper than `COVE_BEACH`; clear of the rail's corridor by this much. */
  COVE_YARD_LENGTH: 250,
  COVE_FILL: 60,
  COVE_BEACH: 4,
  COVE_RAIL_GAP: 3,
  /** Where the road inland hugs the water in the funnel (0 to 30 m of land between them in the 41 estuaries) the working waterfront takes the land across it too: this much behind the road's corridor. */
  HARBOUR_BEHIND: 50,
  /** A band behind a bank is laid where the floor's foot stands at least this far beyond its near edge. */
  BEHIND_ROOM: 24,
  /** The stations are every this many metres (the record's own); zones are cut on them. */
  STEP: 16,
  /** The town bridge at the harbour's head: its station lies this far to this far seaward of the head of tide, its deck stands at this height, its landings are this far back of the waterline (and this far back of the bank's top), and the land behind a landing is read this deep and wide. */
  BRIDGE_FROM: 250,
  BRIDGE_TO: 150,
  /** ... and where the mill's pond fills that reach, up to this far from the head of tide. */
  BRIDGE_TO_LATE: 90,
  BRIDGE_DECK: 6,
  BRIDGE_LANDING: 8,
  BRIDGE_PAD: 14,
  BRIDGE_TOP: 4,
  BRIDGE_BACK: 40,
  /** ... and keeps this far from the mill's zone and the log pond. */
  BRIDGE_MILL_GAP: 40,
} as const;

export type ZoneUse =
  | "cove strip"
  | "harbour"
  | "basin"
  | "downtown"
  | "housing"
  | "mill pilings"
  | "hill"
  | "highway strip"
  | "coast guard"
  | "tank farm"
  | "marina shore"
  | "marina"
  | "terminal"
  | "industrial frontage"
  | "mill"
  | "log pond"
  | "upriver"
  | "industrial blocks"
  | "mill housing";

/** A zone: an interval of x on a bank and the band across it, from `near` (toward the water) to `far`. */
export type Zone = {
  readonly id: string;
  readonly bank: 1 | -1;
  readonly use: ZoneUse;
  /** What the plan puts in it. */
  readonly holds: readonly string[];
  /** "cove": seaward of the narrows, on the beach between the highway and the shore; "estuary": within the stations. */
  readonly reach: "cove" | "estuary";
  /** "land": no nearer the axis than the waterline; "quay": a quay wall's made ground, as near as `SETBACK` m seaward of the waterline; "water": a use of the water itself (a basin, a berth, a log pond, a pilings field). */
  readonly edge: "land" | "quay" | "water";
  readonly x0: number;
  readonly x1: number;
  readonly near: Edge;
  readonly far: Edge;
};

/** The band of a zone at x: its near and far distances from the axis. */
export function zoneBand(site: TownSite, zone: Zone, x: number): { readonly near: number; readonly far: number } {
  return { near: edgeD(site, zone.bank, zone.near, x), far: edgeD(site, zone.bank, zone.far, x) };
}

/** The cove strip of a bank: the beach between the highway and the shore, seaward of the narrows. */
export type CoveStrip = {
  readonly bank: 1 | -1;
  /** From the axis: the strip's near and far distances, and the box of x that holds it: from the shore's seaward-most point to the highway's bed edge at its most inland (the coast bends, so the box takes in some of the water and the highway's own strip at its corners). */
  readonly d0: number;
  readonly d1: number;
  readonly x0: number;
  readonly x1: number;
  /** The strip's least width between the shore and the highway's bed edge, its length, and the buildable land in it (8 m grid, hectares). */
  readonly width: number;
  readonly length: number;
  readonly hectares: number;
  /** The widest of the shore from the highway's bed edge and the narrowest along the strip: the beach is not a straight strip. */
  readonly widest: number;
};

export type TerminalOption = "estuary" | "cove";

/** The terminal, whichever way it is placed: a berth, a yard, a gate, a siding, what it handles. One record: the cove variant is a different value of it. */
export type Terminal = {
  readonly option: TerminalOption;
  readonly bank: 1 | -1;
  /** The zone it occupies (a zone of `zones`, by id), what it handles. */
  readonly zone: string;
  readonly cargo: History["port"]["handles"];
  /** The berth's quay line (the seaward end first) and the length of it, and the water's depth 20 m off the wall (the least over the berth, from the grid; undefined for a cove berth). */
  readonly berth: { readonly a: Vec; readonly b: Vec; readonly length: number };
  readonly waterDepth: number | undefined;
  /** The yard: a rectangle of the frame, its area, and how many of the grid's nodes in it are land the rule allows (on the cove: or fill the beach allows). */
  readonly yard: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly area: number; readonly nodes: number; readonly good: number };
  /** The gate, on the port road's side of the yard at its seaward end, and the siding along the transit sheds' landward side. */
  readonly gate: Vec;
  readonly siding: { readonly a: Vec; readonly b: Vec };
  /** The yard has 2.5 ha of land on the grid, the berth has 200 m of quay, and the water is deep enough off it. */
  readonly valid: boolean;
  readonly problems: readonly string[];
};

export type Mill = {
  readonly bank: 1 | -1;
  readonly zone: string;
  readonly pond: string;
  /** The log pond's x range and the least half width of the water over it. */
  readonly pondX0: number;
  readonly pondX1: number;
  readonly waterHalf: number;
  /** Whether the pond stands in the taper (inland of its start). */
  readonly inTaper: boolean;
  readonly state: "working" | "closed";
};

/** The port road's corridor from the terminal's gate to the coast highway, and on to the mill: an interval of x at a distance from the axis, or the road inland itself where the road's bank is the industrial one. */
export type PortRoad = {
  readonly bank: 1 | -1;
  /** The edge it follows (a distance from the axis, or the road inland's centre) and its width. */
  readonly line: Edge;
  readonly width: number;
  /** From the highway's edge to the mill's inland end (or the terminal's, with no mill). */
  readonly x0: number;
  readonly x1: number;
  /** Where it meets the highway, in the frame. */
  readonly junction: Vec;
  /**
   * The road as laid, as straight streets: where the coast's hills stand steeper than a road can climb along the straight port line (the valley's sides come down to the water near the mouth) it leaves the highway nearer the water,
   * on the gentle flats, along `dogleg.d` from the axis as far as `dogleg.x`, and a connecting street crosses to the line there; elsewhere it is the line itself, one street. Each segment's end stands against the middle of the next (a tee),
   * so that the streets meet as junctions. Empty where the road inland is the port road.
   */
  readonly segments: readonly { readonly a: Vec; readonly b: Vec }[];
  readonly dogleg: { readonly x: number; readonly d: number } | null;
};

/** The port road's distance from the axis at x (the line's own offset beyond the dogleg's crossing, or where it has none). */
export function portRoadD(site: TownSite, pr: PortRoad, x: number): number {
  if (pr.dogleg !== null && x < pr.dogleg.x) return pr.dogleg.d;
  return pr.line.line === "axis" ? pr.line.offset : edgeD(site, pr.bank, pr.line, x);
}

/**
 * The low town bridge at the head of the harbour (it carries the log trucks from the road inland to the mill and closes the town's street loop): its place only. `x` is the station, `a` the landing on the downtown's bank and
 * `b` the landing on the other bank (each on the bank's top, at least `BRIDGE_LANDING` m back of the waterline), `length` the span between them and `waterHalf` half the water's width under it. The span itself is not built.
 */
export type TownBridge = {
  readonly x: number;
  readonly a: Vec;
  readonly b: Vec;
  readonly length: number;
  readonly waterHalf: number;
  readonly deck: 6;
};

export type EstuaryZones = {
  readonly roadBank: 1 | -1;
  readonly downtownBank: 1 | -1;
  readonly industrialBank: 1 | -1;
  /** The downtown is on the bank away from the road, and the road's bank is the industrial one. */
  readonly mirrored: boolean;
  /** Which fallback fired, and why in a sentence. */
  readonly fallback: "none" | "bank" | "quay";
  readonly why: string;
  readonly quaySegments: 1 | 2;
  /** The road's straight run and the other's, their lengths, and the road's least distance behind the water's edge along the downtown. */
  readonly runs: { readonly road: number; readonly other: number };
  readonly roadOffset: number;
  readonly terminalOption: TerminalOption;
  readonly zones: readonly Zone[];
  readonly downtown: Waterfront;
  readonly terminal: Terminal;
  readonly mill: Mill | null;
  readonly portRoad: PortRoad;
  /** The town bridge's place, or null with `townBridgeWhy` saying why no station qualifies. */
  readonly townBridge: TownBridge | null;
  readonly townBridgeWhy: string;
  /** Both banks' cove strips, the north one first. */
  readonly coves: readonly CoveStrip[];
};

export type ZoneHistory = { readonly port: Pick<History["port"], "handles">; readonly mill: Pick<History["mill"], "fate">; readonly fire: History["fire"] };

export type ZoneOptions = { readonly terminal?: TerminalOption };

/**
 * The port road from the highway: the straight line at `offset` from the axis where the site's ground along it climbs no more than `PORT_GRADE` over 16 m (every grade the street rules allow); otherwise it leaves the highway on the
 * gentle flats nearer the water, as near the line as the ground allows (along `d`, up to the first x from which the line itself is gentle all the way on), and a street across, at that x, joins it to the line. The segments overshoot
 * their joints by `PORT_OVERSHOOT` so that each meets the middle of the next, a tee.
 */
function portPathOf(site: TownSite, bank: 1 | -1, offset: number, x0: number, x1: number): { segments: { a: Vec; b: Vec }[]; dogleg: { x: number; d: number } | null } {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const ground = site.ground;
  const line = (d: number, x: number): Vec => ({ x, z: zOf(site, bank, d) });
  const hw = (z: number): number => roadAt(site, z);
  const straight = { segments: [{ a: { x: hw(zOf(site, bank, offset)), z: zOf(site, bank, offset) }, b: line(offset, x1) }], dogleg: null };
  if (ground === undefined) return straight;
  const along = (d: number, xa: number, xb: number): number => {
    let worst = 0;
    for (let x = xa; x + 16 <= xb + 0.001; x += 2) worst = Math.max(worst, Math.abs(groundAt(ground, x + 16, zOf(site, bank, d)) - groundAt(ground, x, zOf(site, bank, d))) / 16);
    return worst;
  };
  const xe = Math.min(x1, x0 + 900);
  if (along(offset, x0, xe) <= ZONES.PORT_GRADE) return straight;
  // The first x from which the line is gentle all the way on.
  let xs = xe;
  for (let x = xe - 16; x >= x0; x -= 8) {
    if (along(offset, x, x + 16) > ZONES.PORT_GRADE) break;
    xs = x;
  }
  const xj = Math.max(x0 + 40, xs + ZONES.PORT_OVERSHOOT);
  const across = (d0: number, x: number): number => {
    let worst = 0;
    for (let d = d0; d + 8 <= offset + 0.001; d += 8) worst = Math.max(worst, Math.abs(groundAt(ground, x, zOf(site, bank, d + 8)) - groundAt(ground, x, zOf(site, bank, d))) / 8);
    return worst;
  };
  let pick: number | null = null;
  let bestGrade = Infinity;
  let bestD = offset - 24;
  const dMin = waterD(site, bank, Math.max(x0, est.x0)) + ZONES.PORT_SHORE;
  for (let d = offset - 24; d >= dMin; d -= 8) {
    const g = Math.max(along(d, x0 - 24, xj + 8), across(d, xj));
    if (g < bestGrade) {
      bestGrade = g;
      bestD = d;
    }
    if (g <= ZONES.PORT_GRADE) {
      pick = d;
      break;
    }
  }
  const d = pick ?? bestD;
  const zA = zOf(site, bank, d);
  return {
    segments: [
      { a: { x: hw(zA), z: zA }, b: line(d, xj + ZONES.PORT_OVERSHOOT) },
      { a: line(d, xj), b: line(offset, xj) },
      { a: line(offset, xj - ZONES.PORT_OVERSHOOT), b: line(offset, x1) },
    ],
    dogleg: { x: xj, d },
  };
}

/** The x of the highway's eastern bed edge on a bank near the funnel's start: the furthest inland of the highway's centre at a few distances from the axis there, plus the bed's half width. */
function highwayEast(site: TownSite, bank: 1 | -1): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  let x = est.x0;
  for (const d of [60, 120, 180, 240]) x = Math.max(x, roadAt(site, zOf(site, bank, d)));
  return x + ZONES.HIGHWAY_HALF;
}

/** A bank's cove strip: what lies between the shore and the highway, seaward of the narrows, from `COVE_FROM` to `COVE_LENGTH` further along the shore. */
export function coveStripOf(site: TownSite, bank: 1 | -1): CoveStrip {
  const land = landOf(site);
  const d0 = ZONES.COVE_FROM;
  const d1 = d0 + ZONES.COVE_LENGTH;
  let x0 = Infinity;
  let x1 = -Infinity;
  let narrow = Infinity;
  let wide = 0;
  for (let d = d0; d <= d1 + 0.001; d += 8) {
    const z = zOf(site, bank, d);
    const lo = shoreAt(site, z);
    const hi = roadAt(site, z) - ZONES.HIGHWAY_HALF;
    x0 = Math.min(x0, lo);
    x1 = Math.max(x1, hi);
    narrow = Math.min(narrow, hi - lo);
    wide = Math.max(wide, hi - lo);
  }
  // The box stops short of the zones that begin at the highway's inland edge, where the coast has bent the highway.
  x1 = Math.min(x1, highwayEast(site, bank) - 2 * ZONES.HIGHWAY_HALF);
  let n = 0;
  for (let d = d0; d <= d1 + 0.001; d += land.step) {
    const z = zOf(site, bank, d);
    const hi = roadAt(site, z) - ZONES.HIGHWAY_HALF;
    for (let x = shoreAt(site, z); x <= hi; x += land.step) if (buildableAt(land, x, z)) n++;
  }
  return { bank, d0, d1, x0, x1, width: narrow, length: ZONES.COVE_LENGTH, hectares: (n * land.step * land.step) / 10000, widest: wide };
}

/** The distance a bank's road inland stands behind the water's edge, the least along an x range. */
function roadOffsetOver(site: TownSite, bank: 1 | -1, x0: number, x1: number): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  let m = Infinity;
  for (let x = x0; x <= x1 + 0.001; x += est.step) m = Math.min(m, lineD(site, bank, "road", x) - waterD(site, bank, x));
  return m;
}

type Placed = { readonly terminal: Terminal; readonly yardFar: number };

/**
 * The terminal on the estuary: the berth on the bank's run from its seaward end (moved inland by stations until its yard stands on land the rule allows), `BERTH` m long or longer where the yard's depth is cut by the
 * road inland behind it, the yard `YARD_SETBACK` m behind the quay's line and deep enough for 2.5 ha.
 */
function placeEstuaryTerminal(site: TownSite, bank: 1 | -1, roadHere: boolean, cargo: Terminal["cargo"], zone: string): Placed {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const Z = ZONES;
  const run = runOf(site, bank);
  const runD = Math.abs(run.z - est.axisZ);
  const lineQ = runD - (WATERFRONT.SETBACK - QUAY_APRON);
  const land = landOf(site);
  const problems: string[] = [];
  const yard0 = lineQ + Z.YARD_SETBACK;
  // The room behind: the road inland's corridor and a gap, where the road is on this bank; else the yard's nominal depth.
  const roomAt = (x: number): number => (roadHere ? lineD(site, bank, "road", x) - ROAD_CLEAR - Z.PORT_GAP - yard0 : Z.YARD_DEPTH);
  let best: { x0: number; len: number; depth: number; good: number; nodes: number } | null = null;
  for (let xa = run.x0; xa + Z.BERTH_MIN <= run.x1 + 0.001; xa += est.step) {
    let room = Infinity;
    for (let x = xa; x <= Math.min(run.x1, xa + Z.BERTH + 200) + 0.001; x += est.step) room = Math.min(room, roomAt(x));
    const depth = Math.min(Z.YARD_DEPTH, Math.floor(room));
    if (depth < 30) continue;
    const len = Math.max(Z.BERTH, Math.floor((Z.YARD_AREA / depth + 7.999) / 8) * 8);
    if (xa + len > run.x1 + 0.001) continue;
    let ok = 0;
    let all = 0;
    for (let x = xa; x <= xa + len + 0.001; x += land.step) {
      for (let d = yard0; d <= yard0 + depth + 0.001; d += land.step) {
        all++;
        if (buildableAt(land, x, zOf(site, bank, d))) ok++;
      }
    }
    if (best === null || ok / all > best.good / best.nodes + 1e-9) best = { x0: xa, len, depth, good: ok, nodes: all };
    if (ok === all) break;
  }
  if (best === null) {
    best = { x0: run.x0, len: Math.min(Z.BERTH, run.x1 - run.x0), depth: Math.min(Z.YARD_DEPTH, Math.max(0, Math.floor(roomAt(run.x0)))), good: 0, nodes: 1 };
    problems.push("no stretch of the run holds a 2.5 ha yard");
  }
  const x0 = best.x0;
  const x1 = x0 + best.len;
  const zA = zOf(site, bank, yard0);
  const zB = zOf(site, bank, yard0 + best.depth);
  const area = best.len * best.depth;
  const wall = runD - WATERFRONT.SETBACK;
  let depthMin = Infinity;
  if (site.ground !== undefined) for (let x = x0; x <= x1 + 0.001; x += 16) depthMin = Math.min(depthMin, -groundAt(site.ground, x, zOf(site, bank, wall - 20)));
  if (best.good < best.nodes) problems.push(`${best.nodes - best.good} of ${best.nodes} yard nodes are not land the rule allows`);
  if (area < Z.YARD_AREA - 1) problems.push(`the yard is ${area} m2, under ${Z.YARD_AREA}`);
  if (best.len < Z.BERTH_MIN) problems.push(`the berth is ${best.len} m, under ${Z.BERTH_MIN}`);
  const yardFar = yard0 + best.depth;
  const terminal: Terminal = {
    option: "estuary",
    bank,
    zone,
    cargo,
    berth: { a: { x: x0, z: zOf(site, bank, lineQ) }, b: { x: x1, z: zOf(site, bank, lineQ) }, length: best.len },
    waterDepth: depthMin === Infinity ? undefined : depthMin,
    yard: { x0, x1, z0: Math.min(zA, zB), z1: Math.max(zA, zB), area, nodes: best.nodes, good: best.good },
    gate: { x: x0 + 20, z: zOf(site, bank, yardFar) },
    // (The siding runs along the transit sheds' landward side: past the row of sheds, which stand within 50 m of the berth's line.)
    siding: { a: { x: x0 - 40, z: zOf(site, bank, lineQ + Z.SIDING_AT) }, b: { x: x1, z: zOf(site, bank, lineQ + Z.SIDING_AT) } },
    valid: problems.length === 0,
    problems,
  };
  return { terminal, yardFar };
}

/**
 * The terminal on the cove strip of the industrial bank, seaward of the highway: the yard `COVE_YARD_LENGTH` m along the shore and as wide as 2.5 ha needs, clear of the rail's corridor, standing on land the
 * rule allows or on made ground over a beach no deeper than `COVE_BEACH` and no further than `COVE_FILL` seaward of the shore; the berth a quay line along the yard's seaward edge.
 */
function placeCoveTerminal(site: TownSite, bank: 1 | -1, cargo: Terminal["cargo"], zone: string): Terminal {
  const Z = ZONES;
  const land = landOf(site);
  const problems: string[] = [];
  const width = Math.floor((Z.YARD_AREA / Z.COVE_YARD_LENGTH + 7.999) / 8) * 8;
  let best: { d: number; good: number; nodes: number; xa: number; xb: number } | null = null;
  for (let d = Z.COVE_FROM + 8; d + Z.COVE_YARD_LENGTH <= Z.COVE_FROM + Z.COVE_YARD_LENGTH + 120; d += 8) {
    let xb = Infinity;
    for (let e = d; e <= d + Z.COVE_YARD_LENGTH + 0.001; e += 8) {
      const z = zOf(site, bank, e);
      xb = Math.min(xb, roadAt(site, z) - RAIL_OFFSET - RAIL_CORRIDOR_HALF - Z.COVE_RAIL_GAP);
    }
    const xa = xb - width;
    let good = 0;
    let nodes = 0;
    for (let e = d; e <= d + Z.COVE_YARD_LENGTH + 0.001; e += land.step) {
      const z = zOf(site, bank, e);
      const shore = shoreAt(site, z);
      for (let x = xa; x <= xb + 0.001; x += land.step) {
        nodes++;
        const h = heightAt(land, x, z);
        // Land the rule allows, or beach awash (under the rule's height) that the made ground can lift, no further seaward of the shore than `COVE_FILL` and no deeper than `COVE_BEACH`.
        if (buildableAt(land, x, z) || (h < LAND_MIN_HEIGHT && h >= -Z.COVE_BEACH && x >= shore - Z.COVE_FILL)) good++;
      }
    }
    if (best === null || good / nodes > best.good / best.nodes + 1e-9) best = { d, good, nodes, xa, xb };
    if (good === nodes) break;
  }
  const b = best as NonNullable<typeof best>;
  if (b.good < b.nodes) problems.push(`${b.nodes - b.good} of ${b.nodes} yard nodes are neither land the rule allows nor fillable beach`);
  const za = zOf(site, bank, b.d);
  const zb = zOf(site, bank, b.d + Z.COVE_YARD_LENGTH);
  const area = (b.xb - b.xa) * Z.COVE_YARD_LENGTH;
  return {
    option: "cove",
    bank,
    zone,
    cargo,
    berth: { a: { x: b.xa - QUAY_APRON, z: za }, b: { x: b.xa - QUAY_APRON, z: zb }, length: Z.COVE_YARD_LENGTH },
    waterDepth: undefined,
    yard: { x0: b.xa, x1: b.xb, z0: Math.min(za, zb), z1: Math.max(za, zb), area, nodes: b.nodes, good: b.good },
    gate: { x: b.xb, z: za },
    siding: { a: { x: b.xb - 6, z: za }, b: { x: b.xb - 6, z: zb } },
    valid: problems.length === 0 && area >= Z.YARD_AREA - 1,
    problems,
  };
}

/** The tallest stretch of stations of a bank's water at least `half` m from the axis: the last station of it before the head. */
function lastWideStation(site: TownSite, bank: 1 | -1, half: number): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  let last = est.x0;
  for (let x = est.x0; x <= est.headX + 0.001; x += est.step) if (waterD(site, bank, x) >= half) last = x;
  return last;
}

/** The first station of a bank from the narrows where the water is at least `half` m from the axis (from which it stays so to the run). */
function firstWideStation(site: TownSite, bank: 1 | -1, half: number, to: number): number {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  for (let x = est.x0; x <= to + 0.001; x += est.step) {
    let all = true;
    for (let y = x; y <= to + 0.001; y += est.step) if (waterD(site, bank, y) < half) all = false;
    if (all) return x;
  }
  return to;
}

/**
 * Where a band behind a bank (from `near` to the floor's foot) has room: the first station from `from` from which the foot stands at least `ROOM` m beyond `near` all the way to `to`. The valley's floor is narrow at the
 * mouth, where its sides rise at the highway, so the bands behind the road begin where it has widened.
 */
function behindStart(site: TownSite, bank: 1 | -1, near: Edge, from: number, to: number): number {
  const stations: number[] = [];
  for (let x = from; x <= to + 0.001; x += 8) stations.push(Math.min(x, to));
  let start = to;
  for (let i = stations.length - 1; i >= 0; i--) {
    const x = stations[i] as number;
    if (lineD(site, bank, "foot", x) - edgeD(site, bank, near, x) < ZONES.BEHIND_ROOM) break;
    start = x;
  }
  return Math.max(from, start);
}

/** The longest stretch of stations between `from` and `to` that has the room `behindStart` asks for (the lowest x of equals), or null where none has. */
function behindRun(site: TownSite, bank: 1 | -1, near: Edge, from: number, to: number): { readonly x0: number; readonly x1: number } | null {
  let best: { x0: number; x1: number } | null = null;
  let open: { x0: number; x1: number } | null = null;
  for (let x = from; x <= to + 0.001; x += 8) {
    const at = Math.min(x, to);
    if (lineD(site, bank, "foot", at) - edgeD(site, bank, near, at) >= ZONES.BEHIND_ROOM) {
      open = open === null ? { x0: at, x1: at } : { x0: open.x0, x1: at };
      if (best === null || open.x1 - open.x0 > best.x1 - best.x0) best = open;
    } else open = null;
  }
  return best;
}

/**
 * The town bridge's place: of the stations from `BRIDGE_FROM` to `BRIDGE_TO` m seaward of the head of tide, the one where the water is narrowest and both landings are on land (not the water, not steeper than the land's rule, the pad behind the
 * landing too) and clear of the mill's zone and the log pond; the lowest x of equals. Null, with the reason, where none qualifies.
 */
function townBridgeOf(site: TownSite, downtownBank: 1 | -1, industrialBank: 1 | -1, keep: readonly { readonly x0: number; readonly x1: number }[]): { readonly bridge: TownBridge | null; readonly why: string } {
  const first = townBridgeIn(site, downtownBank, industrialBank, keep, ZONES.BRIDGE_TO);
  if (first.bridge !== null) return first;
  const late = townBridgeIn(site, downtownBank, industrialBank, keep, ZONES.BRIDGE_TO_LATE);
  return late.bridge !== null ? { bridge: late.bridge, why: `${late.why} (the reach ${ZONES.BRIDGE_FROM} to ${ZONES.BRIDGE_TO} m from the head of tide is the mill's pond's or has no landing: ${first.why})` } : { bridge: null, why: late.why };
}

function townBridgeIn(site: TownSite, downtownBank: 1 | -1, industrialBank: 1 | -1, keep: readonly { readonly x0: number; readonly x1: number }[], to: number): { readonly bridge: TownBridge | null; readonly why: string } {
  const est = site.estuary as NonNullable<TownSite["estuary"]>;
  const land = landOf(site);
  const Z = ZONES;
  const x0 = est.headX - Z.BRIDGE_FROM;
  const x1 = est.headX - to;
  let best: TownBridge | null = null;
  const refused: string[] = [];
  for (let x = est.x0; x <= x1 + 0.001; x += est.step) {
    if (x < x0 - 0.001) continue;
    if (keep.some((k) => x >= k.x0 - Z.BRIDGE_MILL_GAP && x <= k.x1 + Z.BRIDGE_MILL_GAP)) {
      refused.push(`${x.toFixed(0)}: the mill or its pond`);
      continue;
    }
    // A landing stands on the first land the rule allows back of the bank's top (at least `BRIDGE_LANDING` m back of the waterline, and no further than `BRIDGE_BACK`), with a pad of `BRIDGE_PAD` m behind it.
    const landing = (bank: 1 | -1): Vec | null => {
      const from = Math.max(waterD(site, bank, x) + Z.BRIDGE_LANDING, lineD(site, bank, "top", x) + Z.BRIDGE_TOP);
      for (let d = from; d <= waterD(site, bank, x) + Z.BRIDGE_BACK; d += 2) {
        let ok = true;
        for (const dd of [0, Z.BRIDGE_PAD]) {
          for (const dx of [-Z.BRIDGE_PAD / 2, 0, Z.BRIDGE_PAD / 2]) {
            const q = { x: x + dx, z: zOf(site, bank, d + dd) };
            if (inEstuaryWater(site, q, 2) || !buildableAt(land, q.x, q.z)) ok = false;
          }
        }
        if (ok) return { x, z: zOf(site, bank, d) };
      }
      return null;
    };
    const a = landing(downtownBank);
    const b = landing(industrialBank);
    if (a === null || b === null) {
      refused.push(`${x.toFixed(0)}: a landing is not on land the rule allows`);
      continue;
    }
    const length = Math.abs(a.z - b.z);
    if (best === null || length < best.length - 0.001) best = { x, a, b, length, waterHalf: (waterD(site, downtownBank, x) + waterD(site, industrialBank, x)) / 2, deck: Z.BRIDGE_DECK };
  }
  if (best !== null) return { bridge: best, why: `the narrowest crossing between ${x0.toFixed(0)} and ${x1.toFixed(0)}: ${best.length.toFixed(0)} m at x ${best.x.toFixed(0)}` };
  return { bridge: null, why: refused.length === 0 ? "no station in the reach" : `no station qualifies (${refused.join("; ")})` };
}

/** The estuary's zones on both banks, the downtown's waterfront and the terminal, mill and port road, with the plan's fallbacks decided. */
export function estuaryZones(site: TownSite, history: ZoneHistory, options: ZoneOptions = {}): EstuaryZones {
  const est = site.estuary;
  if (est === undefined) throw new Error("estuaryZones: the site has no estuary");
  const Z = ZONES;
  const W = WATERFRONT;
  const roadBank = est.road.side;
  const otherBank: 1 | -1 = roadBank === 1 ? -1 : 1;
  const runRoad = runOf(site, roadBank);
  const runOther = runOf(site, otherBank);
  const lenRoad = runRoad.x1 - runRoad.x0;
  const lenOther = runOther.x1 - runOther.x0;
  const fire = history.fire !== null;
  // Zones end at the head of tide: beyond it the river is not the estuary's, and the floor narrows to its own.
  const xe = Math.min(estuaryEnd(est), est.headX);
  const asked: TerminalOption = options.terminal ?? "estuary";

  // The fallbacks.
  const wfRoad = lenRoad >= W.SHORT_RUN ? bankWaterfrontOf(site, roadBank, { segments: 1, back: "road", fire }) : null;
  const roadOffset = wfRoad === null ? Infinity : roadOffsetOver(site, roadBank, wfRoad.span.x0, wfRoad.span.x1);
  const roadShort = lenRoad < W.SHORT_RUN;
  const roadNear = roadOffset < W.ROAD_NEAR;
  let downtownBank = roadBank;
  let fallback: EstuaryZones["fallback"] = "none";
  let why = "the downtown is on the road inland's bank, on its straight run";
  let quaySegments: 1 | 2 = 1;
  if (roadShort || roadNear) {
    const what = roadShort ? `the road's straight run is ${lenRoad} m, under ${W.SHORT_RUN}` : `the road inland is ${roadOffset.toFixed(0)} m behind the water's edge along the downtown, under ${W.ROAD_NEAR}`;
    if (lenOther >= W.SHORT_RUN) {
      downtownBank = otherBank;
      fallback = "bank";
      why = `${what}: the downtown takes the other bank (run ${lenOther} m) and the zones mirror`;
    } else if (roadShort) {
      fallback = "quay";
      quaySegments = 2;
      why = `${what} and the other run is ${lenOther} m: the downtown's quay is two segments, a chord into the funnel and then the run`;
    } else why = `${what}, but the other run is ${lenOther} m: the downtown stays on the road's bank`;
  }
  const mirrored = downtownBank !== roadBank;
  const industrialBank: 1 | -1 = downtownBank === 1 ? -1 : 1;
  const dtRoadHere = downtownBank === roadBank;
  const inRoadHere = industrialBank === roadBank;
  const downtown = fallback === "none" && wfRoad !== null ? wfRoad : bankWaterfrontOf(site, downtownBank, { segments: quaySegments, back: dtRoadHere ? "road" : "street", fire });

  const zones: Zone[] = [];
  const add = (z: Omit<Zone, "reach"> & { readonly reach?: Zone["reach"] }): void => {
    zones.push({ ...z, reach: z.reach ?? "estuary" });
  };
  /** A band behind a bank, from where the valley's floor has room for it; none where it never has. */
  const addBehind = (z: Omit<Zone, "reach" | "edge" | "far">): void => {
    const x0 = behindStart(site, z.bank, z.near, z.x0, z.x1);
    if (z.x1 - x0 >= 32) {
      add({ ...z, x0, edge: "land", far: { line: "foot", offset: 0 } });
      return;
    }
    // The floor pinches before the band's far end (the valley's sides come down to the road): the band is the longest stretch of the floor that has room, not nothing.
    const run = behindRun(site, z.bank, z.near, z.x0, z.x1);
    if (run !== null && run.x1 - run.x0 >= 32) add({ ...z, x0: run.x0, x1: run.x1, edge: "land", far: { line: "foot", offset: 0 } });
  };
  const coves = [coveStripOf(site, 1), coveStripOf(site, -1)];
  const coveOf = (bank: 1 | -1): CoveStrip => coves[bank === 1 ? 0 : 1] as CoveStrip;
  const cove = (bank: 1 | -1, id: string, use: ZoneUse, holds: readonly string[], dA: number, dB: number): void => {
    const c = coveOf(bank);
    add({ id, bank, use, holds, reach: "cove", edge: "land", x0: c.x0, x1: c.x1, near: { line: "axis", offset: dA }, far: { line: "axis", offset: dB } });
  };

  // ---- The downtown's bank. ----
  const dt = downtown;
  const dtBack: Edge = dtRoadHere ? { line: "road", offset: -ROAD_CLEAR } : dt.backEdge;
  const dtBehind: Edge = dtRoadHere ? { line: "road", offset: ROAD_CLEAR } : { line: "axis", offset: dt.backEdge.offset + ROAD_CLEAR };
  const across = dt.segments.some((s) => s.columns.some((c) => c.across));
  // (The row across the road is laid a little clear of the road where it bends and slants, so its far edge is up to 4 m past the plain depth: the hill's band begins beyond that.)
  const dtFar: Edge = across ? { line: dtBehind.line, offset: dtBehind.offset + W.ACROSS + 4 } : dtBack;
  const dtHill: Edge = across ? dtFar : dtBehind;
  const dx0 = dt.span.x0;
  const dx1 = dt.span.x1;
  const dId = downtownBank === 1 ? "N" : "S";
  const dHwE = highwayEast(site, downtownBank);
  cove(downtownBank, `${dId}.cove`, "cove strip", ["passenger depot", "jetty root", "beach park"], Z.COVE_FROM, Z.COVE_FROM + Z.COVE_LENGTH);
  const basinX0 = Math.max(firstWideStation(site, downtownBank, Z.BASIN_MIN_HALF, dx0 - 16), dHwE);
  const dtFront: Edge = dtRoadHere ? { line: "road", offset: ROAD_CLEAR + Z.HARBOUR_BEHIND } : dtBack;
  add({ id: `${dId}.funnel`, bank: downtownBank, use: "harbour", holds: ["fish dock and plant", "ice house", "net sheds", "harbour master", "boatyard with travel-lift pier", ...(dtRoadHere ? ["the road inland crosses it"] : [])], edge: "land", x0: dHwE, x1: dx0, near: { line: "waterline", offset: 0 }, far: dtFront });
  add({ id: `${dId}.basin`, bank: downtownBank, use: "basin", holds: ["boat basin", "floats and gangways", "fuel float"], edge: "water", x0: basinX0, x1: dx0, near: { line: "axis", offset: Z.FLOAT_KEEP }, far: { line: "waterline", offset: 0 } });
  add({ id: `${dId}.downtown`, bank: downtownBank, use: "downtown", holds: ["quay", "front street", "row 0", "main street", "row 1", ...(across ? ["row 2 across the road"] : [])], edge: "quay", x0: dx0, x1: dx1, near: { line: "waterline", offset: -W.SETBACK }, far: dtFar });
  add({ id: `${dId}.upriver`, bank: downtownBank, use: "housing", holds: ["housing"], edge: "land", x0: dx1, x1: xe, near: { line: "waterline", offset: 0 }, far: dtBack });
  if (history.mill.fate === "closed") {
    const px0 = dx1 + Z.PILINGS_GAP;
    const px1 = Math.min(px0 + Z.PILINGS, xe);
    let wide = Infinity;
    for (let x = px0; x <= px1 + 0.001; x += est.step) wide = Math.min(wide, waterD(site, downtownBank, x));
    if (px1 - px0 >= 64 && wide >= Z.PILINGS_HALF) add({ id: `${dId}.pilings`, bank: downtownBank, use: "mill pilings", holds: ["a closed mill's pilings field"], edge: "water", x0: px0, x1: px1, near: { line: "waterline", offset: -Z.PILINGS_REACH }, far: { line: "waterline", offset: 0 } });
  }
  // Behind: the highway strip where this is the road's bank, then the hill.
  let behindX = dHwE;
  if (dtRoadHere) {
    addBehind({ id: `${dId}.strip`, bank: downtownBank, use: "highway strip", holds: ["gas station", "motel", "garage", "big-box"], x0: dHwE, x1: dHwE + (Z.STRIP_REACH - Z.HIGHWAY_HALF), near: dtFront });
    behindX = dHwE + (Z.STRIP_REACH - Z.HIGHWAY_HALF);
  }
  if (dx0 > behindX) addBehind({ id: `${dId}.hill.sea`, bank: downtownBank, use: "hill", holds: ["houses"], x0: behindX, x1: dx0, near: dtFront });
  addBehind({ id: `${dId}.hill.town`, bank: downtownBank, use: "hill", holds: ["houses", "school", "hospital", "churches"], x0: Math.max(dx0, behindX), x1: dx1, near: dtHill });
  addBehind({ id: `${dId}.hill.up`, bank: downtownBank, use: "hill", holds: ["houses", "churches"], x0: dx1, x1: xe, near: dtBehind });

  // ---- The industrial bank. ----
  const iId = industrialBank === 1 ? "N" : "S";
  const iRun = runOf(site, industrialBank);
  const iHwE = highwayEast(site, industrialBank);
  const zoneId = `${iId}.terminal`;
  let terminal: Terminal;
  let yardFar = 0;
  let terminalOption: TerminalOption = asked;
  if (asked === "estuary") {
    const placed = placeEstuaryTerminal(site, industrialBank, inRoadHere, history.port.handles, zoneId);
    terminal = placed.terminal;
    yardFar = placed.yardFar;
    if (!terminal.valid && inRoadHere) {
      // The road inland stands too near the water on this bank for a yard: the terminal goes seaward onto the cove where the strip can hold it.
      const cv = placeCoveTerminal(site, industrialBank, history.port.handles, `${iId}.cove.terminal`);
      if (cv.valid) {
        terminal = cv;
        terminalOption = "cove";
        why += "; the road inland leaves no room for the terminal's yard on that bank, so the terminal is on the cove";
      }
    }
  } else terminal = placeCoveTerminal(site, industrialBank, history.port.handles, `${iId}.cove.terminal`);
  if (terminalOption === "cove") {
    // With no terminal on the run the port line is where the yard would have put it, for the mill and the frontage behind.
    yardFar = Math.abs(iRun.z - est.axisZ) - (W.SETBACK - QUAY_APRON) + Z.YARD_SETBACK + Z.YARD_DEPTH;
  }
  const portD = yardFar + Z.PORT_GAP + Z.PORT_ROAD / 2;
  const iBack: Edge = inRoadHere ? { line: "road", offset: -ROAD_CLEAR } : { line: "axis", offset: portD - Z.PORT_ROAD / 2 };
  // The port road's segments (the straight line where the coast's ground allows it, else a start on the flats and a crossing to the line).
  const roadStartX0 = iHwE;
  const pathOf = (x1: number): { segments: { a: Vec; b: Vec }[]; dogleg: { x: number; d: number } | null } => (inRoadHere ? { segments: [], dogleg: null } : portPathOf(site, industrialBank, portD, roadStartX0 - ZONES.HIGHWAY_HALF, x1));
  const pathProbe = pathOf(roadStartX0 + 900);
  const pathD = (x: number): number => (pathProbe.dogleg !== null && x < pathProbe.dogleg.x ? pathProbe.dogleg.d : portD);
  /** The zones between the water and the port road, where the road runs nearer the water than the port line: their far edge is the road's near edge at the zone's nearest end to the highway where it is short (the tank farm's) or at its landward end where the water's edge runs away from the road (the marina's shore: its far edge is a constant, and the road rises across it). */
  const iBackAt = (x: number): Edge => (inRoadHere ? iBack : { line: "axis", offset: Math.min(portD, pathD(x)) - Z.PORT_ROAD / 2 - 12 });
  const iBehind: Edge = inRoadHere ? { line: "road", offset: ROAD_CLEAR } : { line: "axis", offset: portD + Z.PORT_ROAD / 2 };
  const tx0 = terminalOption === "estuary" ? terminal.yard.x0 : iRun.x0;
  const tx1 = terminalOption === "estuary" ? terminal.yard.x1 : iRun.x0;
  // The mill upriver, its pond in the water where the half width is at least 60 m.
  const lastWide = lastWideStation(site, industrialBank, Z.POND_HALF);
  const pondX1 = lastWide;
  const pondX0 = Math.max(tx1 + Z.MILL_GAP, pondX1 - (Z.MILL_LENGTH - 40));
  let mill: Mill | null = null;
  let millX0 = xe;
  let millX1 = xe;
  if (pondX1 - pondX0 >= Z.POND_MIN) {
    millX0 = pondX0 - 20;
    millX1 = Math.min(pondX1 + 20, xe);
    let half = Infinity;
    for (let x = pondX0; x <= pondX1 + 0.001; x += est.step) half = Math.min(half, waterD(site, industrialBank, x));
    mill = { bank: industrialBank, zone: `${iId}.mill`, pond: `${iId}.pond`, pondX0, pondX1, waterHalf: half, inTaper: pondX1 > est.taperX, state: history.mill.fate };
  }
  cove(industrialBank, `${iId}.cove`, terminalOption === "cove" ? "terminal" : "coast guard", terminalOption === "cove" ? ["the terminal's yard and pier on the cove", "siding off the main line"] : ["Coast Guard station", "jetty root"], Z.COVE_FROM, Z.COVE_FROM + Z.COVE_LENGTH);
  if (terminalOption === "cove") {
    // The yard's window along the shore takes the strip's zone; the Coast Guard station keeps what is left beyond it.
    const lastIdx = zones.length - 1;
    const c = zones[lastIdx] as Zone;
    const da = Math.abs(terminal.yard.z0 - est.axisZ);
    const db = Math.abs(terminal.yard.z1 - est.axisZ);
    zones[lastIdx] = { ...c, id: `${iId}.cove.terminal`, edge: "quay", x0: terminal.yard.x0 - QUAY_APRON, x1: terminal.yard.x1, near: { line: "axis", offset: Math.min(da, db) }, far: { line: "axis", offset: Math.max(da, db) } };
  }
  const tankEnd = Math.min(iHwE + Z.TANK_FARM, iRun.x0);
  add({ id: `${iId}.tanks`, bank: industrialBank, use: "tank farm", holds: ["tank farm or fuel distributor"], edge: "land", x0: iHwE, x1: tankEnd, near: { line: "waterline", offset: 0 }, far: iBackAt(iHwE) });
  const marinaStart = Math.max(firstWideStation(site, industrialBank, Z.BASIN_MIN_HALF, tx0 - 16), tankEnd);
  if (tx0 > tankEnd) add({ id: `${iId}.marina.shore`, bank: industrialBank, use: "marina shore", holds: ["marina services", "boat storage"], edge: "land", x0: tankEnd, x1: tx0, near: { line: "waterline", offset: 0 }, far: iBackAt(tx0) });
  add({ id: `${iId}.marina`, bank: industrialBank, use: "marina", holds: ["marina for pleasure boats", "floats"], edge: "water", x0: marinaStart, x1: Math.max(marinaStart, tx0 - 16), near: { line: "axis", offset: Z.FLOAT_KEEP }, far: { line: "waterline", offset: 0 } });
  if (terminalOption === "estuary") {
    add({ id: zoneId, bank: industrialBank, use: "terminal", holds: ["berth", "transit shed", "yard of at least 2.5 ha", "siding", "gate", "port office"], edge: "quay", x0: tx0, x1: tx1, near: { line: "waterline", offset: -W.SETBACK }, far: { line: "axis", offset: yardFar + Z.PORT_GAP } });
  }
  const afterTerminal = terminalOption === "estuary" ? tx1 : iRun.x0;
  const frontEnd = mill === null ? xe : millX0;
  if (frontEnd > afterTerminal) add({ id: `${iId}.frontage`, bank: industrialBank, use: "industrial frontage", holds: ["warehouses", "freight depot"], edge: "land", x0: afterTerminal, x1: frontEnd, near: { line: "waterline", offset: 0 }, far: iBack });
  if (mill !== null) {
    add({ id: mill.zone, bank: industrialBank, use: "mill", holds: ["mill", "works yard", "junkyard"], edge: "land", x0: millX0, x1: millX1, near: { line: "waterline", offset: 0 }, far: inRoadHere ? { line: "road", offset: -ROAD_CLEAR - Z.MILL_BACK } : { line: "axis", offset: portD - Z.PORT_ROAD / 2 - Z.MILL_BACK } });
    add({ id: mill.pond, bank: industrialBank, use: "log pond", holds: ["log pond"], edge: "water", x0: mill.pondX0, x1: mill.pondX1, near: { line: "axis", offset: Z.FLOAT_KEEP }, far: { line: "waterline", offset: 0 } });
    if (millX1 < xe) add({ id: `${iId}.upriver`, bank: industrialBank, use: "upriver", holds: ["woods", "river bank"], edge: "land", x0: millX1, x1: xe, near: { line: "waterline", offset: 0 }, far: iBack });
  }
  // Behind the industrial bank: the highway strip where it is the road's bank, then the industrial blocks along the port road, the mill's housing beyond.
  let ibX = iHwE;
  if (inRoadHere) {
    addBehind({ id: `${iId}.strip`, bank: industrialBank, use: "highway strip", holds: ["gas station", "motel", "garage", "big-box"], x0: iHwE, x1: iHwE + (Z.STRIP_REACH - Z.HIGHWAY_HALF), near: iBehind });
    ibX = iHwE + (Z.STRIP_REACH - Z.HIGHWAY_HALF);
  }
  const blocksEnd = mill === null ? xe : millX0;
  if (blocksEnd > ibX) addBehind({ id: `${iId}.blocks`, bank: industrialBank, use: "industrial blocks", holds: ["warehouses", "freight depot", "machine shop", "marine supply", "substation"], x0: ibX, x1: blocksEnd, near: iBehind });
  if (mill !== null && xe > millX0) addBehind({ id: `${iId}.millhousing`, bank: industrialBank, use: "mill housing", holds: ["mill housing on the lower side"], x0: millX0, x1: xe, near: iBehind });

  // The port road: along the port line (or the road inland itself) from the highway to the mill's inland end.
  const roadEnd = mill !== null ? millX1 : afterTerminal;
  const portLine: Edge = inRoadHere ? { line: "road", offset: 0 } : { line: "axis", offset: portD };
  const roadStartX = iHwE;
  let portRoad: PortRoad = {
    bank: industrialBank,
    line: portLine,
    width: inRoadHere ? 2 * ROAD_CLEAR : Z.PORT_ROAD,
    x0: roadStartX,
    x1: Math.max(roadStartX, roadEnd),
    junction: { x: roadStartX - ZONES.HIGHWAY_HALF, z: zOf(site, industrialBank, edgeD(site, industrialBank, portLine, roadStartX)) },
    segments: [],
    dogleg: null,
  };
  portRoad = { ...portRoad, ...pathOf(portRoad.x1) };

  // The town bridge's place (clear of the mill's zone and the log pond); the port road reaches its landing where the industrial bank has one.
  const keep = mill === null ? [] : [{ x0: millX0, x1: millX1 }, { x0: mill.pondX0, x1: mill.pondX1 }];
  const tb = townBridgeOf(site, downtownBank, industrialBank, keep);
  if (tb.bridge !== null && !inRoadHere) portRoad = { ...portRoad, x1: Math.max(portRoad.x1, tb.bridge.x), ...pathOf(Math.max(portRoad.x1, tb.bridge.x)) };

  const order = (z: Zone): number => z.bank * -1e6 + z.x0;
  const sorted = [...zones].sort((p, q) => order(p) - order(q) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  return {
    roadBank,
    downtownBank,
    industrialBank,
    mirrored,
    fallback,
    why,
    quaySegments,
    runs: { road: lenRoad, other: lenOther },
    roadOffset,
    terminalOption,
    zones: sorted,
    downtown,
    terminal,
    mill,
    portRoad,
    townBridge: tb.bridge,
    townBridgeWhy: tb.why,
    coves,
  };
}
