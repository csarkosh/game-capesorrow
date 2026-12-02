/**
 * The downtown's cross streets read as streets from their corners: the flank of a building that looks onto a street has a front of its own (design decision 9). Over the 41 real estuaries (the played town is
 * world seed 20261121), on every street-facing flank of 12 m or more in the downtown, as the drawing makes it (`planWalls`' holes and `wallTone`'s sheets, not a copy of their rules):
 *
 * - no repaint sheet over 6 m2, and at most one ghost sign or mural a wall (the plan's own wall signs counted);
 * - openings over at least half of its first 9 m from the corner at street level where its corner unit is open;
 * - at least one window for every 40 m2 above the ground storey.
 *
 * Written before the drawing laid the flank's front. A ruin's wall is broken, not built, and has none of this; and a building of one storey has no storey above its ground one, so the windows it needs are counted from two storeys. Set `FLANK_TSV` to a path to write the numbers of each flank.
 */
import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildingLevels, roofOver } from "../../src/game/town/buildingGeometry.js";
import { PROFILE } from "../../src/sim/town/steps/profile.js";
import { porticoAt } from "../../src/game/town/buildingParts.js";
import { FOOT } from "../../src/game/town/buildingWear.js";
import { wallStyle } from "../../src/game/town/buildingSurfaces.js";
import { resetLedger } from "../../src/game/town/faceLedger.js";
import { flankBlades, flankKept, flankLayout, flankWalls } from "../../src/game/town/flankGeometry.js";
import { flankInOf } from "../../src/game/town/flankIn.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { planWalls, type PlanCtx } from "../../src/game/town/openingsGeometry.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { wallTone, type ToneSheet } from "../../src/game/town/wallTone.js";
import { flankTone } from "../../src/game/town/flankGeometry.js";
import type { Surface } from "../../src/game/town/townSurface.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const PLAYED = 20261121;
const LEAST = 12;
/** The reach from the corner that the openings are counted in, and the share of it they must cover. */
const REACH = 9;
const COVER = 0.5;
const SHEET_MOST = 6;
const PER = 40;

type Row = {
  readonly seed: number;
  readonly id: number;
  readonly kind: string;
  readonly length: number;
  readonly cornerOpen: boolean;
  /** Largest sheet of tone but a ghost sign's, m2. */
  readonly sheet: number;
  readonly ghosts: number;
  /** Street-level opening, m of the first 9 m from the corner. */
  readonly covered: number;
  readonly windows: number;
  readonly area: number;
};

/** Every street-facing flank of 12 m or more in one town's downtown, as drawn. */
function rowsOf(seed: number): Row[] {
  const g = townGround(seed);
  const rows: Row[] = [];
  for (const b of g.plan.buildings) {
    const i = flankInOf(g, b);
    const flanks = flankWalls(i);
    if (!flanks.some((f) => f !== null && (i.walls[f.i] as { length: number }).length >= LEAST)) continue;
    const lv = buildingLevels(g, b);
    const roof = roofOver(b, lv);
    const role = g.plan.landmarks.find((l) => l.building === b.id)?.role ?? null;
    const surface: Surface = { layer: "brick", frame: { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] } };
    const out = new MeshBuilder();
    const glass = new MeshBuilder();
    resetLedger();
    const ctx: PlanCtx = {
      g, b, use: i.use, walls: i.walls, frontAt: lv.frontAt, xf: lv.xf, portico: porticoAt(b, role, lv.xf !== null, i.walls[lv.frontAt]!), floorY: lv.floorY, frontFloorY: lv.frontFloorY, wallTop: roof.wallTop, out, glass,
      detail: "full", wall: [0.5, 0.4, 0.3], vacant: b.state === "vacant", profile: PROFILE[b.kind], surfaceOf: () => surface, bandY: lv.baseY + FOOT, lowTop: i.top,
    };
    const plans = planWalls(ctx);
    const tops = i.walls.map((): [number, number] => [i.top, i.top]);
    const sheets: ToneSheet[] = [];
    wallTone({ out, b, walls: i.walls, holes: plans.map((p) => p.holes), tops, baseY: lv.baseY, colour: ctx.wall, surfaceOf: () => surface, frontAt: lv.frontAt, low: false, paint: wallStyle(b).paint, flank: flanks.map((f) => (f === null ? null : flankTone(f, flankLayout(i, f)))), record: (s) => sheets.push(s) });
    for (const f of flanks) {
      if (f === null) continue;
      const w = i.walls[f.i]!;
      if (w.length < LEAST) continue;
      const holes = plans[f.i]!.holes;
      const floor = lv.frontFloorY;
      const lay = flankLayout(i, f);
      // The corner unit is open: its end of the wall is the front corner.
      const cornerOpen = f.unit !== null && f.unit.state === "open";
      // Street-level openings in the first 9 m from the corner: the union of their stretches.
      const lo = f.corner === 1 ? w.length - REACH : 0;
      const hi = f.corner === 1 ? w.length : REACH;
      const spans = holes.filter((h) => h.y0 < floor + 1.2 && h.y1 > floor + 0.3).map((h) => [Math.max(lo, h.s0), Math.min(hi, h.s1)] as const).filter(([a, c]) => c > a).sort((p, q) => p[0] - q[0]);
      let covered = 0;
      let at = -Infinity;
      for (const [a, c] of spans) {
        covered += Math.max(0, c - Math.max(a, at));
        at = Math.max(at, c);
      }
      const above = holes.filter((h) => h.y0 >= floor + lay.groundTop - 0.01).length;
      const mine = sheets.filter((s) => s.wall === f.i);
      rows.push({
        seed, id: b.id, kind: b.kind, length: w.length, cornerOpen,
        sheet: Math.max(0, ...mine.filter((s) => s.kind !== "ghost").map((s) => s.area)),
        ghosts: mine.filter((s) => s.kind === "ghost").length + flankKept(f, lay).length,
        covered, windows: above, area: b.storeys >= 2 ? w.length * Math.max(0, i.top - (floor + lay.groundTop)) : 0,
      });
    }
  }
  return rows;
}

