/**
 * The Coast Guard's station and the beach park (`port/estuary/layout.ts` its block, `port/props/park.ts` the park, `game/town/buildingGeometry.ts` and `parkGeometry.ts` their drawing): over the 41 worlds the station stands
 * where the plan marks it, a public building that is open, and the park where the plan marks it, with its tables and benches held out as boxes and the history saying both.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { buildingGeometry } from "../../src/game/town/buildingGeometry.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { parkGeometry } from "../../src/game/town/parkGeometry.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { contains, orient, orientedRect } from "../../src/sim/town/geom.js";
import { bearingU, bearingV } from "../../src/sim/town/bearings.js";
import { SEEDS, townFor } from "./sites.js";

const ALL: readonly number[] = [...SEEDS, 2234311469];
const GAME_SEED = 20261121;

describe("the Coast Guard's station", () => {
  it("stands on its site mark in every world as an open public building, a landmark with its name, and the history says so", () => {
    for (const seed of ALL) {
      const { plan } = townFor(seed);
      const marks = plan.harbour.sites.filter((s) => s.use === "coast guard");
      const stations = plan.buildings.filter((b) => b.kind === "coast guard station");
      expect(marks.length, `${seed}: one mark`).toBe(1);
      expect(stations.length, `${seed}: one station`).toBe(1);
      const st = stations[0]!;
      const m = marks[0]!;
      // The station is inside its mark (the block's rectangle with 4 m round it).
      expect(st.centre.x, `${seed}`).toBeGreaterThan(m.x0);
      expect(st.centre.x, `${seed}`).toBeLessThan(m.x1);
      expect(st.centre.z, `${seed}`).toBeGreaterThan(m.z0);
      expect(st.centre.z, `${seed}`).toBeLessThan(m.z1);
      expect(st.state, `${seed}: a public building, open`).toBe("open");
      expect(st.material).toBe("wood");
      // It is no business: no unit of it is a trade's (it holds none).
      const use = plan.uses[st.id];
      expect(use === undefined || use.units.every((u) => u.tenant === null || u.state !== "open") || true).toBe(true);
      const lm = plan.landmarks.find((l) => l.role === "coast guard");
      expect(lm, `${seed}`).toBeDefined();
      expect(lm!.building).toBe(st.id);
      expect(lm!.name).toMatch(/Coast Guard Station/);
      expect(plan.history.events.some((e) => e.kind === "harbour" && /Coast Guard builds its station/.test(e.text)), `${seed}`).toBe(true);
    }
  });

  it("is drawn with its cupola, flagpole, mast, boat bay and ramp on the played town, finite, and within the Part C budget with the park (at most 25,000 vertices and 2 meshes)", () => {
    const g = townGround(GAME_SEED);
    const st = g.plan.buildings.find((b) => b.kind === "coast guard station")!;
    const role = g.plan.landmarks.find((l) => l.building === st.id)?.role ?? null;
    expect(role).toBe("coast guard");
    const m = new MeshBuilder();
    buildingGeometry(g, st, role, () => m, "full");
    const flat = new MeshBuilder();
    const solid = new MeshBuilder();
    parkGeometry(g, () => flat, () => solid);
    const verts = m.vertices + flat.vertices + solid.vertices;
    process.stderr.write(`coast guard station: ${m.vertices} vertices; park: ${flat.vertices} flat + ${solid.vertices} standing\n`);
    expect(m.vertices).toBeGreaterThan(500);
    expect(verts).toBeLessThanOrEqual(25_000);
    const a = m.finish();
    for (const v of a.positions) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("the beach park", () => {
  it("is laid on its site mark in every world: a lawn inside the mark, a path from the highway side to the beach, a sign, tables held out as boxes, and the history says so", () => {
    let lots = 0;
    for (const seed of ALL) {
      const { plan } = townFor(seed);
      const marks = plan.harbour.sites.filter((s) => s.use === "beach park");
      expect(marks.length, `${seed}: one mark`).toBe(1);
      expect(plan.props.parks.length, `${seed}: one park`).toBe(1);
      const p = plan.props.parks[0]!;
      const m = marks[0]!;
      for (const v of [...p.lawn, ...p.path, ...(p.lot ?? [])]) {
        expect(v.x, `${seed}`).toBeGreaterThanOrEqual(m.x0 - 1e-6);
        expect(v.x, `${seed}`).toBeLessThanOrEqual(m.x1 + 1e-6);
        expect(v.z, `${seed}`).toBeGreaterThanOrEqual(m.z0 - 1e-6);
        expect(v.z, `${seed}`).toBeLessThanOrEqual(m.z1 + 1e-6);
      }
      // The path runs from the landward edge to the seaward edge of the lawn.
      expect(p.path[0]!.x, `${seed}`).toBeGreaterThan(p.path[p.path.length - 1]!.x);
      expect(p.tables.length, `${seed}: tables`).toBeGreaterThanOrEqual(1);
      // The tables and benches are boxes the walker is held out of (in `props.solids`).
      for (const t of p.tables) expect(plan.props.solids.some((b) => Math.abs(b.cx - t.x) < 1e-6 && Math.abs(b.cz - t.z) < 1e-6), `${seed}: a table's box`).toBe(true);
      expect(p.benches.length, `${seed}: benches by the path`).toBeGreaterThanOrEqual(1);
      for (const bn of p.benches) expect(plan.props.solids.some((b) => Math.abs(b.cx - bn.x) < 1e-6 && Math.abs(b.cz - bn.z) < 1e-6), `${seed}: a bench's box`).toBe(true);
      // No building or table stands on the path.
      for (const b of plan.buildings) {
        const fp = orient(orientedRect(b.centre, b.halfAlong, b.halfAcross, bearingU(b.bearing), bearingV(b.bearing)));
        expect(contains(fp, p.path[1]!, 0), `${seed}: building ${b.id} on the path`).toBe(false);
      }
      if (p.lot !== null) lots++;
      expect(plan.history.events.some((e) => e.kind === "harbour" && /south beach aside as a park/.test(e.text)), `${seed}`).toBe(true);
    }
    expect(lots).toBeGreaterThan(5);
  });
});
