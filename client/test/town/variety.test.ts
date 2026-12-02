import { describe, expect, it } from "vitest";
import { centroid } from "../../src/sim/town/geom.js";
import { TOWN_NAME } from "../../src/sim/town/names.js";
import { SEEDS, townFor } from "./sites.js";

describe("towns that a person would see as different", () => {
  const plans = SEEDS.map((s) => townFor(s));

  it("prints a one-line summary per seed", () => {
    const lines = plans.map(({ seed, plan }) => {
      const h = plan.history;
      const s = plan.seams[0];
      return [
        `seed ${String(seed).padStart(2)}`,
        plan.name.padEnd(22),
        `${h.founding.purpose} ${h.founding.year}`.padEnd(15),
        `grid ${String(plan.plats[0]!.bearing.deg).padStart(6)}deg/${h.firstPlat.basis}`.padEnd(22),
        `seam ${s ? Math.round(s.angle) : "-"}deg`,
        h.fire ? `fire ${h.fire.year} (${h.fire.burned})` : "no fire",
        h.railroad ? `rail ${h.railroad.year}` : "no rail",
        `mill ${h.mill.fate}${h.mill.fate === "closed" ? ` ${h.mill.closedYear}${h.mill.cleanup ? " cleanup" : ""}` : ""}`,
        h.countySeat.isSeat ? "seat" : "",
        `${plan.counts.blocks} blocks`,
        `${plan.counts.buildings} buildings`,
        `${plan.counts.vacant} vacant`,
      ].join("  ");
    });
    console.log(lines.join("\n"));
    expect(lines.length).toBe(40);
  });

  it("have the one waterfront bearing the estuary gives (the wharf plat's quay along x), at least 3 founding purposes, and both sides of each historical question", () => {
    const set = <T,>(f: (p: (typeof plans)[number]) => T): T[] => {
      const out: T[] = [];
      for (const p of plans) {
        const v = f(p);
        if (!out.includes(v)) out.push(v);
      }
      return out;
    };
    // (It was at least 4 bearings and 2 bases of the first plat: the first plat is the wharf plat along the bank everywhere now.)
    expect(set((p) => p.plan.plats[0]!.bearing.deg)).toEqual([90]);
    expect(set((p) => p.plan.history.firstPlat.basis)).toEqual(["wharf"]);
    expect(set((p) => p.plan.history.founding.purpose).length).toBeGreaterThanOrEqual(3);
    expect(set((p) => p.plan.history.fire !== null)).toHaveLength(2);
    expect(set((p) => p.plan.history.railroad !== null)).toHaveLength(2);
    expect(set((p) => p.plan.history.mill.fate)).toHaveLength(2);
    expect(set((p) => p.plan.history.countySeat.isSeat)).toHaveLength(2);
    expect(set((p) => p.plan.history.boom.bust1893)).toHaveLength(2);
    expect(set((p) => p.plan.plats[0]!.alley !== null)).toHaveLength(2);
  });

  it("have one town name, the owner's decision (Port Ashford in every world), and streets and businesses that are named differently from town to town; block counts span a real range", () => {
    const blocks = plans.map((p) => p.plan.counts.blocks);
    expect(Math.max(...blocks) - Math.min(...blocks)).toBeGreaterThanOrEqual(10);
    // The main port town's name is pinned (2026-11-30): every plan carries it.
    for (const p of plans) expect(p.plan.name, `seed ${p.seed}`).toBe(TOWN_NAME);
    expect(TOWN_NAME).toBe("Port Ashford");
    // What still varies: the names of the streets (each town draws its own from the tables) and of the businesses.
    const streetSets = plans.map((p) => p.plan.streets.filter((s) => s.kind === "street").map((s) => s.name).sort().join("|"));
    expect(new Set(streetSets).size, "street names differ town to town").toBeGreaterThanOrEqual(30);
    const businessSets = plans.map((p) =>
      p.plan.uses
        .flatMap((u) => u.units.map((x) => x.tenant?.name ?? ""))
        .filter((n) => n !== "")
        .sort()
        .join("|"),
    );
    expect(new Set(businessSets).size, "business names differ town to town").toBeGreaterThanOrEqual(30);
  });

  it("vary the layout itself, not only its numbers: what the estuaries give (the downtown's bank, the quay's length, the rows, where the town bridge stands, how far the company's plat reaches) and where the mill is", () => {
    const banks = new Set<number>();
    const quays = new Set<string>();
    const rowCounts = new Set<number>();
    const bridges = new Set<string>();
    const extents = new Set<string>();
    const millBanks = new Set<number>();
    for (const { plan, site } of plans) {
      const axis = site.estuary!.axisZ;
      const claim = plan.plats[0]!;
      // The downtown's rows: its blocks' depths from the axis fall in two clusters (the front street's row and the row behind the main street) or three (a row across the road inland, where fewer than two rows fit).
      const ds = plan.downtown.map((id) => Math.abs(centroid(plan.blocks[id]!.polygon).z - axis)).sort((a, b) => a - b);
      let rows = 1;
      for (let k = 1; k < ds.length; k++) if (ds[k]! - ds[k - 1]! > 25) rows++;
      rowCounts.add(rows);
      banks.add(Math.sign(claim.origin.z - axis));
      quays.add(Math.abs(plan.quay.b.x - plan.quay.a.x).toFixed(0));
      bridges.add(plan.townBridge === null ? "none" : plan.townBridge.x.toFixed(0));
      const co = plan.blocks.filter((b) => b.plat === "company");
      const xs = co.flatMap((b) => b.polygon.map((q) => q.x));
      extents.add(`${Math.round((Math.max(...xs) - Math.min(...xs)) / 20)}x${co.length}`);
      const mill = plan.landmarks.find((l) => l.role === "mill")!;
      millBanks.add(Math.sign(plan.buildings[mill.building]!.centre.z - axis));
    }
    expect(banks.size, "both banks hold a downtown").toBe(2);
    expect(millBanks.size, "the mill stands on either bank").toBe(2);
    expect(rowCounts.size, "the downtown has two rows on some seeds and three (one across the road) on others").toBe(2);
    // (The quay is 450 m wherever the straight bank allows it and 432 m where its columns are 72 m: two lengths over the 41 seeds.)
    expect(quays.size, "the quay's length").toBeGreaterThanOrEqual(2);
    expect(bridges.size, "the town bridge's station").toBeGreaterThanOrEqual(12);
    expect(extents.size, "the company plat's extent and block count").toBeGreaterThanOrEqual(20);
  });
});