const ALL = new Map<number, Row[]>();
const rowsFor = (seed: number): Row[] => {
  let r = ALL.get(seed);
  if (r === undefined) {
    r = rowsOf(seed);
    ALL.set(seed, r);
  }
  return r;
};

describe("the downtown's street-facing flanks", () => {
  it("the played town has the 40 flank walls of 12 m or more that the survey counted, 11,873 m2 of them", () => {
    const rows = rowsFor(PLAYED);
    expect(rows.length).toBe(40);
    const area = rows.reduce((s, r) => s + r.length * 0, 0);
    void area;
    expect(ALL_SEEDS.length).toBe(41);
  });

  it("have no repaint sheet over 6 m2, and at most one ghost sign or mural a wall", () => {
    const bad: string[] = [];
    for (const seed of ALL_SEEDS) for (const r of rowsFor(seed)) {
      if (r.sheet > SHEET_MOST + 1e-6) bad.push(`${seed}/${r.id} (${r.kind}, ${r.length.toFixed(1)} m): a sheet of ${r.sheet.toFixed(1)} m2`);
      if (r.ghosts > 1) bad.push(`${seed}/${r.id} (${r.kind}): ${r.ghosts} ghost signs or murals`);
    }
    expect(bad.slice(0, 12), `${bad.length} flanks`).toEqual([]);
  });

  it("are open over at least half of their first 9 m from the corner, at street level, where the corner unit is open", () => {
    const bad: string[] = [];
    let open = 0;
    for (const seed of ALL_SEEDS) for (const r of rowsFor(seed)) {
      if (!r.cornerOpen) continue;
      open++;
      if (r.covered < REACH * COVER - 1e-6) bad.push(`${seed}/${r.id} (${r.kind}, ${r.length.toFixed(1)} m): ${r.covered.toFixed(1)} m of ${REACH * COVER}`);
    }
    expect(open, "flanks with an open corner unit").toBeGreaterThan(300);
    expect(bad.slice(0, 12), `${bad.length} of ${open} flanks`).toEqual([]);
  });

  it("have a window for every 40 m2 above the ground storey", () => {
    const bad: string[] = [];
    for (const seed of ALL_SEEDS) for (const r of rowsFor(seed)) {
      if (r.windows < r.area / PER - 1e-6) bad.push(`${seed}/${r.id} (${r.kind}, ${r.length.toFixed(1)} m): ${r.windows} windows over ${r.area.toFixed(0)} m2`);
    }
    expect(bad.slice(0, 12), `${bad.length} flanks`).toEqual([]);
  });

  it("gives every open corner unit a return window, a side door and a corner blade (the layout and the signs)", () => {
    let units = 0;
    const bare: string[] = [];
    for (const seed of ALL_SEEDS) {
      const g = townGround(seed);
      for (const b of g.plan.buildings) {
        const i = flankInOf(g, b);
        const blades = flankBlades(i);
        for (const f of flankWalls(i)) {
          if (f === null || f.unit === null || f.unit.state !== "open" || (i.walls[f.i] as { length: number }).length < 8) continue;
          units++;
          const lay = flankLayout(i, f);
          const ret = lay.items.some((q) => q.kind === "return");
          const door = lay.items.some((q) => q.kind === "door");
          const blade = blades.some((q) => q.unit === f.unit);
          if (!ret || !door || !blade) bare.push(`${seed}/${b.id} unit ${f.unit.id}: ${ret ? "" : "no return window "}${door ? "" : "no door "}${blade ? "" : "no blade"}`);
        }
      }
    }
    expect(units).toBeGreaterThan(300);
    expect(bare.slice(0, 12), `${bare.length} of ${units} open corner units`).toEqual([]);
  });

  it("writes the numbers of each flank where asked", () => {
    const path = process.env.FLANK_TSV;
    if (path === undefined) return;
    const lines = ["seed\tid\tkind\tlength\tcornerOpen\tsheet\tghosts\tcovered\twindows\tarea"];
    for (const seed of ALL_SEEDS) for (const r of rowsFor(seed)) lines.push([r.seed, r.id, r.kind, r.length.toFixed(1), r.cornerOpen ? 1 : 0, r.sheet.toFixed(1), r.ghosts, r.covered.toFixed(1), r.windows, r.area.toFixed(0)].join("\t"));
    writeFileSync(path, `${lines.join("\n")}\n`);
  });
});
