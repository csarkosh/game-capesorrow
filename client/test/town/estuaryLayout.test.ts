/**
 * The large port laid on a river's estuary (`port/estuary/layout.ts`), on the 41 real estuaries and the synthetic one with its fallbacks: the downtown is the waterfront plat's blocks on the
 * water (zoning rules Z1 to Z3), dense (Z2), houses stand beyond the road or behind the industrial flats (Z13) and nothing stands in the water (Z14); the owner's ask is pinned directly (the downtown
 * is no emptier than `origin/main`'s was on the same seed, and its box is smaller on most), and the streets are one network with the road inland, as a `route` street, whole in it.
 */
import { describe, expect, it } from "vitest";
import { bearingU, bearingV } from "../../src/sim/town/bearings.js";
import { contains, orientedRect, segDist, type Poly, type Vec } from "../../src/sim/town/geom.js";
import { fillWindowD } from "../../src/sim/town/fill.js";
import { inChannel, inEstuaryWater, onEstuaryWater } from "../../src/sim/town/land.js";
import { walkAt } from "../../src/sim/town/port/edges.js";
import { ROAD_CLEAR, lineD } from "../../src/sim/town/port/estuary/bank.js";
import { planTown } from "../../src/sim/town/plan.js";
import { estuaryEnd, estuaryLineAt, roadAt } from "../../src/sim/town/shore.js";
import { segSegDist } from "../../src/sim/town/geom.js";
import type { TownSite } from "../../src/sim/town/site.js";
import type { Building, BuildingKind, Street, TownPlan } from "../../src/sim/town/types.js";
import { estuaryZones } from "../../src/sim/town/port/estuary/zones.js";
import { TOWN_NAME, makeNames } from "../../src/sim/town/names.js";
import { stageRng } from "../../src/sim/town/rng.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { onTracks } from "./trackClearance.js";
import { CASES, ESTUARY_SEEDS, estuaryFor } from "./estuarySite.js";
import { ALL_SEEDS, historyOf, realZones } from "./estuaryZones.js";
import { MAIN } from "./mainFigures.js";
import { townFor } from "./sites.js";

const SHOPS: readonly BuildingKind[] = ["storefront", "tavern", "office"];


const blockOf = (plan: TownPlan, b: Building): number => (b.lot < 0 ? -1 : plan.lots[b.lot]!.block);
const downtownBuildings = (plan: TownPlan): Building[] => plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(blockOf(plan, b)));
const footOf = (b: Building): Poly => orientedRect(b.centre, b.halfAlong, b.halfAcross, bearingU(b.bearing), bearingV(b.bearing));
/** The distance from a point to the quay's wet stretches (its line). */
const quayDist = (plan: TownPlan, p: Vec): number => Math.min(...plan.quay.wet.map((w) => segDist(p, w.a, w.b)));
/** The doors of a building's units: each on its wall, and 1.6 m out from it. */
function doors(plan: TownPlan, b: Building): { on: Vec; out: Vec }[] {
  const u = plan.uses[b.id]!;
  const f = u.frame;
  if (f === null) return [];
  return u.units.map((unit) => {
    const on = { x: f.origin.x + f.t.x * unit.door.s, z: f.origin.z + f.t.z * unit.door.s };
    return { on, out: { x: on.x + f.n.x * 1.6, z: on.z + f.n.z * 1.6 } };
  });
}
/** The plan's front street: a street of the old plat that runs along the quay's line, 7 m behind it. */
function frontStreet(plan: TownPlan): Street {
  const q = plan.quay;
  const st = plan.streets.find((s) => s.kind === "street" && s.plat === "old" && Math.abs(segDist(s.a, q.a, q.b) - 7) < 0.6 && Math.abs(segDist(s.b, q.a, q.b) - 7) < 0.6);
  if (st === undefined) throw new Error("no front street");
  return st;
}
/** The street a front looks onto: the nearest of the plan's streets (not the highway or a stair) to the point 1.5 m out from its middle. */
function frontedStreet(plan: TownPlan, b: Building): Street | null {
  const f = plan.uses[b.id]!.frame;
  if (f === null) return null;
  const mid = { x: f.origin.x + f.t.x * (f.width / 2) + f.n.x * 1.5, z: f.origin.z + f.t.z * (f.width / 2) + f.n.z * 1.5 };
  let best: Street | null = null;
  let bestD = Infinity;
  for (const s of plan.streets) {
    if (s.kind === "highway" || s.kind === "rail" || s.kind === "stair" || s.kind === "alley" || s.kind === "wharf") continue;
    const d = segDist(mid, s.a, s.b) - s.width / 2;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return bestD < 12 ? best : null;
}
const isTavern = (plan: TownPlan, b: Building): boolean => b.kind === "tavern" || plan.uses[b.id]!.units.some((u) => u.tenant !== null && u.tenant.trade === "tavern");

describe("Z1: the downtown is on the water", () => {
  it("has every block on the downtown's bank, inside the record's quay, and none nearer the water than the front street's far edge", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const bank = zones.downtownBank;
      const axis = site.estuary!.axisZ;
      const dt = zones.downtown;
      expect.soft(plan.downtown.length, `seed ${seed}`).toBeGreaterThanOrEqual(10);
      expect.soft(plan.downtown.length, `seed ${seed}`).toBeLessThanOrEqual(12);
      for (const id of plan.downtown) {
        const bl = plan.blocks[id]!;
        expect.soft(bl.plat, `seed ${seed} block ${id}`).toBe("old");
        for (const p of bl.polygon) {
          expect.soft((p.z - axis) * bank, `seed ${seed} block ${id} is on the downtown's bank`).toBeGreaterThan(0);
          expect.soft(p.x, `seed ${seed} block ${id} is inside the quay's x range`).toBeGreaterThanOrEqual(dt.span.x0 - 0.01);
          expect.soft(p.x, `seed ${seed} block ${id} is inside the quay's x range`).toBeLessThanOrEqual(dt.span.x1 + 0.01);
          // The front street lies between the quay's line and the first row.
          expect.soft(quayDist(plan, p), `seed ${seed} block ${id}: ${quayDist(plan, p).toFixed(1)} m from the quay`).toBeGreaterThanOrEqual(dt.widths.front - 0.05);
        }
      }
    }
  });

  it("holds at least 85 percent of its units' doors within 120 m of the quay's line", () => {
    const rows: string[] = [];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      let all = 0;
      let near = 0;
      for (const b of downtownBuildings(plan)) {
        for (const d of doors(plan, b)) {
          all++;
          if (quayDist(plan, d.on) <= 120) near++;
        }
      }
      rows.push(`${seed}: ${near} of ${all}`);
      expect.soft(near / all, `seed ${seed}: ${near} of ${all} doors within 120 m`).toBeGreaterThanOrEqual(0.85);
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`doors within 120 m of the quay\n${rows.join("\n")}\n`);
  });
});

