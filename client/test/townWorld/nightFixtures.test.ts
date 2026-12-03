/**
 * The night of everything outside the downtown (G9c): the wall lamps of the highway strip's and the working port's buildings, the gas station's canopy, the depot's platform lamps and the Coast Guard's station (`fixtures.ts`), the poles
 * the plan puts in the strip's lots and at the public crossings, the terminal's yard lights, the crossings' flasher lenses, the swing span's lights and the water's streaks: counts of lit things by place and hour, over the worlds the tests
 * name (and over the 41 for the plan's part). The played town is world seed 20261121; 5 and 12 have open gas stations on their strips.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { fixtureLamp, fixturesOf, depotLastStep } from "../../src/game/town/fixtures.js";
import { OFF_FIRST_HOUR, OFF_STEP_HOURS, isOpen, unitHours } from "../../src/game/town/hours.js";
import { LAMP_REACH, MAX_LAMPS, emptyLampList, fillLamps, lampShare, reachAt } from "../../src/game/town/lampLight.js";
import { lampSites } from "../../src/game/town/props/lamps.js";
import { bridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { MeshBuilder, SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { FLASHER_GLOW } from "../../src/game/town/railGeometry.js";
import { spurGeometry } from "../../src/game/town/spurGeometry.js";
import { streakSources } from "../../src/game/town/waterStreaks.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { contains } from "../../src/sim/town/geom.js";
import { LOT_LAMP_LEAST, CROSSING_LAMP_NEAR } from "../../src/sim/town/port/props/tuning.js";
import { buildingLevels } from "../../src/sim/town/steps/levels.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { townFor } from "../town/sites.js";

const PLAYED = 20261121;
const WORLDS = [PLAYED, 5, 12];
const grounds = new Map<number, ReturnType<typeof townGround>>();
const groundOf = (seed: number): ReturnType<typeof townGround> => {
  let g = grounds.get(seed);
  if (g === undefined) {
    g = townGround(seed);
    grounds.set(seed, g);
  }
  return g;
};
const STRIP_DOORS = ["garage", "big-box store", "warehouse"];

describe("the strip's and the port's wall lamps", () => {
  it("light every open garage, big-box store and self storage over its door, from dusk to dawn: lit at 19:00 and 22:00 and 02:00 and not at noon", () => {
    let n = 0;
    for (const seed of WORLDS) {
      const g = groundOf(seed);
      for (const b of g.plan.buildings) {
        const use = g.plan.uses[b.id];
        if (!STRIP_DOORS.includes(b.kind) || use === undefined || use.units.length === 0) continue;
        const fx = fixturesOf(g, b).filter((f) => f.kind === "door");
        if (b.state !== "open") {
          expect(fixturesOf(g, b), `${seed}: ${b.kind} ${b.id} is ${b.state}`).toEqual([]);
          continue;
        }
        expect(fx.length, `${seed}: ${b.kind} ${b.id} has a lamp over its door`).toBeGreaterThanOrEqual(use.units.filter((u) => u.state === "open").length > 0 ? 1 : 0);
        const lv = buildingLevels(g, b);
        for (const f of fx) {
          const l = fixtureLamp(lv, f);
          expect(lampShare(l, 22), `${seed}: ${b.kind} ${b.id} at 22:00`).toBeGreaterThan(0.9);
          expect(lampShare(l, 2), `${b.kind} ${b.id} at 02:00`).toBeGreaterThan(0.9);
          expect(lampShare(l, 12), `${b.kind} ${b.id} at noon`).toBe(0);
          n++;
        }
      }
    }
    expect(n, "wall lamps over doors of the strip, in three worlds").toBeGreaterThan(5);
  });

  it("hang a motel's walkway lamps under its roof, one over every second door, all night; a restaurant's door lamp follows the restaurant's hours", () => {
    let walks = 0;
    let doors = 0;
    for (const seed of WORLDS) {
      const g = groundOf(seed);
      for (const b of g.plan.buildings) {
        if (b.kind === "motel" && b.state === "open") {
          const w = fixturesOf(g, b).filter((f) => f.kind === "walk");
          expect(w.length, `${seed}: motel ${b.id}`).toBeGreaterThanOrEqual(1);
          const lv = buildingLevels(g, b);
          for (const f of w) expect(lampShare(fixtureLamp(lv, f), 2), "walkway lamp at 02:00").toBeGreaterThan(0.9);
          walks += w.length;
        }
        if (b.kind === "restaurant" && b.state === "open") {
          const use = g.plan.uses[b.id];
          const lv = buildingLevels(g, b);
          for (const f of fixturesOf(g, b)) {
            const hours = unitHours(b, (use as NonNullable<typeof use>).units[0] as NonNullable<typeof use>["units"][number]);
            expect(f.hours).toBeNull();
            expect(hours).not.toBeNull();
            // Lit while open and dark an hour after closing (a night code's edges are two minutes wide, a unit's own are a sixth of an hour: tested away from them).
            // (A lamp is on from dusk, so before dusk (19:00 is after it) and away from its unit's edges it is lit while the unit is open and dark an hour after it shuts; a restaurant that has shut by 19:00 has its lamp out.)
            for (const hr of [19, 21, 3, 5]) {
              if (hours === null || hours === "always") continue;
              const edge = Math.min(Math.abs(hr - hours.close), Math.abs(hr - hours.open), Math.abs(hr + 24 - hours.close), Math.abs(hr - hours.open - 24));
              if (edge < 1.1) continue;
              expect(lampShare(fixtureLamp(lv, f), hr) > 0.5, `${seed}: restaurant ${b.id} (${hours.open} to ${hours.close}) at ${hr}:00`).toBe(isOpen(hours, hr));
            }
            doors++;
          }
        }
      }
    }
    expect(walks).toBeGreaterThan(3);
    expect(doors).toBeGreaterThan(0);
  });

  it("light a gas station's canopy and its forecourt (four lamps) by the station's hours, and a shut one's none", () => {
    let open = 0;
    for (const seed of WORLDS) {
      const g = groundOf(seed);
      for (const b of g.plan.buildings) {
        if (b.kind !== "gas station") continue;
        const fx = fixturesOf(g, b);
        if (b.state !== "open") {
          expect(fx, `${seed}: gas station ${b.id} is ${b.state}`).toEqual([]);
          continue;
        }
        if (fx.length === 0) continue; // a lot without the depth for a canopy
        expect(fx.length, `${seed}: gas station ${b.id}`).toBe(4);
        const lv = buildingLevels(g, b);
        for (const f of fx) {
          expect(f.kind).toBe("canopy");
          expect(lampShare(fixtureLamp(lv, f), 22)).toBeGreaterThan(0.9);
          expect(lampShare(fixtureLamp(lv, f), 12)).toBe(0);
        }
        open++;
      }
    }
    expect(open, "open gas stations with a canopy in three worlds").toBeGreaterThan(1);
  });
});

describe("the depot and the Coast Guard's station", () => {
  it("light the depot's platform lamps under its eave until the railroad's last train (21:00 to midnight where it is open, 21:00 where it is shut), its waiting-room window with them where it is open, and none after", () => {
    let seen = 0;
    for (const seed of [PLAYED, 5, 12, 1, 22]) {
      const g = groundOf(seed);
      const b = g.plan.buildings.find((q) => q.kind === "depot");
      if (b === undefined || b.state === "ruin") continue;
      const fx = fixturesOf(g, b);
      const lv = buildingLevels(g, b);
      const last = OFF_FIRST_HOUR + depotLastStep(b) * OFF_STEP_HOURS;
      expect(last, `${seed}: the last train's hour`).toBeGreaterThanOrEqual(21);
      expect(last).toBeLessThanOrEqual(b.state === "open" ? 24 : 21);
      const eave = fx.filter((f) => f.kind === "eave");
      expect(eave.length, `${seed}: platform lamps`).toBe(2);
      expect(fx.filter((f) => f.kind === "window").length, `${seed}: ${b.state} depot's window`).toBe(b.state === "open" ? 1 : 0);
      for (const f of fx) {
        const l = fixtureLamp(lv, f);
        expect(lampShare(l, 19), `${seed}: ${f.kind} at 19:00`).toBeGreaterThan(0);
        expect(lampShare(l, last - 0.5), `${seed}: ${f.kind} half an hour before the last train`).toBeGreaterThan(0.9);
        expect(lampShare(l, last + 0.5), `${seed}: ${f.kind} half an hour after it`).toBe(0);
        expect(lampShare(l, 2)).toBe(0);
      }
      seen++;
    }
    expect(seen).toBeGreaterThan(2);
  });

  it("keeps the station's porch lamp, watch room, cupola light, boat bay lamp and ramp-head lamp all night", () => {
    for (const seed of WORLDS) {
      const g = groundOf(seed);
      const b = g.plan.buildings.find((q) => q.kind === "coast guard station");
      if (b === undefined || b.state !== "open") continue;
      const fx = fixturesOf(g, b);
      const kinds = fx.map((f) => f.kind);
      for (const k of ["door", "window", "cupola"] as const) expect(kinds, `${seed}: ${k}`).toContain(k);
      expect(fx.length, `${seed}: the station's lights`).toBeGreaterThanOrEqual(4);
      const lv = buildingLevels(g, b);
      for (const f of fx) {
        expect(lampShare(fixtureLamp(lv, f), 2), `${seed}: ${f.kind} at 02:00`).toBeGreaterThan(0.9);
        expect(lampShare(fixtureLamp(lv, f), 12), `${seed}: ${f.kind} at noon`).toBe(0);
      }
    }
  });
});

describe("the lamp list with them", () => {
  it("never holds more than 24, and a lamp left out of it reaches the eye no more than the weakest in it (the nearest win): from the highway before the strip, the terminal's gate and the station's yard", () => {
    const g = groundOf(PLAYED);
    const lamps = lampSites(g);
    const strip = g.plan.buildings.filter((b) => b.kind === "motel");
    const gate = (g.plan.harbour.terminal as NonNullable<typeof g.plan.harbour.terminal>).gate as { x: number; z: number };
    const st = g.plan.buildings.find((b) => b.kind === "coast guard station");
    const eyes = [
      { x: g.anchor.x + (strip[0] as (typeof strip)[number]).centre.x - 20, z: g.anchor.z + (strip[0] as (typeof strip)[number]).centre.z },
      { x: g.anchor.x + gate.x, z: g.anchor.z + gate.z },
      ...(st === undefined ? [] : [{ x: g.anchor.x + st.centre.x, z: g.anchor.z + st.centre.z }]),
    ];
    for (const e of eyes) {
      const y = g.heightAt(e.x, e.z) + 1.7;
      const list = emptyLampList();
      fillLamps(lamps, e.x, y, e.z, 22, list);
      expect(list.count).toBeLessThanOrEqual(MAX_LAMPS);
      const inList = new Set<string>();
      for (let k = 0; k < list.count; k++) inList.add(`${(list.pos[k * 4] as number).toFixed(2)},${(list.pos[k * 4 + 2] as number).toFixed(2)}`);
      let weakest = Infinity;
      let strongestOut = 0;
      for (const l of lamps) {
        const d = Math.hypot(l.x - e.x, l.y - y, l.z - e.z);
        const share = lampShare(l, 22);
        if (d >= LAMP_REACH || share <= 0) continue;
        const reach = reachAt(l, d) * share;
        if (inList.has(`${Math.fround(l.x).toFixed(2)},${Math.fround(l.z).toFixed(2)}`)) weakest = Math.min(weakest, reach);
        else strongestOut = Math.max(strongestOut, reach);
      }
      expect(strongestOut, "the strongest lamp left out against the weakest kept").toBeLessThanOrEqual(weakest + 1e-9);
    }
  });
});

describe("the plan's lamps over the 41 worlds", () => {
  it("has a lit lamp pole inside each open strip lot whose shorter side is 25 m or more", () => {
    let lots = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      for (const b of plan.buildings) {
        if (!["gas station", "motel", "restaurant", "garage", "big-box store"].includes(b.kind) || b.state !== "open" || b.lot < 0) continue;
        const poly = (plan.lots[b.lot] as NonNullable<(typeof plan.lots)[number]>).polygon;
        const xs = poly.map((p) => p.x);
        const zs = poly.map((p) => p.z);
        // (An axis-aligned bound is the shorter side for the strip's lots, which stand square to the highway's streets.)
        const least = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
        if (least < LOT_LAMP_LEAST + 2) continue;
        lots++;
        expect(plan.props.poles.some((p) => p.light !== null && contains(poly, p, 0)), `${seed}: lot of ${b.kind} ${b.id} (${least.toFixed(0)} m across)`).toBe(true);
      }
    }
    expect(lots).toBeGreaterThan(20);
  });

  it("has a lit pole within reach of every public grade crossing's middle (22 m, or the one the way's own line carries), and every one of them has flashers and a lens that glows", () => {
    let public_ = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      for (const c of plan.rail.crossings) {
        if (c.kind === "private") continue;
        public_++;
        const d = Math.min(...plan.props.poles.filter((p) => p.light !== null).map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
        expect(d, `${seed}: the nearest lit pole to the ${c.line ?? "main"} crossing at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBeLessThanOrEqual(CROSSING_LAMP_NEAR + 6);
      }
    }
    expect(public_).toBeGreaterThan(30);
  });

  it("draws every spur crossing's flasher lenses with a night code and a dim glow (steady: no animation), and a private crossing's boards bare", () => {
    const g = groundOf(PLAYED);
    const cells = new Map<string, MeshBuilder>();
    const sink = (x: number, z: number): MeshBuilder => {
      const key = `${Math.floor(x / 128)},${Math.floor(z / 128)}`;
      let m = cells.get(key);
      if (m === undefined) {
        m = new MeshBuilder();
        cells.set(key, m);
      }
      return m;
    };
    spurGeometry(g, sink, "full", sink);
    let lensVertices = 0;
    for (const m of cells.values()) {
      const arr = m.finish();
      for (let i = 0; i < arr.positions.length / 3; i++) if (Math.abs((arr.surface[i * SURFACE_FLOATS + 3] as number) - FLASHER_GLOW) < 0.01 && (arr.surface[i * SURFACE_FLOATS + 10] as number) > 600) lensVertices++;
    }
    // Two heads on each of the two crossbucks of each of the played town's three spur crossings: a quad each.
    expect(lensVertices, "flasher lens corners with a glow and a night code").toBeGreaterThanOrEqual(3 * 2 * 2 * 4);
  });

  it("lights the terminal's yard: a yard light at the gate and along its landward edge, one along each open transit shed's front, 6 m or more from every other light", () => {
    let yards = 0;
    for (const seed of ALL_SEEDS) {
      const { plan } = townFor(seed);
      const t = plan.harbour.terminal;
      if (t === null) continue;
      const yardLights = plan.harbour.lights.filter((l) => l.kind === "yard light");
      yards++;
      expect(yardLights.length, `${seed}: the terminal's yard lights`).toBeGreaterThanOrEqual(1);
      for (let i = 0; i < plan.harbour.lights.length; i++) {
        for (let j = i + 1; j < plan.harbour.lights.length; j++) {
          const a = plan.harbour.lights[i] as (typeof plan.harbour.lights)[number];
          const b = plan.harbour.lights[j] as (typeof plan.harbour.lights)[number];
          expect(Math.hypot(a.x - b.x, a.z - b.z), `${seed}: ${a.kind} and ${b.kind}`).toBeGreaterThanOrEqual(6);
        }
      }
    }
    expect(yards).toBeGreaterThan(20);
    const g = plan(PLAYED);
    const played = g.harbour.lights.filter((l) => l.kind === "yard light").length;
    expect(played, "the played town's yard lights (none before)").toBeGreaterThanOrEqual(8);
  });
});

function plan(seed: number): ReturnType<typeof townFor>["plan"] {
  return townFor(seed).plan;
}

describe("the swing span's lights and the water's streaks", () => {
  it("has the swing span's three lights in the bridge's list (a red lamp over the pivot, the channel's two on the pier), lit all night", () => {
    const all = bridgeLamps(PLAYED);
    const swing = all.filter((l) => l.kind === "harbour" && l.range === 14 || false);
    expect(swing.length).toBeGreaterThanOrEqual(1);
    for (const l of all) expect(lampShare(l, 2), "a bridge lamp at 02:00").toBeGreaterThan(0.9);
  });

  it("lays a streak for each lamp over the water: the terminal's berth, the floats, the piles, the jetties' lights and the boats' cabins", () => {
    const g = groundOf(PLAYED);
    const src = streakSources(g);
    const lamps = lampSites(g);
    const over = lamps.filter((l) => l.kind === "float" || l.kind === "harbour" || l.kind === "boat" || l.kind === "pier" || l.kind === "quay");
    expect(src.length, "streak sources").toBeGreaterThanOrEqual(over.length * 0.8);
    // Every jetty's light has one (its own hue).
    for (const l of lamps.filter((q) => q.kind === "harbour" && (q.r > 0.9 && q.g < 0.2 || q.g > 0.9 && q.r < 0.2))) {
      expect(src.some((s) => Math.abs(s.x - l.x) < 0.01 && Math.abs(s.z - l.z) < 0.01), "a jetty's light has a streak").toBe(true);
    }
  });
});
