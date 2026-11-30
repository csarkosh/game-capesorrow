/**
 * The downtown's waterfront record on a bank of the estuary (`port/estuary/waterfront.ts`): on the 41 real estuaries and the synthetic one, with its fallbacks. The record is plain data a layout stage lays blocks from, so these
 * tests read it alone: the quay on the run with an exact bearing, the rows between quay and road on every seed, the cross streets, the wharf street and its pier, the length the downtown may take, determinism.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bankWaterfrontOf, WATERFRONT, type Waterfront } from "../../src/sim/town/port/estuary/waterfront.js";
import { ROAD_CLEAR, lineD, waterD } from "../../src/sim/town/port/estuary/bank.js";
import { straightRunOf } from "../../src/sim/town/shore.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { TownSite } from "../../src/sim/town/site.js";
import { ESTUARY_SEEDS, estuaryFor } from "./estuarySite.js";
import { ALL_SEEDS } from "./estuaryZones.js";

/** What a record must hold, as a list of what is wrong with it. */
function problemsOf(site: TownSite, w: Waterfront, expectSegments: 1 | 2): string[] {
  const out: string[] = [];
  const say = (ok: boolean, what: string): void => {
    if (!ok && out.length < 12) out.push(what);
  };
  const est = site.estuary!;
  const run = straightRunOf(site, w.bank)!;
  say(w.bearing.a * w.bearing.a + w.bearing.b * w.bearing.b === w.bearing.c * w.bearing.c, "the bearing is not a triple");
  say(w.bearing.a === 1 && w.bearing.b === 0 && w.bearing.c === 1, "the run's bearing is not (1, 0, 1)");
  say(w.u.x === 1 && w.u.z === 0 && w.v.x === 0 && w.v.z === w.bank, "u and v are not exact");
  say(w.mirrored === (w.bank === 1), "mirrored");
  say(w.segments.length === expectSegments, `segments ${w.segments.length}`);
  const runSeg = w.segments[w.segments.length - 1]!;
  // The quay line lies along x, 3 m toward the water of the waterline (the wall 8 m, the apron 5 m between), inside the straight run.
  const runD = Math.abs(run.z - est.axisZ);
  say(runSeg.kind === "run" && runSeg.a.z === runSeg.b.z, "the run's quay line is not along x");
  say(Math.abs(Math.abs(runSeg.a.z - est.axisZ) - (runD - 3)) < 1e-9, "the quay line is not 3 m toward the water of the run's waterline");
  say(Math.abs(Math.abs(runSeg.wall.a.z - est.axisZ) - (runD - 8)) < 1e-9, "the wall is not 8 m toward the water of the run's waterline");
  say(runSeg.a.x >= run.x0 - 1e-9 && runSeg.b.x <= run.x1 + 1e-9, "the quay line leaves the run");
  const want = expectSegments === 1 ? Math.min(WATERFRONT.LENGTH_MIN, w.run.length) : WATERFRONT.LENGTH_MIN - 40;
  say(w.length >= want - 1e-6 && w.length <= WATERFRONT.LENGTH_HARD, `the quay is ${w.length.toFixed(0)} m`);
  say(w.length <= WATERFRONT.LENGTH_MAX + 1e-6 || expectSegments === 2, `over the length the downtown may take: ${w.length}`);
  say(w.span.x0 === w.segments[0]!.a.x && w.span.x1 === runSeg.b.x, "span");
  // Columns and cross streets: pitch, rows, the depth the back limit leaves.
  const W = WATERFRONT;
  for (const seg of w.segments) {
    for (let i = 1; i < seg.cross.length; i++) {
      const pitch = seg.cross[i]!.s - seg.cross[i - 1]!.s;
      say(pitch >= W.CROSS_MIN - 1e-6 && pitch <= W.CROSS_MAX + 1e-6, `cross street pitch ${pitch.toFixed(1)}`);
    }
    say(seg.columns.length > 0 && seg.cross.length >= seg.columns.length, "columns and cross streets");
    for (const c of seg.columns) {
      const need = W.FRONT + w.widths.row0 + w.widths.main;
      say(c.depth >= need - 1e-6, `a column is ${c.depth.toFixed(0)} m deep, under ${need}`);
      say(c.room === c.depth - need, "room");
      say((c.row1 === "double") === (c.room >= W.ROW1_DOUBLE), "double row 1 only from 58 m");
      say((c.row1 === "none") === (c.room < W.ROW1_MIN), "no row 1 only under 26 m");
      say(c.rows === 2 || c.across, "fewer than two rows and no row across the road");
      say(c.across === (c.rows === 1), "a row across the road exactly where fewer than two rows fit");
      say(c.s0 >= 0 && c.s1 <= seg.length + 1e-6 && c.s1 > c.s0, "column span");
    }
    for (const c of seg.cross) {
      // Where a cross street meets the back limit: the corridor edge of the road inland, or the street still to be laid.
      const d = (c.back.z - est.axisZ) * w.bank;
      if (w.back === "road") say(Math.abs(lineD(site, w.bank, "road", c.back.x) - ROAD_CLEAR - d) < 1.5, `a cross street ends ${(lineD(site, w.bank, "road", c.back.x) - ROAD_CLEAR - d).toFixed(1)} m off the road's corridor`);
      say(d > waterD(site, w.bank, c.back.x), "a cross street ends in the water");
    }
  }
  say(w.widths.row0 >= W.ROW0_SQUEEZE && w.widths.row0 <= W.ROW0_MAX, `row 0 is ${w.widths.row0}`);
  say(w.squeezed === (w.widths.row0 < W.ROW0_MIN), "squeezed");
  say(w.rows.two + w.rows.oneAndAcross === w.segments.reduce((n, s) => n + s.columns.length, 0), "row counts");
  // The wharf street and its pier.
  const wseg = w.segments[w.wharf.segment]!;
  const wharf = wseg.cross.filter((c) => c.wharf);
  say(wharf.length === 1 && wharf[0]!.at.x === w.wharf.x, "one wharf street");
  say(wharf.length === 1 && wharf[0]!.s > 0 && wharf[0]!.s < wseg.length, "the wharf street is an inner street");
  const pier = w.wharf.pier;
  const pierLen = Math.abs(pier.b.z - pier.a.z);
  say(pierLen >= 20 && pierLen <= W.PIER_LENGTH + 1e-9, `the pier is ${pierLen} m`);
  say(Math.abs(pier.b.z - est.axisZ) >= W.PIER_KEEP - 1e-9, "the pier comes within 45 m of the axis");
  say(w.fits === (w.problems.length === 0) && w.problems.length === 0, `the record's own problems: ${w.problems.join("; ")}`);
  return out;
}

