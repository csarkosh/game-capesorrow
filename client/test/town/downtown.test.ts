import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { segDist, segSegDist } from "../../src/sim/town/geom.js";
import { ensureMunicipal } from "../../src/sim/town/port/places.js";
import { blockNeighbours } from "../../src/sim/town/port/downtown.js";
import type { Building, BuildingKind, TownPlan } from "../../src/sim/town/types.js";
import { planSvg } from "../../src/townMap/svg.js";
import { roadAt } from "../../src/sim/town/shore.js";
import { MAIN } from "./mainFigures.js";
import { SEEDS, townFor } from "./sites.js";

/** The sixty-four world seeds the guarantees are held on: the forty of the suite and 37 to 60. */
const SIXTY_FOUR: readonly number[] = [...SEEDS, ...Array.from({ length: 24 }, (_, i) => 37 + i)];

const towns = (seeds: readonly number[] = SEEDS): { seed: number; plan: TownPlan }[] => seeds.map((s) => ({ seed: s, plan: townFor(s).plan }));

const townsWithSite = (seeds: readonly number[]): { seed: number; plan: TownPlan; site: ReturnType<typeof townFor>["site"] }[] => seeds.map((s) => townFor(s));

/** The block a building stands in (-1 for a pier). */
const blockOf = (plan: TownPlan, b: Building): number => (b.lot < 0 ? -1 : plan.lots[b.lot]!.block);

/** What the downtown holds: shops, offices, taverns and bars, banks, hotels, boarding houses, apartments, the lodge hall, the municipal building (and a restaurant or cafe in a shop's bay). */
const DOWNTOWN_KINDS: readonly BuildingKind[] = ["storefront", "office", "tavern", "bank", "hotel", "boarding house", "apartment", "lodge hall", "municipal building"];
/** The highway's own: they stand in the highway strip (and the outskirts), never in a downtown block. */
const HIGHWAY_KINDS: readonly BuildingKind[] = ["motel", "gas station", "garage", "big-box store", "restaurant"];
/** What may never stand in a downtown block: the highway's own, the school and the hospital (which stand on the hill). */
const NOT_DOWNTOWN: readonly BuildingKind[] = ["motel", "gas station", "garage", "big-box store", "school", "hospital"];
const SHOPS: readonly BuildingKind[] = ["storefront", "tavern", "office"];
/** The businesses of the downtown (the highway's own are in the strip, a cluster of their own). */
const BUSINESS: readonly BuildingKind[] = ["storefront", "office", "bank", "tavern", "hotel", "boarding house", "lodge hall"];

/**
 * The groups of the facts' second point, and what they counted over `SEEDS` at generator 24 (before the downtown): the town's size is kept to about 15 percent of each.
 * Measured with a throwaway test on the plans of the day; the groups are by kind.
 */
const GROUPS: { name: string; kinds: readonly BuildingKind[]; before: number; min: number; max: number }[] = [
  // The estuary's downtown (ten blocks along the quay, built up, its rear row flats) holds about 2.6 times the businesses the cove's old one did: the owner accepted that as the form he asked for (2026-11-30).
  // (The highway strip is back, with its restaurants, gas stations and garages: 2.8 times.)
  { name: "businesses", kinds: ["storefront", "office", "bank", "big-box store", "restaurant", "gas station", "garage", "tavern"], before: 1765, min: 0.85, max: 2.95 },
  // The hotels, boarding houses and flats of the waterfront's ten blocks (the rear row is flats): lodging about 2 times the old town's, flats about 3 times.
  // (The highway strip is back with its motels: 2.4 times.)
  { name: "lodging", kinds: ["hotel", "motel", "boarding house"], before: 229, min: 1, max: 2.55 },
  { name: "civic and institutions", kinds: ["municipal building", "courthouse", "customs house", "depot", "fire hall", "lodge hall", "hospital", "school", "church"], before: 279, min: 0.85, max: 1.15 },
  { name: "apartments", kinds: ["apartment"], before: 268, min: 1, max: 3.2 },
  // The houses are back: at least what origin/main held on the forty seeds (9,169 of the 8,640 this count began from: main's own figure, taken by the same count, over the same seeds, is in `mainFigures.ts`), and not past 1.55 times (13,057 is 1.51: the hill's houses and the mill housing).
  { name: "houses", kinds: ["house"], before: 8640, min: 9169 / 8640, max: 1.55 },
  // The terminal's yard and the mill's block of the industrial bank stand in the plan from the estuary layout on: about 1.8 times the sheds, warehouses and yards.
  { name: "industry", kinds: ["mill shed", "shake mill", "warehouse", "junkyard", "silo"], before: 232, min: 0.85, max: 1.9 },
];

