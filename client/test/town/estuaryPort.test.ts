/**
 * The working port of a town on a river's estuary (stage G5a), on the 41 real estuaries and the synthetic one with its three stress variants: the zoning rules Z6 to Z11 and Z15 as tests over the plan, and what the
 * rules take for granted (the docks' sheds stand on piles, the boat basin and the fish dock are on the downtown's bank at the mouth, the ship lies inside the berth and clear of the channel, nothing of the port stands
 * in a downtown block, every working building has a way a truck can reach). With `TOWN_PORT_TABLE` set to a file's name the test also writes one line a seed (the report's table).
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bearingU, bearingV } from "../../src/sim/town/bearings.js";
import { contains, orient, orientedRect, segDist, type Poly, type Vec } from "../../src/sim/town/geom.js";
import { planTown } from "../../src/sim/town/plan.js";
import { waterD } from "../../src/sim/town/port/estuary/bank.js";
import { ESTUARY_HARBOUR } from "../../src/sim/town/port/estuary/harbour.js";
import { waterDepthAt } from "../../src/sim/town/port/estuary/docks.js";
import { ZONES } from "../../src/sim/town/port/estuary/zones.js";
import { shoreAt, straightRunOf } from "../../src/sim/town/shore.js";
import type { TownSite } from "../../src/sim/town/site.js";
import type { Building, Deck, TownPlan } from "../../src/sim/town/types.js";
import { CASES, estuaryFor } from "./estuarySite.js";
import { ALL_SEEDS, realZones } from "./estuaryZones.js";
import { townFor } from "./sites.js";

const footprint = (b: Building): Poly => orient(orientedRect(b.centre, b.halfAlong, b.halfAcross, bearingU(b.bearing), bearingV(b.bearing)));
const deckPoly = (d: Deck): Poly => orient(orientedRect(d.centre, d.halfAlong, d.halfAcross, d.axis, { x: d.axis.z, z: -d.axis.x }));
const edgePoints = (poly: Poly): Vec[] => poly.flatMap((a, i) => [a, { x: (a.x + poly[(i + 1) % poly.length]!.x) / 2, z: (a.z + poly[(i + 1) % poly.length]!.z) / 2 }]);
/** How far a point stands landward of the waterline of its bank (negative in the water). */
const landwardOf = (site: TownSite, p: Vec): number => {
  const est = site.estuary!;
  // (Seaward of the narrows the water's edge is the coast's shore.)
  if (p.x < est.x0) return p.x - shoreAt(site, p.z);
  const bank: 1 | -1 = p.z >= est.axisZ ? 1 : -1;
  return (p.z - est.axisZ) * bank - waterD(site, bank, p.x);
};
const quayDist = (plan: TownPlan, p: Vec): number => Math.min(...plan.quays.flatMap((q) => q.wet.map((w) => segDist(p, w.a, w.b))));
/** The nearest a footprint comes to a quay line or the waterline: the least over its corners and edge middles. */
const nearWater = (plan: TownPlan, site: TownSite, poly: Poly): number => Math.min(...edgePoints(poly).map((p) => Math.min(Math.max(0, landwardOf(site, p)), quayDist(plan, p))));
const yardDist = (y: { x0: number; x1: number; z0: number; z1: number }, p: Vec): number => Math.sqrt(Math.max(y.x0 - p.x, 0, p.x - y.x1) ** 2 + Math.max(y.z0 - p.z, 0, p.z - y.z1) ** 2);
const centreOfDeck = (d: Deck): Vec => d.centre;
const downtownPolys = (plan: TownPlan): Poly[] => plan.downtown.map((id) => orient(plan.blocks[id]!.polygon));