describe("Z2: the downtown is dense", () => {
  it("spans at most 650 m along the quay and 260 m back from it, with every block at least 85 percent built", () => {
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const pts = plan.downtown.flatMap((id) => plan.blocks[id]!.polygon);
      const xs = pts.map((p) => p.x);
      expect.soft(Math.max(...xs) - Math.min(...xs), `seed ${seed} along the quay`).toBeLessThanOrEqual(650);
      expect.soft(Math.max(...pts.map((p) => quayDist(plan, p))), `seed ${seed} back from the quay`).toBeLessThanOrEqual(260);
      for (const id of plan.downtown) {
        const lots = plan.lots.filter((l) => l.block === id).length;
        const built = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.block === id).length;
        expect.soft(built / Math.max(1, lots), `seed ${seed} block ${id}: ${built} of ${lots} lots`).toBeGreaterThanOrEqual(0.85);
      }
    }
  });

  it("makes a wall of at least 70 percent of the front street's land side, with no gap over 15 m but the wharf street's", () => {
    const rows: string[] = [];
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const bank = realZones(seed).zones.downtownBank;
      const front = frontStreet(plan);
      // The land side's line: 1 m inside the first row's lots, along the whole length between the end cross streets.
      const x0 = Math.min(front.a.x, front.b.x);
      const x1 = Math.max(front.a.x, front.b.x);
      const z = front.a.z + bank * (front.width / 2 + 1);
      const feet = downtownBuildings(plan).filter((b) => Math.abs(b.centre.z - z) < 45).map(footOf);
      let wall = 0;
      let gap = 0;
      let worst = 0;
      let worstAt = 0;
      const wharfX = plan.streets.find((s) => s.kind === "wharf")!.a.x;
      for (let x = x0; x <= x1 + 1e-6; x += 0.5) {
        if (feet.some((f) => contains(f, { x, z }))) {
          wall += 0.5;
          gap = 0;
        } else {
          gap += 0.5;
          // The wharf street's own gap is no failure.
          if (!(Math.abs(x - wharfX) <= 16 && gap <= 16) && gap > worst) {
            worst = gap;
            worstAt = x;
          }
        }
      }
      const share = wall / (x1 - x0);
      rows.push(`${seed}: wall ${(share * 100).toFixed(1)} percent, widest gap ${worst.toFixed(1)} m`);
      expect.soft(share, `seed ${seed}: the wall is ${(share * 100).toFixed(1)} percent of the front street's land side`).toBeGreaterThanOrEqual(0.7);
      expect.soft(worst, `seed ${seed}: a gap of ${worst.toFixed(1)} m at x ${worstAt.toFixed(0)}`).toBeLessThanOrEqual(15);
      void site;
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`the front street's wall\n${rows.join("\n")}\n`);
  });
});

describe("Z3: the nightlife is on the water", () => {
  it("has the bar, every tavern and every bar in the downtown, at least 60 percent of them facing the front street or a cross street within 60 m of it, the cafe and the lodging in it too", () => {
    const rows: string[] = [];
    let taverns = 0;
    let facing = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const front = frontStreet(plan);
      const all = plan.buildings.filter((b) => b.lot >= 0 && isTavern(plan, b));
      let here = 0;
      let seedFacing = 0;
      for (const b of all) {
        expect.soft(plan.downtown, `seed ${seed}: a tavern outside the downtown`).toContain(blockOf(plan, b));
        const s = frontedStreet(plan, b);
        const onFront = s !== null && s.id === front.id;
        const onCross = s !== null && s.kind === "street" && s.plat === "old" && Math.abs(s.a.x - s.b.x) < 1 && quayDist(plan, b.centre) <= 60;
        here++;
        if (onFront || onCross) seedFacing++;
      }
      taverns += here;
      facing += seedFacing;
      rows.push(`${seed}: ${seedFacing} of ${here} taverns face the front street or a cross street near it; the bar faces ${frontedStreet(plan, plan.buildings[plan.places.bar.building]!)?.name}`);
      expect.soft(here, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      // (A town holds one to four of them: half in each, and 60 percent over the forty-one, below.)
      expect.soft(seedFacing / here, `seed ${seed}: ${seedFacing} of ${here}`).toBeGreaterThanOrEqual(0.5);
      // The bar the player finds is one of them, on the front street.
      const bar = plan.buildings[plan.places.bar.building]!;
      expect.soft(plan.downtown, `seed ${seed} bar`).toContain(blockOf(plan, bar));
      expect.soft(frontedStreet(plan, bar)?.id, `seed ${seed}: the bar faces the front street`).toBe(front.id);
      for (const name of ["cafe", "lodging"] as const) expect.soft(plan.downtown, `seed ${seed} ${name}`).toContain(blockOf(plan, plan.buildings[plan.places[name].building]!));
    }
    expect.soft(facing / taverns).toBeGreaterThanOrEqual(0.6);
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`nightlife\n${rows.join("\n")}\n`);
  });

  it("puts the municipal building on a core block of the downtown, facing the main street or the front street, nearer the wharf street than the downtown's ends", () => {
    const rows: string[] = [];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const hall = plan.buildings[plan.landmarks.find((l) => l.role === "municipal building")!.building]!;
      const bl = plan.blocks[blockOf(plan, hall)]!;
      expect.soft(bl.district, `seed ${seed}`).toBe("core");
      expect.soft(plan.downtown, `seed ${seed}`).toContain(bl.id);
      const s = frontedStreet(plan, hall)!;
      const wharfX = plan.streets.find((x) => x.kind === "wharf")!.a.x;
      const xs = plan.downtown.flatMap((id) => plan.blocks[id]!.polygon.map((p) => p.x));
      const half = (Math.max(...xs) - Math.min(...xs)) / 2;
      rows.push(`${seed}: on ${s.name} (${s.kind}), block row ${plan.blocks[bl.id]!.cell?.row}, ${Math.abs(hall.centre.x - wharfX).toFixed(0)} m from the wharf street`);
      expect.soft(s.kind === "main" || s.id === frontStreet(plan).id, `seed ${seed}: the hall fronts ${s.name} (${s.kind})`).toBe(true);
      expect.soft(Math.abs(hall.centre.x - wharfX), `seed ${seed}: ${Math.abs(hall.centre.x - wharfX).toFixed(0)} m from the wharf street`).toBeLessThanOrEqual(half);
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`municipal building\n${rows.join("\n")}\n`);
  });
});

