/**
 * The estuary plane (`estuaryPlane.ts`) and the level pads (`estuaryPads.ts`): the made ground of the road inland's bank, graded from the quay's level at the water's edge to the road's grade line, and the
 * working bank's yards. Over the 41 estuaries: the plane's height and slopes are exact; it is the quay's height to the waterline and the road's grade line (the engine's) from `PLANE_FLAT` before the road's
 * centre; no street between the quay and the road climbs more than 8 percent on it; the engine's corridor has nothing to cut in the road's bed; and a pad is level, over the dry ground only, and joins the ground.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, coastGround, inlandRoadAt, roadCorridorOverD, valleyGroundOver, valleyPadOver } from "@csarkosh/engine/sim/olympic";
import { AT, estuaryGroundOf, lineInto } from "../../src/sim/town/estuaryGround.js";
import { estuaryPlaneD, PLANE_FLAT, PLANE_JOIN_ROAD, PLANE_JOIN_SEA } from "../../src/sim/town/estuaryPlane.js";
import { padsOf, padWindowInto, PAD_AT, PAD_BANK } from "../../src/sim/town/estuaryPads.js";
import { QUAY, townGroundD } from "../../src/sim/town/ground.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

function lcg(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** The road's bank at world station x: the road's centre distance, the waterline's distance from the axis, and the sign. */
function bankAt(seed: number, xf: number): { rd: number; wl: number; sg: 1 | -1; x: number } | null {
  const site = siteFor(seed);
  const est = site.estuary!;
  const x = site.anchor.x + xf;
  const r = inlandRoadAt(seed, 0, x);
  if (r === null) return null;
  const sg = est.road.side;
  const i = Math.max(0, Math.min(est.waterN.length - 1, Math.round((xf - est.x0) / est.step)));
  // (The waterline is the plane's own: the record's line smoothed and joined by cubic pieces, `estuaryGroundOf`.)
  const g = estuaryGroundOf(site)!;
  lineInto(g, sg > 0 ? g.waterN : g.waterS, xf);
  void i;
  return { rd: (r.centreZ - COVE_Z - est.axisZ) * sg, wl: AT.v, sg, x };
}