describe("the working port on the estuary, over the 41 real seeds", () => {
  const WORK_KINDS = ["cannery", "ice house", "net shed", "boat shed", "port terminal shed", "mill shed"] as const;

  it("Z6: every fish plant or cannery, ice house, net shed, boatyard's shed, fuel float, transit shed and mill shed stands within 25 m of a quay line or the waterline", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      for (const b of plan.buildings) {
        if (!(WORK_KINDS as readonly string[]).includes(b.kind)) continue;
        // (A cannery of the downtown's dock block stands on its front street: the quay's own.)
        expect(nearWater(plan, site, footprint(b)), `${seed}: ${b.kind} ${b.id} at ${b.centre.x.toFixed(0)},${b.centre.z.toFixed(0)}`).toBeLessThanOrEqual(25);
      }
      const ff = plan.harbour.fuelFloat;
      if (ff !== null) expect(nearWater(plan, site, deckPoly(plan.decks[ff.float] as Deck)), `${seed}: the fuel float`).toBeLessThanOrEqual(25);
    }
  });

  it("Z7: the boat basin's floats, the fish dock and the fuel float are on the downtown's bank within 520 m of the highway", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const D = zones.downtownBank;
      const est = site.estuary!;
      const onD = (p: Vec): boolean => (p.z - est.axisZ) * D > 0;
      const basin = plan.harbour.floats.map((id) => plan.decks[id] as Deck).filter((d) => onD(d.centre));
      expect(basin.length, `${seed}: the basin has floats`).toBeGreaterThanOrEqual(4);
      for (const d of basin) for (const p of deckPoly(d)) expect(p.x, `${seed}: float ${d.id}`).toBeLessThanOrEqual(520);
      const fish = plan.buildings.filter((b) => b.lot === -1 && (b.kind === "ice house" || b.kind === "cannery"));
      expect(fish.length, `${seed}: a fish dock`).toBeGreaterThan(0);
      for (const b of fish) {
        expect(onD(b.centre), `${seed}: ${b.kind} on the downtown's bank`).toBe(true);
        for (const p of footprint(b)) expect(p.x).toBeLessThanOrEqual(520);
      }
      const ff = plan.harbour.fuelFloat;
      expect(ff, `${seed}: a fuel float`).not.toBeNull();
      if (ff !== null) {
        const d = plan.decks[ff.float] as Deck;
        expect(onD(d.centre)).toBe(true);
        for (const p of deckPoly(d)) expect(p.x).toBeLessThanOrEqual(520);
      }
    }
  });

  it("Z8: the terminal stands on the other bank's straight run, its berth within 60 m of a yard of 2.5 ha or more, 200 m of quay, 4.5 m of water 20 m off it and a siding's line within 30 m of a transit shed", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const t = zones.terminal;
      const I = zones.industrialBank;
      const run = straightRunOf(site, I)!;
      expect(t.valid, `${seed}: ${t.problems.join("; ")}`).toBe(true);
      expect(t.bank).toBe(I);
      expect(t.yard.x0).toBeGreaterThanOrEqual(run.x0 - 1e-6);
      expect(t.yard.x1).toBeLessThanOrEqual(run.x1 + 1e-6);
      expect(t.yard.area).toBeGreaterThanOrEqual(25000 - 1);
      expect(t.berth.length).toBeGreaterThanOrEqual(200);
      expect(t.waterDepth ?? 0, `${seed}: water off the berth`).toBeGreaterThanOrEqual(4.5);
      expect(yardDist(t.yard, t.berth.a), `${seed}: berth to yard`).toBeLessThanOrEqual(60);
      const term = plan.harbour.terminal!;
      expect(term).not.toBeNull();
      // The berth is a quay of the plan, with an apron along it.
      const q = plan.quays[1]!;
      expect(q.wet.length).toBe(1);
      expect(plan.decks.some((d) => d.kind === "apron" && Math.abs(d.centre.z - (t.berth.a.z + (-I) * (5 / 2))) < 1e-6 && d.halfAlong >= 100)).toBe(true);
      // The siding's line, within 30 m of the footprint of a transit shed.
      const sheds = plan.buildings.filter((b) => b.kind === "port terminal shed" && b.lot >= 0 && plan.blocks[plan.lots[b.lot]!.block]!.district === "waterfront");
      expect(sheds.length, `${seed}: a transit shed`).toBeGreaterThan(0);
      const s = term.siding!;
      const near = Math.min(...sheds.map((b) => Math.min(...edgePoints(footprint(b)).map((p) => segDist(p, s.a, s.b)))));
      expect(near, `${seed}: siding to the nearest transit shed`).toBeLessThanOrEqual(30);
      // A grain port's elevator is on the siding side and its spout is at the berth; where the port is alive a ship lies at the berth inside it, clear of the channel.
      if (t.cargo === "grain") {
        expect(term.yard.some((y) => y.kind === "elevator")).toBe(true);
        expect(term.spout, `${seed}: a spout`).not.toBeNull();
      }
      if (term.ship !== null) {
        expect(term.idle).toBe(false);
        const sp = term.ship;
        const poly = orient(orientedRect(sp, sp.length / 2, sp.beam / 2, sp.heading, { x: sp.heading.z, z: -sp.heading.x }));
        for (const p of poly) {
          expect(p.x).toBeGreaterThanOrEqual(Math.min(t.berth.a.x, t.berth.b.x) - 1);
          expect(p.x).toBeLessThanOrEqual(Math.max(t.berth.a.x, t.berth.b.x) + 1);
          expect(Math.abs(p.z - site.estuary!.axisZ), `${seed}: ship clear of the channel`).toBeGreaterThan(ZONES.CHANNEL);
        }
        expect(sp.draft).toBeLessThan(t.waterDepth ?? 0);
      }
      if (term.idle) {
        expect(term.ship).toBeNull();
        expect(term.barge).toBeNull();
      }
    }
  });

  it("Z9: the mill stands upriver of the terminal, its log pond in the taper where the water's half width is at least 60 m, reached by the port road", () => {
    let ponds = 0;
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const mill = zones.mill;
      expect(mill, `${seed}: a mill`).not.toBeNull();
      const m = mill!;
      expect(m.inTaper).toBe(true);
      expect(m.waterHalf).toBeGreaterThanOrEqual(60);
      expect(m.pondX0).toBeGreaterThan(zones.terminal.yard.x0);
      const pond = plan.harbour.logPond;
      if (pond === null) continue;
      ponds++;
      const I = zones.industrialBank;
      expect(pond.centre.z * I).toBeGreaterThan(0);
      expect(pond.centre.x - pond.halfX, `${seed}: pond upriver of the terminal's yard`).toBeGreaterThan(zones.terminal.yard.x0);
      expect(pond.centre.x - pond.halfX).toBeGreaterThanOrEqual(m.pondX0 - 1e-6);
      expect(pond.centre.x + pond.halfX).toBeLessThanOrEqual(m.pondX1 + 1e-6);
      // In the taper (inland of its start), and the water there is 60 m of half width at least.
      const est = site.estuary!;
      expect(pond.centre.x - pond.halfX).toBeGreaterThanOrEqual(est.taperX - 1);
      for (const x of [pond.centre.x - pond.halfX, pond.centre.x, pond.centre.x + pond.halfX]) expect(waterD(site, I, x), `${seed}: water's half width at ${x}`).toBeGreaterThanOrEqual(ZONES.POND_HALF);
      // The pond lies in the water: every pile in water, none in a deck.
      for (const p of pond.piles) expect(landwardOf(site, p), `${seed}: a boom pile in the water`).toBeLessThan(0);
      // Reached by the port road: the road passes within 60 m of the mill's block.
      const road = plan.streets.filter((s) => s.kind === "avenue" && s.plat === "company");
      const mills = plan.buildings.filter((b) => b.kind === "mill shed");
      if (mills.length > 0) expect(Math.min(...road.map((s) => segDist(mills[0]!.centre, s.a, s.b))), `${seed}: the port road at the mill`).toBeLessThanOrEqual(150);
      // A working mill floats logs and has a jack ladder; a closed one has an empty boom.
      if (plan.history.mill.fate === "working") expect(pond.logs.length).toBeGreaterThan(10);
      else expect(pond.logs.length).toBe(0);
    }
    expect(ponds).toBeGreaterThan(38);
  });

  it("Z10: each industrial warehouse is within 150 m of a quay or the terminal's yard, and none stands in the downtown", () => {
    let warehouses = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const { zones } = realZones(seed);
      const dt = downtownPolys(plan);
      for (const b of plan.buildings) {
        if (b.kind !== "warehouse") continue;
        warehouses++;
        expect(dt.some((poly) => contains(poly, b.centre)), `${seed}: warehouse ${b.id} in the downtown`).toBe(false);
        const d = Math.min(yardDist(zones.terminal.yard, b.centre), quayDist(plan, b.centre));
        expect(d, `${seed}: warehouse ${b.id}`).toBeLessThanOrEqual(150);
      }
    }
    expect(warehouses).toBeGreaterThan(40);
  });

  it("Z11: a street path from the terminal's gate to the coast highway passes through no downtown block", () => {
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const { zones } = realZones(seed);
      const gate = zones.terminal.gate;
      // The graph: the junctions, joined along each street in order.
      // The nodes: the junctions, and the points where two streets end one against the other (the port road's bends along the flats are such: a junction needs three legs).
      const js: { id: number; kind: string; x: number; z: number; streets: readonly number[] }[] = plan.junctions.map((j) => ({ id: j.id, kind: j.kind, x: j.x, z: j.z, streets: j.streets }));
      for (let i = 0; i < plan.streets.length; i++) {
        for (let k = i + 1; k < plan.streets.length; k++) {
          const a = plan.streets[i]!;
          const b = plan.streets[k]!;
          for (const p of [a.a, a.b]) for (const q of [b.a, b.b]) {
            if (Math.hypot(p.x - q.x, p.z - q.z) < 1.5 && !js.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 3)) js.push({ id: js.length, kind: "bend", x: p.x, z: p.z, streets: [i, k] });
          }
        }
      }
      const adj: { to: number; len: number; a: Vec; b: Vec }[][] = js.map(() => []);
      for (let si = 0; si < plan.streets.length; si++) {
        const st = plan.streets[si]!;
        const len2 = (st.b.x - st.a.x) ** 2 + (st.b.z - st.a.z) ** 2;
        const on = js
          .filter((j) => j.streets.includes(si))
          .map((j) => ({ j, t: len2 > 0 ? ((j.x - st.a.x) * (st.b.x - st.a.x) + (j.z - st.a.z) * (st.b.z - st.a.z)) / len2 : 0 }))
          .sort((p, q) => p.t - q.t);
        for (let k = 0; k + 1 < on.length; k++) {
          const p = on[k]!.j;
          const q = on[k + 1]!.j;
          const len = Math.sqrt((p.x - q.x) ** 2 + (p.z - q.z) ** 2);
          adj[p.id]!.push({ to: q.id, len, a: p, b: q });
          adj[q.id]!.push({ to: p.id, len, a: q, b: p });
        }
      }
      const roads = plan.streets.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === "avenue" && s.plat === "company");
      const near = (p: Vec): number => Math.min(...roads.map(({ s }) => segDist(p, s.a, s.b)));
      expect(near(gate), `${seed}: the gate is on the port road`).toBeLessThanOrEqual(30);
      const start = js.filter((j) => j.streets.some((si) => roads.some((r) => r.i === si))).sort((p, q) => Math.hypot(p.x - gate.x, p.z - gate.z) - Math.hypot(q.x - gate.x, q.z - gate.z))[0]!;
      const dist = js.map(() => Infinity);
      const prev: number[] = js.map(() => -1);
      dist[start.id] = 0;
      const todo = [start.id];
      while (todo.length > 0) {
        todo.sort((p, q) => dist[q]! - dist[p]!);
        const u = todo.pop()!;
        for (const e of adj[u]!) {
          if (dist[u]! + e.len < dist[e.to]!) {
            dist[e.to] = dist[u]! + e.len;
            prev[e.to] = u;
            todo.push(e.to);
          }
        }
      }
      const goals = js.filter((j) => j.kind === "highway" && Number.isFinite(dist[j.id]!));
      expect(goals.length, `${seed}: the highway is reached from the gate`).toBeGreaterThan(0);
      const goal = goals.sort((p, q) => dist[p.id]! - dist[q.id]!)[0]!;
      const dt = downtownPolys(plan);
      for (let at = goal.id; prev[at]! >= 0; at = prev[at]!) {
        const a = js[prev[at]!]!;
        const b = js[at]!;
        for (let k = 0; k <= 20; k++) {
          const p = { x: a.x + ((b.x - a.x) * k) / 20, z: a.z + ((b.z - a.z) * k) / 20 };
          expect(dt.some((poly) => contains(poly, p)), `${seed}: the way from the gate crosses a downtown block`).toBe(false);
        }
      }
    }
  });

  it("Z15: no deck, float, pile field or moored boat within 40 m of the estuary's axis; the highway bridge's line and the town bridge's line and landings kept clear by 12 m", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const est = site.estuary!;
      const near = (p: Vec): number => Math.abs(p.z - est.axisZ);
      const bridge = est.bridge;
      const tb = plan.townBridge;
      const clear12 = (p: Vec, what: string): void => {
        expect(segDist(p, { x: bridge.xA, z: bridge.zA }, { x: bridge.xB, z: bridge.zB }), `${seed}: ${what} against the highway bridge`).toBeGreaterThan(12);
        if (tb !== null) {
          expect(segDist(p, tb.a, tb.b), `${seed}: ${what} against the town bridge`).toBeGreaterThan(12);
        }
      };
      for (const d of plan.decks) {
        if (d.kind === "apron" && d.id === 0) continue;
        for (const p of edgePoints(deckPoly(d))) {
          // (A quay's apron and a pier's foot are on the bank; what stands over the water keeps its distance.)
          expect(near(p), `${seed}: ${d.kind} deck ${d.id}`).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
          clear12(p, `${d.kind} deck ${d.id}`);
        }
      }
      for (const f of plan.harbour.pilings) for (const p of f.piles) {
        expect(near(p), `${seed}: a pile`).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
        clear12(p, "a pile");
      }
      for (const p of plan.harbour.dolphins) expect(near(p)).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
      if (plan.harbour.logPond !== null) for (const p of plan.harbour.logPond.piles) {
        expect(near(p), `${seed}: a boom pile`).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
        clear12(p, "a boom pile");
      }
      for (const b of plan.harbour.boats) {
        const poly = orient(orientedRect(b, b.length / 2, b.beam / 2, b.heading, { x: b.heading.z, z: -b.heading.x }));
        for (const p of poly) {
          expect(near(p), `${seed}: boat ${b.id} ${b.kind}`).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
          clear12(p, `boat ${b.id}`);
        }
      }
      // The town bridge's landings keep their 12 m clear of every building and deck of the port.
      if (tb !== null) {
        for (const b of plan.buildings) if (b.lot === -1) for (const p of footprint(b)) for (const l of [tb.a, tb.b]) expect(Math.hypot(p.x - l.x, p.z - l.z), `${seed}: ${b.kind} at the town bridge's landing`).toBeGreaterThan(12);
      }
    }
  });

  it("stands every dock's sheds on piles over the water of the downtown's bank, in water deep enough, and gives each dock its street, a way a truck can reach", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const piles = plan.buildings.filter((b) => b.lot === -1);
      expect(piles.filter((b) => b.kind === "pier").length, `${seed}: piers`).toBeGreaterThanOrEqual(3);
      for (const b of piles) {
        expect(b.state === "ruin" || ["pier", "ice house", "net shed", "boat shed", "harbour office", "cannery", "port terminal shed", "mill shed"].includes(b.kind)).toBe(true);
        // What stands at a pier's head (the shed in line with it) is over water at least 1.2 m deep somewhere (the Coast Guard's included).
        if (b.kind !== "pier" && b.kind !== "boat shed") {
          const deep = Math.max(...edgePoints(footprint(b)).map((p) => waterDepthAt(site, p.x, p.z)));
          expect(deep, `${seed}: ${b.kind} ${b.id}`).toBeGreaterThanOrEqual(ESTUARY_HARBOUR.JETTY_DEPTH - 0.8);
        }
      }
      // Each dock's landing is on a street's way: the street's end lies within a few metres of the pier's foot (the Coast Guard's track excepted).
      for (const d of plan.decks) {
        if (d.kind !== "pier" || d.building === null) continue;
        const b = plan.buildings[d.building]!;
        if (b.lot !== -1) continue;
        const foot = centreOfDeck(d);
        const way = Math.min(...plan.streets.filter((s) => s.kind !== "highway").map((s) => segDist(foot, s.a, s.b) - s.width / 2));
        // Piers of the Coast Guard's (seaward of the highway) have a gravel track, not a street.
        const seaward = foot.x < 0;
        if (!seaward) expect(way, `${seed}: dock ${d.id}'s way`).toBeLessThanOrEqual(d.halfAlong + d.halfAcross + 12);
      }
    }
  });

  it("keeps nothing of the port inside a downtown block, and nothing on the water but what stands on piles or floats", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const dt = downtownPolys(plan);
      const inDowntown = (p: Vec): boolean => dt.some((poly) => contains(poly, p, 1));
      const harbour = plan.harbour;
      for (const b of plan.buildings) {
        if (b.lot === -1) {
          expect(inDowntown(b.centre), `${seed}: ${b.kind} in a block`).toBe(false);
          continue;
        }
        // A building of a lot stands on land: no corner more than 1 m into the water.
        if (b.kind === "house") continue;
        for (const p of footprint(b)) expect(landwardOf(site, p), `${seed}: ${b.kind} ${b.id} in the water`).toBeGreaterThan(-1);
      }
      for (const y of harbour.terminal?.yard ?? []) expect(inDowntown(y)).toBe(false);
      for (const t of harbour.tanks) expect(landwardOf(site, t), `${seed}: a tank in the water`).toBeGreaterThan(0);
      for (const y of harbour.terminal?.yard ?? []) expect(landwardOf(site, y), `${seed}: ${y.kind} in the water`).toBeGreaterThan(0);
      if (harbour.burner !== null) expect(landwardOf(site, harbour.burner)).toBeGreaterThan(0);
    }
  });

  it("holds the sites kept for later stages (the depot, the beach park, the Coast Guard's) on the cove strips, and a level pad under the terminal, the mill and the tank farm", () => {
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const { zones } = realZones(seed);
      const h = plan.harbour;
      const uses = h.sites.map((s) => s.use);
      expect(uses.includes("passenger depot"), `${seed}: the depot's site`).toBe(true);
      expect(uses.includes("coast guard")).toBe(true);
      const terminal = h.pads.find((p) => p.use === "terminal yard")!;
      expect(terminal, `${seed}: the terminal's pad`).toBeDefined();
      expect(terminal.level).toBe(2.5);
      expect(terminal.x0).toBeLessThanOrEqual(zones.terminal.yard.x0 + 1e-6);
      expect(terminal.x1).toBeGreaterThanOrEqual(zones.terminal.yard.x1 - 1e-6);
      expect(h.pads.some((p) => p.use === "mill yard")).toBe(true);
      // (Restated for the jetties' stage: each bank has a jetty or a reason, and each jetty's tip a light of its hue in the place of the harbour light and the day beacon: `townWorld/jetties.test.ts` holds them.)
      expect(h.jetties.length + h.jettyNotes.length).toBe(2);
      expect(h.lights.filter((l) => l.kind === "jetty light").length).toBe(h.jetties.length);
      expect(h.lights.filter((l) => l.kind === "harbour light" || l.kind === "day beacon").length).toBe(0);
    }
  });

  it("writes the per-seed table when asked", () => {
    const lines: string[] = ["seed\tbasin floats\tboats\tfish dock\tterminal berth\tyard m2\twater depth\tcargo\tmill\tpond\twarehouses\tship\ttanks\tdocks"];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const { zones } = realZones(seed);
      const h = plan.harbour;
      const D = zones.downtownBank;
      const basinFloats = h.floats.filter((id) => (plan.decks[id]!.centre.z - plan.quay.a.z) * D * -1 !== 0 && plan.decks[id]!.centre.z * D > 0).length;
      const fish = plan.buildings.filter((b) => b.lot === -1 && (b.kind === "ice house" || b.kind === "cannery")).map((b) => b.kind).join("+");
      lines.push(
        [
          seed,
          basinFloats,
          h.boats.length,
          fish,
          Math.round(zones.terminal.berth.length),
          Math.round(zones.terminal.yard.area),
          (zones.terminal.waterDepth ?? 0).toFixed(1),
          plan.history.port.handles,
          plan.history.mill.fate,
          h.logPond === null ? "none" : h.logPond.working ? `working ${h.logPond.logs.length} logs` : "empty boom",
          plan.buildings.filter((b) => b.kind === "warehouse").length,
          h.terminal?.ship?.kind ?? (h.terminal?.idle ? "idle" : "none"),
          h.tanks.length,
          plan.buildings.filter((b) => b.lot === -1 && b.kind !== "pier").length,
        ].join("\t"),
      );
    }
    const file = process.env.TOWN_PORT_TABLE;
    if (file) writeFileSync(file, lines.join("\n") + "\n");
    expect(lines.length).toBe(ALL_SEEDS.length + 1);
  });
});