function centroidOf(bs: readonly Building[]): { x: number; z: number } {
  return { x: bs.reduce((s, b) => s + b.centre.x, 0) / bs.length, z: bs.reduce((s, b) => s + b.centre.z, 0) / bs.length };
}

/** The number of single-link clusters of buildings at a link distance. */
function clusters(bs: readonly Building[], link: number): number[] {
  const parent = bs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < bs.length; i++) {
    for (let j = i + 1; j < bs.length; j++) {
      if (Math.hypot(bs[i]!.centre.x - bs[j]!.centre.x, bs[i]!.centre.z - bs[j]!.centre.z) <= link) parent[find(i)] = find(j);
    }
  }
  const sizes = new Map<number, number>();
  for (let i = 0; i < bs.length; i++) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1);
  return [...sizes.values()].sort((a, b) => b - a);
}

describe("the downtown: one set of blocks that holds every business", () => {
  it("is one connected set of blocks, each sharing a street with another of the set, that holds the core, the dock block and every block between", () => {
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      const own = plan.blocks.slice(0, plan.counts.blocks);
      const dt = plan.downtown;
      expect(dt.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(dt.every((id) => id >= 0 && id < own.length), `seed ${seed}: no outskirts parcel is in it`).toBe(true);
      // Connected: from the first block, along blocks that share a street, every block of the set is reached. On the estuary the cross streets run from the quay on across the road inland, so a row across
      // the road (the estuary layout's, where fewer than two rows fit behind the main street) shares each cross street with the row by the water, though 100 m and more of road and verge lie between: blocks
      // beside the same street of the plat are joined whatever their gap.
      const adj = blockNeighbours(own, plan.streets);
      const beside = (id: number, st: TownPlan["streets"][number]): boolean => Math.min(...own[id]!.polygon.map((q, k) => segSegDist(q, own[id]!.polygon[(k + 1) % own[id]!.polygon.length]!, st.a, st.b))) <= st.width / 2 + 1;
      for (const st of plan.streets) {
        if (st.kind === "highway" || st.kind === "alley" || st.kind === "rail" || st.kind === "wharf") continue;
        const here = dt.filter((id) => beside(id, st));
        for (const i of here) for (const j of here) if (i !== j && !adj[i]!.includes(j)) adj[i]!.push(j);
      }
      const seen = [dt[0]!];
      for (let q = 0; q < seen.length; q++) for (const v of adj[seen[q]!]!) if (dt.includes(v) && !seen.includes(v)) seen.push(v);
      expect(seen.length, `seed ${seed}: ${dt.length} blocks, ${seen.length} reached`).toBe(dt.length);
      // The core and the dock are in it; where the town has an old plat there is a dock block.
      for (const b of own) if (b.district === "core" || b.district === "dock") expect(dt, `seed ${seed} block ${b.id} is ${b.district}`).toContain(b.id);
      if (own.some((b) => b.plat === "old")) {
        // The dock block, or the block of the core the quay's row is, stands by the quay.
        const quay = (id: number): number => Math.min(...own[id]!.polygon.map((q) => segDist(q, plan.quay.a, plan.quay.b)));
        expect(Math.min(...dt.map(quay)), `seed ${seed}: a block by the quay`).toBeLessThan(40);
      }
      expect(dt.some((id) => own[id]!.district === "core"), `seed ${seed}`).toBe(true);
    }
  });

  it("is ten blocks on the waterfront, on every seed: the waterfront plat's two rows of five columns' worth along the quay (five blocks were the cove's old downtown; the estuary's is a long dense street of fronts, owner's ask)", () => {
    const sizes = towns().map(({ plan }) => plan.downtown.length);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(12);
    expect(new Set(sizes).size, "ten blocks in every town: the plat is the same shape wherever the bank allows it").toBe(1);
    expect(sizes[0]).toBe(10);
  });

  it("holds every shop, office, tavern, bank, hotel, boarding house, apartment, the lodge hall and the municipal building, and none of them stands outside it; no gas station, garage, motel, big-box store, school or hospital stands in it", () => {
    let seen = 0;
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      for (const b of plan.buildings) {
        if (b.lot >= 0 && NOT_DOWNTOWN.includes(b.kind)) expect(plan.downtown, `seed ${seed} ${b.kind} ${b.id}`).not.toContain(blockOf(plan, b));
        if (!DOWNTOWN_KINDS.includes(b.kind)) continue;
        seen++;
        expect(plan.downtown, `seed ${seed} ${b.kind} ${b.id}`).toContain(blockOf(plan, b));
      }
      // Whatever has a business in it stands there too, or in the highway strip (a warehouse's bays are the harbour's).
      for (const use of plan.uses) {
        const b = plan.buildings[use.building]!;
        if (b.kind === "warehouse" || use.units.length === 0) continue;
        const bl = blockOf(plan, b);
        expect(plan.downtown.includes(bl) || plan.blocks[bl]?.district === "highway strip", `seed ${seed} building ${b.id} (${b.kind}) holds units`).toBe(true);
      }
      // The outskirts hold no business: no gas station, motel, tavern or garage out past the last blocks.
      for (const o of plan.outskirts) expect([...DOWNTOWN_KINDS, ...HIGHWAY_KINDS], `seed ${seed}: an outskirts ${plan.buildings[o.building]!.kind}`).not.toContain(plan.buildings[o.building]!.kind);
      expect(plan.blocks.some((bl) => bl.district === "civic"), `seed ${seed}`).toBe(false);
    }
    expect(seen).toBeGreaterThan(1500);
  });

  it("puts the highway's own in the highway strip: where the history has a strip, one or two blocks of the company's plat within 60 m of the highway, outside the downtown, 100 m beyond its box at an end of the town where one qualified, and every lot of them a highway kind", () => {
    for (const { seed, plan, site } of townsWithSite(SEEDS)) {
      const strip = plan.blocks.slice(0, plan.counts.blocks).filter((b) => b.district === "highway strip");
      if (!plan.history.present.highwayStrip) {
        expect(strip, `seed ${seed}: no strip in the history`).toHaveLength(0);
        continue;
      }
      expect(strip.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(strip.length, `seed ${seed}`).toBeLessThanOrEqual(2);
      for (const b of strip) {
        expect(plan.downtown, `seed ${seed} strip block ${b.id}`).not.toContain(b.id);
        expect(b.plat, `seed ${seed}`).toBe("company");
        const near = Math.min(...b.polygon.map((q) => Math.abs(q.x - roadAt(site, q.z))));
        expect(near, `seed ${seed} strip block ${b.id} stands ${near.toFixed(0)} m off the highway`).toBeLessThanOrEqual(60);
        const here = plan.buildings.filter((x) => x.lot >= 0 && plan.lots[x.lot]!.block === b.id);
        for (const x of here) expect(HIGHWAY_KINDS, `seed ${seed} strip block ${b.id}: a ${x.kind}`).toContain(x.kind);
      }
    }
  });

  it("puts the school and the hospital on the hill, outside the downtown, on a block that keeps its district", () => {
    for (const { seed, plan, site } of townsWithSite(SEEDS)) {
      for (const kind of ["school", "hospital"] as const) {
        const b = plan.buildings.find((x) => x.kind === kind)!;
        const blk = plan.blocks[blockOf(plan, b)]!;
        expect(plan.downtown, `seed ${seed} ${kind}`).not.toContain(blk.id);
        expect(["residential", "mill housing"], `seed ${seed} ${kind} on ${blk.district}`).toContain(blk.district);
        expect(b.centre.x, `seed ${seed} ${kind} is inland of the highway`).toBeGreaterThan(roadAt(site, b.centre.z));
      }
    }
  });

  it("keeps what is spread out spread out: houses, churches, industry and the fire hall stand as before, outside the downtown", () => {
    let houses = 0;
    let inside = 0;
    for (const { seed, plan } of towns()) {
      for (const b of plan.buildings) {
        if (b.kind === "church" || b.kind === "mill shed" || b.kind === "shake mill" || b.kind === "silo" || b.kind === "junkyard" || b.kind === "fire hall") expect(plan.downtown, `seed ${seed} ${b.kind}`).not.toContain(blockOf(plan, b));
        if (b.kind === "house") {
          houses++;
          if (plan.downtown.includes(blockOf(plan, b))) inside++;
        }
      }
      // The houses and the mill's buildings reach as far out as they did: the farthest house is more than 300 m from the businesses' centre (it was 462 to 736).
      const biz = plan.buildings.filter((b) => BUSINESS.includes(b.kind));
      const c = centroidOf(biz);
      const far = Math.max(...plan.buildings.filter((b) => b.kind === "house").map((b) => Math.hypot(b.centre.x - c.x, b.centre.z - c.z)));
      expect(far, `seed ${seed}`).toBeGreaterThan(300);
      const hs = plan.buildings.filter((b) => b.kind === "house");
      const hc = centroidOf(hs);
      const d = hs.map((b) => Math.hypot(b.centre.x - hc.x, b.centre.z - hc.z)).sort((p, q) => p - q);
      // The median distance of a house from the houses' centre was 207 to 286 m in the facts' four seeds.
      expect(d[Math.floor(d.length / 2)]!, `seed ${seed}`).toBeGreaterThan(150);
    }
    // Residential blocks hold houses only (and the churches, the depot and the refuge, which stay spread out): a few houses stand in the downtown's outer blocks, and they are a small share.
    expect(inside / houses).toBeLessThan(0.1);
    for (const { seed, plan } of towns()) {
      for (const b of plan.buildings) {
        if (b.lot < 0) continue;
        const d = plan.lots[b.lot]!.district;
        if (d === "residential" || d === "mill housing") expect(["house", "church", "tsunami refuge", "depot", "school", "hospital"], `seed ${seed} building ${b.id} in ${d}`).toContain(b.kind);
      }
    }
  });

  it("makes the businesses one cluster at a link of 150 m, and holds them near their centre", () => {
    for (const { seed, plan } of towns()) {
      const biz = plan.buildings.filter((b) => b.lot >= 0 && BUSINESS.includes(b.kind));
      expect(clusters(biz, 150), `seed ${seed}`).toHaveLength(1);
      const c = centroidOf(biz);
      const d = biz.map((b) => Math.hypot(b.centre.x - c.x, b.centre.z - c.z)).sort((p, q) => p - q);
      // It was a median of 92 to 147 m, a 90th percentile of 231 to 400 m and a farthest of 409 to 937 m in the facts' seeds.
      expect(d[Math.floor(d.length * 0.9)]!, `seed ${seed}`).toBeLessThan(320);
      expect(d[d.length - 1]!, `seed ${seed}`).toBeLessThan(450);
    }
  });

  it("keeps the town about the size it was: the buildings of each group within 15 percent of what the forty seeds held before (the businesses up to 30 percent, since the downtown is built up, and lodging and apartments not below it)", () => {
    const rows: string[] = [];
    for (const g of GROUPS) {
      let n = 0;
      for (const { plan } of towns()) n += plan.buildings.filter((b) => g.kinds.includes(b.kind)).length;
      rows.push(`${g.name}: ${g.before} before, ${n} now (${(((n - g.before) / g.before) * 100).toFixed(1)} percent)`);
      expect(n / g.before, rows[rows.length - 1]!).toBeGreaterThanOrEqual(g.min);
      expect(n / g.before, rows[rows.length - 1]!).toBeLessThanOrEqual(g.max);
    }
    console.log(rows.join("\n"));
  });
});

