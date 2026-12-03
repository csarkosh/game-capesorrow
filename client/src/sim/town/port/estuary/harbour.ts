/**
 * The working harbour of a town on a river's estuary, as plan data in the town's frame, decided by the history and drawn from the harbour's own stream. What `port/harbour.ts` made for the open cove, rewritten for the
 * estuary's two banks and read from its records:
 *
 * - **Depth is the record's** (`waterDepthAt`: the site's grid of the valley's own ground under the water), never a distance from a shore line; no deck, float, pile field or moored boat stands within 40 m of the axis.
 * - **The boat basin** lies in the mouth funnel on the downtown's bank, where the docks left bank (`working.reaches`): an apron along the bank on piles, a gangway to a main float parallel to it, finger floats and slips,
 *   the boats in them (a fishing town's basin is full of working boats, a mill's or a railhead's less so and of pleasure boats), a few at anchor, a tug; the harbour master's FUEL FLOAT off its pier; the BOATYARD's travel
 *   lift at the head of its pier; a small MARINA on the other bank by the highway junction. The docks (the harbour master's, the fish dock, the net dock, the boatyard's) are the buildings stage's piers with their sheds.
 * - **The terminal** on the other bank's straight run: its quay is a record of the zones with an apron along the berth, its yard of at least 2.5 ha holds what the port handles (an elevator with a spout at the berth for
 *   grain; decks of logs and lumber; containers; cars), flood masts look into it; where the port is alive a SHIP lies at the berth (a hull drawn simply, by what is handled, clear of the channel) with a barge and a tug at
 *   the other end; an idle terminal has an empty yard and no ship. The yard's pad (the level ground it stands on) is recorded for the made ground to read, as the tank farm's and the mill's.
 * - **The mill** upriver of it: the LOG POND in the taper (a boom of piles and sticks along three sides, logs floating in it where the mill works, a jack ladder up to a jack house), a closed mill's empty boom, its burner,
 *   and its old wharf's pilings (in the zone of the downtown's bank, or beside the pond); a TANK FARM by the highway junction.
 * - **Lights**: a harbour light and a day beacon on the ends of the two jetties of the cove strips, a light at the end of the longest pier, then the lamps of every pier, the quays, the floats, the terminal's floods and the mill's yard lights.
 *
 * Nothing is drawn but from the harbour's stream. Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { lineDist, lineShapeDist, PROP_OFFSET } from "../../railKeepOut.js";
import { bearingU, bearingV } from "../../bearings.js";
import { centroid, contains, dist, orient, orientedRect, segDist, separation, type Poly, type Vec } from "../../geom.js";
import { DECK_TOP, FLOAT_TOP, QUAY_APRON, QUAY_HEIGHT } from "../../levels.js";
import { chance, int, next, pick, range, weighted, type Rng } from "../../rng.js";
import { shoreAt } from "../../shore.js";
import { groundAt } from "../../site.js";
import type {
  Barge, Boat, BoatKind, BoatState, Burner, CargoKind, Deck, FloatingLog, Harbour, HistoryEvent, Jetty, Light, LogPond, Pad, Piling, PilingField, Ship, SiteMark, Slip, Terminal, TravelLift, YardItem,
} from "../../types.js";
import { FINGER_WIDTH, FLOAT_DEPTH, FLOAT_OFFSET, FLOAT_WIDTH, GANGWAY_WIDTH, KEEL_CLEARANCE, SLIP_CLASSES, harbourBoats, type HarbourInput, type HarbourOut, type SlipClass } from "../harbour.js";
import { waterD, zOf } from "./bank.js";
import { waterDepthAt, type Dock, type FloatReach } from "./docks.js";
import { jettyBox, planJetties } from "./jetties.js";
import { ZONES, portRoadD, zoneBand } from "./zones.js";

/** A pose in the water. */
type Pose = { x: number; z: number; heading: Vec };

/** Every authored number of the estuary's harbour, metres. */
export const ESTUARY_HARBOUR = {
  /** A float's, a pile field's or a boat's nearest approach to the axis. */
  AXIS_KEEP: ZONES.FLOAT_KEEP + 0.6,
  /** A basin's chunk of bank (one apron, one main float): the longest, the shortest. */
  CHUNK_MAX: 96,
  CHUNK_MIN: 20,
  CHUNK_DEV: 3,
  /** The ground's height at which the apron's landward edge stands (a deck's), and how far from it the ground along the edge may be at worst. */
  CONTOUR: 2.6,
  EDGE_ERR: 0.66,
  /** The main float's offsets from the apron's landward edge, nearest the shore last: a gangway is no steeper than one in five. */
  FLOAT_BACK: [0, 2, 4] as readonly number[],
  /** The fuel float: its length along the pier, its width, the gangway's length to it, and how far from the pier's head it lies. */
  FUEL_LENGTH: 12,
  FUEL_WIDTH: 3,
  FUEL_GANGWAY: 11.6,
  /** The ship: its beam's room off the berth's face (it lies 1.5 m off the wall), and the room between a ship, a barge and a tug. */
  SHIP_OFF: 1.5,
  SHIP_GAP: 8,
  /** The log pond: the water it stands in is at least this wide from the axis' keep to the waterline, and the longest it runs along the bank. */
  POND_ALONG: 140,
  POND_LEAST_ACROSS: 14,
  POND_BACK: 3,
  /** The jetties: the root's distance from the axis on the cove strip, the longest and the shortest, and the depth the tip must stand in. */
  JETTY_AT: 118,
  JETTY_MAX: 140,
  JETTY_MIN: 60,
  JETTY_DEPTH: 2,
  /** A yard item keeps this far from the berth's apron strip, and from the siding's line. */
  BERTH_STRIP: 14,
  /** The terminal yard's pad begins this far landward of the berth's line, so that its bank (the ground's `PAD_BANK`, the fill's own 6 m) ends at the berth and never lies on the water: the berth's own fill holds the level (the quay's) from the line to this far. */
  PAD_KEEP: 6,
  /** The mill's yard pad ends this far short of the road its zone stands against: the pad is cut into the flats that rise inland (its level is the mean of the ground over it, up to 3.5 m under the road's side), and the bank of that cut (the ground's `PAD_BANK`, 6 m) and a shoulder lie between the pad and the road, not under its roadway. */
  PAD_ROAD: 8,
  SIDING_KEEP: 6,
} as const;

const TUG_LENGTH = 14;

/** The unit vector from a to b. */
function unit(a: Vec, b: Vec): Vec {
  const d = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
  return d > 1e-9 ? { x: (b.x - a.x) / d, z: (b.z - a.z) / d } : { x: 1, z: 0 };
}