const REAL_ROWS: string[] = [];

describe("the waterfront record on the 41 real estuaries", () => {
  it("holds on the road's bank, behind the quay the road inland's corridor, on every seed", () => {
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const bank = site.estuary!.road.side;
      const w = bankWaterfrontOf(site, bank);
      expect(w.bank).toBe(bank);
      expect(w.back).toBe("road");
      expect(problemsOf(site, w, 1), `seed ${seed}`).toEqual([]);
      REAL_ROWS.push(`${seed}: ${w.rows.two} of ${w.rows.two + w.rows.oneAndAcross} columns with two rows, ${w.rows.oneAndAcross} with one and a row across the road`);
    }
  });

  it("gives every seed two rows between the quay and the road, or one and a row across it, with nothing worse", () => {
    let twoAll = 0;
    let withAcross = 0;
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const w = bankWaterfrontOf(site, site.estuary!.road.side);
      if (w.rows.oneAndAcross === 0) twoAll++;
      else withAcross++;
      expect(w.depth.min, `seed ${seed}`).toBeGreaterThanOrEqual(WATERFRONT.FRONT + WATERFRONT.ROW0_SQUEEZE + WATERFRONT.MAIN);
    }
    // Reported in the session: most estuaries hold two rows along the whole downtown.
    expect(twoAll + withAcross).toBe(ALL_SEEDS.length);
    expect(twoAll).toBeGreaterThan(20);
  });

  it("takes 450 to 650 m of quay where the run allows, and the whole run where it does not", () => {
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const w = bankWaterfrontOf(site, site.estuary!.road.side);
      const run = w.run.length;
      expect(w.length, `seed ${seed}`).toBeLessThanOrEqual(WATERFRONT.LENGTH_HARD);
      if (run >= WATERFRONT.LENGTH_MIN) expect(w.length, `seed ${seed}`).toBeGreaterThanOrEqual(WATERFRONT.LENGTH_MIN - 1e-6);
      else expect(w.length, `seed ${seed}`).toBeCloseTo(run, 6);
    }
  });

  it("is also valid on the other bank, backed by a street still to be laid", () => {
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const bank = (site.estuary!.road.side === 1 ? -1 : 1) as 1 | -1;
      const w = bankWaterfrontOf(site, bank);
      expect(w.back).toBe("street");
      expect(problemsOf(site, w, 1), `seed ${seed}`).toEqual([]);
    }
  });

  it("is the same record every time, as plain data", () => {
    for (const seed of [20261121, 7, 99]) {
      const site = siteFor(seed);
      const a = bankWaterfrontOf(site, site.estuary!.road.side);
      const b = bankWaterfrontOf(site, site.estuary!.road.side);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    }
  });

  it("reports the rows of each seed", () => {
    if (process.env.TOWN_ZONES_DIR !== undefined) {
      mkdirSync(process.env.TOWN_ZONES_DIR, { recursive: true });
      writeFileSync(join(process.env.TOWN_ZONES_DIR, "rows.txt"), REAL_ROWS.join("\n") + "\n");
    }
    expect(REAL_ROWS.length).toBeGreaterThan(0);
  });
});