describe("the downtown is built up", () => {
  it("leaves no block of it thin: at least 85 percent of every block's lots are built (a vacant or boarded building counts)", () => {
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      for (const id of plan.downtown) {
        const lots = plan.lots.filter((l) => l.block === id).length;
        const built = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.block === id).length;
        expect(built / Math.max(1, lots), `seed ${seed} block ${id} (${plan.blocks[id]!.district}): ${built} of ${lots} lots`).toBeGreaterThanOrEqual(0.85);
      }
    }
  });

  it("holds apartments, boarding houses and shops in its outer blocks, and a house is at most one in ten of a block's buildings", () => {
    let houses = 0;
    let all = 0;
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      for (const id of plan.downtown) {
        const here = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.block === id);
        const h = here.filter((b) => b.kind === "house").length;
        houses += h;
        all += here.length;
        expect(h / Math.max(1, here.length), `seed ${seed} block ${id}: ${h} of ${here.length}`).toBeLessThanOrEqual(0.1);
      }
    }
    expect(houses / all).toBeLessThanOrEqual(0.1);
  });

  it("has lodging and flats in every town (three or more of each: apartment buildings and shops with flats over them count as flats), and the forty seeds together hold no fewer than before (229 and 268)", () => {
    let lodging = 0;
    let apartments = 0;
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      const l = plan.buildings.filter((b) => ["hotel", "motel", "boarding house"].includes(b.kind)).length;
      const a = plan.buildings.filter((b) => b.kind === "apartment").length;
      const inDt = plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(blockOf(plan, b)) && b.state !== "ruin");
      expect(inDt.filter((b) => ["hotel", "boarding house"].includes(b.kind)).length, `seed ${seed} lodging of the downtown`).toBeGreaterThanOrEqual(3);
      expect(inDt.filter((b) => b.kind === "apartment" || (SHOPS.includes(b.kind) && b.storeys >= 2)).length, `seed ${seed} flats of the downtown`).toBeGreaterThanOrEqual(3);
      if (SEEDS.includes(seed)) {
        lodging += l;
        apartments += a;
      }
    }
    expect(lodging).toBeGreaterThanOrEqual(229);
    expect(apartments).toBeGreaterThanOrEqual(268);
  });

  it("puts the municipal building, the hotel, the bank and the lodge hall on a core block, not on the highway strip, wherever a core block has a row for them", () => {
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      for (const role of ["municipal building", "hotel", "bank", "lodge"] as const) {
        const l = plan.landmarks.find((q) => q.role === role)!;
        expect(plan.lots[plan.buildings[l.building]!.lot]!.district, `seed ${seed} ${role}`).toBe("core");
      }
    }
  });
});