describe("Z4: the highway strip is on the junction's pad", () => {
  const HIGHWAY_OWN: readonly BuildingKind[] = ["motel", "gas station", "garage", "big-box store", "restaurant"];
  it("has, where the history gives the town a strip, one or two blocks of the company's plat within 60 m of the highway, outside the downtown and 100 m from its box, near the pad where the road inland leaves the highway, each with a street that ends on the highway", () => {
    let towns = 0;
    let two = 0;
    let other = 0;
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const est = site.estuary!;
      const strip = plan.blocks.slice(0, plan.counts.blocks).filter((b) => b.district === "highway strip");
      if (!plan.history.present.highwayStrip) {
        expect.soft(strip, `seed ${seed}: no strip in the history`).toHaveLength(0);
        continue;
      }
      towns++;
      expect.soft(strip.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect.soft(strip.length, `seed ${seed}`).toBeLessThanOrEqual(2);
      if (strip.length === 2) two++;
      // The downtown's box.
      const dx = plan.downtown.flatMap((id) => plan.blocks[id]!.polygon.map((p) => p.x));
      const dz = plan.downtown.flatMap((id) => plan.blocks[id]!.polygon.map((p) => p.z));
      const box = { x0: Math.min(...dx), x1: Math.max(...dx), z0: Math.min(...dz), z1: Math.max(...dz) };
      const pad = { x: est.road.startX, z: est.road.startZ };
      for (const b of strip) {
        expect.soft(b.plat, `seed ${seed} block ${b.id}`).toBe("company");
        expect.soft(plan.downtown, `seed ${seed} block ${b.id}`).not.toContain(b.id);
        // Within 60 m of the coast highway's centre (some corner of it: the block stands a verge from the bed).
        const near = Math.min(...b.polygon.map((q) => Math.abs(q.x - roadAt(site, q.z))));
        expect.soft(near, `seed ${seed} block ${b.id} stands ${near.toFixed(0)} m off the highway`).toBeLessThanOrEqual(60);
        expect.soft(near, `seed ${seed} block ${b.id} keeps the highway's right of way`).toBeGreaterThanOrEqual(ROAD_CLEAR - 0.5);
        // 100 m from the downtown's box.
        const bx = Math.max(box.x0 - Math.max(...b.polygon.map((q) => q.x)), Math.min(...b.polygon.map((q) => q.x)) - box.x1, 0);
        const bz = Math.max(box.z0 - Math.max(...b.polygon.map((q) => q.z)), Math.min(...b.polygon.map((q) => q.z)) - box.z1, 0);
        expect.soft(Math.hypot(bx, bz), `seed ${seed} block ${b.id} is ${Math.hypot(bx, bz).toFixed(0)} m from the downtown's box`).toBeGreaterThanOrEqual(100);
        // On the pad: the blocks stand near where the road inland leaves the highway.
        const c = b.polygon.reduce((a, q) => ({ x: a.x + q.x / b.polygon.length, z: a.z + q.z / b.polygon.length }), { x: 0, z: 0 });
        expect.soft(Math.hypot(c.x - pad.x, c.z - pad.z), `seed ${seed} block ${b.id} stands ${Math.hypot(c.x - pad.x, c.z - pad.z).toFixed(0)} m from the pad`).toBeLessThanOrEqual(520);
        if ((c.z - est.axisZ) * est.road.side < 0) other++;
        // Every building of it is the highway's own, and there is a street of the town that ends on the highway beside it.
        for (const x of plan.buildings.filter((q) => q.lot >= 0 && plan.lots[q.lot]!.block === b.id)) expect.soft(HIGHWAY_OWN, `seed ${seed} block ${b.id}: a ${x.kind}`).toContain(x.kind);
      }
      const ends = plan.junctions.filter((j) => j.kind === "highway" && j.legs.some((l) => !l.engine && plan.streets[l.street]!.kind === "street" && plan.streets[l.street]!.plat === "company"));
      expect.soft(ends.length, `seed ${seed}: a street of the strip meets the highway`).toBeGreaterThanOrEqual(1);
      // No highway kind in the downtown.
      for (const b of downtownBuildings(plan)) expect.soft(["motel", "gas station", "garage", "big-box store"], `seed ${seed}: a ${b.kind} in the downtown`).not.toContain(b.kind);
    }
    // (Where the road's bank beside the highway is a headland the strip stands on the other bank, behind the port road: at most a few worlds.)
    expect(towns).toBeGreaterThan(30);
    expect(two).toBeGreaterThan(5);
    expect(other).toBeLessThanOrEqual(4);
  });
});