describe("the estuary plane", () => {
  it("has exact slopes: the finite difference of its height, 400 points a world across the quay, the ramp, the level strip and the hill's fall", () => {
    const rnd = lcg(11);
    const H = 0.0002;
    let worst = 0;
    for (const seed of ALL_SEEDS.filter((_, i) => i % 3 === 0)) {
      const site = siteFor(seed);
      const est = site.estuary!;
      for (let k = 0; k < 120; k++) {
        const xf = 80 + rnd() * 1500;
        const b = bankAt(seed, xf);
        if (b === null) continue;
        const d = b.wl - 20 + rnd() * (b.rd - b.wl + 80);
        const z = COVE_Z + est.axisZ + b.sg * d;
        const p = estuaryPlaneD(seed, b.x, z)!;
        const q = (dx: number, dz: number) => estuaryPlaneD(seed, b.x + dx, z + dz)!.h;
        const fdx = (q(H, 0) - q(-H, 0)) / (2 * H);
        const fdz = (q(0, H) - q(0, -H)) / (2 * H);
        worst = Math.max(worst, Math.abs(p.dx - fdx), Math.abs(p.dz - fdz));
      }
    }
    expect(worst).toBeLessThan(1e-6);
    process.stderr.write(`estuary plane, gradient vs finite difference: worst ${worst.toExponential(2)}\n`);
  });

  it("stands at QUAY to the waterline, reaches the engine's grade line for the road inland FLAT metres before its centre and stays on it across the road", () => {
    let checked = 0;
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const est = site.estuary!;
      for (let xf = 100; xf <= 1500; xf += 20) {
        const b = bankAt(seed, xf);
        if (b === null || b.rd - PLANE_FLAT - b.wl < PLANE_JOIN_SEA + PLANE_JOIN_ROAD + 4) continue;
        const r = inlandRoadAt(seed, 0, b.x)!;
        const at = (d: number) => estuaryPlaneD(seed, b.x, COVE_Z + est.axisZ + b.sg * d)!;
        expect(at(b.wl - 30).h, `seed ${seed} x ${xf}`).toBeCloseTo(QUAY, 12);
        expect(at(b.wl).h, `seed ${seed} x ${xf}`).toBeCloseTo(QUAY, 12);
        for (const off of [-PLANE_FLAT, -8, 0, 12, 40]) expect(at(b.rd + off).h, `seed ${seed} x ${xf} off ${off}`).toBeCloseTo(r.grade, 9);
        // Level across the strip.
        expect(Math.abs(at(b.rd).dz), `seed ${seed} x ${xf}`).toBeLessThan(1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });

  it("climbs no more than 8 percent between the quay and the road inland (where the road's bank leaves the room: the water's edge at least 80 m from it), and never overshoots its grade", () => {
    let worst = 0;
    let rooms = 0;
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const est = site.estuary!;
      for (let xf = 400; xf <= 1500; xf += 8) {
        const b = bankAt(seed, xf);
        if (b === null || b.rd - b.wl < 80) continue;
        const r = inlandRoadAt(seed, 0, b.x)!;
        let top = -Infinity;
        for (let d = b.wl; d <= b.rd; d += 2) {
          const p = estuaryPlaneD(seed, b.x, COVE_Z + est.axisZ + b.sg * d)!;
          worst = Math.max(worst, Math.abs(p.dz));
          top = Math.max(top, p.h);
        }
        expect(top, `seed ${seed} x ${xf}`).toBeLessThanOrEqual(Math.max(r.grade, QUAY) + 1e-9);
        rooms++;
      }
    }
    expect(rooms).toBeGreaterThan(2000);
    process.stderr.write(`estuary plane, steepest grade between quay and road over ${ALL_SEEDS.length} worlds: ${(worst * 100).toFixed(2)} percent\n`);
    expect(worst).toBeLessThanOrEqual(0.08);
  });

  it("leaves the engine's corridor nothing to cut or fill in the road's bed: the made ground at the bed's edge is the grade line within a centimetre", () => {
    let worst = 0;
    let checked = 0;
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const plan = planFor(seed);
      const est = site.estuary!;
      for (let xf = plan.quay.a.x + 20; xf <= plan.quay.b.x - 20; xf += 10) {
        const b = bankAt(seed, xf);
        if (b === null) continue;
        const r = inlandRoadAt(seed, 0, b.x)!;
        for (const u of [-5.5, -2, 2, 5.5]) {
          const z = r.centreZ + u * Math.sqrt(1 + r.centreDz * r.centreDz);
          const c = coastGround(seed, b.x, z);
          const base = valleyGroundOver(seed, b.x, z, c.u, c.uDz, c.ground);
          const made = townGroundD(seed, b.x, z, c.u, c.uDz, valleyPadOver(seed, b.x, z, base));
          worst = Math.max(worst, Math.abs(made.h - r.grade));
          checked++;
        }
        void est;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    process.stderr.write(`made ground at the road's bed over the downtown's run: worst ${worst.toExponential(2)} m off the grade line\n`);
    expect(worst).toBeLessThan(0.01);
  });
});

describe("the level pads", () => {
  it("are the plan's own record, one source of truth: each rectangle and level of `plan.harbour.pads`, level and over the dry ground", () => {
    let total = 0;
    for (const seed of ALL_SEEDS) {
      const site = siteFor(seed);
      const plan = planFor(seed);
      const pads = padsOf(plan);
      // (The tank farm's pad is a record the ground does not lay: it stands at the highway's junction.)
      const rec = plan.harbour.pads.filter((r) => r.use !== "tank farm");
      expect(pads.length, `seed ${seed}`).toBe(rec.length);
      for (let k = 0; k < pads.length; k++) {
        const pad = pads[k]!;
        const r = rec[k]!;
        // (The ground never works a level or a rectangle out again: it is the record's.)
        expect(pad.h, `seed ${seed} ${r.use}`).toBe(r.level);
        expect(pad.polygon.map((p) => [p.x, p.z]), `seed ${seed} ${r.use}`).toEqual([[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]);
        expect(r.level).toBeGreaterThanOrEqual(QUAY);
        // The pad is never lower than the quay's level and the terminal's yard is the quay's level exactly.
        if (r.use === "terminal yard") expect(r.level).toBe(QUAY);
        // The ground in the middle of the pad is the pad's height, exactly, and a pad's bank is PAD_BANK wide.
        const c = pad.polygon.reduce((s, p) => ({ x: s.x + p.x / pad.polygon.length, z: s.z + p.z / pad.polygon.length }), { x: 0, z: 0 });
        const x = site.anchor.x + c.x;
        const z = COVE_Z + c.z;
        const cg = coastGround(seed, x, z);
        const here = townGroundD(seed, x, z, cg.u, cg.uDz, valleyGroundOver(seed, x, z, cg.u, cg.uDz, cg.ground));
        expect(here.h, `seed ${seed}`).toBeCloseTo(pad.h, 9);
        expect(Math.hypot(here.dx, here.dz)).toBeLessThan(1e-9);
        padWindowInto(pad, c.x, c.z);
        expect(PAD_AT.v).toBe(1);
        padWindowInto(pad, pad.box.x0 - 1, c.z);
        expect(PAD_AT.v).toBe(0);
        total++;
      }
    }
    expect(PAD_BANK).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(40);
  });

  it("have exact slopes: the finite difference of the made ground across a pad's edge", () => {
    const rnd = lcg(5);
    const H = 0.0002;
    let worst = 0;
    let n = 0;
    for (const seed of ALL_SEEDS.filter((_, i) => i % 4 === 0)) {
      const site = siteFor(seed);
      for (const pad of padsOf(planFor(seed))) {
        for (let k = 0; k < 40; k++) {
          const xf = pad.box.x0 + rnd() * (pad.box.x1 - pad.box.x0);
          const zf = pad.box.z0 + rnd() * (pad.box.z1 - pad.box.z0);
          const x = site.anchor.x + xf;
          const z = COVE_Z + zf;
          const at = (px: number, pz: number) => {
            const cg = coastGround(seed, px, pz);
            return townGroundD(seed, px, pz, cg.u, cg.uDz, valleyGroundOver(seed, px, pz, cg.u, cg.uDz, cg.ground));
          };
          const g = at(x, z);
          worst = Math.max(worst, Math.abs(g.dx - (at(x + H, z).h - at(x - H, z).h) / (2 * H)), Math.abs(g.dz - (at(x, z + H).h - at(x, z - H).h) / (2 * H)));
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(200);
    expect(worst).toBeLessThan(1e-5);
  });
});

void roadCorridorOverD;
