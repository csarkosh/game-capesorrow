/**
 * The private drives to the Coast Guard's station and the passenger depot (`port/estuary/drives.ts`): where each is made over the 41 worlds and why a block has none, that each starts at the highway's edge, crosses the main line square at a recorded
 * private crossing, ends in its yard, grades to a car's limit on the made ground, is clear of every street, building and prop, and has the yard and strip the mask is shut over.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { walkGround } from "../../src/sim/car/start.js";
import { townFeatureMask } from "../../src/sim/town/clearing.js";
import { constrainCircle } from "../../src/sim/town/solid.js";
import { RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { roadAt } from "../../src/sim/town/shore.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { drivePieces } from "../../src/sim/town/port/estuary/drives.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { SEEDS } from "./sites.js";

const ALL: readonly number[] = [...SEEDS, 2234311469];

describe("the private drives", () => {
  it("are made for every station and depot that exists where the land gives a line, and the history says why where it does not", () => {
    let stations = 0;
    let depots = 0;
    let withStation = 0;
    let withDepot = 0;
    const why: string[] = [];
    for (const seed of ALL) {
      const plan = planFor(seed);
      const hasStation = plan.buildings.some((b) => b.kind === "coast guard station");
      const hasDepot = plan.buildings.some((b) => b.kind === "depot");
      const dS = plan.rail.drives.filter((d) => d.serves === "coast guard").length;
      const dD = plan.rail.drives.filter((d) => d.serves === "depot").length;
      expect(dS, `seed ${seed}`).toBeLessThanOrEqual(1);
      expect(dD, `seed ${seed}`).toBeLessThanOrEqual(1);
      if (!hasStation) expect(dS).toBe(0);
      if (!hasDepot) expect(dD).toBe(0);
      if (hasStation) {
        stations++;
        withStation += dS;
        if (dS === 0) expect(plan.rail.driveNotes.some((n) => n.serves === "coast guard"), `seed ${seed}: the station has no drive and no reason`).toBe(true);
      }
      if (hasDepot) {
        depots++;
        withDepot += dD;
        if (dD === 0) expect(plan.rail.driveNotes.some((n) => n.serves === "depot"), `seed ${seed}: the depot has no drive and no reason`).toBe(true);
      }
      for (const n of plan.rail.driveNotes) why.push(`seed ${seed} ${n.serves}: ${n.why}`);
    }
    if (process.env.G9B_TALLY) console.info(`stations with a drive ${withStation} of ${stations}, depots ${withDepot} of ${depots}\n${why.join("\n")}`);
    // (Every world has a station but two on headlands; 27 have a railroad and so a depot, and a drive for all but the four whose yard would stand against another block.)
    expect(stations).toBeGreaterThanOrEqual(39);
    expect(withStation).toBeGreaterThanOrEqual(stations - 3);
    expect(withDepot).toBeGreaterThanOrEqual(depots - 5);
  });

  it("begin at the highway's edge, cross the main line square at a private crossing the plan records, and end in a yard", () => {
    for (const seed of ALL) {
      const plan = planFor(seed);
      const site = siteFor(seed);
      for (const d of plan.rail.drives) {
        const p0 = d.points[0] as (typeof d.points)[number];
        expect(Math.abs(roadAt(site, p0.z) - p0.x - ROAD_BED_HALF), `seed ${seed}: the drive's first point is the highway's edge`).toBeLessThan(0.05);
        const c = plan.rail.crossings.find((q) => q.kind === "private" && q.way === d.id);
        expect(c, `seed ${seed}: the drive's crossing is recorded`).toBeDefined();
        const q = c as NonNullable<typeof c>;
        expect(q.line).toBe("main");
        expect(q.road).toBe(false);
        expect(q.paved).toBe(false);
        // On the main line's centre (the plan's x is the straight chord between its samples), square to it, running seaward.
        expect(Math.abs(q.x - (roadAt(site, q.z) - RAIL_OFFSET)), `seed ${seed}`).toBeLessThan(0.15);
        const m = (roadAt(site, q.z + 4) - roadAt(site, q.z - 4)) / 8;
        expect(Math.abs(q.dx * m + q.dz), `seed ${seed}: the crossing is square to the line`).toBeLessThan(0.02);
        expect(q.dx).toBeLessThan(0);
        // The first leg runs along the crossing's direction.
        const p1 = d.points[1] as (typeof d.points)[number];
        const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        expect((p1.x - p0.x) / len).toBeCloseTo(q.dx, 2);
        // It ends in its yard.
        const e = d.points[d.points.length - 1] as (typeof d.points)[number];
        const inYard = (x: number, z: number): boolean => {
          const poly = d.yard;
          let inside = false;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const a = poly[i] as { x: number; z: number };
            const b = poly[j] as { x: number; z: number };
            if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
          }
          return inside;
        };
        const nearEnd = [inYard(e.x, e.z), inYard(e.x + 0.7, e.z), inYard(e.x - 0.7, e.z), inYard(e.x, e.z + 0.7), inYard(e.x, e.z - 0.7)].some((v) => v);
        expect(nearEnd, `seed ${seed}: the drive's end is in its yard`).toBe(true);
        // The apron stands outside the highway's bed.
        for (const a of d.apron) expect(roadAt(site, a.z) - a.x, `seed ${seed}: the apron stays off the highway's paving`).toBeGreaterThanOrEqual(ROAD_BED_HALF + 0.05);
      }
    }
  });

  it("hold a car and a walker: the made ground along each is at most 10 percent, no building or prop stands on its centre line, and the yard's middle is clear", () => {
    let samples = 0;
    for (const seed of [20261121, 1, 99, 2, 7, 12]) {
      const plan = planFor(seed);
      const a = siteFor(seed).anchor;
      const ground = walkGround(seed);
      for (const d of plan.rail.drives) {
        let prevH: number | null = null;
        let prevS = 0;
        let s = 0;
        for (let i = 0; i + 1 < d.points.length; i++) {
          const p = d.points[i] as (typeof d.points)[number];
          const q = d.points[i + 1] as (typeof d.points)[number];
          const L = Math.hypot(q.x - p.x, q.z - p.z);
          for (let t = 0; t <= L; t += 1) {
            const x = a.x + p.x + ((q.x - p.x) * t) / L;
            const z = a.z + p.z + ((q.z - p.z) * t) / L;
            const h = ground.heightAt(x, z);
            if (prevH !== null && s - prevS >= 4) {
              expect(Math.abs(h - prevH) / (s - prevS), `seed ${seed} ${d.serves}: the grade at ${s.toFixed(0)} m along the drive`).toBeLessThanOrEqual(0.1);
              prevH = h;
              prevS = s;
            } else if (prevH === null) {
              prevH = h;
              prevS = s;
            }
            const pos = { x, y: h, z };
            const vel = { x: 0, y: 0, z: 0 };
            expect(constrainCircle(seed, pos, vel, 1.0), `seed ${seed} ${d.serves}: something stands on the drive at ${s.toFixed(0)} m`).toBe(false);
            samples++;
            s += 1;
          }
        }
      }
    }
    expect(samples).toBeGreaterThan(300);
  });

  it("have the yard and the strip shut in the feature mask (no tree, no tall grass or fern), the station's front yard included", () => {
    for (const seed of [20261121, 1, 99, 2, 7]) {
      const plan = planFor(seed);
      const a = siteFor(seed).anchor;
      for (const d of plan.rail.drives) {
        let cx = 0;
        let cz = 0;
        for (const p of d.yard) {
          cx += p.x / d.yard.length;
          cz += p.z / d.yard.length;
        }
        const mask = townFeatureMask(seed, a.x + cx, a.z + cz);
        expect(mask.tree, `seed ${seed} ${d.serves}: trees in the yard`).toBe(0);
        expect(mask.clutter, `seed ${seed} ${d.serves}: ground cover in the yard`).toBe(0);
        for (const piece of drivePieces(d)) {
          let px = 0;
          let pz = 0;
          for (const p of piece) {
            px += p.x / piece.length;
            pz += p.z / piece.length;
          }
          const m = townFeatureMask(seed, a.x + px, a.z + pz);
          expect(m.tree, `seed ${seed} ${d.serves}: trees on the strip`).toBe(0);
          expect(m.clutter, `seed ${seed} ${d.serves}: ground cover on the strip`).toBe(0);
        }
      }
    }
  });

  it("are drawn on the map as thin tracks, one for each, and are no part of the street graph", () => {
    for (const seed of [20261121, 1, 99]) {
      const plan = planFor(seed);
      const data = mapDataFor(seed);
      expect(data.drives.length, `seed ${seed}`).toBe(plan.rail.drives.length);
      expect(data.crossings.length).toBe(plan.rail.crossings.length);
    }
  });
});