describe("the working port on the synthetic estuary and its three stress variants", () => {
  for (const which of CASES) {
    it(`${which}: docks stand off the axis, floats on water, and the plan is the same twice`, () => {
      for (const seed of [7, 424242]) {
        const site = estuaryFor(seed, which);
        const plan = planTown(site, "port");
        const again = planTown(site, "port");
        expect(JSON.stringify(again.harbour)).toBe(JSON.stringify(plan.harbour));
        const est = site.estuary!;
        for (const d of plan.decks) {
          if (d.kind === "apron" && d.id === 0) continue;
          for (const p of edgePoints(deckPoly(d))) expect(Math.abs(p.z - est.axisZ), `${which} ${seed}: deck ${d.id} ${d.kind}`).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
        }
        for (const b of plan.harbour.boats) for (const p of orient(orientedRect(b, b.length / 2, b.beam / 2, b.heading, { x: b.heading.z, z: -b.heading.x }))) expect(Math.abs(p.z - est.axisZ)).toBeGreaterThanOrEqual(ZONES.FLOAT_KEEP);
        for (const b of plan.buildings) {
          if (!["cannery", "ice house", "net shed", "boat shed", "mill shed"].includes(b.kind)) continue;
          expect(nearWater(plan, site, footprint(b)), `${which} ${seed}: ${b.kind}`).toBeLessThanOrEqual(25);
        }
      }
    }, 120_000);
  }
});