describe("Z5: the school and the hospital are on the hill", () => {
  it("stands each beyond the road inland from the water (20 m past its centre) on the road's bank, outside the downtown, on a block of the company's plat", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const est = site.estuary!;
      for (const kind of ["school", "hospital"] as const) {
        const b = plan.buildings.find((x) => x.kind === kind)!;
        const blk = plan.blocks[plan.lots[b.lot]!.block]!;
        expect.soft(plan.downtown, `seed ${seed} ${kind}`).not.toContain(blk.id);
        expect.soft(blk.plat, `seed ${seed} ${kind}`).toBe("company");
        const d = (b.centre.z - est.axisZ) * est.road.side;
        const road = lineD(site, est.road.side, "road", b.centre.x);
        expect.soft(d, `seed ${seed} ${kind} stands ${d.toFixed(0)} m from the axis, the road ${road.toFixed(0)}`).toBeGreaterThan(road + 20);
      }
    }
  });
});

describe("Z13: houses stand beyond the road or behind the industrial flats", () => {
  it("has at least 80 percent of the houses beyond the road inland (the downtown's bank) or behind the port road (the other bank), none in the terminal's or the mill's block", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const est = site.estuary!;
      const houses = plan.buildings.filter((b) => b.kind === "house" && b.lot >= 0);
      let right = 0;
      for (const h of houses) {
        const bank: 1 | -1 = h.centre.z > est.axisZ ? 1 : -1;
        const d = (h.centre.z - est.axisZ) * bank;
        const behind =
          bank === zones.downtownBank
            ? zones.downtownBank === zones.roadBank
              ? d >= lineD(site, bank, "road", h.centre.x)
              : d >= zones.downtown.backEdge.offset
            : zones.portRoad.bank === bank && zones.portRoad.line.line === "axis"
              ? d >= zones.portRoad.line.offset
              : d >= lineD(site, bank, "road", h.centre.x);
        if (behind) right++;
        const dis = plan.lots[h.lot]!.district;
        expect.soft(["waterfront", "mill"], `seed ${seed} house ${h.id}`).not.toContain(dis);
      }
      expect.soft(houses.length, `seed ${seed}`).toBeGreaterThan(60);
      expect.soft(right / houses.length, `seed ${seed}: ${right} of ${houses.length} houses`).toBeGreaterThanOrEqual(0.8);
    }
  });
});

describe("Z14: nothing stands in the water", () => {
  it("has no block on the estuary's water or the channel, and no lot with more than 2 percent of its area on them", () => {
    let lots = 0;
    for (const seed of ALL_SEEDS) {
      const { site, plan } = townFor(seed);
      for (const b of plan.blocks) expect.soft(onEstuaryWater(site, b.polygon), `seed ${seed} block ${b.id}`).toBe(false);
      for (const lot of plan.lots) {
        const poly = lot.polygon;
        let x0 = Infinity;
        let x1 = -Infinity;
        let z0 = Infinity;
        let z1 = -Infinity;
        for (const p of poly) {
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          z0 = Math.min(z0, p.z);
          z1 = Math.max(z1, p.z);
        }
        let n = 0;
        let wet = 0;
        for (let x = x0 + 1; x < x1; x += 2) {
          for (let z = z0 + 1; z < z1; z += 2) {
            if (!contains(poly, { x, z })) continue;
            n++;
            if (inEstuaryWater(site, { x, z }) || inChannel(site, { x, z })) wet++;
          }
        }
        expect.soft(n === 0 ? 0 : wet / n, `seed ${seed} lot ${lot.id}`).toBeLessThanOrEqual(0.02);
        lots++;
      }
    }
    expect.soft(lots).toBeGreaterThan(40 * 250);
  });

  it("makes no fill within 75 m of the axis, and keeps every deck, float and anchored boat 40 m clear of it", () => {
    for (const seed of ALL_SEEDS) {
      const { site, plan } = townFor(seed);
      const axis = site.estuary!.axisZ;
      for (let x = -460; x <= 1800; x += 6) for (let z = -75; z <= 75; z += 5) expect.soft(fillWindowD(plan.fill, x, axis + z).v, `seed ${seed} fill at ${x}, ${z}`).toBe(0);
      for (const d of plan.decks) {
        for (const su of [-1, 1]) {
          for (const sv of [-1, 1]) {
            const pz = d.centre.z + d.axis.z * d.halfAlong * su + d.axis.x * d.halfAcross * sv;
            expect.soft(Math.abs(pz - axis), `seed ${seed} deck ${d.id} (${d.kind})`).toBeGreaterThanOrEqual(40);
          }
        }
      }
    }
  });
});

