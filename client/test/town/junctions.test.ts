import { describe, expect, it } from "vitest";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import {
  CROSSWALK_WIDTH,
  NO_PARK_CROSSWALK,
  NO_PARK_STOP,
  RADIUS_HIGHWAY,
  RADIUS_MAIN,
  RADIUS_STREET,
  RAIL_STOP_LINE,
  SHARP_SKEW,
  SQUARE_SKEW,
  STOP_LINE_GAP,
  UNMARKED_CROSSWALK,
  hasPavement,
  stopSignSpot,
} from "../../src/sim/town/junctions.js";
import { CURB_FACE, RAMP_RUN, RAMP_SLOPE, RAMP_WIDTH, REACH_MAX, areaOf, onLeg, pavementPolygon, polygonsOverlap, rampsOf } from "../../src/sim/town/junctionShape.js";
import { segDist } from "../../src/sim/town/geom.js";
import type { Junction, JunctionLeg, TownPlan } from "../../src/sim/town/types.js";
import { SEEDS, townFor } from "./sites.js";

const GRID = ["street", "avenue", "main"];
// The road inland (a `route` street) is as heavy as the highway it leaves: a street that meets it stops.
const weight = (k: string): number => (k === "highway" || k === "route" ? 5 : k === "main" ? 4 : k === "avenue" ? 3 : 1);

/** The pairs of grid streets that meet: their centre lines cross, or one ends within the other's right of way (found here from the plan's streets, apart from the finder). */
function meetings(plan: TownPlan): { ids: [number, number]; x: number; z: number }[] {
  const grid = plan.streets.filter((s) => GRID.includes(s.kind));
  const out: { ids: [number, number]; x: number; z: number }[] = [];
  for (let i = 0; i < grid.length; i++) {
    for (let j = i + 1; j < grid.length; j++) {
      const a = grid[i] as (typeof grid)[number];
      const b = grid[j] as (typeof grid)[number];
      const ax = a.b.x - a.a.x;
      const az = a.b.z - a.a.z;
      const bx = b.b.x - b.a.x;
      const bz = b.b.z - b.a.z;
      const la = Math.sqrt(ax * ax + az * az);
      const lb = Math.sqrt(bx * bx + bz * bz);
      const den = (ax * bz - az * bx) / (la * lb);
      if (Math.abs(den) < 0.17) continue;
      const ti = ((b.a.x - a.a.x) * bz - (b.a.z - a.a.z) * bx) / (ax * bz - az * bx);
      const tj = ((b.a.x - a.a.x) * az - (b.a.z - a.a.z) * ax) / (ax * bz - az * bx);
      if (ti * la < -(b.width / 2 + 0.8) || ti * la > la + b.width / 2 + 0.8 || tj * lb < -(a.width / 2 + 0.8) || tj * lb > lb + a.width / 2 + 0.8) continue;
      out.push({ ids: [a.id, b.id], x: a.a.x + ax * ti, z: a.a.z + az * ti });
    }
  }
  return out;
}

const paved = (plan: TownPlan): Junction[] => plan.junctions.filter(hasPavement);