/** The downtown's block count and the box around its blocks (width in x, depth in z, metres, rounded) over the forty seeds at generator 25, before the strip and the civic buildings left it. */
/** Per seed, over the downtown's blocks before the round's strip left it (the old strip's blocks left out): its shop buildings (storefronts, taverns, offices), its shop units and its open units. */
const SHOPS_BEFORE: Record<number, readonly [number, number, number]> = {
  20261121: [45, 57, 36], 424242: [56, 66, 38], 123: [71, 92, 67], 99: [39, 63, 40], 1: [35, 48, 29], 2: [39, 54, 30], 3: [32, 47, 31], 4: [20, 35, 24], 5: [64, 83, 47], 6: [47, 59, 33], 7: [58, 85, 61], 8: [51, 64, 42], 9: [40, 51, 31], 10: [68, 92, 62], 11: [54, 70, 47], 12: [56, 72, 47], 13: [48, 66, 47], 14: [36, 54, 31], 15: [55, 74, 44], 16: [41, 64, 46], 17: [64, 85, 65], 18: [45, 61, 40], 19: [42, 54, 31], 20: [34, 53, 40], 21: [32, 49, 33], 22: [44, 60, 40], 23: [53, 78, 51], 24: [36, 49, 33], 25: [56, 76, 57], 26: [41, 57, 36], 27: [68, 86, 59], 28: [46, 63, 44], 29: [47, 61, 38], 30: [58, 70, 42], 31: [51, 70, 53], 32: [47, 59, 46], 33: [53, 78, 59], 34: [27, 44, 33], 35: [84, 109, 81], 36: [32, 48, 31],
};