describe("the owner's ask: a more concentrated and denser downtown, pinned against what origin/main gave each seed", () => {
  it("is no emptier on any seed: its shop units, open shop units, storefronts, units and open units are none below main's, and its box is smaller on at least 35 of the 41", () => {
    let smaller = 0;
    const rows: string[] = ["seed\tbox (main)\tshop units (main)\topen shop units (main)\tstorefronts (main)\tunits (main)\topen units (main)"];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const [box0, shopU0, shopO0, sf0, units0, open0] = MAIN[seed]!;
      const inDt = downtownBuildings(plan);
      const shopB = inDt.filter((b) => SHOPS.includes(b.kind));
      const shopU = shopB.reduce((n, b) => n + plan.uses[b.id]!.units.length, 0);
      const shopO = shopB.reduce((n, b) => n + plan.uses[b.id]!.units.filter((u) => u.state === "open").length, 0);
      const sf = inDt.filter((b) => b.kind === "storefront").length;
      const units = inDt.reduce((n, b) => n + plan.uses[b.id]!.units.length, 0);
      const open = inDt.reduce((n, b) => n + plan.uses[b.id]!.units.filter((u) => u.state === "open").length, 0);
      const pts = plan.downtown.flatMap((id) => plan.blocks[id]!.polygon);
      const box = Math.round((Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))) * (Math.max(...pts.map((p) => p.z)) - Math.min(...pts.map((p) => p.z))));
      if (box < box0) smaller++;
      rows.push(`${seed}\t${box} (${box0})\t${shopU} (${shopU0})\t${shopO} (${shopO0})\t${sf} (${sf0})\t${units} (${units0})\t${open} (${open0})`);
      expect.soft(shopU, `seed ${seed} shop units`).toBeGreaterThanOrEqual(shopU0);
      expect.soft(shopO, `seed ${seed} open shop units`).toBeGreaterThanOrEqual(shopO0);
      expect.soft(sf, `seed ${seed} storefronts`).toBeGreaterThanOrEqual(sf0);
      expect.soft(units, `seed ${seed} units`).toBeGreaterThanOrEqual(units0);
      expect.soft(open, `seed ${seed} open units`).toBeGreaterThanOrEqual(open0);
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`${rows.join("\n")}\nbox smaller on ${smaller} of ${ALL_SEEDS.length}\n`);
    expect.soft(smaller, `the downtown's box is smaller than main's on ${smaller} of ${ALL_SEEDS.length}`).toBeGreaterThanOrEqual(35);
  });
});

describe("the owner's ask: the main coastal city needs its houses, pinned against what origin/main gave each seed", () => {
  it("holds at least the houses origin/main gave the seed on every one of the 41, the played town 200 to 260, and every house on a lot beyond the road or behind the industrial flats (Z13 holds apart)", () => {
    const rows: string[] = ["seed\thouses\tmain houses\tbuildings\tcompany blocks"];
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const houses = plan.buildings.filter((b) => b.kind === "house").length;
      const main = MAIN[seed]![6];
      rows.push(`${seed}\t${houses}\t${main}\t${plan.buildings.length}\t${plan.blocks.filter((b) => b.plat === "company").length}`);
      expect.soft(houses, `seed ${seed}: ${houses} houses against main's ${main}`).toBeGreaterThanOrEqual(main);
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`${rows.join("\n")}\n`);
    const played = townFor(20261121).plan.buildings.filter((b) => b.kind === "house").length;
    expect(played, "the played town's houses").toBeGreaterThanOrEqual(200);
    expect(played, "the played town's houses").toBeLessThanOrEqual(260);
    // Mill housing: the industrial bank has houses of its own behind the flats (the downtown's growth never reaches across the water): on at least 30 of the 41 towns, and 20 or more in the played one.
    const onIndustrialBank = (seed: number): number => {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      return plan.buildings.filter((b) => b.kind === "house" && (b.centre.z - site.estuary!.axisZ) * zones.downtownBank < 0).length;
    };
    expect(ALL_SEEDS.filter((s) => onIndustrialBank(s) > 0).length, "towns with mill housing").toBeGreaterThanOrEqual(30);
    expect(onIndustrialBank(20261121), "the played town's mill housing").toBeGreaterThanOrEqual(20);
  });
});