describe("junctions: the plan's records", () => {
  it("has exactly one junction for every meeting of streets, and every street's end on the highway is in one, over forty seeds", () => {
    let pairs = 0;
    let ends = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const hwSegs = plan.streets.filter((q) => q.kind === "highway");
      for (const { ids: [a, b], x, z } of meetings(plan)) {
        // A meeting at the highway's own edge is the highway junction's (below).
        if (Math.min(...hwSegs.map((h) => segDist({ x, z }, h.a, h.b))) <= ROAD_BED_HALF + 14) continue;
        // The junction at the place where the two streets' centre lines meet (a compound junction may hold more streets, and its middle is within its pavement).
        const holding = paved(plan).filter((j) => j.streets.includes(a) && j.streets.includes(b) && Math.min(...j.legs.map((l) => Math.sqrt((l.x - x) * (l.x - x) + (l.z - z) * (l.z - z)))) < 45);
        expect(holding.length, `seed ${seed}: streets ${a} and ${b} meet`).toBe(1);
        pairs++;
      }
      const hw = plan.streets.filter((s) => s.kind === "highway");
      for (const st of plan.streets.filter((q) => GRID.includes(q.kind))) {
        for (const e of [st.a, st.b]) {
          if (Math.min(...hw.map((h) => segDist(e, h.a, h.b))) > ROAD_BED_HALF + 3) continue;
          expect(paved(plan).some((j) => j.kind === "highway" && j.streets.includes(st.id)), `seed ${seed}: street ${st.id} ends on the highway`).toBe(true);
          ends++;
        }
      }
      // No street is in two junctions that share its length: each street's junctions are in order and leave a strip between.
    }
    expect(pairs).toBeGreaterThan(500);
    // (The estuary town's streets that end on the highway are the road inland, the port road and the highway strip's streets: about two a world, 85 in the forty; the cove's town's grid ended on it five a world.)
    expect(ends).toBeGreaterThan(70);
  });

  it("keeps each leg's parts in order and no finite number out of range: legs counter-clockwise, mouths at least the bands, no NaN", () => {
    for (const seed of SEEDS) {
      for (const j of paved(townFor(seed).plan)) {
        const dirs = j.legs.map((l) => Math.atan2(l.dz, l.dx));
        // Counter-clockwise: the turn from each leg to the next is positive and they close one full turn.
        let turn = 0;
        for (let i = 0; i < dirs.length; i++) {
          let d = (dirs[(i + 1) % dirs.length] as number) - (dirs[i] as number);
          while (d <= 0) d += Math.PI * 2;
          turn += d;
        }
        expect(Math.abs(turn - Math.PI * 2), `seed ${seed} junction ${j.id}`).toBeLessThan(1e-6);
        for (const l of j.legs) {
          for (const v of [l.mouth, l.bandLeft, l.bandRight, l.x, l.z, l.dx, l.dz, l.from, l.to]) expect(Number.isFinite(v)).toBe(true);
          expect(l.mouth).toBeGreaterThanOrEqual(Math.max(l.bandLeft, l.bandRight) - 1e-9);
          expect(l.mouth).toBeGreaterThanOrEqual(l.from - 1e-9);
          expect(Math.abs(Math.sqrt(l.dx * l.dx + l.dz * l.dz) - 1)).toBeLessThan(1e-9);
          if (!l.engine) expect(l.mouth, `seed ${seed} junction ${j.id}: a leg shorter than its mouth`).toBeLessThan(l.to);
        }
      }
    }
  });

  it("gives every curb return its radius by which streets meet (3.0, 6.1, 9.1 m at a square corner), tangent to both curbs", () => {
    let arcs = 0;
    let square = 0;
    for (const seed of SEEDS) {
      for (const j of paved(townFor(seed).plan)) {
        for (const k of j.corners) {
          if (k.shape !== "arc" || k.c === null || k.v === null) continue;
          const a = j.legs[k.from] as JunctionLeg;
          const b = j.legs[k.to] as JunctionLeg;
          // Where two junctions lie so close that their returns would meet (`tight`), every corner takes the 10 ft radius.
          const nominal = j.tight ? RADIUS_STREET : a.engine || b.engine ? RADIUS_HIGHWAY : weight(a.kind) > 1 || weight(b.kind) > 1 ? RADIUS_MAIN : RADIUS_STREET;
          expect(k.nominal).toBe(nominal);
          // Tangent to both curbs: the centre is the radius from each curb line, and the tangent points lie on the curbs and a radius from the centre.
          const da = (k.c.x - a.x) * -a.dz + (k.c.z - a.z) * a.dx - a.half;
          const db = -((k.c.x - b.x) * -b.dz + (k.c.z - b.z) * b.dx) - b.half;
          expect(Math.abs(da - k.radius), `seed ${seed} junction ${j.id}`).toBeLessThan(1e-6);
          expect(Math.abs(db - k.radius), `seed ${seed} junction ${j.id}`).toBeLessThan(1e-6);
          for (const t of [k.ta, k.tb]) expect(Math.abs(Math.sqrt((t.x - k.c.x) * (t.x - k.c.x) + (t.z - k.c.z) * (t.z - k.c.z)) - k.radius)).toBeLessThan(1e-6);
          expect(Math.abs((k.ta.x - k.c.x) * a.dx + (k.ta.z - k.c.z) * a.dz)).toBeLessThan(1e-6);
          expect(Math.abs((k.tb.x - k.c.x) * b.dx + (k.tb.z - k.c.z) * b.dz)).toBeLessThan(1e-6);
          expect(k.reach).toBeLessThanOrEqual(REACH_MAX + 1e-9);
          const dot = a.dx * b.dx + a.dz * b.dz;
          if (Math.abs(dot) < 0.005) {
            expect(Math.abs(k.radius - nominal) / nominal, `seed ${seed} junction ${j.id}: a square corner's radius`).toBeLessThan(0.01);
            square++;
          }
          arcs++;
        }
      }
    }
    expect(arcs).toBeGreaterThan(1000);
    expect(square).toBeGreaterThan(500);
  });

  it("decides control as the research decides it: none on quiet crossings, STOP on the minor legs only, all-way at one or two corners of the core, never a signal", () => {
    let none = 0;
    let stop = 0;
    let allWay = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      let ways = 0;
      for (const j of paved(plan)) {
        const heavy = Math.max(...j.legs.map((l) => (l.engine ? 5 : weight(l.kind))));
        const stopping = j.legs.filter((l) => l.stops);
        expect(["none", "stop", "all-way"]).toContain(j.control);
        for (const l of j.legs) {
          expect(l.stops === (l.stopLine !== null)).toBe(true);
          if (l.engine || l.closed) expect(l.stops).toBe(false);
        }
        if (j.control === "none") {
          expect(stopping.length).toBe(0);
          // Quiet: streets of one weight meeting square, no tee (whose stem stops).
          expect(new Set(j.legs.map((l) => weight(l.kind))).size).toBe(1);
          expect(j.kind === "tee" && j.legacy === null).toBe(false);
          // (A `bend` is where the road inland turns between two of its segments, no crossing: the square rule is for crossings.)
          if (j.legacy === null && j.kind !== "bend") expect(j.skew).toBeLessThanOrEqual(SQUARE_SKEW + 1e-9);
          none++;
        } else if (j.control === "all-way") {
          expect(j.core).toBe(true);
          expect(stopping.length).toBe(j.legs.filter((l) => !l.engine).length);
          ways++;
          allWay++;
        } else {
          expect(stopping.length).toBeGreaterThan(0);
          for (const l of stopping) {
            const w = weight(l.kind);
            // The minor street stops: a lighter street, or an equal one that is a tee's stem or the lesser street of a skew or of a marked crossing.
            expect(w < heavy || (w === heavy && (j.legs.indexOf(l) === j.stem || j.kind === "skew" || j.civic))).toBe(true);
          }
          stop++;
        }
        // A residential street meeting the main street, the avenue or the highway stops.
        if (heavy >= 3) for (const l of j.legs) if (!l.engine && weight(l.kind) < heavy && !l.closed) expect(l.stops, `seed ${seed} junction ${j.id}`).toBe(true);
      }
      expect(ways).toBeLessThanOrEqual(2);
    }
    console.log(`control over ${SEEDS.length} seeds: ${none} uncontrolled, ${stop} STOP, ${allWay} all-way, no signals`);
    expect(none).toBeGreaterThan(100);
    expect(stop).toBeGreaterThan(300);
    expect(allWay).toBeGreaterThan(40);
  });

  it("puts a stop line the cited distance before its crosswalk, a STOP sign beside the road before them, and holds parking back 20 ft and 30 ft", () => {
    let lines = 0;
    for (const seed of SEEDS) {
      for (const j of paved(townFor(seed).plan)) {
        for (const l of j.legs) {
          const crosswalk = l.marked ? CROSSWALK_WIDTH : UNMARKED_CROSSWALK;
          expect(l.holdBack).toBeGreaterThanOrEqual(crosswalk + NO_PARK_CROSSWALK - 1e-9);
          if (l.stopLine === null) continue;
          // 4 ft (1.22 m) before the crosswalk's far edge, or at least that far from the intersecting roadway with none marked.
          if (l.marked) expect(l.stopLine - (l.mouth + CROSSWALK_WIDTH)).toBeGreaterThanOrEqual(STOP_LINE_GAP - 1e-9);
          else expect(l.stopLine - l.mouth).toBeGreaterThanOrEqual(STOP_LINE_GAP - 1e-9);
          const spot = stopSignSpot(l) as { s: number; lat: number };
          expect(spot.lat).toBeGreaterThan(l.half);
          expect(spot.lat - l.half).toBeCloseTo(0.3, 6);
          expect(spot.s).toBeGreaterThan(l.stopLine);
          // 30 ft on the approach to a STOP sign.
          expect(l.holdBack).toBeGreaterThanOrEqual(spot.s - l.mouth + NO_PARK_STOP - 1e-9);
          lines++;
        }
      }
    }
    expect(lines).toBeGreaterThan(300);
  });

  it("marks crosswalks only on the main street, the avenue, the highway's legs in the core and the school's and hospital's corners, and gives every rebuilt corner ramps", () => {
    let marked = 0;
    let withRamps = 0;
    let without = 0;
    for (const seed of SEEDS) {
      for (const j of paved(townFor(seed).plan)) {
        for (const l of j.legs) {
          const expected = l.engine ? j.core : l.kind === "main" || l.kind === "avenue" || j.civic;
          expect(l.marked, `seed ${seed} junction ${j.id} ${l.kind}`).toBe(expected);
          if (l.marked) marked++;
        }
        // Rebuilt: anything with the main street, the avenue or the highway, the core, the school or the hospital.
        const rebuilt = j.legs.some((l) => l.engine || l.kind === "main" || l.kind === "avenue") || j.core || j.civic;
        if (rebuilt) expect(j.ramps, `seed ${seed} junction ${j.id}`).toBe(true);
        if (j.ramps) withRamps++;
        else {
          without++;
          expect(rebuilt).toBe(false);
        }
        const ramps = rampsOf(j.legs, j.ramps, { marked: CROSSWALK_WIDTH, unmarked: UNMARKED_CROSSWALK });
        // Two ramps (one a crossing direction) for each leg that has a sidewalk: eight at a four-way of streets.
        if (j.ramps && j.legs.length === 4 && j.legs.every((l) => !l.engine && l.walkLeft && l.walkRight && l.curbLeft && l.curbRight)) expect(ramps.length).toBe(8);
        for (const r of ramps) {
          const l = j.legs[r.leg] as JunctionLeg;
          const crosswalk = l.marked ? CROSSWALK_WIDTH : UNMARKED_CROSSWALK;
          // Inside the crosswalk's width, 4 ft wide, falling no more than 8.3 percent.
          expect(r.s0).toBeGreaterThanOrEqual(l.mouth - 1e-9);
          expect(r.s1).toBeLessThanOrEqual(l.mouth + crosswalk + 1e-9);
          expect(r.s1 - r.s0).toBeGreaterThanOrEqual(RAMP_WIDTH - 1e-9);
          expect(CURB_FACE / RAMP_RUN).toBeLessThanOrEqual(RAMP_SLOPE);
        }
      }
    }
    console.log(`crosswalks marked: ${marked}; junctions with ramps ${withRamps}, without ${without}`);
    expect(marked).toBeGreaterThan(50);
    expect(without).toBeGreaterThan(20);
  });

  it("draws no two junction pavements over each other, and no pavement's area is negative or empty", () => {
    for (const seed of SEEDS) {
      const js = paved(townFor(seed).plan).filter((j) => j.legs.length >= 3 || j.kind === "bend");
      const polys = js.map((j) => pavementPolygon(j.legs, j.corners));
      polys.forEach((p, i) => {
        if (p.length >= 3) expect(areaOf(p), `seed ${seed} junction ${js[i]?.id}`).toBeGreaterThan(0);
      });
      for (let a = 0; a < polys.length; a++) for (let b = a + 1; b < polys.length; b++) expect(polygonsOverlap(polys[a] as never, polys[b] as never), `seed ${seed}: junctions ${js[a]?.id} and ${js[b]?.id}`).toBe(false);
    }
  });

  it("closes a leg with a planter for its angle only where two town streets cross within 60 degrees and no highway is in the junction; at the highway every street leg is open and stops", () => {
    let legacy = 0;
    let atHighway = 0;
    let shut = 0;
    for (const seed of SEEDS) {
      for (const j of paved(townFor(seed).plan)) {
        if (j.kind === "highway") {
          // A street meets the highway at whatever angle it has: its legs are open and stop for it, the junction a highway junction with its legs and corners, the highway's two edge legs the only ones that do not stop.
          for (const l of j.legs) {
            expect(l.closed, `seed ${seed} junction ${j.id}`).toBe(false);
            expect(l.stops, `seed ${seed} junction ${j.id}: a street leg stops for the highway`).toBe(!l.engine);
          }
          atHighway++;
          // The one case a leg is still shut here is where two streets that meet each other beside the highway leave no pavement that is one piece: then the lesser of the two is closed, and only that.
          if (j.closed.length > 0) {
            shut++;
            expect(j.streets.filter((id) => (townFor(seed).plan.streets[id] as { kind: string }).kind !== "highway").length, `seed ${seed} junction ${j.id}: a closed leg at the highway`).toBeGreaterThanOrEqual(2);
          } else expect(j.legacy, `seed ${seed} junction ${j.id}`).toBeNull();
          continue;
        }
        if (j.legacy === null) {
          expect(j.closed.length).toBe(0);
          continue;
        }
        legacy++;
        expect(j.skew).toBeGreaterThan(SHARP_SKEW);
        expect(j.closed.length).toBeGreaterThanOrEqual(1);
        expect(j.closed.every((l) => l.closed && !l.stops)).toBe(true);
      }
    }
    expect(legacy).toBeGreaterThan(0);
    // (About three a world on the estuary's highway: 138 in the forty; 300 on the cove's.)
    expect(atHighway).toBeGreaterThan(100);
    console.log(`highway junctions: ${atHighway}, of them with a closed leg: ${shut}`);
    // Rare: two streets meeting each other a few metres from the highway, each at a sharp angle to it.
    expect(shut / atHighway).toBeLessThan(0.02);
  });

  it("brings every street the plan ends on the highway to the bed's edge: the pavement of its junction reaches the edge, or the street has no leg because it lies within 26 degrees of the highway or is a stub", () => {
    let ends = 0;
    let reached = 0;
    let along = 0;
    let stubs = 0;
    let lost = 0;
    let closed = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const hw = plan.streets.filter((s) => s.kind === "highway");
      for (const st of plan.streets.filter((q) => GRID.includes(q.kind))) {
        for (const [end, other] of [[st.a, st.b], [st.b, st.a]] as const) {
          if (Math.min(...hw.map((h) => segDist(end, h.a, h.b))) > ROAD_BED_HALF + 3) continue;
          ends++;
          const j = plan.junctions.find((q) => q.kind === "highway" && q.streets.includes(st.id) && Math.hypot(q.x - end.x, q.z - end.z) < 60);
          expect(j, `seed ${seed}: street ${st.id}'s end is in a highway junction`).toBeDefined();
          const junction = j as Junction;
          const leg = junction.legs.find((l) => !l.engine && l.street === st.id);
          if (leg === undefined) {
            // No leg of its own: a street within 26 degrees of the highway's line (it lies nearly along the edge, and the legs nearly one way lose the lesser), a stub the bed's clearance leaves nothing of, or a street closed at a compound junction.
            const len = Math.hypot(other.x - end.x, other.z - end.z);
            const e = junction.legs.find((l) => l.engine) as JunctionLeg;
            const cos = Math.abs(((other.x - end.x) * e.dx + (other.z - end.z) * e.dz) / len);
            if (junction.closed.some((l) => l.street === st.id)) closed++;
            else if (cos > 0.9) along++;
            else if (len < 40) stubs++;
            else {
              // Two streets nearly one way out of the one junction (within 26 degrees of each other): the lesser is the one lost, and the other carries the junction to the highway.
              expect(junction.legs.some((l) => !l.engine && Math.abs(l.dx * (other.x - end.x) + l.dz * (other.z - end.z)) / len > 0.9), `seed ${seed}: street ${st.id} meets the highway at ${Math.sqrt(1 - cos * cos).toFixed(2)} and has no leg`).toBe(true);
              lost++;
            }
            continue;
          }
          // The junction's pavement reaches the bed: some stretch of its outline, of more than half a metre, lies along the bed's edge (the street's own strip runs on from its mouth to the edge, which the drawing cuts at the bed).
          const edge = junction.legs.find((l) => l.engine) as JunctionLeg;
          const poly = pavementPolygon(junction.legs, junction.corners);
          const onEdge = poly.map((p) => Math.abs((p.x - edge.x) * -edge.dz + (p.z - edge.z) * edge.dx) < 1e-5);
          let longest = 0;
          for (let k = 0; k < poly.length; k++) {
            const p = poly[k] as { x: number; z: number };
            const q = poly[(k + 1) % poly.length] as { x: number; z: number };
            if (onEdge[k] && onEdge[(k + 1) % poly.length]) longest = Math.max(longest, Math.hypot(q.x - p.x, q.z - p.z));
          }
          expect(longest, `seed ${seed}: street ${st.id} ends short of the highway (junction ${junction.id}: its pavement does not reach the bed)`).toBeGreaterThan(0.5);
          reached++;
        }
      }
    }
    console.log(`street ends on the highway: ${ends}; reach the edge ${reached}; lie along it (within 26 degrees) ${along}; stubs ${stubs}; lost to a street beside it ${lost}; closed at a compound junction ${closed}`);
    // (As the first test counts them: the estuary's streets that end on the highway number 85 in the forty.)
    expect(reached).toBeGreaterThan(70);
    expect(reached + along + stubs + lost + closed).toBe(ends);
  });

  it("keeps a leg for every grid street in each junction it is in (a leg a cluster dropped leaves the street's strips beginning inside the other street's roadway: a company street 16 m from the town bridge's street, one 6 m from a dock's road, a dock's road under 20 m long), over forty seeds", () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      for (const j of plan.junctions) {
        if (j.kind === "alley" || j.kind === "rail" || j.kind === "stair" || j.kind === "road end") continue;
        const have = [...j.legs, ...j.closed].map((l) => l.street);
        for (const id of j.streets) {
          const st = plan.streets[id] as { kind: string; name: string };
          // (A short segment of the road inland is carried by the next: its junction's legs are the longer segments'.)
          if (!GRID.includes(st.kind as never)) continue;
          expect(have, `seed ${seed} junction ${j.id} (${j.kind}): the leg of street ${id} (${st.name}) is dropped`).toContain(id);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });

  it("meets a street that crosses the road inland in a junction that has the road's legs: a segment of the road about as long as the pavement is no stub, whose crossing leaves the street laid over the road", () => {
    let crossings = 0;
    for (const seed of SEEDS) {
      const plan = townFor(seed).plan;
      for (const j of plan.junctions) {
        // (The highway's junctions are the highway's own: the road's segment there is a street's end on the highway.)
        if (j.kind === "highway" || j.kind === "alley") continue;
        const routes = j.streets.filter((id) => plan.streets[id]?.kind === "route");
        if (routes.length === 0 || routes.length === j.streets.length) continue;
        // (A cluster may take in the short segments on either side of the one the street crosses: one of them has the legs.)
        expect(j.legs.some((l) => routes.includes(l.street)) || j.closed.some((l) => routes.includes(l.street)), `seed ${seed} junction ${j.id} (${j.kind}) names the road inland's segments ${routes.join(",")} and has no leg of any`).toBe(true);
        crossings++;
      }
    }
    expect(crossings).toBeGreaterThan(10);
  });

  it("gives each junction with a pavement name blades that carry two different streets' own names", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      for (const j of paved(plan)) {
        if (j.blades === null) continue;
        const [a, b] = j.blades.legs.map((i) => j.legs[i] as JunctionLeg);
        expect(a?.name).toBe((plan.streets[a?.street as number] as { name: string }).name);
        expect(b?.name).toBe((plan.streets[b?.street as number] as { name: string }).name);
        expect(a?.street).not.toBe(b?.street);
      }
    }
  });

  it("carries the railroad's crossbucks and stop line in the crossing's junction, at least 15 ft (4.6 m) from the nearest rail", () => {
    let n = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const rails = plan.junctions.filter((j) => j.kind === "rail");
      // (A private drive's crossing of the main line makes no junction: the public crossings are the ones counted.)
      expect(rails.length).toBe(plan.rail.crossings.filter((c) => c.kind !== "private").length);
      for (const j of rails) {
        expect(j.control).toBe("crossbuck");
        expect(j.rail?.stopLine).toBe(RAIL_STOP_LINE);
        expect((j.rail?.stopLine ?? 0) - 0.72).toBeGreaterThanOrEqual(4.6);
        n++;
      }
    }
    // (The estuary town lies inland of the highway: the crossings are the spur's, three in each of the 27 worlds that have one, in 41.)
    expect(n).toBeGreaterThan(60);
  });

  it("makes an alley's mouth no intersection (no corners, no control, no marks), each at a street's right of way", () => {
    let mouths = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      for (const j of plan.junctions.filter((q) => q.kind === "alley")) {
        expect(j.corners.length).toBe(0);
        expect(j.control).toBe("none");
        expect(j.legs.every((l) => !l.marked && !l.stops)).toBe(true);
        const m = j.alley;
        expect(m).not.toBeNull();
        const st = plan.streets[m?.street as number] as (typeof plan.streets)[number];
        // An alley may open on the road inland as well (a `route` street): the estuary's back street is a plan street of that kind.
        expect([...GRID, "route"]).toContain(st.kind);
        // The apron opens on the street's lot line: at most 2.5 m from the street's centre line past its half width.
        expect(segDist({ x: m?.x ?? 0, z: m?.z ?? 0 }, st.a, st.b)).toBeLessThanOrEqual(st.width / 2 + 0.05);
        mouths++;
      }
    }
    expect(mouths).toBeGreaterThan(300);
  });

  it("prints the counts of each kind for twelve seeds", () => {
    const rows: string[] = [];
    for (const seed of SEEDS.slice(0, 12)) {
      const { plan } = townFor(seed);
      const k = (kind: string): number => plan.junctions.filter((j) => j.kind === kind).length;
      const p = paved(plan);
      rows.push(
        `seed ${seed}: four-way ${k("four-way")}, tee ${k("tee")}, skew ${k("skew")}, bend ${k("bend")}, highway ${k("highway")}, alley ${k("alley")}, road end ${k("road end")}, stair ${k("stair")}, rail ${k("rail")}; ` +
          `controlled ${p.filter((j) => j.control !== "none").length}, uncontrolled ${p.filter((j) => j.control === "none").length}; marked crosswalks ${p.reduce((s, j) => s + j.legs.filter((l) => l.marked).length, 0)}; ramps ${p.reduce((s, j) => s + rampsOf(j.legs, j.ramps, { marked: CROSSWALK_WIDTH, unmarked: UNMARKED_CROSSWALK }).length, 0)}; legacy ${p.filter((j) => j.legacy !== null).length}`,
      );
      void onLeg;
    }
    console.log(rows.join("\n"));
    expect(rows.length).toBe(12);
  });
});