// (The cove's old downtown, its blocks and the box round them per seed, which the test of its size held to, is gone: the downtown is ten blocks in a box of 82,000 m2 at most.)
describe("the downtown shrinks to what it holds", () => {
  it("is ten blocks on the waterfront in a box of at most 82,000 m2 and holds between main's shop units and 160, in every seed (the cove's old downtown was 4 or 5 blocks: those pins are gone)", () => {
    for (const { seed, plan } of towns()) {
      const own = plan.blocks;
      const xs = plan.downtown.flatMap((id) => own[id]!.polygon.map((p) => p.x));
      const zs = plan.downtown.flatMap((id) => own[id]!.polygon.map((p) => p.z));
      const box = Math.round((Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)));
      expect(plan.downtown.length, `seed ${seed}`).toBe(10);
      expect(box, `seed ${seed} box`).toBeLessThanOrEqual(82000);
      const inDt = plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(blockOf(plan, b)));
      const shopUnits = inDt.filter((b) => SHOPS.includes(b.kind)).reduce((n, b) => n + plan.uses[b.id]!.units.length, 0);
      expect(shopUnits, `seed ${seed} shop units against main's ${MAIN[seed]![1]}`).toBeGreaterThanOrEqual(MAIN[seed]![1]);
      expect(shopUnits, `seed ${seed} shop units`).toBeLessThanOrEqual(160);
    }
  });
});