describe("the streets", () => {
  it("are one network, the downtown's, the hill's, the port road's and the road inland's, joined to the coast highway", () => {
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const st = plan.streets;
      const parent = st.map((_, i) => i);
      const find = (i: number): number => {
        let r = i;
        while (parent[r] !== r) r = parent[r]!;
        return r;
      };
      for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) if (segSegDist(st[i]!.a, st[i]!.b, st[j]!.a, st[j]!.b) <= (st[i]!.width + st[j]!.width) / 2 + 0.5) parent[find(i)] = find(j);
      const roots = new Set(st.map((_, i) => find(i)));
      expect.soft(roots.size, `seed ${seed}: ${roots.size} separate networks`).toBe(1);
    }
  });

  it("has the road inland as a `route` street, whole: a chain from the highway's bed to past the last block of its bank, on the engine's centre line, with no town street cutting it", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const est = site.estuary!;
      const route = plan.streets.filter((s) => s.kind === "route");
      expect.soft(route.length, `seed ${seed}`).toBeGreaterThan(20);
      // One chain, end to end.
      const sorted = route.slice().sort((p, q) => p.a.x - q.a.x);
      for (let i = 0; i + 1 < sorted.length; i++) expect.soft(segDist(sorted[i]!.b, sorted[i + 1]!.a, sorted[i + 1]!.a), `seed ${seed} the route's joint ${i}`).toBeLessThan(0.01);
      for (const s of sorted) {
        expect.soft(s.width, `seed ${seed}`).toBe(2 * ROAD_CLEAR);
        expect.soft(s.roadway, `seed ${seed}`).toBe(11);
        // On the engine's own line at both ends and the middle (the stations are 16 m apart; a street's crossing is a chord of at most 28 m across a bend).
        for (const p of [s.a, { x: (s.a.x + s.b.x) / 2, z: (s.a.z + s.b.z) / 2 }, s.b]) {
          const z = estuaryLineAt(est, est.road.z, p.x);
          if (z === undefined) continue;
          expect.soft(Math.abs(p.z - z), `seed ${seed} route at ${p.x.toFixed(0)}`).toBeLessThanOrEqual(2);
        }
      }
      // It leaves the coast highway's bed at its start, and runs on past the last block of its bank.
      const first = sorted[0]!.a;
      expect.soft(Math.abs(first.x - roadAt(site, first.z)), `seed ${seed}`).toBeLessThanOrEqual(6);
      const bank = est.road.side;
      const lastBlock = Math.max(...plan.blocks.slice(0, plan.counts.blocks).filter((b) => (b.polygon[0]!.z - est.axisZ) * bank > 0).flatMap((b) => b.polygon.map((p) => p.x)));
      expect.soft(sorted[sorted.length - 1]!.b.x, `seed ${seed}`).toBeGreaterThanOrEqual(lastBlock);
      expect.soft(sorted[sorted.length - 1]!.b.x, `seed ${seed}`).toBeLessThanOrEqual(estuaryEnd(est));
      // No other street lies along it: whatever meets it crosses it.
      for (const o of plan.streets) {
        if (o.kind === "route" || o.kind === "highway") continue;
        for (const s of route) {
          const dx = s.b.x - s.a.x;
          const dz = s.b.z - s.a.z;
          const ox = o.b.x - o.a.x;
          const oz = o.b.z - o.a.z;
          if (segSegDist(o.a, o.b, s.a, s.b) > 0.5) continue;
          const sin = Math.abs(dx * oz - dz * ox) / Math.sqrt((dx * dx + dz * dz) * (ox * ox + oz * oz));
          expect.soft(sin, `seed ${seed}: ${o.name} lies along the road inland`).toBeGreaterThan(0.25);
        }
      }
    }
  });

  it("meets the road inland in ordinary junctions where the town's streets stop for it", () => {
    let junctions = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      for (const j of plan.junctions) {
        if (!j.legs.some((l) => l.kind === "route")) continue;
        junctions++;
        const town = j.legs.filter((l) => l.kind !== "route" && !l.engine && l.kind !== "road" && l.kind !== "alley" && l.kind !== "stair");
        for (const l of town) expect.soft(l.stops, `seed ${seed}: ${l.name} stops at ${j.x.toFixed(0)}, ${j.z.toFixed(0)}`).toBe(true);
        // The road inland has the way except at a skew meeting (every leg stops) and where it ends on the highway (it stops there).
        if (j.kind === "highway" || j.kind === "skew" || j.control === "all-way") continue;
        if (town.length > 0) for (const l of j.legs.filter((q) => q.kind === "route")) expect.soft(l.stops, `seed ${seed}: the road inland stops at ${j.x.toFixed(0)}, ${j.z.toFixed(0)}`).toBe(false);
      }
    }
    expect.soft(junctions).toBeGreaterThan(41 * 5);
  });

  it("has every business door on a sidewalk", () => {
    let n = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const walks = (s: Street, p: Vec): boolean => {
        const len = Math.sqrt((s.b.x - s.a.x) ** 2 + (s.b.z - s.a.z) ** 2);
        const tx = (s.b.x - s.a.x) / len;
        const tz = (s.b.z - s.a.z) / len;
        const along = (p.x - s.a.x) * tx + (p.z - s.a.z) * tz;
        const side: 0 | 1 = -(p.x - s.a.x) * tz + (p.z - s.a.z) * tx >= 0 ? 0 : 1;
        const e = plan.edges[s.id]!.sides[side]!;
        // (A door a little past the street's end, at a joint of the road inland's chain, is on the sidewalk of the segment it stands at.)
        return e.walk > 0 && walkAt(e, Math.max(0, Math.min(len, along))) !== null;
      };
      for (const b of downtownBuildings(plan)) {
        for (const d of doors(plan, b)) {
          let best: Street | null = null;
          let bestD = Infinity;
          for (const s of plan.streets) {
            if (s.kind !== "street" && s.kind !== "main" && s.kind !== "avenue" && s.kind !== "route") continue;
            const dd = segDist(d.out, s.a, s.b) - s.width / 2;
            if (dd < bestD) {
              bestD = dd;
              best = s;
            }
          }
          if (best === null || bestD > 8) continue;
          n++;
          expect.soft(walks(best, d.out), `seed ${seed}: a door of building ${b.id} (${b.kind}) on ${best.name} has no sidewalk`).toBe(true);
        }
      }
    }
    expect.soft(n).toBeGreaterThan(41 * 100);
  });

  it("has nothing on the tracks: the main line has no building, prop or yard within its clearance", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      expect.soft(onTracks(plan, site), `seed ${seed}`).toEqual([]);
    }
  });
});

describe("the town's name is pinned", () => {
  it("is \"Port Ashford\" in all 41 plans, in every landmark the plan names after the town and in the map's labels, and no label holds a name drawn for the town", () => {
    expect(TOWN_NAME).toBe("Port Ashford");
    const NAMED = ["municipal building", "bank", "customs house", "depot", "port terminal", "high school", "hospital", "tsunami refuge", "cemetery"];
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      expect.soft(plan.name, `seed ${seed}`).toBe("Port Ashford");
      for (const l of plan.landmarks) if (NAMED.includes(l.role)) expect.soft(l.name.startsWith("Port Ashford"), `seed ${seed}: ${l.role} is called ${l.name}`).toBe(true);
      const drawn = makeNames(stageRng(site.seed, "names")).town;
      const data = mapDataFor(seed);
      const labels = [...data.places.map((q) => q.name), ...data.landmarks.map((q) => q.name), ...[...data.cells.values()].flatMap((c) => c.labels.map((q) => q.text))];
      expect.soft(labels.some((t) => t.includes("Port Ashford")), `seed ${seed}`).toBe(true);
      for (const name of [drawn.home, drawn.survey, drawn.descriptive]) {
        for (const t of labels) expect.soft(t.includes(name), `seed ${seed}: the label "${t}" holds the drawn town name "${name}"`).toBe(false);
      }
      for (const e of plan.history.events) expect.soft(e.text.includes(drawn.home), `seed ${seed}: a line of history holds the drawn town name "${drawn.home}"`).toBe(false);
    }
  });
});