describe("the waterfront record on the synthetic estuary", () => {
  for (const seed of ESTUARY_SEEDS) {
    it(`holds on the default, on either bank (seed ${seed})`, () => {
      const site = estuaryFor(seed, "default");
      const e = site.estuary!;
      expect(problemsOf(site, bankWaterfrontOf(site, e.road.side), 1)).toEqual([]);
      expect(problemsOf(site, bankWaterfrontOf(site, (e.road.side === 1 ? -1 : 1) as 1 | -1), 1)).toEqual([]);
    });

    it(`is a two-segment line into the funnel where the run is under 380 m (seed ${seed})`, () => {
      const site = estuaryFor(seed, "bothShort");
      const e = site.estuary!;
      const w = bankWaterfrontOf(site, e.road.side);
      expect(w.segments.map((s) => s.kind)).toEqual(["funnel", "run"]);
      expect(problemsOf(site, w, 2)).toEqual([]);
      const [chord, run] = w.segments as [Waterfront["segments"][number], Waterfront["segments"][number]];
      // The chord ends where the run begins, runs inland and away from the axis along the funnel's waterline, and is no longer than the funnel.
      expect(chord.b).toEqual(run.a);
      expect(chord.a.x).toBeLessThan(chord.b.x);
      expect(Math.abs(chord.a.z)).toBeLessThan(Math.abs(chord.b.z));
      expect(chord.a.x).toBeGreaterThan(e.x0 + 100);
      expect(chord.length).toBeGreaterThanOrEqual(WATERFRONT.CHORD_MIN - 10);
      expect(chord.bearing.a * chord.bearing.a + chord.bearing.b * chord.bearing.b).toBe(chord.bearing.c * chord.bearing.c);
      expect(Math.abs(chord.u.x * chord.u.x + chord.u.z * chord.u.z - 1)).toBeLessThan(1e-9);
      // The chord stays within a few metres of the waterline it follows (the quay's setback).
      for (let s = 0; s <= chord.length; s += 16) {
        const x = chord.a.x + chord.u.x * s;
        const z = chord.a.z + chord.u.z * s;
        expect(Math.abs((z - e.axisZ) * w.bank - (waterD(site, w.bank, x) - 3)), `s ${s}`).toBeLessThan(14);
      }
    });
  }
});