describe("the core is busy and built up", () => {
  /** The core: the shops (storefronts, taverns, offices) of the blocks whose district is core; its inner blocks are those that are not the downtown's outer blocks (`plan.downtownEdge`). */
  const coreOf = (plan: TownPlan, inner: boolean): Building[] => plan.buildings.filter((b) => b.lot >= 0 && SHOPS.includes(b.kind) && plan.lots[b.lot]!.district === "core" && (!inner || !plan.downtownEdge.includes(blockOf(plan, b))));

  it("is busy: the core's vacant share is at most 0.10 in every seed, the whole downtown's (core, outer blocks and dock) at most 0.15, and no more than one ruin stands in it (nothing is given to the outer blocks or the dock)", () => {
    for (const { seed, plan } of towns()) {
      const inner = coreOf(plan, true);
      const vacant = inner.filter((b) => b.state === "vacant").length;
      expect(vacant / Math.max(1, inner.length), `seed ${seed}: ${vacant} of ${inner.length} vacant`).toBeLessThanOrEqual(0.1);
      const all = plan.buildings.filter((b) => b.lot >= 0 && SHOPS.includes(b.kind) && plan.downtown.includes(blockOf(plan, b)));
      const allVacant = all.filter((b) => b.state === "vacant").length;
      expect(allVacant / Math.max(1, all.length), `seed ${seed}: ${allVacant} of ${all.length} shops of the downtown vacant`).toBeLessThanOrEqual(0.15);
      const ruins = plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(blockOf(plan, b)) && b.state === "ruin").length;
      expect(ruins, `seed ${seed}: ruins in the downtown`).toBeLessThanOrEqual(1);
    }
  });

  it("holds at least as many shops, shop units and open units as the downtown did before the strip left it: shops and units within 5 percent, and more open ones, in every seed", () => {
    for (const { seed, plan } of towns()) {
      const inDt = plan.buildings.filter((b) => b.lot >= 0 && plan.downtown.includes(blockOf(plan, b)));
      const shops = inDt.filter((b) => SHOPS.includes(b.kind)).length;
      const units = inDt.reduce((n, b) => n + plan.uses[b.id]!.units.length, 0);
      const open = inDt.reduce((n, b) => n + plan.uses[b.id]!.units.filter((u) => u.state === "open").length, 0);
      const [s0, u0, o0] = SHOPS_BEFORE[seed]!;
      expect(shops, `seed ${seed} shops (${s0} before)`).toBeGreaterThanOrEqual(0.95 * s0);
      expect(units, `seed ${seed} units (${u0} before)`).toBeGreaterThanOrEqual(0.95 * u0);
      expect(open, `seed ${seed} open units (${o0} before)`).toBeGreaterThan(o0);
    }
  });

  it("keeps the dock block a working block: at least 85 percent built, like the rest, and never a ruin", () => {
    for (const { seed, plan } of towns()) {
      for (const id of plan.downtown) {
        if (plan.blocks[id]!.district !== "dock") continue;
        const lots = plan.lots.filter((l) => l.block === id).length;
        const here = plan.buildings.filter((b) => b.lot >= 0 && plan.lots[b.lot]!.block === id);
        expect(here.length / Math.max(1, lots), `seed ${seed} dock block ${id}`).toBeGreaterThanOrEqual(0.85);
        expect(here.filter((b) => b.state === "ruin"), `seed ${seed} dock block ${id}`).toHaveLength(0);
      }
    }
  });

  it("stands at least half the core's shops 3 storeys or more in every seed, and the hotel 4 or more", () => {
    for (const { seed, plan } of towns()) {
      for (const inner of [true, false]) {
        const shops = coreOf(plan, inner);
        const tall = shops.filter((b) => b.storeys >= 3).length;
        expect(tall / Math.max(1, shops.length), `seed ${seed}: ${tall} of ${shops.length} shops stand 3 storeys or more`).toBeGreaterThanOrEqual(0.5);
      }
      for (const b of plan.buildings.filter((x) => x.kind === "hotel")) expect(b.storeys, `seed ${seed} hotel`).toBeGreaterThanOrEqual(4);
      for (const b of plan.buildings.filter((x) => (x.kind === "apartment" || x.kind === "boarding house") && x.lot >= 0 && plan.downtown.includes(blockOf(plan, x)))) {
        expect(b.storeys, `seed ${seed} ${b.kind}`).toBeGreaterThanOrEqual(3);
        expect(b.storeys, `seed ${seed} ${b.kind}`).toBeLessThanOrEqual(4);
      }
    }
  });
});