describe("the town bridge's place", () => {
  it("is a record on every real seed: a station within the reach of the head of tide, both landings on dry land, the streets to them in the plan and nothing in their right of way", () => {
    const rows: string[] = ["seed\tx\tlength\twater half\tfrom the head"];
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      const est = site.estuary!;
      const tb = zones.townBridge;
      expect.soft(tb, `seed ${seed}: ${zones.townBridgeWhy}`).not.toBeNull();
      if (tb === null) continue;
      rows.push(`${seed}\t${tb.x}\t${tb.length.toFixed(0)}\t${tb.waterHalf.toFixed(0)}\t${(est.headX - tb.x).toFixed(0)}`);
      expect.soft(plan.townBridge, `seed ${seed}`).toEqual({ x: tb.x, a: tb.a, b: tb.b, length: tb.length, waterHalf: tb.waterHalf, deck: 6 });
      expect.soft(est.headX - tb.x, `seed ${seed}`).toBeGreaterThanOrEqual(90);
      expect.soft(est.headX - tb.x, `seed ${seed}`).toBeLessThanOrEqual(250);
      expect.soft(tb.length, `seed ${seed}`).toBeGreaterThanOrEqual(95);
      expect.soft(tb.length, `seed ${seed}`).toBeLessThanOrEqual(165);
      expect.soft((tb.a.z - est.axisZ) * zones.downtownBank, `seed ${seed} a is on the downtown's bank`).toBeGreaterThan(0);
      expect.soft((tb.b.z - est.axisZ) * zones.industrialBank, `seed ${seed} b is on the industrial bank`).toBeGreaterThan(0);
      for (const p of [tb.a, tb.b]) {
        expect.soft(inEstuaryWater(site, p, 2), `seed ${seed} landing`).toBe(false);
        expect.soft(inEstuaryWater(site, { x: p.x, z: p.z + (p.z > est.axisZ ? 14 : -14) }, 2), `seed ${seed} landing's pad`).toBe(false);
      }
      // Clear of the mill's zone and its pond.
      if (zones.mill !== null) expect.soft(tb.x < zones.mill.pondX0 - 40 || tb.x > zones.mill.pondX1 + 60, `seed ${seed}: the bridge stands at the mill's pond`).toBe(true);
      // The streets to the landings: ordinary plan streets, each ending at its landing, and the port road reaching the industrial landing.
      const bs = plan.streets.filter((x) => x.name === "Bridge Street");
      expect.soft(bs.length, `seed ${seed}`).toBe(2);
      // Each street ends at its landing in a `bridge` end (nothing is made there), and no other end is one.
      const bends = plan.ends.filter((e) => e.kind === "bridge");
      expect.soft(bends.length, `seed ${seed}: bridge ends`).toBe(2);
      for (const p of [tb.a, tb.b]) expect.soft(bends.some((e) => Math.hypot(e.x - p.x, e.z - p.z) < 1e-6), `seed ${seed}: a bridge end at a landing`).toBe(true);
      for (const p of [tb.a, tb.b]) expect.soft(Math.min(...bs.map((x) => Math.min(segDist(p, x.a, x.b)))), `seed ${seed} a street reaches the landing`).toBeLessThan(1);
      for (const x of bs) {
        expect.soft(x.whole, `seed ${seed}`).toBe(true);
        for (const bl of plan.blocks) for (const q of bl.polygon) expect.soft(segDist(q, x.a, x.b), `seed ${seed} block ${bl.id} in ${x.name}`).toBeGreaterThanOrEqual(x.width / 2);
        for (const lot of plan.lots) for (const q of lot.polygon) expect.soft(segDist(q, x.a, x.b), `seed ${seed} lot ${lot.id} in ${x.name}`).toBeGreaterThanOrEqual(x.width / 2);
        for (const b of plan.buildings) expect.soft(segDist(b.centre, x.a, x.b), `seed ${seed} ${b.kind} ${b.id} in ${x.name}`).toBeGreaterThanOrEqual(x.width / 2 + Math.max(b.halfAlong, b.halfAcross));
      }
      for (const b of plan.buildings) for (const p of [tb.a, tb.b]) expect.soft(Math.hypot(b.centre.x - p.x, b.centre.z - p.z), `seed ${seed} ${b.kind} ${b.id} at a landing`).toBeGreaterThanOrEqual(12 + Math.max(b.halfAlong, b.halfAcross));
      // The streets are one network without the bridge: each landing street joins the road inland or the port road.
      const route = plan.streets.filter((x) => x.kind === "route");
      expect.soft(route.some((x) => x.b.x >= tb.x), `seed ${seed}: the road inland reaches the bridge's station`).toBe(true);
    }
    if (process.env.ESTUARY_LAYOUT_LOG !== undefined) process.stderr.write(`town bridge\n${rows.join("\n")}\n`);
  });

  it("is a record or null with its reason on the synthetic estuary and its fallbacks", () => {
    for (const seed of ESTUARY_SEEDS) {
      for (const which of CASES) {
        const site = estuaryFor(seed, which);
        const zones = estuaryZones(site, historyOf(site));
        const plan = planTown(site, "port");
        if (zones.townBridge === null) {
          expect.soft(zones.townBridgeWhy.length, `seed ${seed} ${which}`).toBeGreaterThan(0);
          expect.soft(plan.townBridge, `seed ${seed} ${which}`).toBeNull();
          expect.soft(plan.ends.filter((e) => e.kind === "bridge").length, `seed ${seed} ${which}: no bridge end without a bridge`).toBe(0);
        } else {
          expect.soft(plan.ends.filter((e) => e.kind === "bridge").length, `seed ${seed} ${which}: bridge ends`).toBe(2);
          expect.soft(plan.streets.filter((x) => x.name === "Bridge Street").length, `seed ${seed} ${which}`).toBe(2);
          expect.soft(onEstuaryWater(site, [zones.townBridge.a, { x: zones.townBridge.a.x + 3, z: zones.townBridge.a.z }, { x: zones.townBridge.a.x, z: zones.townBridge.a.z + 3 }]), `seed ${seed} ${which}`).toBe(false);
        }
      }
    }
  });
});