export function planEstuaryHarbour(input: HarbourInput, rng: Rng): HarbourOut {
  const { site, layout, history, buildings } = input;
  const zones = layout.zones;
  const working = layout.working;
  const est = site.estuary;
  if (zones === null || working === null || est === undefined) throw new Error("planEstuaryHarbour: the layout is not an estuary's");
  const E = ESTUARY_HARBOUR;
  const D = zones.downtownBank;
  const I = zones.industrialBank;
  const axisZ = est.axisZ;
  const fishing = history.founding.purpose === "cannery" || history.port.handles === "seafood";
  const vacant = history.present.vacantShare;
  const millClosed = history.mill.fate === "closed";
  const handles: CargoKind = history.port.handles;

  // ---- Depth and what may be where.
  const depthAt = (p: Vec): number => waterDepthAt(site, p.x, p.z);
  const rectOf = (c: Vec, ax: Vec, hA: number, hB: number): Poly => orient(orientedRect(c, hA, hB, ax, { x: ax.z, z: -ax.x }));
  const mids = (poly: Poly): Vec[] => poly.flatMap((a, i) => [a, { x: (a.x + poly[(i + 1) % poly.length]!.x) / 2, z: (a.z + poly[(i + 1) % poly.length]!.z) / 2 }]);
  const wet = (poly: Poly, need: number): boolean => mids(poly).every((p) => depthAt(p) >= need) && depthAt(centroid(poly)) >= need;
  const offAxis = (poly: Poly): boolean => poly.every((p) => Math.abs(p.z - axisZ) >= E.AXIS_KEEP);
  // The jetties (`jetties.ts`: made from the site alone): their mounds' footprints are kept clear of every float, pile, deck and boat.
  const jetPlan = planJetties(site);
  const taken: Poly[] = input.decks.map((d) => rectOf(d.centre, d.axis, d.halfAlong, d.halfAcross));
  for (const j of jetPlan.jetties) {
    const bx = jettyBox(j);
    taken.push(orient([{ x: bx.x0, z: bx.z0 }, { x: bx.x1, z: bx.z0 }, { x: bx.x1, z: bx.z1 }, { x: bx.x0, z: bx.z1 }]));
  }
  const clear = (poly: Poly, gap: number): boolean => taken.every((q) => separation(poly, q) >= gap);
  const waterOk = (poly: Poly, need: number, gap: number): boolean => offAxis(poly) && wet(poly, need) && clear(poly, gap);
  const boatPoly = (c: Vec, h: Vec, length: number, beam: number): Poly => rectOf(c, h, length / 2, beam / 2);
  const solidRects: Poly[] = buildings.filter((b) => (b.lot !== -1 ? true : b.kind !== "pier")).map((b) => orient(orientedRect(b.centre, b.halfAlong, b.halfAcross, bearingU(b.bearing), bearingV(b.bearing))));
  const streetOk = (poly: Poly, gap: number): boolean =>
    input.streets.every((st) => {
      if (st.kind === "highway") return true;
      return poly.every((p) => segDist(p, st.a, st.b) > st.width / 2 + gap) && poly.every((_, i) => segDist({ x: (poly[i]!.x + poly[(i + 1) % poly.length]!.x) / 2, z: (poly[i]!.z + poly[(i + 1) % poly.length]!.z) / 2 }, st.a, st.b) > st.width / 2 + gap);
    });
  const sd = (a: Vec, b: Vec): number => dist(a, b);

  const decks: Deck[] = [];
  let nextId = input.decks.length;
  const addDeck = (kind: Deck["kind"], centre: Vec, axis: Vec, hA: number, hB: number, top: number, topEnd: number): number => {
    const id = nextId++;
    decks.push({ id, kind, centre, axis, halfAlong: hA, halfAcross: hB, top, topEnd, building: null });
    return id;
  };

  // ---- The piers: the docks' piers (boats lie along their bare stretch), the downtown's wharf street's public pier.
  type PierInfo = { dock: Dock | null; deck: Deck; dir: Vec; start: Vec; bare: number; halfWide: number; use: Dock["use"] | "wharf" };
  const piers: PierInfo[] = [];
  for (const dk of working.docks) {
    const inLine = dk.sheds.filter((sh) => sh.side === 0);
    const bare = inLine.length > 0 ? Math.min(...inLine.map((sh) => sh.s0)) : dk.length;
    // The pier's deck: the first deck of the plan whose building is a pier standing at this landing.
    const deck = input.decks.find((q) => q.kind === "pier" && Math.abs((q.centre.x - dk.landing.x) * (dk.dir.x === 0 ? 0 : 1)) + Math.abs((q.centre.z - dk.landing.z) * (dk.dir.z === 0 ? 0 : 1)) <= dk.length / 2 + 0.5 && Math.abs((q.centre.x - dk.landing.x) * Math.abs(dk.dir.z)) + Math.abs((q.centre.z - dk.landing.z) * Math.abs(dk.dir.x)) < 0.5);
    if (deck === undefined) continue;
    piers.push({ dock: dk, deck, dir: dk.dir, start: dk.landing, bare, halfWide: dk.width / 2, use: dk.use });
  }
  for (const d of input.decks) {
    if (d.kind !== "wharf") continue;
    const alongLong = d.halfAlong >= d.halfAcross;
    const long = alongLong ? d.axis : { x: d.axis.z, z: -d.axis.x };
    // The public pier's head is its end nearer the axis.
    const dir = (axisZ - d.centre.z) * long.z >= 0 ? long : { x: -long.x, z: -long.z };
    piers.push({ dock: null, deck: d, dir, start: { x: d.centre.x - dir.x * d.halfAlong, z: d.centre.z - dir.z * d.halfAlong }, bare: d.halfAlong * 2, halfWide: d.halfAcross, use: "wharf" });
  }

  // ---- The boat basin and the marina: for each reach of bank, in chunks, an apron on piles, the main float, its gangway, finger floats and slips.
  const floats: number[] = [];
  const gangways: number[] = [];
  const slips: Slip[] = [];
  const slipSlots: { slip: number; cls: SlipClass; pose: Pose; marina: boolean }[] = [];
  const floatRuns: { at: (s: number, off: number) => Vec; sg: number; s0: number; s1: number }[] = [];
  const reachChunks: { reach: FloatReach; xa: number; xb: number }[] = [];
  // A reach is cut into chunks, each a straight line along the bank: no longer than `CHUNK_MAX`, and cut again where the waterline strays more than `CHUNK_DEV` from the chord (the funnel's mouth turns a corner).
  const strayOf = (bank: 1 | -1, xa: number, xb: number): number => {
    const za = zOf(site, bank, waterD(site, bank, xa));
    const zb = zOf(site, bank, waterD(site, bank, xb));
    const L = Math.sqrt((xb - xa) * (xb - xa) + (zb - za) * (zb - za));
    let worst = 0;
    for (let q = 1; q < 8; q++) {
      const x = xa + ((xb - xa) * q) / 8;
      const z = zOf(site, bank, waterD(site, bank, x));
      worst = Math.max(worst, Math.abs(((x - xa) * (zb - za) - (z - za) * (xb - xa)) / L));
    }
    return worst;
  };
  // The line of a chunk: the chord of the waterline between its ends, moved seaward or landward until its landward edge stands where the bank's ground is a deck's height (the contour at `CONTOUR`, on average), so that the edge
  // joins the ground (an edge is railed where the ground there is more than 0.6 m off the deck), and the apron's seaward edge 5 m on stands over water and ground well below the deck, where the gangway starts. `err` is how far
  // the ground at the line's samples is from the deck's height at worst.
  const lineOf = (bank: 1 | -1, xa: number, xb: number): { A: Vec; B: Vec; T: Vec; S: Vec; origin: Vec; len: number; err: number } => {
    const wl = (x: number): Vec => ({ x, z: zOf(site, bank, waterD(site, bank, x)) });
    const A = wl(xa);
    const B = wl(xb);
    const T = unit(A, B);
    const toAxis = { x: 0, z: -bank };
    const n0 = { x: -T.z, z: T.x };
    const S = n0.x * toAxis.x + n0.z * toAxis.z >= 0 ? n0 : { x: -n0.x, z: -n0.z };
    const samples = 8;
    let sum = 0;
    for (let q = 0; q <= samples; q++) {
      const P = { x: A.x + ((B.x - A.x) * q) / samples, z: A.z + ((B.z - A.z) * q) / samples };
      let o = -12;
      if (site.ground !== undefined) while (o < 12 && groundAt(site.ground, P.x + S.x * o, P.z + S.z * o) > E.CONTOUR) o += 0.25;
      else o = -3;
      sum += o;
    }
    // The shift that leaves the ground along the line nearest a deck's height at worst, near the mean contour.
    const mean = sum / (samples + 1);
    let shift = mean;
    let err = Infinity;
    for (let t = -3; t <= 3.001; t += 0.25) {
      const sh = mean + t;
      let worst = 0;
      if (site.ground !== undefined) {
        for (let q = 0; q <= samples; q++) {
          // (An edge is open where the ground half a metre outside it, landward, is within 0.6 m of the deck's top.)
          const g = groundAt(site.ground, A.x + S.x * (sh - 0.5) + ((B.x - A.x) * q) / samples, A.z + S.z * (sh - 0.5) + ((B.z - A.z) * q) / samples);
          worst = Math.max(worst, Math.abs(g - DECK_TOP));
        }
      }
      if (worst < err - 1e-9) {
        err = worst;
        shift = sh;
      }
    }
    const origin = { x: A.x + S.x * shift, z: A.z + S.z * shift };
    return { A, B, T, S, origin, len: sd(A, B), err };
  };
  const cut = (reach: FloatReach, xa: number, xb: number): void => {
    const mid = (xa + xb) / 2;
    if (xb - xa > E.CHUNK_MAX || ((strayOf(reach.bank, xa, xb) > E.CHUNK_DEV || lineOf(reach.bank, xa + 2, xb - 2).err > E.EDGE_ERR) && xb - xa >= 2 * (E.CHUNK_MIN + 4))) {
      cut(reach, xa, mid);
      cut(reach, mid, xb);
    } else reachChunks.push({ reach, xa, xb });
  };
  // The marina by the highway junction has floats in six towns of ten (a town of fewer boats has none: its office stands over empty water).
  const marinaOpen = chance(rng, fishing ? 0.5 : 0.62);
  for (const reach of working.reaches) if (reach.use !== "marina" || marinaOpen) cut(reach, reach.x0, reach.x1);
  const maxLen = Math.floor(range(rng, 40, 120));
  for (const { reach, xa: xa0, xb: xb0 } of reachChunks) {
    // (A chunk keeps 2 m off each end: the apron's corners lean with the chord.)
    const xa = xa0 + 2;
    const xb = xb0 - 2;
    if (xb - xa < E.CHUNK_MIN) continue;
    const bank = reach.bank;
    const marina = reach.use === "marina";
    const { T, S, origin, len, err } = lineOf(bank, xa, xb);
    if (err > E.EDGE_ERR) continue;
    const at = (s: number, off: number): Vec => ({ x: origin.x + T.x * s + S.x * off, z: origin.z + T.z * s + S.z * off });
    // The apron: a boardwalk on piles along the bank, the landing of the gangway.
    const apronPoly = rectOf(at(len / 2, QUAY_APRON / 2), T, len / 2, QUAY_APRON / 2);
    if (!clear(apronPoly, 0.3) || !offAxis(apronPoly)) continue;
    // The main float: as long as the draw allows and the water and the other decks leave room for (a shorter one is tried where the first does not fit), as near the shore as a gangway's slope allows.
    let lf = 0;
    let s0 = 0;
    let sc = 0;
    let offset = -1;
    let mainPoly: Poly = [];
    let centre: Vec = { x: 0, z: 0 };
    const draw = next(rng);
    for (const share of [1, 0.75, 0.55]) {
      const lTry = Math.min(maxLen, len - 10) * share;
      if (lTry < 10) break;
      const s0Try = 5 + (len - 10 - lTry) * draw;
      for (const back of E.FLOAT_BACK) {
        const o = FLOAT_OFFSET - back;
        const c = at(s0Try + lTry / 2, o);
        const poly = rectOf(c, T, lTry / 2, FLOAT_WIDTH / 2);
        if (waterOk(poly, FLOAT_DEPTH, 0.5)) {
          offset = o;
          mainPoly = poly;
          centre = c;
          lf = lTry;
          s0 = s0Try;
          sc = s0Try + lTry / 2;
          break;
        }
      }
      if (offset >= 0) break;
    }
    if (offset < 0) continue;
    const fingers: { s: number; cls: SlipClass; ok: boolean; poly: Poly }[] = [];
    const weights: [SlipClass, number][] = marina ? [["small", 5], ["medium", 4], ["large", 1]] : fishing ? [["small", 2], ["medium", 5], ["large", 3]] : [["small", 4], ["medium", 4], ["large", 2]];
    let s = s0 + 1.4;
    let cls = weighted(rng, weights);
    const edge = offset + FLOAT_WIDTH / 2;
    // A finger too long for the water (the funnel's seaward end is narrow) is tried again as a shorter class.
    const mkFinger = (fs: number, fc: SlipClass): void => {
      const order: SlipClass[] = fc === "large" ? ["large", "medium", "small"] : fc === "medium" ? ["medium", "small"] : ["small"];
      for (const cl of order) {
        const fl = SLIP_CLASSES[cl].finger;
        const c = at(fs, edge - 0.3 + (fl + 0.3) / 2);
        const poly = rectOf(c, S, (fl + 0.3) / 2, FINGER_WIDTH / 2);
        if (waterOk(poly, FLOAT_DEPTH, 0.3)) {
          fingers.push({ s: fs, cls: cl, ok: true, poly });
          return;
        }
      }
      fingers.push({ s: fs, cls: "small", ok: false, poly: rectOf(at(fs, edge + 4), S, 4, FINGER_WIDTH / 2) });
    };
    while (s + SLIP_CLASSES[cls].pitch < s0 + lf - 0.6) {
      mkFinger(s, cls);
      s += SLIP_CLASSES[cls].pitch;
      cls = weighted(rng, weights);
    }
    mkFinger(s, cls);
    const sg = sc + range(rng, -lf / 6, lf / 6);
    const gStart = QUAY_APRON - 0.2;
    const gEnd = offset - FLOAT_WIDTH / 2 + 0.5;
    const gc = at(sg, (gStart + gEnd) / 2);
    const gPoly = rectOf(gc, S, (gEnd - gStart) / 2, GANGWAY_WIDTH / 2);
    addDeck("apron", at(len / 2, QUAY_APRON / 2), T, len / 2, QUAY_APRON / 2, DECK_TOP, DECK_TOP);
    taken.push(apronPoly);
    floats.push(addDeck("float", centre, T, lf / 2, FLOAT_WIDTH / 2, FLOAT_TOP, FLOAT_TOP));
    gangways.push(addDeck("gangway", gc, S, (gEnd - gStart) / 2, GANGWAY_WIDTH / 2, DECK_TOP, FLOAT_TOP - 0.02));
    floatRuns.push({ at, sg, s0, s1: s0 + lf });
    taken.push(mainPoly, gPoly);
    for (const f of fingers) {
      if (!f.ok) continue;
      const fl = SLIP_CLASSES[f.cls].finger;
      floats.push(addDeck("float", at(f.s, edge - 0.3 + (fl + 0.3) / 2), S, (fl + 0.3) / 2, FINGER_WIDTH / 2, FLOAT_TOP, FLOAT_TOP));
      taken.push(f.poly);
    }
    for (let i = 0; i + 1 < fingers.length; i++) {
      const f = fingers[i]!;
      const g = fingers[i + 1]!;
      if (!f.ok || !g.ok) continue;
      const fl = Math.min(SLIP_CLASSES[f.cls].finger, SLIP_CLASSES[g.cls].finger);
      const pitch = g.s - f.s;
      const pos = at(f.s + pitch / 2, edge + fl / 2);
      slips.push({ x: pos.x, z: pos.z, heading: S, width: pitch - FINGER_WIDTH, length: fl, boat: null });
      const k2: SlipClass = fl >= 16 ? "large" : fl >= 12 ? "medium" : "small";
      slipSlots.push({ slip: slips.length - 1, cls: k2, pose: { x: pos.x, z: pos.z, heading: S }, marina });
    }
    void bank;
  }

  // ---- The harbour master's fuel float: a float beside the harbour dock's bare pier, a gangway down to it from the pier's edge, the tank and the pump on it.
  let fuelFloat: Harbour["fuelFloat"] = null;
  {
    const hp = piers.find((p) => p.use === "harbour dock");
    if (hp !== undefined && hp.dock !== null) {
      const dk = hp.dock;
      const s = Math.max(E.FUEL_LENGTH / 2 + 2, hp.bare - E.FUEL_LENGTH / 2 - 3);
      const pc = { x: dk.landing.x + dk.dir.x * s, z: dk.landing.z + dk.dir.z * s };
      // Across the pier (x for a pier along z), on the side toward the sea of the basin (-x), so that the float lies clear of the fish dock.
      const side = -1;
      // (The gangway's head lies 0.2 m over the pier's edge, as the basin's lies over the apron.)
      const gx = pc.x + side * (hp.halfWide - 0.2 + E.FUEL_GANGWAY / 2);
      // (The gangway's foot lies 0.5 m over the float's edge, as the basin's do.)
      const fx = pc.x + side * (hp.halfWide - 0.2 + E.FUEL_GANGWAY - 0.5 + E.FUEL_WIDTH / 2);
      const gPoly = rectOf({ x: gx, z: pc.z }, { x: 1, z: 0 }, E.FUEL_GANGWAY / 2, GANGWAY_WIDTH / 2);
      const fPoly = rectOf({ x: fx, z: pc.z }, { x: 0, z: 1 }, E.FUEL_LENGTH / 2, E.FUEL_WIDTH / 2);
      // (The gangway lies against the pier's own deck, so it is not tested against the decks.)
      if (waterOk(fPoly, FLOAT_DEPTH, 0.5) && wet(gPoly, 0.3) && offAxis(gPoly)) {
        // A gangway runs from its high end at `-halfAlong` along its axis: the axis points from the pier to the float.
        const gid = addDeck("gangway", { x: gx, z: pc.z }, { x: side, z: 0 }, E.FUEL_GANGWAY / 2, GANGWAY_WIDTH / 2, DECK_TOP, FLOAT_TOP - 0.02);
        const fid = addDeck("float", { x: fx, z: pc.z }, { x: 0, z: 1 }, E.FUEL_LENGTH / 2, E.FUEL_WIDTH / 2, FLOAT_TOP, FLOAT_TOP);
        gangways.push(gid);
        floats.push(fid);
        taken.push(gPoly, fPoly);
        fuelFloat = { float: fid, gangway: gid, tank: { x: fx, z: pc.z + E.FUEL_LENGTH / 2 - 2 } };
      }
    }
  }

  // ---- The boats.
  const boats: Boat[] = [];
  const fill = Math.max(0.15, (fishing ? 0.95 : history.founding.purpose === "sawmill" ? 0.62 : 0.5) - vacant * 0.9);
  const pDerelict = Math.min(0.5, vacant * 0.35 + (millClosed ? 0.04 : 0) - 0.02);
  const boating = harbourBoats(rng, fishing, fill, pDerelict, boats, taken, {
    berthOk: (c, h, spec, gap) => {
      const poly = boatPoly(c, h, spec.length, spec.beam);
      return offAxis(poly) && wet(poly, spec.draft + KEEL_CLEARANCE) && clear(poly, gap);
    },
    ring: (c, swing) => clear(boatPoly(c, { x: 1, z: 0 }, swing * 1.6, swing * 1.6), 0),
  });
  for (const slot of slipSlots) {
    const spec = boating.spec(boating.slipKind(slot.cls, slot.marina), SLIP_CLASSES[slot.cls].boat);
    if (!boating.chance(fill)) continue;
    const wide = slips[slot.slip]!.width;
    if (spec.beam > wide - 0.9) continue;
    const bowOut = boating.chance(0.75);
    const S = slot.pose.heading;
    const h = bowOut ? S : { x: -S.x, z: -S.z };
    const base = slips[slot.slip]!;
    // The slip's boat lies from the float's edge outward.
    const back = 0.35 + spec.length / 2;
    const c = { x: base.x - S.x * (base.length / 2) + S.x * back, z: base.z - S.z * (base.length / 2) + S.z * back };
    if (!boating.berthOk(c, h, spec, 0.05)) continue;
    const id = boating.add(spec, { x: c.x, z: c.z, heading: h }, "slip");
    slips[slot.slip] = { ...slips[slot.slip]!, boat: id };
  }
  // Alongside the docks' bare piers: one or two boats a side.
  for (const p of piers) {
    for (const side of [1, -1]) {
      if (!boating.chance(fill * 0.55)) continue;
      const nrm = { x: -p.dir.z * side, z: p.dir.x * side };
      let t = 3;
      for (let tries = 0; tries < 2; tries++) {
        const spec = boating.spec(boating.pierKind(fishing), 20);
        const along = t + spec.length / 2 + 1;
        if (along + spec.length / 2 > p.bare + 4) break;
        const c = { x: p.start.x + p.dir.x * along + nrm.x * (p.halfWide + spec.beam / 2 + 0.4), z: p.start.z + p.dir.z * along + nrm.z * (p.halfWide + spec.beam / 2 + 0.4) };
        if (boating.berthOk(c, p.dir, spec, 0.15)) boating.add(spec, { x: c.x, z: c.z, heading: p.dir }, "pier");
        t = along + spec.length / 2 + 0.8;
      }
    }
  }
  // At anchor in the open funnel: seaward of the floats, swung every way, at least 55 m from the axis.
  const basinReach = working.reaches.find((r) => r.use === "basin");
  if (basinReach !== undefined) {
    const nAnchor = boating.chance(0.8) ? int(rng, 1, 5) : 0;
    for (let k = 0; k < nAnchor; k++) {
      for (let tries = 0; tries < 14; tries++) {
        const x = range(rng, basinReach.x0, basinReach.x1);
        const d = waterD(site, D, x) - range(rng, 34, 56);
        if (d < 56) continue;
        const c = { x, z: zOf(site, D, d) };
        const spec = boating.spec(boating.anchorKind(), 18);
        const h = boating.headingAny();
        if (boating.berthOk(c, h, spec, 0.2) && boating.ring(c, Math.max(spec.length, 12))) {
          boating.add(spec, { x: c.x, z: c.z, heading: h }, "anchor");
          break;
        }
      }
    }
  }
  // Dolphins: three piles lashed together, off the head of each dock's pier.
  for (const p of piers) {
    if (p.dock === null || p.dock.length < 14) continue;
    const c = { x: p.dock.landing.x + p.dir.x * (p.dock.length + 6), z: p.dock.landing.z + p.dir.z * (p.dock.length + 6) };
    const poly = rectOf(c, p.dir, 1.2, 1.2);
    if (!wet(poly, 1) || !offAxis(poly) || !clear(poly, 1.5)) continue;
    taken.push(poly);
    boating.dolphin(c, p.dir);
  }
  boating.sinkOne();

  // ---- The terminal: its berth's apron is the quay's; the yard, the elevator and the spout, the ship, the barge and the tug.
  const tm = zones.terminal;
  const berthQuay = layout.quays.length > 1 ? layout.quays[1]! : null;
  // (The main port of the world is mostly busy: a terminal stands idle now and then, more likely where the history left the town emptier (its vacancy capped at a quarter: the downtown is kept busy).)
  const idle = chance(rng, 0.03 + Math.min(vacant, 0.25) * 0.3);
  const yard: YardItem[] = [];
  const yardTaken: Poly[] = [];
  let barge: Barge | null = null;
  let spout: Vec | null = null;
  let ship: Ship | null = null;
  let terminal: Terminal | null = null;
  const blockPolys: Poly[] = [];
  for (let i = 0; i < layout.blocks.length; i++) if (layout.meta[i]!.site === "terminal") blockPolys.push(orient(layout.blocks[i]!.polygon));
  const pads: Pad[] = [];
  const sites: SiteMark[] = [];
  const berthOut = { x: 0, z: -I };
  const spurs = layout.spurs;
  const post = (c: Vec, grow = 0): Poly => rectOf(c, { x: 1, z: 0 }, 0.3 + grow, 0.3 + grow);
  const yardFree = (poly: Poly, blocks: readonly Poly[]): boolean => {
    const siding = tm.siding;
    if (siding !== null && siding !== undefined) {
      const sidingRect = rectOf({ x: (siding.a.x + siding.b.x) / 2, z: (siding.a.z + siding.b.z) / 2 }, { x: 1, z: 0 }, Math.abs(siding.b.x - siding.a.x) / 2, E.SIDING_KEEP);
      if (separation(poly, sidingRect) < 1) return false;
    }
    return (
      poly.every((p) => blocks.some((b) => contains(b, p, -0.5))) &&
      solidRects.every((r) => separation(poly, r) >= 1.5) &&
      yardTaken.every((r) => separation(poly, r) >= 1.5) &&
      streetOk(poly, 0.5) &&
      spurs.every((sp) => lineShapeDist(sp.points, poly) >= PROP_OFFSET) &&
      // The strip along the berth's apron is kept for the ship's gear, trucks and the people at the quay.
      Math.min(...poly.map((p) => Math.abs(p.z - tm.berth.a.z))) >= QUAY_APRON + E.BERTH_STRIP * 0.5
    );
  };
  const scatter = (blocks: readonly Poly[], hx: number, hz: number, tries: number): Vec | null => {
    if (blocks.length === 0) return null;
    for (let k = 0; k < tries; k++) {
      const b = blocks[int(rng, 0, blocks.length - 1)]!;
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const p of b) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        z0 = Math.min(z0, p.z);
        z1 = Math.max(z1, p.z);
      }
      const c = { x: range(rng, x0, x1), z: range(rng, z0, z1) };
      const poly = orient(orientedRect(c, hz, hx, { x: 0, z: 1 }, { x: 1, z: 0 }));
      if (yardFree(poly, blocks)) {
        yardTaken.push(poly);
        return c;
      }
    }
    return null;
  };
  if (tm.valid && berthQuay !== null && blockPolys.length > 0) {
    const berthZ = tm.berth.a.z;
    const alongX = (x: number): number => x;
    const xa = Math.min(tm.berth.a.x, tm.berth.b.x);
    const xb = Math.max(tm.berth.a.x, tm.berth.b.x);
    void alongX;
    // A level pad under the whole of the terminal: from `PAD_KEEP` landward of the berth's line (the berth's fill is the quay's level to there) to the yard's far edge, at the quay's height. THE record the ground reads (`estuaryPads.ts`).
    pads.push({ use: "terminal yard", x0: tm.yard.x0, x1: tm.yard.x1, z0: Math.min(berthZ + I * E.PAD_KEEP, tm.yard.z1, tm.yard.z0), z1: Math.max(berthZ + I * E.PAD_KEEP, tm.yard.z1, tm.yard.z0), level: QUAY_HEIGHT });
    // The elevator of a grain port: a headhouse and its silos, as near the berth as the lots leave room, and its spout at the berth.
    if (handles === "grain") {
      let best: { c: Vec; d: number } | null = null;
      for (let x = xa + 60; x <= xb - 60; x += 12) {
        for (let off = 22; off <= 70; off += 6) {
          const c = { x, z: berthZ + I * (QUAY_APRON + E.BERTH_STRIP + off) };
          const poly = orient(orientedRect(c, 11, 19, { x: 0, z: 1 }, { x: 1, z: 0 }));
          if (yardFree(poly, blockPolys)) {
            const dd = off;
            if (best === null || dd < best.d || (dd === best.d && Math.abs(x - (xa + xb) / 2) < Math.abs(best.c.x - (xa + xb) / 2))) best = { c, d: dd };
            break;
          }
        }
      }
      if (best !== null) {
        yardTaken.push(orient(orientedRect(best.c, 11, 19, { x: 0, z: 1 }, { x: 1, z: 0 })));
        yard.push({ kind: "elevator", x: best.c.x, z: best.c.z, halfX: 19, halfZ: 11, height: 44, n: 0 });
        spout = { x: best.c.x, z: berthZ + I * (QUAY_APRON + 0.6) };
      }
    }
    if (!idle) {
      const want: { kind: YardItem["kind"]; hx: number; hz: number; height: number; n: number }[] = [];
      if (handles === "logs") {
        for (let k = 0; k < int(rng, 3, 5); k++) want.push({ kind: "log stack", hx: 5.5, hz: 6.5, height: 4.2, n: 8 });
        for (let k = 0; k < int(rng, 1, 3); k++) want.push({ kind: "lumber stack", hx: 4, hz: 7, height: 5, n: 0 });
        if (chance(rng, 0.5)) want.push({ kind: "chip pile", hx: 8, hz: 8, height: 9, n: 0 });
      } else if (handles === "grain") {
        want.push({ kind: "bulk shed", hx: 8, hz: 14, height: 9, n: 0 });
      } else if (handles === "seafood") {
        for (let k = 0; k < int(rng, 3, 5); k++) want.push({ kind: "containers", hx: 3.2, hz: 8, height: 5.2, n: 4 });
      } else if (handles === "autos") {
        for (let k = 0; k < int(rng, 4, 6); k++) want.push({ kind: "cars", hx: 5, hz: 9, height: 1.5, n: 12 });
      } else {
        for (let k = 0; k < int(rng, 3, 5); k++) want.push({ kind: "containers", hx: 3.2, hz: 8, height: 5.2, n: 4 });
        for (let k = 0; k < int(rng, 1, 3); k++) want.push({ kind: "pallets", hx: 4, hz: 6, height: 3, n: 0 });
      }
      for (const w of want) {
        const c = scatter(blockPolys, w.hx, w.hz, 220);
        if (c !== null) yard.push({ kind: w.kind, x: c.x, z: c.z, halfX: w.hx, halfZ: w.hz, height: w.height, n: w.n });
      }
      // The ship at the berth, side to the wall, and at the berth's other end a barge with its tug.
      const kind: Ship["kind"] = handles === "logs" ? "log ship" : handles === "grain" ? "bulker" : handles === "seafood" ? "reefer" : handles === "autos" ? "car carrier" : "container ship";
      const length = Math.floor(range(rng, kind === "log ship" ? 110 : kind === "reefer" ? 100 : 128, kind === "log ship" ? 140 : kind === "reefer" ? 124 : 168));
      const beam = Math.round(length * 0.15);
      const draft = Math.min(4.2, Math.round((beam * 0.2) * 10) / 10);
      const off = QUAY_APRON + E.SHIP_OFF + beam / 2;
      // Toward the end the spout is at (or the middle), clear of the berth's two ends.
      const lo = xa + length / 2 + 6;
      const hi = xb - length / 2 - 6 - (26 + E.SHIP_GAP + TUG_LENGTH);
      let cx = spout !== null ? Math.max(lo, Math.min(hi, spout.x)) : (lo + hi) / 2;
      if (!(hi >= lo)) cx = (xa + xb) / 2;
      const c = { x: cx, z: berthZ + berthOut.z * off };
      const heading = { x: chance(rng, 0.5) ? 1 : -1, z: 0 };
      const poly = boatPoly(c, heading, length, beam);
      if (depthAt(c) >= draft + KEEL_CLEARANCE && offAxis(poly) && clear(poly, 0.5)) {
        ship = { kind, x: c.x, z: c.z, heading, length, beam, draft, colour: int(rng, 0, 7) };
        taken.push(poly);
        // The barge and its tug lie along the quay beyond the ship's stern end.
        const bx = cx + (length / 2 + E.SHIP_GAP + 13);
        const bc = { x: bx, z: berthZ + berthOut.z * (QUAY_APRON + 0.5 + 4) };
        const cargo: Barge["cargo"] = handles === "logs" ? (chance(rng, 0.35) ? "chips" : "logs") : handles === "grain" ? "grain" : handles === "autos" ? "vehicles" : "containers";
        const bpoly = boatPoly(bc, { x: 1, z: 0 }, 26, 8);
        if (bx + 13 <= xb + 4 && depthAt(bc) >= 1.6 + KEEL_CLEARANCE && offAxis(bpoly) && clear(bpoly, 0.2)) {
          barge = { x: bc.x, z: bc.z, heading: { x: 1, z: 0 }, length: 26, beam: 8, cargo };
          taken.push(bpoly);
          const tug = boating.spec("tug", TUG_LENGTH);
          const tc = { x: bx + 13 + 0.8 + tug.length / 2, z: bc.z };
          if (boating.berthOk(tc, { x: 1, z: 0 }, tug, 0.1)) boating.add(tug, { x: tc.x, z: tc.z, heading: { x: 1, z: 0 } }, "terminal");
        }
      }
    }
    // Mooring dolphins off the berth's two ends.
    for (const ex of [xa - 16, xb + 16]) {
      const c = { x: ex, z: berthZ + berthOut.z * (QUAY_APRON + 8) };
      const poly = rectOf(c, { x: 1, z: 0 }, 1.2, 1.2);
      if (wet(poly, 1) && offAxis(poly) && clear(poly, 1.5)) {
        taken.push(poly);
        boating.dolphin(c, { x: 1, z: 0 });
      }
    }
    terminal = { cargo: handles, idle, yard, barge, spout: handles === "grain" || (barge !== null && barge.cargo === "chips") ? spout ?? { x: (xa + xb) / 2, z: berthZ + I * (QUAY_APRON + 0.6) } : null, berth: { a: tm.berth.a, b: tm.berth.b }, gate: tm.gate, siding: tm.siding, ship };
  }

  // ---- The mill's water: the log pond in the taper, its boom, logs and jack ladder; a closed mill's burner and old wharf's pilings.
  const millBlocks: Poly[] = [];
  for (let i = 0; i < layout.blocks.length; i++) if (layout.meta[i]!.site === "mill") millBlocks.push(orient(layout.blocks[i]!.polygon));
  let logPond: LogPond | null = null;
  let burner: Burner | null = null;
  const pilings: PilingField[] = [];
  const dolphinList = boating.dolphins;
  const pileAt = (x: number, z: number, top: number, kind: Piling["kind"]): Piling => {
    const lean = kind === "dead" ? 0.05 : 0.01;
    return { x, z, top, lean: { x: range(rng, -lean, lean), z: range(rng, -lean, lean) }, radius: Math.round(range(rng, 0.16, 0.24) * 100) / 100, kind };
  };
  const mill = zones.mill;
  const landI = { x: 0, z: I };
  let pondBox: { xa: number; xb: number; dIn: number; dOut: number } | null = null;
  if (mill !== null && millBlocks.length > 0) {
    // The pond's x range: the middle of the zone's pond, at most `POND_ALONG` long; the water between the keep and the waterline's least distance there.
    const px0 = Math.max(mill.pondX0 + 10, est.taperX + 4);
    const px1 = Math.min(mill.pondX1 - 10, px0 + E.POND_ALONG);
    let dHi = Infinity;
    for (let x = px0; x <= px1 + 0.001; x += 8) dHi = Math.min(dHi, waterD(site, I, x));
    dHi -= E.POND_BACK;
    const dLo = ZONES.FLOAT_KEEP + 3;
    if (px1 - px0 >= 40 && dHi - dLo >= E.POND_LEAST_ACROSS) pondBox = { xa: px0, xb: px1, dIn: dHi, dOut: dLo };
  }
  if (pondBox !== null && mill !== null) {
    const { xa, xb, dIn, dOut } = pondBox;
    const working2 = !millClosed;
    const halfX = (xb - xa) / 2;
    const halfD = (dIn - dOut) / 2;
    const centre = { x: (xa + xb) / 2, z: zOf(site, I, (dIn + dOut) / 2) };
    const pondPoly = orient(orientedRect(centre, halfD + 1, halfX + 1, { x: 0, z: 1 }, { x: 1, z: 0 }));
    taken.push(pondPoly);
    // The boom: piles every 7 m round the seaward side and the two ends, in order from one landward corner round to the other, the sticks chained from pile to pile.
    const piles: Piling[] = [];
    const topAt = (): number => range(rng, 1.7, 2.1);
    const dAt = (d: number): number => zOf(site, I, d);
    for (let d = dIn; d > dOut + 0.01; d -= 7) piles.push(pileAt(xa, dAt(d), topAt(), "boom"));
    const nAlong = Math.max(2, Math.floor((xb - xa) / 7.5 + 0.999));
    for (let k = 0; k <= nAlong; k++) piles.push(pileAt(xa + ((xb - xa) * k) / nAlong, dAt(dOut), topAt(), "boom"));
    for (let d = dOut + 7; d <= dIn + 0.01; d += 7) piles.push(pileAt(xb, dAt(d), topAt(), "boom"));
    const logs: FloatingLog[] = [];
    if (working2) {
      const nl = int(rng, 30, 56);
      for (let k = 0; k < nl; k++) {
        const lenL = range(rng, 8, 13);
        const lx = range(rng, xa + 3, xb - 3);
        const lz = zOf(site, I, range(rng, dOut + 3, dIn - 3));
        const tilt = range(rng, -0.12, 0.12);
        // Logs lie along the bank (x) in a pond on a shore that runs along x.
        logs.push({ x: lx, z: lz, heading: { x: Math.sqrt(1 - tilt * tilt), z: tilt }, length: lenL, radius: Math.round(range(rng, 0.3, 0.55) * 100) / 100 });
      }
    }
    // The jack ladder: from the pond's landward edge up to a jack house over whatever stands between (the mill's sheds).
    let jackLadder: LogPond["jackLadder"] = null;
    if (working2) {
      for (const dx of [0, 14, -14, 28, -28, 42, -42]) {
        const x = centre.x + dx;
        const a = { x, z: zOf(site, I, dIn) };
        const b = { x, z: zOf(site, I, dIn + 30) };
        const strip = orient(orientedRect({ x, z: (a.z + b.z) / 2 }, 15.2, 1.6, { x: 0, z: 1 }, { x: 1, z: 0 }));
        const house = orient(orientedRect({ x, z: b.z + I * 2.5 }, 3.5, 3.5, { x: 1, z: 0 }, { x: 0, z: 1 }));
        if (solidRects.every((r) => separation(strip, r) >= 1 && separation(house, r) >= 1) && input.decks.every((q) => separation(strip, rectOf(q.centre, q.axis, q.halfAlong, q.halfAcross)) >= 1)) {
          jackLadder = { a, b, bottom: -0.3, top: 8.5, width: 2.4 };
          break;
        }
      }
    }
    logPond = { centre, halfX, halfZ: halfD, working: working2, piles, logs, jackLadder, land: landI };
  }
  if (mill !== null && millBlocks.length > 0) {
    // A mill's yard pad: its block's box, at the height of the flats there (the mean of the site's grid over it), no lower than the quay.
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const b of millBlocks) for (const p of b) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    // Held `PAD_ROAD` short of the road the mill's zone stands against (the block itself still touches it).
    const mz = zones.zones.find((q) => q.id === mill.zone);
    if (mz !== undefined) {
      let roadD = Infinity;
      for (let x = x0; x <= x1 + 0.001; x += 16) roadD = Math.min(roadD, zoneBand(site, mz, x).far);
      const edge = zOf(site, I, roadD - E.PAD_ROAD);
      if (I > 0) z1 = Math.min(z1, edge);
      else z0 = Math.max(z0, edge);
    }
    let sum = 0;
    let cnt = 0;
    if (site.ground !== undefined) for (let x = x0; x <= x1; x += 16) for (let z = z0; z <= z1; z += 16) {
      sum += groundAt(site.ground, x, z);
      cnt++;
    }
    pads.push({ use: "mill yard", x0, x1, z0, z1, level: Math.max(QUAY_HEIGHT, cnt > 0 ? Math.round((sum / cnt) * 10) / 10 : QUAY_HEIGHT) });
    if (millClosed && history.mill.startYear <= 1965 && chance(rng, history.mill.cleanup ? 0.2 : 0.65)) {
      const c = scatter(millBlocks, 7.5, 7.5, 200);
      if (c !== null) burner = { x: c.x, z: c.z, radius: 7, height: Math.round(range(rng, 14, 18)) };
    }
  }
  // A closed mill's old wharf is a field of dead pilings: in the zone upriver of the downtown, or else beside the pond.
  if (millClosed) {
    const year = (history.mill.closedYear ?? 1990) + int(rng, 0, 4);
    const zone = zones.zones.find((q) => q.use === "mill pilings");
    let field: PilingField | null = null;
    // A field of dead piles in rows along the bank, `reach` m of water wide from the bank's waterline (less the room kept off the axis): the most piles that stand in water, clear of everything.
    const tryField = (bank: 1 | -1, xc: number, reach: number): PilingField | null => {
      const dxp = 3.2;
      const dzp = 3.6;
      for (const cols of [25, 18, 12, 8]) {
        const half = ((cols - 1) * dxp) / 2;
        let wlMin = Infinity;
        for (let x = xc - half - 1; x <= xc + half + 1.001; x += 4) wlMin = Math.min(wlMin, waterD(site, bank, x));
        const dIn = wlMin - 5;
        const dOut = Math.max(ZONES.FLOAT_KEEP + 4, dIn - reach);
        const rows = Math.min(6, Math.floor((dIn - dOut) / dzp) + 1);
        if (rows < 2) continue;
        const dMid = (dIn + dOut) / 2;
        const poly = rectOf({ x: xc, z: zOf(site, bank, dMid) }, { x: 0, z: 1 }, ((rows - 1) * dzp) / 2 + 1, half + 1);
        if (!wet(poly, 0.3) || !offAxis(poly) || !clear(poly, 2)) continue;
        const piles: Piling[] = [];
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < cols; k++) {
            if (chance(rng, 0.22)) continue;
            const x = xc + (k - (cols - 1) / 2) * dxp + range(rng, -0.35, 0.35);
            const d = dMid + (r - (rows - 1) / 2) * dzp + range(rng, -0.3, 0.3);
            const roll = next(rng);
            const top = roll < 0.12 ? range(rng, 0.2, 0.6) : roll < 0.4 ? range(rng, 0.8, 1.6) : range(rng, 1.8, 3.8);
            piles.push(pileAt(x, zOf(site, bank, d), Math.round(top * 100) / 100, "dead"));
          }
        }
        taken.push(poly);
        return { origin: "mill", year, piles };
      }
      return null;
    };
    if (zone !== undefined) field = tryField(zone.bank, (zone.x0 + zone.x1) / 2, ZONES.PILINGS_REACH);
    if (field === null && pondBox !== null) field = tryField(I, pondBox.xb + 50, 26);
    if (field === null && mill !== null) field = tryField(I, (mill.pondX0 + mill.pondX1) / 2, 26);
    if (field !== null) pilings.push(field);
  }

  // ---- The tank farm by the highway junction on the industrial bank: tanks in rows on a level pad.
  const tanks: YardItem[] = [];
  {
    const zone = zones.zones.find((q) => q.use === "tank farm" && q.bank === I);
    if (zone !== undefined) {
      const radius = [6.5, 8, 9.5];
      const rows = chance(rng, 0.5) ? 2 : 3;
      const near = Math.max(...[zone.x0, zone.x1].map((x) => waterD(site, I, x))) + 22;
      const far = portRoadD(site, zones.portRoad, zone.x1) - zones.portRoad.width / 2 - 14;
      let x = zone.x0 + 20;
      let placed = 0;
      const colour = int(rng, 0, 3);
      void colour;
      for (let row = 0; row < rows; row++) {
        const d = near + 8 + row * 24;
        if (d + 10 > far) break;
        for (let col = 0; col < 3; col++) {
          const r = radius[(row + col) % 3] as number;
          const cx = x + col * 26;
          const c = { x: cx, z: zOf(site, I, d) };
          const poly = rectOf(c, { x: 1, z: 0 }, r + 1.5, r + 1.5);
          const g = site.ground === undefined ? 3 : groundAt(site.ground, c.x, c.z);
          if (cx + r + 2 > zone.x1 || g < 1.5 || !streetOk(poly, 2) || solidRects.some((q) => separation(poly, q) < 2)) continue;
          tanks.push({ kind: "tank", x: c.x, z: c.z, halfX: r, halfZ: r, height: Math.round(range(rng, 9, 13)), n: 0 });
          placed++;
        }
        x += 0;
      }
      if (placed > 0) {
        let x0 = Infinity;
        let x1 = -Infinity;
        let z0 = Infinity;
        let z1 = -Infinity;
        for (const t of tanks) {
          x0 = Math.min(x0, t.x - t.halfX - 4);
          x1 = Math.max(x1, t.x + t.halfX + 4);
          z0 = Math.min(z0, t.z - t.halfZ - 4);
          z1 = Math.max(z1, t.z + t.halfZ + 4);
        }
        let sum = 0;
        let cnt = 0;
        if (site.ground !== undefined) for (let px = x0; px <= x1; px += 8) for (let pz = z0; pz <= z1; pz += 8) {
          sum += groundAt(site.ground, px, pz);
          cnt++;
        }
        pads.push({ use: "tank farm", x0, x1, z0, z1, level: Math.max(QUAY_HEIGHT, cnt > 0 ? Math.round((sum / cnt) * 10) / 10 : QUAY_HEIGHT) });
      }
    }
  }

  // ---- The travel lift at the head of the boatyard's pier.
  const travelLifts: TravelLift[] = [];
  {
    const yp = piers.find((p) => p.use === "boatyard");
    if (yp !== undefined && yp.dock !== null) {
      const dk = yp.dock;
      const c = { x: dk.landing.x + dk.dir.x * (dk.length - 9), z: dk.landing.z + dk.dir.z * (dk.length - 9) };
      travelLifts.push({ x: c.x, z: c.z, axis: dk.dir, span: 11, length: 12, height: 9.5 });
    }
  }

  // ---- Jetties on the two cove strips (made first, `jetPlan`), with the harbour's two lights at their ends: red on the south, green on the north.
  const jetties: Jetty[] = [...jetPlan.jetties];
  void pick;

  // ---- The lights.
  const lights: Light[] = [...jetPlan.lights];
  // (One draw the harbour's stream made when it chose which jetty's light was white: kept so that no draw after it moves.)
  void chance(rng, 0.5);
  const longest = piers.slice().sort((a, b) => b.deck.halfAlong * b.deck.halfAcross - a.deck.halfAlong * a.deck.halfAcross || a.deck.id - b.deck.id).find((p) => p.use !== "wharf");
  if (longest !== undefined && longest.dock !== null) {
    const dk = longest.dock;
    lights.push({ kind: "pier light", x: dk.landing.x + dk.dir.x * (dk.length - 0.7), z: dk.landing.z + dk.dir.z * (dk.length - 0.7), height: 4.5 });
  }

  // ---- The sentences.
  const events: HistoryEvent[] = [];
  const ev = (year: number, text: string): void => {
    events.push({ year, kind: "harbour", text });
  };
  const wallWord = berthQuay === null ? "" : "";
  void wallWord;
  ev(history.port.year, layout.quay.wall === "timber" ? "The port builds its quay as a timber crib wall with a timber cap, and the harbour's piers run out from the bank." : `The waterfront is rebuilt after the fire as a wall of steel sheet piling with a concrete cap.`);
  const lightYear = int(rng, 1893, 1915);
  if (jetPlan.jetties.length === 2) ev(lightYear, "The Lighthouse Board sets a red light on the end of the south jetty and a green one on the north, to mark the river's mouth.");
  else if (jetPlan.jetties.length === 1) ev(lightYear, `The Lighthouse Board sets a ${jetPlan.lights[0]?.hue ?? "red"} light on the end of the ${jetPlan.jetties[0]!.bank === -1 ? "south" : "north"} jetty, the only one the river's mouth could take, to mark it.`);
  else ev(lightYear, "The river's mouth is too ill-shaped for a jetty, and the Lighthouse Board marks it with buoys.");
  for (const f of pilings) ev(f.year, `The mill's wharf was pulled down in ${f.year}; its pilings still stand in the water beside the old log pond.`);
  if (logPond !== null) {
    if (logPond.working) ev(2000, `The mill still floats its logs in a pond held by a boom of ${logPond.logs.length} logs' worth of sticks chained between piles, and hauls them up the jack ladder.`);
    else ev((history.mill.closedYear ?? 1990) + 1, "The mill's log pond lies empty, its boom sticks still chained to their piles.");
  }
  if (burner !== null) ev(history.mill.closedYear ?? 1990, "The mill's wigwam burner, a rusting steel cone, still stands on its site.");
  const workingN = boats.filter((b) => b.state === "working").length;
  const derelictN = boats.filter((b) => b.state !== "working").length;
  const emptyN = slips.filter((s) => s.boat === null).length;
  ev(2026, `The boat basin holds ${boats.length} boats: ${workingN} at work, ${derelictN} derelict or sunk, with ${emptyN} of its ${slips.length} slips empty.`);
  if (terminal !== null) {
    ev(
      2026,
      idle
        ? `The port's terminal, built to handle ${handles}, stands idle: its yard is empty and no ship is at its berth.`
        : ship !== null
          ? `The port's terminal handles ${handles}, and a ${ship.kind} lies at its berth${barge !== null ? " with a loaded barge and a tug at the other end" : ""}.`
          : `The port's terminal handles ${handles}.`,
    );
  }

  // ---- The working lights, drawn last so that no earlier draw moves.
  const LAMP_GAP = 6;
  const offTrack = (p: Vec): boolean => spurs.every((sp) => lineDist(sp.points, p) >= PROP_OFFSET + 0.4);
  const lampFree = (p: Vec, gap = LAMP_GAP): boolean => offTrack(p) && lights.every((l) => (l.x - p.x) * (l.x - p.x) + (l.z - p.z) * (l.z - p.z) >= gap * gap);
  const seedOf = (): number => Math.floor(next(rng) * 0x7fffffff);
  const clearOfWalls = (c: Vec): boolean => solidRects.every((r) => separation(post(c, 0.5), r) >= 0);
  const onLand = (c: Vec): boolean => depthAt(c) === 0 && clearOfWalls(c) && streetOk(post(c), 0.5);
  const allDecks = [...input.decks, ...decks];
  // Pier lamps: a post at a deck's edge every 18 to 26 m from the head (the end nearer the axis).
  for (const deck of allDecks) {
    if (deck.kind !== "pier" && deck.kind !== "wharf") continue;
    const alongLong = deck.halfAlong >= deck.halfAcross;
    const long = alongLong ? deck.axis : { x: deck.axis.z, z: -deck.axis.x };
    const toward = { x: 0, z: axisZ - deck.centre.z >= 0 ? 1 : -1 };
    const d = long.x * toward.x + long.z * toward.z >= 0 && (Math.abs(long.z) > 0.5 || long.x <= 0) ? long : { x: -long.x, z: -long.z };
    const halfLong = alongLong ? deck.halfAlong : deck.halfAcross;
    const halfWide = alongLong ? deck.halfAcross : deck.halfAlong;
    const n = { x: -d.z, z: d.x };
    const edgeOff = Math.max(0.2, halfWide - 0.8);
    const alternate = chance(rng, 0.5);
    let side = chance(rng, 0.5) ? 1 : -1;
    const put = (s: number, sdn: number): boolean => {
      const c = { x: deck.centre.x + d.x * s + n.x * sdn * edgeOff, z: deck.centre.z + d.z * s + n.z * sdn * edgeOff };
      if (!lampFree(c) || !clearOfWalls(c)) return false;
      lights.push({ kind: "pier lamp", x: c.x, z: c.z, height: 4.5, dx: -n.x * sdn, dz: -n.z * sdn, seed: seedOf() });
      return true;
    };
    let count = 0;
    let s = halfLong - 0.8;
    while (s > -halfLong + 3) {
      if (put(s, side) || put(s, -side) || put(s - 2.5, side)) count++;
      if (alternate) side = -side;
      s -= range(rng, 18, 26);
    }
    for (let t = halfLong - 1; count === 0 && halfLong * 2 > 12 && t > -halfLong + 1; t -= 3) if (put(t, 1) || put(t, -1)) count++;
  }
  // Quay lamps: a taller post on each quay's apron behind the wall's edge every 28 to 40 m.
  for (const q of layout.quays) {
    const S = q.seaward;
    for (const w of q.wet) {
      const len = sd(w.a, w.b);
      const T = unit(w.a, w.b);
      let s = range(rng, 8, 20);
      while (s < len - 6) {
        const c = { x: w.a.x + T.x * s + S.x * (QUAY_APRON - 2.6), z: w.a.z + T.z * s + S.z * (QUAY_APRON - 2.6) };
        const walk = allDecks.filter((d) => d.kind === "pier" || d.kind === "wharf" || d.kind === "gangway");
        if (lights.every((l) => l.kind !== "pier lamp" || sd(l, c) >= 15) && lampFree(c) && clearOfWalls(c) && streetOk(post(c), 0.5) && walk.every((d) => separation(post(c, 1.2), rectOf(d.centre, d.axis, d.halfAlong, d.halfAcross)) >= 0)) lights.push({ kind: "quay lamp", x: c.x, z: c.z, height: 7, dx: S.x, dz: S.z, seed: seedOf() });
        s += range(rng, 28, 40);
      }
    }
  }
  // Float lights: a low dock light on each main float beside its gangway's landing and every 12 to 18 m along it.
  for (const fr of floatRuns) {
    const tryAt = (s: number): void => {
      const c = fr.at(s, FLOAT_OFFSET - 1);
      if (lampFree(c)) lights.push({ kind: "float light", x: c.x, z: c.z, height: 1.2, seed: seedOf() });
    };
    tryAt(fr.sg + 1.7);
    for (let s = fr.s0 + range(rng, 3, 9); s < fr.s1 - 2; s += range(rng, 12, 18)) tryAt(s);
  }
  // Yard floods: two to four masts at the terminal yard's edges looking in (an idle terminal keeps one).
  if (terminal !== null && blockPolys.length > 0) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const b of blockPolys) for (const q of b) {
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      z0 = Math.min(z0, q.z);
      z1 = Math.max(z1, q.z);
    }
    const mid = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    const want = idle ? 1 : int(rng, 2, 4);
    const masts: Vec[] = [];
    for (let k = 0; k < want; k++) {
      for (let tries = 0; tries < 80; tries++) {
        const sideN = int(rng, 0, 3);
        const u = next(rng);
        const m = 3 + next(rng) * 2;
        const c = sideN === 0 ? { x: x0 - m, z: z0 + u * (z1 - z0) } : sideN === 1 ? { x: x1 + m, z: z0 + u * (z1 - z0) } : sideN === 2 ? { x: x0 + u * (x1 - x0), z: z0 - m } : { x: x0 + u * (x1 - x0), z: z1 + m };
        if (!lampFreeMast(c) || masts.some((q) => sd(q, c) < 14)) continue;
        const l = sd(c, mid);
        if (!(l > 0.5)) continue;
        masts.push(c);
        yardTaken.push(post(c));
        lights.push({ kind: "flood mast", x: c.x, z: c.z, height: Math.round(range(rng, 14, 18)), dx: (mid.x - c.x) / l, dz: (mid.z - c.z) / l, seed: seedOf() });
        break;
      }
    }
    function lampFreeMast(c: Vec): boolean {
      return depthAt(c) === 0 && clearOfWalls(c) && streetOk(post(c), 0.5) && lampFree(c, 10) && yardTaken.every((r) => separation(post(c, 1), r) >= 0) && Math.abs(c.z - tm.berth.a.z) > QUAY_APRON + 3;
    }
  }
  if (!millClosed && logPond !== null && pondBox !== null) {
    const want = int(rng, 1, 2);
    let got = 0;
    for (const f of [-0.45, 0.45, 0]) {
      if (got >= want) break;
      for (const off of [3.5, 6, 9]) {
        const c = { x: logPond.centre.x + f * logPond.halfX, z: zOf(site, I, pondBox.dIn + E.POND_BACK + off) };
        if (!onLand(c) || !lampFree(c) || !yardTaken.every((r) => separation(post(c, 1), r) >= 0)) continue;
        lights.push({ kind: "yard light", x: c.x, z: c.z, height: 6, dx: 0, dz: -I, seed: seedOf() });
        got++;
        break;
      }
    }
  }

  // ---- The yards' own lights, drawn after every other light so that no earlier draw moves: the terminal's transit sheds get a yard light every 30 to 36 m along their fronts (the ground between the sheds and the berth's strip, and
  // the doors under their canopies), a closed mill keeps one security light between its log pond and its sheds (a working mill's lights are above), and each gangway's head, where it meets its apron or pier, has a small lamp on a short post.
  const yardSpot = (c: Vec): boolean => onLand(c) && lampFree(c, 7) && yardTaken.every((r) => separation(post(c, 1), r) >= 0);
  for (const sh of buildings) {
    if (sh.kind !== "port terminal shed" || sh.state === "ruin" || sh.front === null) continue;
    const f = sh.front;
    const u = bearingU(sh.bearing);
    const v = bearingV(sh.bearing);
    const reach = Math.abs(f.x * u.x + f.z * u.z) * sh.halfAlong + Math.abs(f.x * v.x + f.z * v.z) * sh.halfAcross;
    const t = { x: -f.z, z: f.x };
    const half = Math.abs(t.x * u.x + t.z * u.z) * sh.halfAlong + Math.abs(t.x * v.x + t.z * v.z) * sh.halfAcross;
    const n = Math.max(1, Math.floor((2 * half) / 33 + 0.5));
    for (let k = 0; k < n; k++) {
      const s = -half + (2 * half * (k + 0.5)) / n;
      for (const out of [6, 8, 4, 10, 3, 12]) {
        const c = { x: sh.centre.x + f.x * (reach + out) + t.x * s, z: sh.centre.z + f.z * (reach + out) + t.z * s };
        if (!yardSpot(c)) continue;
        lights.push({ kind: "yard light", x: c.x, z: c.z, height: 6, dx: -f.x, dz: -f.z, seed: seedOf() });
        break;
      }
    }
  }
  // The terminal's gate and its landward lane: a yard light at the gate and one every 36 m along the yard's landward edge, so that the yard is lit from the gate to the sheds (the floods stand at its corners).
  if (terminal !== null || tm.valid) {
    const g0 = tm.gate;
    if (g0 !== null && g0 !== undefined) {
      for (const [ox, oz] of [[4, -4], [-4, -4], [6, -8], [0, -10]] as const) {
        const c = { x: g0.x + ox, z: g0.z + oz * I };
        if (!yardSpot(c)) continue;
        lights.push({ kind: "yard light", x: c.x, z: c.z, height: 6, dx: 0, dz: -1, seed: seedOf() });
        break;
      }
    }
    const zl = tm.gate.z - 9 * I;
    for (let x = tm.yard.x0 + 30; x < tm.yard.x1 - 20; x += 36) {
      for (const dz of [0, -5, 5, -10]) {
        const c = { x, z: zl + dz * I };
        if (!yardSpot(c)) continue;
        lights.push({ kind: "yard light", x: c.x, z: c.z, height: 6, dx: 0, dz: -1, seed: seedOf() });
        break;
      }
    }
  }
  if (millClosed && logPond !== null && pondBox !== null) {
    let got = 0;
    for (const f of [-0.45, 0.45, 0, 0.2, -0.2, 0.7, -0.7]) {
      if (got >= 1) break;
      for (const off of [26, 30, 34, 22, 18]) {
        const c = { x: logPond.centre.x + f * logPond.halfX, z: zOf(site, I, pondBox.dIn + E.POND_BACK + off) };
        if (!yardSpot(c)) continue;
        lights.push({ kind: "yard light", x: c.x, z: c.z, height: 6, dx: 0, dz: -I, seed: seedOf() });
        got++;
        break;
      }
    }
  }
  for (const gw of allDecks) {
    if (gw.kind !== "gangway") continue;
    const ends: Vec[] = [-1, 1].map((e) => ({ x: gw.centre.x + gw.axis.x * gw.halfAlong * e, z: gw.centre.z + gw.axis.z * gw.halfAlong * e }));
    // The head is the end that meets an apron or a pier.
    const meets = (c: Vec): number => allDecks.reduce((m, d) => (d.kind === "apron" || d.kind === "pier" || d.kind === "wharf" ? Math.min(m, separation(post(c, 0.2), rectOf(d.centre, d.axis, d.halfAlong, d.halfAcross))) : m), 1e9);
    const head = (ends[0] as Vec);
    const other = (ends[1] as Vec);
    const e = meets(head) <= meets(other) ? head : other;
    const inward = e === head ? 1 : -1;
    const side = { x: -gw.axis.z, z: gw.axis.x };
    let put = false;
    for (const along of [1.4, 0.9, 2.2]) {
      for (const lat of [gw.halfAcross + 0.7, -(gw.halfAcross + 0.7)]) {
        const c = { x: e.x - gw.axis.x * inward * along + side.x * lat, z: e.z - gw.axis.z * inward * along + side.z * lat };
        if (!lampFree(c) || !clearOfWalls(c) || !allDecks.some((d) => (d.kind === "apron" || d.kind === "pier" || d.kind === "wharf") && contains(rectOf(d.centre, d.axis, d.halfAlong, d.halfAcross), c, 0))) continue;
        lights.push({ kind: "pier lamp", x: c.x, z: c.z, height: 2.4, dx: -side.x * (lat > 0 ? 1 : -1), dz: -side.z * (lat > 0 ? 1 : -1), seed: seedOf() });
        put = true;
        break;
      }
      if (put) break;
    }
  }

  // ---- The sites kept for what a later stage builds: the passenger depot and the beach park on the downtown's cove strip, the Coast Guard's on the other, the marina's shore, the boatyard's.
  for (const cs of zones.coves) {
    if (cs.bank === D) {
      const z0 = zOf(site, D, cs.d0 + 20);
      const z1 = zOf(site, D, cs.d0 + 76);
      const lo = Math.min(z0, z1);
      const hi = Math.max(z0, z1);
      const xr = Math.min(cs.x1 - 4, cs.x1);
      sites.push({ use: "passenger depot", x0: xr - 22, x1: xr - 4, z0: lo, z1: hi });
      const shoreX = Math.max(shoreAt(site, lo), shoreAt(site, hi)) + 10;
      if (xr - 22 - 8 - shoreX >= 12) sites.push({ use: "beach park", x0: shoreX, x1: xr - 22 - 8, z0: lo, z1: hi });
    } else {
      // The Coast Guard's station stands on a block of the layout's (`guardBlock`); its mark is that block's rectangle with a few metres round it, and there is none where the strip had no room for a station.
      const gb = layout.guardBlock === null || layout.guardBlock === undefined ? null : layout.blocks[layout.guardBlock];
      if (gb !== null && gb !== undefined) {
        const xs = gb.polygon.map((p) => p.x);
        const zs = gb.polygon.map((p) => p.z);
        sites.push({ use: "coast guard", x0: Math.min(...xs) - 4, x1: Math.max(...xs) + 4, z0: Math.min(...zs) - 4, z1: Math.max(...zs) + 4 });
      }
    }
  }
  // What the sites hold, in the history's list: the Coast Guard's station on the north beach (the year of its building) and the south beach's park.
  const station = buildings.find((bd) => bd.kind === "coast guard station");
  if (station !== undefined && sites.some((st) => st.use === "coast guard")) ev(station.era, "The Coast Guard builds its station on the north beach, a boat bay and a launch ramp to the sea and a lookout over the river's mouth.");
  if (sites.some((st) => st.use === "beach park")) ev(Math.min(2018, history.port.year + 75), "The town sets the south beach aside as a park, with a path down to the sand, picnic tables and benches on the lawn.");
  const harbour: Harbour = { boats, slips, floats, gangways, pilings, dolphins: dolphinList, logPond, burner, terminal, fuelFloat, travelLifts, tanks, pads, sites, jetties, jettyNotes: jetPlan.none, lights, events };
  return { harbour, decks };
}

export type { BoatKind, BoatState, Pose };