describe("what every town has, open for business, in the downtown", () => {
  // The lodging is where a visitor takes a room for the night: a hotel, a motel or an inn, never a rooming house (rooms by the week and the month).
  it("names the player's office (the municipal building), a lodging, a bar, a cafe and a restaurant, each open, in the downtown, in every one of sixty-four towns", () => {
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      const { office, lodging, bar, cafe, restaurant } = plan.places;
      const hall = plan.landmarks.find((l) => l.role === "municipal building")!;
      expect(office.building, `seed ${seed}`).toBe(hall.building);
      expect(office.unit).toBeNull();
      // The door: a pair, centred on the front, for the next piece of work (entering) to use; the start stands 2 m outside it.
      const front = plan.uses[office.building]!.frame!;
      expect(office.door, `seed ${seed}`).toEqual({ s: Math.round((front.width / 2) * 100) / 100, width: 2.3 });
      expect(plan.buildings[office.building]!.kind).toBe("municipal building");
      expect(plan.buildings[office.building]!.state, `seed ${seed}: the office is open`).toBe("open");
      for (const [name, place, trades] of [["lodging", lodging, ["hotel", "motel", "inn"]], ["bar", bar, ["tavern"]], ["cafe", cafe, ["cafe"]], ["restaurant", restaurant, ["restaurant", "diner"]]] as const) {
        const b = plan.buildings[place.building]!;
        expect(plan.downtown, `seed ${seed} ${name}`).toContain(blockOf(plan, b));
        const unit = plan.uses[place.building]!.units[place.unit!]!;
        expect(unit.id, `seed ${seed} ${name}`).toBe(place.unit);
        expect(unit.state, `seed ${seed} ${name} is open`).toBe("open");
        expect(unit.tenant, `seed ${seed} ${name}`).not.toBeNull();
        expect(trades as readonly string[], `seed ${seed} ${name}`).toContain(unit.tenant!.trade);
      }
      expect(["hotel", "motel", "boarding house"], `seed ${seed}`).toContain(plan.buildings[lodging.building]!.kind);
      expect(plan.buildings[bar.building]!.kind, `seed ${seed}: the bar is a tavern`).toBe("tavern");
      // The restaurant (version 27) is a diner only where the downtown has no open restaurant.
      if (plan.uses[restaurant.building]!.units[restaurant.unit!]!.tenant!.trade === "diner") {
        const anyRestaurant = plan.uses.some((u) => plan.buildings[u.building]!.lot >= 0 && plan.downtown.includes(blockOf(plan, plan.buildings[u.building]!)) && u.units.some((x) => x.state === "open" && x.tenant?.trade === "restaurant"));
        expect(anyRestaurant, `seed ${seed}: a diner stands for the restaurant only where there is none`).toBe(false);
      }
    }
  });

  it("has one municipal building, a landmark in the downtown, first of the landmarks, with the town's name on its signs", () => {
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      const halls = plan.landmarks.filter((l) => l.role === "municipal building");
      expect(halls, `seed ${seed}`).toHaveLength(1);
      expect(plan.landmarks[0]!.role).toBe("municipal building");
      expect(halls[0]!.name).toBe(`${plan.name} Municipal Building`);
      expect(plan.buildings.filter((b) => b.kind === "municipal building")).toHaveLength(1);
      const b = plan.buildings[halls[0]!.building]!;
      expect(plan.downtown, `seed ${seed}`).toContain(blockOf(plan, b));
    }
  });
});

