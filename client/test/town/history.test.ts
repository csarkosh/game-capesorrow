import { describe, expect, it } from "vitest";
import { COMPASS, gridAngle } from "../../src/sim/town/bearings.js";
import { contains, dist, segDist } from "../../src/sim/town/geom.js";
import { RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { analyseShore, roadAt, shoreAt } from "../../src/sim/town/shore.js";
import { SEEDS, townFor } from "./sites.js";

const dec = (y: number): number => Math.floor(y / 10) * 10;

describe("the history is drawn from what the research found", () => {
  it("keeps every year and choice within the ranges of the brief", () => {
    for (const seed of SEEDS) {
      const h = townFor(seed).plan.history;
      expect(h.founding.year).toBeGreaterThanOrEqual(1851);
      expect(h.founding.year).toBeLessThanOrEqual(1889);
      expect(h.secondPlat.year).toBeGreaterThanOrEqual(1883);
      expect(h.secondPlat.year).toBeLessThanOrEqual(1892);
      expect(h.secondPlat.year).toBeGreaterThan(h.firstPlat.year);
      if (h.fire) {
        expect(h.fire.year).toBeGreaterThanOrEqual(1889);
        expect(h.fire.year).toBeLessThanOrEqual(1922);
      }
      expect(h.port.year).toBeGreaterThanOrEqual(1911);
      if (h.mill.fate === "closed") {
        expect(h.mill.closedYear).toBeGreaterThanOrEqual(1980);
        expect(h.mill.closedYear).toBeLessThanOrEqual(2009);
      } else {
        expect(h.mill.closedYear).toBeNull();
      }
      expect(h.present.vacantShare).toBeGreaterThan(0);
      expect(h.present.vacantShare).toBeLessThanOrEqual(0.45);
    }
  });

  it("lists dated events in order, each a readable sentence, and none about Native places", () => {
    for (const seed of SEEDS) {
      const { events } = townFor(seed).plan.history;
      expect(events.length).toBeGreaterThanOrEqual(8);
      for (let i = 1; i < events.length; i++) expect(events[i]!.year).toBeGreaterThanOrEqual(events[i - 1]!.year);
      for (const e of events) {
        expect(e.text.length).toBeGreaterThan(30);
        expect(e.text.endsWith(".")).toBe(true);
        expect(e.text).not.toMatch(/\b(native|tribal|tribe|village|burial|indian|reservation)\b/i);
      }
    }
  });
});

describe("form follows history", () => {
  it("a town that burned has a core of the later era and material", () => {
    let burned = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const fire = plan.history.fire;
      if (!fire) continue;
      burned++;
      const core = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.district === "core");
      expect(core.length).toBeGreaterThan(10);
      for (const b of core) {
        expect(b.era, `seed ${seed} ${b.kind}`).toBeGreaterThanOrEqual(dec(fire.year));
        expect(b.material, `seed ${seed} ${b.kind}`).not.toBe("wood");
      }
    }
    expect(burned).toBeGreaterThan(10);
  });

  it("a town that did not burn keeps an older core, some of it in wood", () => {
    let wood = 0;
    let towns = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      if (plan.history.fire) continue;
      towns++;
      const core = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.district === "core");
      if (core.some((b) => b.material === "wood")) wood++;
      expect(Math.min(...core.map((b) => b.era))).toBeLessThan(1920);
    }
    expect(towns).toBeGreaterThan(5);
    expect(wood).toBeGreaterThan(0);
  });

  it("the town's spur and its depot are there when the history has a railroad, and only then (the main line is the world's, whatever the history)", () => {
    let with_ = 0;
    let without = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const rails = plan.streets.filter((s) => s.kind === "rail");
      // The town's own track is a spur (`plan.rail.spurs`), no longer a street.
      expect(rails).toEqual([]);
      if (plan.history.railroad) {
        with_++;
        expect(plan.rail.spurs.length).toBe(1);
        expect(plan.landmarks.some((l) => l.role === "depot")).toBe(true);
      } else {
        without++;
        expect(plan.rail.spurs).toEqual([]);
        expect(plan.landmarks.some((l) => l.role === "depot")).toBe(false);
      }
    }
    expect(with_).toBeGreaterThan(0);
    expect(without).toBeGreaterThan(0);
  });

  it("the spur leaves the main line, runs along the waterfront landward of the water, and bends no tighter than a train can", () => {
    for (const seed of SEEDS) {
      const { plan, site } = townFor(seed);
      for (const sp of plan.rail.spurs) {
        expect(sp.points.length, `seed ${seed}`).toBeGreaterThan(10);
        const first = sp.points[0]!;
        // It leaves the main line: the highway's line shifted RAIL_OFFSET seaward, to within a few metres at its first point.
        expect(Math.abs(first.x - (roadAt(site, first.z) - RAIL_OFFSET)), `seed ${seed}: the spur's first point is off the main line`).toBeLessThan(4);
        expect(sp.radius, `seed ${seed}`).toBeGreaterThanOrEqual(60);
        // Landward of the water or on the fill, but where it passes the cove's head: from the quay's ends it may run out over the water (a trestle) for up to 180 m, and never for more than a quarter of its points.
        let wet = 0;
        for (const p of sp.points) {
          const onMade = p.x > shoreAt(site, p.z) || plan.fill.some((f) => contains(f.polygon, p, 0.5)) || segDist(p, plan.quay.a, plan.quay.b) <= 15;
          if (onMade) continue;
          wet++;
          expect(Math.min(dist(p, plan.quay.a), dist(p, plan.quay.b)), `seed ${seed}: the spur stands in the sea away from the quay`).toBeLessThanOrEqual(180);
        }
        expect(wet / sp.points.length, `seed ${seed}`).toBeLessThan(0.25);
      }
    }
  });

  it("a county seat has a courthouse, and no other town has one", () => {
    let seats = 0;
    let others = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const courthouses = plan.buildings.filter((b) => b.kind === "courthouse");
      const landmarks = plan.landmarks.filter((l) => l.role === "courthouse");
      if (plan.history.countySeat.isSeat) {
        seats++;
        expect(courthouses.length).toBe(1);
        expect(landmarks.length).toBe(1);
        expect(landmarks[0]!.building).toBe(courthouses[0]!.id);
      } else {
        others++;
        expect(courthouses).toEqual([]);
        expect(landmarks).toEqual([]);
      }
    }
    expect(seats).toBeGreaterThan(0);
    expect(others).toBeGreaterThan(0);
  });

  it("a closed mill's site has no open mill building, a working mill's has", () => {
    let closed = 0;
    let working = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const sheds = plan.buildings.filter((b) => b.kind === "mill shed");
      expect(sheds.length, `seed ${seed}`).toBeGreaterThan(0);
      const mill = plan.landmarks.find((l) => l.role === "mill");
      expect(mill, `seed ${seed}`).toBeDefined();
      if (plan.history.mill.fate === "closed") {
        closed++;
        for (const s of sheds) expect(s.state, `seed ${seed}`).not.toBe("open");
        expect(plan.buildings[mill!.building]!.state).not.toBe("open");
      } else {
        working++;
        expect(sheds.some((s) => s.state === "open")).toBe(true);
      }
    }
    expect(closed).toBeGreaterThan(0);
    expect(working).toBeGreaterThan(0);
  });

  it("a cleared mill site has fewer buildings than an untouched one", () => {
    let cleared = 0;
    let untouched = 0;
    let clearedTowns = 0;
    let untouchedTowns = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      if (plan.history.mill.fate !== "closed") continue;
      const n = plan.buildings.filter((b) => b.kind === "mill shed" || (b.lot >= 0 && plan.lots[b.lot]!.district === "mill")).length;
      if (plan.history.mill.cleanup) {
        cleared += n;
        clearedTowns++;
      } else {
        untouched += n;
        untouchedTowns++;
      }
    }
    // Per town (the sums were over unequal counts of towns, which the smaller town size left a coin toss): cleanup leaves fewer than an untouched site does.
    expect(cleared / clearedTowns).toBeLessThan(untouched / untouchedTowns);
  });

  it("has no seam between its two plats on the estuary: the waterfront plat and the compass plat are one square grid (the quay along x, the compass grid's lines north-south and east-west: a quarter turn apart), the downtown's cross streets carry on into the company's", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      expect(plan.plats.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      const [a, b] = plan.plats;
      // Parallel grids: the angle between them is a multiple of a quarter turn (90 degrees, the triples (1, 0, 1) and (0, 1, 1)), so there is no skewed seam to record.
      expect(gridAngle(a!.bearing, b!.bearing) % 90, `seed ${seed}`).toBe(0);
      expect(plan.seams, `seed ${seed}`).toEqual([]);
      expect(plan.streets.some((s) => s.seam === true), `seed ${seed}`).toBe(false);
      // The plats meet where the downtown's cross streets run on: some company block stands in line with a cross street of the old plat.
      const cross = plan.streets.filter((s) => s.plat === "old" && s.kind === "street" && Math.abs(s.b.z - s.a.z) > 0 && Math.abs(s.b.x - s.a.x) < 0.01);
      expect(cross.length, `seed ${seed}`).toBeGreaterThan(2);
      // The company's blocks are the compass grid's cells clipped to the zones' bands by rectangles (the old plat's skewed grid, whose blocks were cut to 3, 5 or 6 corners, is gone): every one has four corners.
      for (const x of plan.blocks.filter((y) => y.plat === "company")) expect(x.polygon.length, `seed ${seed} block ${x.id}`).toBe(4);
    }
  });

  it("the old plat is the wharf plat along the bank: the first plat's basis is the wharf on every estuary, its bearing the triple (1, 0, 1) (the quay along x) whatever the highway's bearing, the compass the company's", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const f = plan.history.firstPlat;
      expect(f.basis, `seed ${seed}`).toBe("wharf");
      expect(f.bearing, `seed ${seed}`).toEqual({ a: 1, b: 0, c: 1, deg: 90 });
      expect(plan.plats[0]!.bearing).toEqual(f.bearing);
      expect(plan.plats[1]!.bearing).toEqual(COMPASS);
      const sentence = plan.history.events.find((e) => e.kind === "first plat")!.text;
      expect(sentence).toMatch(/wharf/);
      // The plat has a main street of its own (the highway is not the town's main street).
      expect(plan.streets.some((s) => s.kind === "main")).toBe(true);
    }
  });

  it("the core's vacancy is the share the present-day layer names, capped at 0.10 (what the history's share would add beyond the cap is not built vacant: the main city is not a dying one, and nothing is given to the outer blocks or the dock)", () => {
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      // The core: the shops of the downtown's inner core blocks (its outer blocks hold the vacancy the cap takes off).
      const shops = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.district === "core" && !plan.downtownEdge.includes(plan.lots[b.lot]!.block) && ["storefront", "tavern", "office"].includes(b.kind) && !plan.landmarks.some((l) => l.building === b.id));
      const vacant = shops.filter((b) => b.state === "vacant").length;
      const want = Math.min(plan.history.present.vacantShare, 0.1);
      expect(Math.abs(vacant / shops.length - want), `seed ${seed}`).toBeLessThanOrEqual(1 / shops.length + 0.001);
    }
  });

  it("a tsunami refuge is on the map when the history has one, and only then", () => {
    let yes = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const refuge = plan.landmarks.some((l) => l.role === "tsunami refuge");
      expect(plan.buildings.some((b) => b.kind === "tsunami refuge")).toBe(refuge);
      if (!plan.history.present.tsunamiRefuge) expect(refuge).toBe(false);
      if (refuge) yes++;
    }
    expect(yes).toBeGreaterThan(5);
  });

  it("the main street is wider after a fire, and one wide avenue is 20 m", () => {
    let avenues = 0;
    for (const seed of SEEDS) {
      const { plan } = townFor(seed);
      const main = plan.streets.find((s) => s.kind === "main");
      // Where the highway is the old town's main street there is no other; elsewhere it is 20 m after a fire and 18 m before.
      if (main) expect(main.width).toBe(plan.history.fire ? 20 : 18);
      const avenue = plan.streets.filter((s) => s.kind === "avenue");
      // The avenue is one line of the company's plat: where the grown town does not reach it, it is not built.
      if (avenue.length > 0) avenues++;
      for (const a of avenue) expect(a.width).toBe(20);
      expect(new Set(plan.streets.filter((s) => s.kind !== "alley" && s.kind !== "wharf" && s.kind !== "rail").map((s) => s.width)).size).toBeLessThanOrEqual(6);
    }
    expect(avenues).toBeGreaterThan(20);
  });
});