describe("the quays and the working waterfront this stage keeps", () => {
  it("records the downtown's quay first (and as `quay`), then the terminal's berth, and lays the terminal's yard and the mill's site as blocks on the industrial bank", () => {
    for (const seed of ALL_SEEDS) {
      const { plan, site } = townFor(seed);
      const { zones } = realZones(seed);
      expect.soft(plan.quays[0], `seed ${seed}`).toBe(plan.quay);
      const axis = site.estuary!.axisZ;
      // (The passenger depot's block, on the cove strip beside the main line, is a block of the same district: it is the depot's lot alone, and is not the terminal's.)
      const depot = plan.landmarks.find((l) => l.role === "depot");
      const depotBlock = depot === undefined ? -1 : plan.lots[plan.buildings[depot.building]!.lot]!.block;
      // (Nor the Coast Guard's station's, on the north cove strip.)
      const guard = plan.buildings.find((b) => b.kind === "coast guard station");
      const guardBlock = guard === undefined ? -1 : plan.lots[guard.lot]!.block;
      const term = plan.blocks.filter((b) => b.district === "waterfront" && b.id !== depotBlock && b.id !== guardBlock);
      const mill = plan.blocks.filter((b) => b.district === "mill");
      expect.soft(term.length, `seed ${seed} terminal`).toBe(zones.terminalOption === "estuary" && zones.terminal.valid ? 1 : 0);
      expect.soft(mill.length, `seed ${seed} mill`).toBe(zones.mill === null ? 0 : 1);
      for (const b of [...term, ...mill]) for (const p of b.polygon) expect.soft((p.z - axis) * zones.industrialBank, `seed ${seed} block ${b.id}`).toBeGreaterThan(0);
      if (term.length === 1) {
        expect.soft(plan.quays.length, `seed ${seed}`).toBe(2);
        expect.soft(plan.quays[1]!.a, `seed ${seed}`).toEqual(zones.terminal.berth.a);
      }
      expect.soft(plan.rail.spurs.length === 1, `seed ${seed}: the spur is there where the history has a railroad`).toBe(plan.history.railroad !== null);
    }
  });
});

describe("the layout on the synthetic estuary and its fallbacks", () => {
  const plans: { seed: number; which: (typeof CASES)[number]; site: TownSite; plan: TownPlan }[] = [];
  const planOf = (seed: number, which: (typeof CASES)[number]): { site: TownSite; plan: TownPlan } => {
    const hit = plans.find((p) => p.seed === seed && p.which === which);
    if (hit) return hit;
    const site = estuaryFor(seed, which);
    const plan = planTown(site, "port");
    plans.push({ seed, which, site, plan });
    return { site, plan };
  };

  it("plans a town on every case: the downtown on the zones' bank, on the water, nothing in the water, one network with its road inland", () => {
    for (const seed of ESTUARY_SEEDS) {
      for (const which of CASES) {
        const { site, plan } = planOf(seed, which);
        const zones = estuaryZones(site, historyOf(site));
        const est = site.estuary!;
        const tag = `seed ${seed} ${which}`;
        expect.soft(plan.downtown.length, tag).toBeGreaterThanOrEqual(8);
        for (const id of plan.downtown) {
          for (const p of plan.blocks[id]!.polygon) expect.soft((p.z - est.axisZ) * zones.downtownBank, `${tag} block ${id}`).toBeGreaterThan(0);
          expect.soft(onEstuaryWater(site, plan.blocks[id]!.polygon), `${tag} block ${id}`).toBe(false);
        }
        for (const b of plan.blocks) expect.soft(onEstuaryWater(site, b.polygon), `${tag} block ${b.id}`).toBe(false);
        // The fallbacks: the bank, and the quay's two segments.
        expect.soft(plan.quay.wet.length, tag).toBe(zones.quaySegments);
        expect.soft(zones.fallback === "bank", tag).toBe(which === "roadShort" || which === "roadNear");
        if (zones.fallback === "bank") expect.soft(zones.downtownBank, tag).not.toBe(zones.roadBank);
        // The downtown has its streets: the front street, the main street and cross streets among them, and each downtown block touches one.
        expect.soft(plan.streets.filter((x) => x.plat === "old" && (x.kind === "street" || x.kind === "main")).length, `${tag} the downtown's streets`).toBeGreaterThanOrEqual(8);
        for (const id of plan.downtown) expect.soft(plan.streets.some((x) => x.kind !== "highway" && x.kind !== "route" && plan.blocks[id]!.polygon.some((p) => segDist(p, x.a, x.b) <= x.width / 2 + 1)), `${tag} block ${id} touches no street`).toBe(true);
        // Everything is joined: the highway's network, the road inland's and the town's.
        const st = plan.streets;
        const parent = st.map((_, i) => i);
        const find = (i: number): number => {
          let r = i;
          while (parent[r] !== r) r = parent[r]!;
          return r;
        };
        for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) if (segSegDist(st[i]!.a, st[i]!.b, st[j]!.a, st[j]!.b) <= (st[i]!.width + st[j]!.width) / 2 + 0.5) parent[find(i)] = find(j);
        expect.soft(new Set(st.map((_, i) => find(i))).size, tag).toBe(1);
        expect.soft(st.filter((s) => s.kind === "route").length, tag).toBeGreaterThan(5);
        // The downtown still holds every business and its four places.
        for (const k of ["office", "lodging", "bar", "cafe"] as const) expect.soft(plan.downtown, `${tag} ${k}`).toContain(blockOf(plan, plan.buildings[plan.places[k].building]!));
        // No lot has more than 2 percent of its area on the water.
        for (const lot of plan.lots) {
          let n = 0;
          let wet = 0;
          const xs = lot.polygon.map((p) => p.x);
          const zs = lot.polygon.map((p) => p.z);
          for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += 2) {
            for (let z = Math.min(...zs) + 1; z < Math.max(...zs); z += 2) {
              if (!contains(lot.polygon, { x, z })) continue;
              n++;
              if (inEstuaryWater(site, { x, z }) || inChannel(site, { x, z })) wet++;
            }
          }
          expect.soft(n === 0 ? 0 : wet / n, `${tag} lot ${lot.id}`).toBeLessThanOrEqual(0.02);
        }
      }
    }
  });
});