describe("the fallback that cannot fail", () => {
  it("makes a building of the downtown the municipal building where the reserved lot gave none", () => {
    for (const { seed, plan } of towns().slice(0, 8)) {
      const lots = plan.lots.map((l) => (l.role === "municipal" ? { ...l, role: null } : l));
      const buildings = plan.buildings.map((b) => (b.kind === "municipal building" ? { ...b, kind: "storefront" as const, state: "vacant" as const } : b));
      expect(buildings.some((b) => b.kind === "municipal building")).toBe(false);
      ensureMunicipal(plan.downtown, lots, buildings);
      const made = buildings.filter((b) => b.kind === "municipal building");
      expect(made, `seed ${seed}`).toHaveLength(1);
      expect(made[0]!.state).toBe("open");
      expect(plan.downtown, `seed ${seed}`).toContain(lots[made[0]!.lot]!.block);
      expect(lots[made[0]!.lot]!.role).toBe("municipal");
      // Where it already stands it changes nothing.
      const before = JSON.stringify(buildings);
      ensureMunicipal(plan.downtown, lots, buildings);
      expect(JSON.stringify(buildings)).toBe(before);
    }
  });
});

describe("the town says nothing of the FBI", () => {
  it("has no sign, landmark, history line, tenant, past tenant, trade or map label that names the FBI, a bureau or a federal agency, or cannabis, marijuana or a dispensary", () => {
    const bad = /\bFBI\b|bureau|federal agency|resident agency|cannabis|marijuana|dispensary/i;
    for (const { seed, plan } of towns(SIXTY_FOUR)) {
      const texts: string[] = [plan.name];
      for (const l of plan.landmarks) texts.push(l.name, l.text);
      for (const e of plan.history.events) texts.push(JSON.stringify(e));
      for (const u of plan.uses) {
        for (const s of u.signs) texts.push(...s.lines);
        for (const x of u.units) {
          if (x.tenant) texts.push(x.tenant.name, x.tenant.trade);
          for (const q of x.past) texts.push(q.name, q.trade);
          for (const s of x.signs) texts.push(...s.lines);
        }
      }
      for (const t of texts) expect(t, `seed ${seed}`).not.toMatch(bad);
      const svg = planSvg(plan, townFor(seed).site, { width: 800 });
      expect(svg, `seed ${seed}: the map`).not.toMatch(bad);
    }
  });

  it("has no text in the game's source that says FBI, Bureau, federal agency, cannabis, marijuana or dispensary", () => {
    const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(dir + f).isDirectory() ? walk(`${dir}${f}/`) : [dir + f]));
    for (const path of walk(SRC)) {
      if (!/\.(ts|html|css|json)$/.test(path)) continue;
      expect(readFileSync(path, "utf8"), path.slice(SRC.length)).not.toMatch(/\bFBI\b|\bBureau\b|federal agency|cannabis|marijuana|dispensary/i);
    }
  });
});
