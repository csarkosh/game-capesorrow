/**
 * A leg a sharp crossing closed with a planter (`Junction.closed`) has its curb and sidewalk begin where they clear the roadway of the street it meets, and not at the mouth, where the roadway's edge does: the
 * sidewalk lies further out toward that street than the roadway does, and at a sharp angle it was drawn on the other roadway for some metres (junction 48 of the played town, Garrick Street meeting Valley Road).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { walkStart } from "../../src/game/town/streetGeometry.js";
import { townGeometry, townGround } from "../../src/game/town/townGeometry.js";
import type { JunctionLeg } from "../../src/sim/town/types.js";

const PLAYED = 20261121;

const leg = (over: Partial<JunctionLeg>): JunctionLeg =>
  ({ street: 0, road: -1, kind: "street", name: "", x: 0, z: 0, dx: 0, dz: -1, from: 0, to: 0, roadway: 8.5, walk: 3.25, width: 15, half: 4.25, outer: 0, engine: false, mouth: 11.45, bandLeft: 11.45, bandRight: 3.56, ...over }) as JunctionLeg;

describe("where a closed leg's walk begins", () => {
  // A street going north to meet an east-west street 11 m wide at a sharp angle: the cross street runs from south-west to north-east.
  const cross = [leg({ street: 1, dx: 0.7071, dz: 0.7071, half: 5.5, mouth: 0 }), leg({ street: 1, dx: -0.7071, dz: -0.7071, half: 5.5, mouth: 0 })];
  const frame = { nx: 1, nz: 0, cw: 4.25, hw: 7.5 };

  it("is the mouth on the side that leaves the other roadway behind, and farther on the side that is still in it", () => {
    const closed = leg({});
    const near = walkStart(closed, cross, frame, 1);
    const far = walkStart(closed, cross, frame, -1);
    expect(Math.min(near, far)).toBeGreaterThanOrEqual(closed.mouth);
    expect(Math.max(near, far)).toBeGreaterThan(closed.mouth + 1);
  });

  it("leaves no part of the band in the other roadway", () => {
    const closed = leg({});
    for (const sigma of [1, -1]) {
      const s = walkStart(closed, cross, frame, sigma);
      for (const lat of [4.25, 5.5, 7.5]) {
        const x = sigma * frame.nx * lat;
        const z = closed.dz * s;
        const perp = Math.abs(x * -0.7071 + z * 0.7071);
        expect(perp, `side ${sigma} at ${lat} m out, ${s.toFixed(2)} m along`).toBeGreaterThanOrEqual(5.5 - 0.03);
      }
    }
  });

  it("is the mouth where no street meets the leg", () => {
    expect(walkStart(leg({}), [], frame, 1)).toBe(11.45);
  });
});

describe("the played town's closed legs", () => {
  it("have no sidewalk drawn in the roadway of the street they meet", () => {
    const g = townGround(PLAYED);
    const closed = g.plan.junctions.filter((j) => j.closed.length > 0);
    // A junction with a closed leg is the case (junction 48, Garrick Street closed where it meets Valley Road at a sharp angle, before the strip's streets moved the town's draws; now junction 59, Boatyard Road).
    expect(closed.length).toBeGreaterThan(0);
    const run = townGeometry(g, "full", { x: 0, z: 0 });
    let r = run.next();
    while (r.done !== true) r = run.next();
    const bad: string[] = [];
    for (const j of closed) {
      const jx = j.x + g.anchor.x;
      const jz = j.z + g.anchor.z;
      for (const b of r.value) {
        if (b.layer !== "flat") continue;
        const a = b.arrays;
        const stride = a.surface.length / (a.positions.length / 3);
        for (let t = 0; t < a.indices.length; t += 3) {
          const ids = [a.indices[t] as number, a.indices[t + 1] as number, a.indices[t + 2] as number];
          // The sidewalk's layer (15, `town.layers.json`).
          if (Math.round(a.surface[(ids[0] as number) * stride] as number) !== 15) continue;
          for (const o of j.legs) {
            if (o.engine || !(o.half > 0)) continue;
            const inside = ids.every((k) => {
              const px = a.positions[k * 3] as number;
              const pz = a.positions[k * 3 + 2] as number;
              const rx = px - (o.x + g.anchor.x);
              const rz = pz - (o.z + g.anchor.z);
              return Math.hypot(px - jx, pz - jz) < 40 && rx * o.dx + rz * o.dz > -o.half && Math.abs(rx * -o.dz + rz * o.dx) < o.half - 0.1;
            });
            if (inside) bad.push(`junction ${j.id}: a sidewalk tile in the roadway of ${o.name} near ${((a.positions[(ids[0] as number) * 3] as number) - g.anchor.x).toFixed(1)}, ${(a.positions[(ids[0] as number) * 3 + 2] as number).toFixed(1)}`);
          }
        }
      }
    }
    expect(bad.slice(0, 8), `${bad.length} tiles`).toEqual([]);
  }, 300_000);
});
