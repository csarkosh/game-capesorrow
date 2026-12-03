/**
 * What a player can walk round is there from every side: the town's materials cull back faces, so a sheet laid once is gone from behind. A fence's
 * mesh and posts, and the side walls of a shop's recessed entry seen from inside through the window. (The whole town's open faces are `openFaces.test.ts`'s,
 * which reads neither glass nor the inside of a building.)
 */
import { describe, expect, it } from "vitest";
import "./world.js";
import { finish } from "@csarkosh/engine/game/syncJobs";
import { CHAIN_SEED } from "../../src/game/town/buildingKit.js";
import { MeshBuilder, SURFACE_FLOATS, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { fenceGeometry } from "../../src/game/town/props/fenceGeometry.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import { xp } from "../../src/game/town/roomKit.js";
import { buildingLevels } from "../../src/game/town/buildingGeometry.js";

const g = townGround(20261121);

/** Each triangle's three corners, the way it faces (against its winding's turn, as the engine has it) and its first corner's index. */
function facing(a: MeshArrays): { p: number[][]; n: number[]; v: number }[] {
  const at = (i: number): number[] => [a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number];
  const out: { p: number[][]; n: number[]; v: number }[] = [];
  for (let t = 0; t < a.indices.length; t += 3) {
    const v = a.indices[t] as number;
    const [p, q, r] = [at(v), at(a.indices[t + 1] as number), at(a.indices[t + 2] as number)] as [number[], number[], number[]];
    const [ux, uy, uz, wx, wy, wz] = [q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!, r[0]! - p[0]!, r[1]! - p[1]!, r[2]! - p[2]!];
    const c = [-(uy * wz - uz * wy), -(uz * wx - ux * wz), -(ux * wy - uy * wx)];
    const l = Math.hypot(c[0]!, c[1]!, c[2]!) || 1;
    out.push({ p: [p, q, r], n: c.map((k) => k / l), v });
  }
  return out;
}

describe("a fence", () => {
  for (const kind of ["chain", "board", "picket", "wire"] as const) {
    it(`of ${kind} is there from both sides and from both ends`, () => {
      const f = g.plan.props.fences.find((q) => q.kind === kind && q.gate === null && Math.hypot(q.bx - q.ax, q.bz - q.az) > 8)!;
      const solid = new MeshBuilder();
      const glass = new MeshBuilder();
      fenceGeometry(g, { solid: () => solid, glass: () => glass }, f, "full");
      const l = Math.hypot(f.bx - f.ax, f.bz - f.az);
      const [dx, dz] = [(f.bx - f.ax) / l, (f.bz - f.az) / l];
      const area = (a: MeshArrays, x: number, z: number): number => facing(a).reduce((t, { p, n }) => {
        const k = n[0]! * x + n[2]! * z;
        if (k <= 0.1) return t;
        const [u, w] = [p[1]!.map((q, i) => q - p[0]![i]!), p[2]!.map((q, i) => q - p[0]![i]!)];
        return t + (k * Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!)) / 2;
      }, 0);
      const solidArrays = solid.finish();
      const glassArrays = glass.finish();
      const same = (p: number, q: number): void => expect(Math.min(p, q) / Math.max(p, q, 1e-9)).toBeGreaterThan(0.8);
      same(area(solidArrays, -dz, dx), area(solidArrays, dz, -dx));
      same(area(solidArrays, dx, dz), area(solidArrays, -dx, -dz));
      if (kind === "chain") {
        expect(area(glassArrays, -dz, dx)).toBeGreaterThan(8);
        same(area(glassArrays, -dz, dx), area(glassArrays, dz, -dx));
        expect(glassArrays.surface[2]).toBe(CHAIN_SEED);
      }
    });
  }

  it("has its backs on the corners it already has", () => {
    const f = g.plan.props.fences.find((q) => q.kind === "chain" && q.gate === null)!;
    const glass = new MeshBuilder();
    fenceGeometry(g, { solid: () => new MeshBuilder(), glass: () => glass }, f, "full");
    const a = glass.finish();
    expect(a.indices.length / 3).toBe((a.positions.length / 3 / 4) * 4);
  });
});

describe("a recessed shop entry", () => {
  for (const detail of ["full", "low"] as const) it(`has its side walls on the room's side too, on the ${detail} tier`, () => {
    const batches = finish(townGeometry(g, detail, { x: 0, z: 0 }));
    const solid = batches.filter((b) => b.layer === "solid").flatMap((b) => facing(b.arrays).map((t) => ({ ...t, glow: b.arrays.surface[t.v * SURFACE_FLOATS + 3] as number })));
    let entries = 0;
    for (const b of g.plan.buildings) {
      const xf = buildingLevels(g, b).xf;
      if (xf === null || b.state === "ruin") continue;
      for (const unit of g.plan.uses[b.id]?.units ?? []) {
        const r = unit.door.recess;
        if (r < 0.4 || unit.state === "vacant boarded" || unit.interior.type === undefined) continue;
        // Half way into the recess at each side of the door's opening: a face of the room (it glows with the room's light) that looks away from the opening.
        for (const sg of [-1, 1]) {
          // An entry at the end of its unit has no room on that side.
          const side = unit.door.s + (sg * unit.door.width) / 2;
          if (side < unit.s0 + 0.15 || side > unit.s1 - 0.15) continue;
          const at = xp(xf, unit.door.s + (sg * unit.door.width) / 2, r / 2, 0);
          const hit = solid.some(({ p, n, glow }) => {
            if (glow <= 0 || (n[0]! * xf.tx + n[2]! * xf.tz) * sg < 0.95) return false;
            if (p.some((q) => Math.abs((q[0]! - at[0]) * xf.tx + (q[2]! - at[2]) * xf.tz) > 0.1)) return false;
            const d = p.map((q) => -(q[0]! - at[0]) * xf.nx - (q[2]! - at[2]) * xf.nz);
            const y = p.map((q) => q[1]!);
            return Math.min(...d) < 0.01 && Math.max(...d) > -0.01 && Math.max(...y) - Math.min(...y) > 0.7;
          });
          expect(hit, `building ${b.id} unit ${unit.id} side ${sg}`).toBe(true);
        }
        entries++;
      }
    }
    expect(entries).toBeGreaterThan(10);
  });
});
